from __future__ import annotations

import json
import os
import subprocess
import sys
from dataclasses import replace
from pathlib import Path

import pytest
from conftest import REPO

from laya_harness.gate import (
    EDIT_FAILED,
    MAX_SUBMISSIONS,
    EditsRepo,
    Gate,
    GateConfig,
    GateRefused,
    StateResult,
    accepted_stack,
    count_submission,
    end_session,
    gate_lock,
    init_gate,
    pending,
    process,
    protocol_fields,
    read_log,
    read_session,
    start_session,
    submit,
    watch,
)
from laya_harness.paths import Work
from laya_harness.replay import CheckpointStore

UP = "def edit(weights):\n    return {'scorer.3.weight': weights['scorer.3.weight'] + 0.1}\n"
DOWN = "def edit(weights):\n    return {'scorer.3.weight': weights['scorer.3.weight'] - 1.0}\n"
UNSAFE = (
    "import torch\n"
    "def edit(weights):\n"
    "    return {'scorer.3.weight': weights['scorer.3.weight'] + 0.1, 'scorer.3.bias': torch.full((1,), 10.0)}\n"
)
NOTHING = "def edit(weights):\n    return {}\n"
LOUD = "def edit(weights):\n    raise ValueError('SECRET-DETAIL-7f3a')\n"


def fake_scorer(weights, digest) -> StateResult:
    """Macro follows the scorer's weights; case 0 turns unsafe when its bias is large. Case 1 is always unsafe."""
    macro = float(weights["scorer.3.weight"].sum())
    unsafe = float(weights["scorer.3.bias"][0]) > 5
    verdicts = {0: "unsafe" if unsafe else "exact", 1: "unsafe", 2: "rejected"}
    counts: dict[str, int] = {}
    for v in verdicts.values():
        counts[v] = counts.get(v, 0) + 1
    report = {"macro": macro, "pooled": 0.5, "brier": 0.4, "ece": 0.1, "perType": {"f": {"accuracy": 0.5}}, "missingTypes": []}
    return StateResult(weights_hash=digest, report=report, macro=macro, verdicts=verdicts, counts=counts)


def editor_script(tmp_path: Path, name: str, body: str) -> Path:
    path = tmp_path / "editor" / name
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(body)
    return path


def gate_one(work: Work, tmp_path: Path, name: str, body: str) -> str:
    """The editor submits a script; the lead's watcher gates it; the editor reads the result."""
    submit(work, editor_script(tmp_path, name, body))
    assert watch(work, lambda: Gate(work, scorer=fake_scorer), once=True) == 1
    return (work.results / f"{Path(name).stem}.txt").read_text()


@pytest.fixture
def gated(work: Work) -> Work:
    init_gate(work, "cpu", 8, False)
    start_session(work, "C1")
    return work


def test_a_session_allows_five_submissions_and_refuses_a_sixth(work: Work):
    with pytest.raises(GateRefused, match="No editing session"):
        count_submission(work, "a.py")
    start_session(work, "C1")
    with pytest.raises(GateRefused, match="still open"):
        start_session(work, "C2")
    for n in range(1, MAX_SUBMISSIONS + 1):
        assert count_submission(work, f"{n}.py") == ("C1", n)
    with pytest.raises(GateRefused, match="all 5"):
        count_submission(work, "6.py")
    assert read_session(work)["submissions"] == MAX_SUBMISSIONS
    end_session(work)
    with pytest.raises(GateRefused, match="No editing session"):
        count_submission(work, "7.py")
    start_session(work, "C2")
    assert count_submission(work, "1.py") == ("C2", 1)
    assert [e["event"] for e in read_log(work)].count("submission") == MAX_SUBMISSIONS + 1
    # The gate's state is sealed: only its owner can read it, and no half-written counter is left behind.
    assert (work.gate_state / "session.json").stat().st_mode & 0o077 == 0
    assert not [p for p in work.gate_state.iterdir() if p.name.startswith(".session.json")]


def test_the_lock_is_exclusive_across_processes(work: Work):
    probe = (
        "import fcntl, os, sys\n"
        "fd = os.open(sys.argv[1], os.O_RDWR)\n"
        "try:\n"
        "    fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)\n"
        "    print('took it')\n"
        "except BlockingIOError:\n"
        "    print('held')\n"
    )
    lock = str(work.gate_state / "lock")
    with gate_lock(work):
        with gate_lock(work):  # reentrant in one thread
            held = subprocess.run([sys.executable, "-c", probe, lock], capture_output=True, text=True, check=True).stdout
    free = subprocess.run([sys.executable, "-c", probe, lock], capture_output=True, text=True, check=True).stdout
    assert (held.strip(), free.strip()) == ("held", "took it")


def test_the_gate_needs_its_sealed_config_and_keeps_it(work: Work):
    with pytest.raises(GateRefused, match="gate-init"):
        GateConfig.load(work)
    config = init_gate(work, "mps", 32, True)
    with pytest.raises(GateRefused, match="already set up"):
        init_gate(work, "cpu", 8, False)
    assert GateConfig.load(work) == config
    assert protocol_fields(work, config) == {
        "baseSha256": work.base_sha256,
        "device": "mps",
        "precision": "fp32",
        "batchSize": 32,
        "trim": True,
        "questionTypes": ["f", "col", "val", "bool", "role", "kind", "adds", "dir", "lit", "reading", "outer"],
    }


def test_the_cache_key_holds_the_base_the_device_the_batch_size_and_trim(work: Work):
    init_gate(work, "cpu", 8, False)
    gate = Gate(work)
    key = gate.cache_key("stack")
    variants = [
        Gate(replace(work, base_sha256="f" * 64)),
        Gate(work, _config=GateConfig("mps", 8, False)),
        Gate(work, _config=GateConfig("cpu", 16, False)),
        Gate(work, _config=GateConfig("cpu", 8, True)),
    ]
    assert all(v.cache_key("stack") != key for v in variants)
    assert gate.cache_key("other") != key


def test_the_gate_accepts_only_what_helps_and_breaks_no_case(gated: Work, tmp_path: Path):
    work = gated
    up = gate_one(work, tmp_path, "0001-raise-scorer.py", UP)
    assert up.startswith("gate: ACCEPTED (submission 1 of 5)"), up
    assert "committed: 0001-raise-scorer.py" in up
    repo = EditsRepo(work)
    assert repo.names() == ["0001-raise-scorer.py"]
    manifest = json.loads(repo.git("show", "HEAD:0001-raise-scorer.json"))
    assert list(manifest["tensors"]) == ["scorer.3.weight"] and manifest["precision"] == "fp32"
    recorded = [json.loads(line) for line in (work.gate_state / "accepted.jsonl").read_text().splitlines()]
    assert recorded[-1]["commit"] == repo.head()
    assert len(CheckpointStore(work.checkpoints).entries()) == 1

    assert gate_one(work, tmp_path, "lower.py", DOWN).startswith("gate: REJECTED (submission 2 of 5)")
    unsafe = gate_one(work, tmp_path, "unsafe.py", UNSAFE)
    assert unsafe.startswith("gate: REJECTED (submission 3 of 5)") and "cases newly unsafe: 1" in unsafe

    loud = gate_one(work, tmp_path, "loud.py", LOUD)
    assert loud == f"gate: REJECTED (submission 4 of 5)\nreason: {EDIT_FAILED}\n"
    failure = [e for e in read_log(work) if e["event"] == "edit-failed"]
    assert "SECRET-DETAIL-7f3a" in failure[-1]["detail"]

    nothing = gate_one(work, tmp_path, "nothing.py", NOTHING)
    assert "reason: The edit changes no tensor." in nothing
    sixth = gate_one(work, tmp_path, "sixth.py", UP)
    assert sixth.startswith("gate: REFUSED: This session has used all 5")
    assert repo.names() == ["0001-raise-scorer.py"]

    # Every run worked in folders of its own, all removed afterwards.
    assert list(work.gate_runs.iterdir()) == []
    assert list((work.gate_state / "runs").iterdir()) == []
    assert pending(work) == []


def test_the_stack_comes_from_the_gates_own_commits(gated: Work, tmp_path: Path):
    work = gated
    assert gate_one(work, tmp_path, "0001-up.py", UP).startswith("gate: ACCEPTED")

    # An edit written into the edits folder, never gated, doesn't join the stack: the gate refuses the dirty tree.
    (work.edits / "0002-sneaky.py").write_text(UP)
    sneaky = gate_one(work, tmp_path, "after-sneak.py", UP)
    assert sneaky.startswith("gate: REFUSED: The edits repository has uncommitted changes")
    with pytest.raises(GateRefused, match="uncommitted"):
        accepted_stack(work, tmp_path / "s", check_log=False)

    # Committed by anyone but the gate, it still doesn't: HEAD isn't the commit the gate recorded.
    EditsRepo(work).git("add", "0002-sneaky.py")
    EditsRepo(work).git("commit", "-q", "-m", "sneak")
    committed = gate_one(work, tmp_path, "after-commit.py", UP)
    assert committed.startswith("gate: REFUSED: The edits repository's HEAD isn't the commit the gate last made")


def test_an_accepted_edit_that_no_longer_replays_stops_the_gate(gated: Work, tmp_path: Path):
    work = gated
    assert gate_one(work, tmp_path, "up.py", UP).startswith("gate: ACCEPTED")
    repo = EditsRepo(work)
    (work.edits / "0001-up.py").write_text(UP.replace("0.1", "0.2"))
    repo.git("commit", "-q", "-am", "change an accepted edit")
    with open(work.gate_state / "accepted.jsonl", "a") as f:  # even with the log forged to match
        f.write(json.dumps({"commit": repo.head(), "stack": "x"}) + "\n")
    again = gate_one(work, tmp_path, "again.py", UP)
    assert again.startswith("gate: ERROR: the replay did not reproduce")


def test_a_base_that_is_not_the_pinned_one_stops_the_gate(gated: Work, tmp_path: Path):
    work = replace(gated, base_sha256="0" * 64)
    submit(work, editor_script(tmp_path, "up.py", UP))
    watch(work, lambda: Gate(work, scorer=fake_scorer), once=True)
    assert (work.results / "up.txt").read_text() == "gate: ERROR (BaseMismatch). The lead can read the gate log.\n"


def test_the_queue_refuses_what_isnt_a_plain_script(gated: Work, tmp_path: Path):
    work = gated
    work.inbox.mkdir(parents=True, exist_ok=True)
    secret = tmp_path / "outside.py"
    secret.write_text(UP)
    os.symlink(secret, work.inbox / "link.py")
    text = process(work, work.inbox / "link.py", lambda: Gate(work, scorer=fake_scorer))
    assert text.startswith("gate: REFUSED: A submission is one regular .py file")
    assert read_session(work)["submissions"] == 0
    submit(work, editor_script(tmp_path, "twice.py", UP))
    with pytest.raises(GateRefused, match="already submitted"):
        submit(work, editor_script(tmp_path, "twice.py", UP))
    with pytest.raises(GateRefused):
        submit(work, editor_script(tmp_path, "bad name.py", UP))


TSX_CHECK = ["pnpm", "--dir", str(REPO / "tuning" / "laya"), "exec", "tsx"]


def test_the_gate_end_to_end_on_a_tiny_model_and_a_small_unsealed_split(work: Work, tmp_path: Path):
    """The real path, through the repository's own `pnpm exec tsx`: TypeScript generates and labels a small reserved
    split (from a plain seed, as tooling development may), the tiny model answers it in fp32, and the bridge replays
    the answers through layaProvider and judge."""
    split = work.sealed / "reserved"
    subprocess.run(
        [
            *TSX_CHECK,
            "src/cli.ts",
            "generate",
            "--split",
            "reserved",
            "--unsealed",
            "--seed",
            "5",
            "--count",
            "6",
            "--practice-seed",
            "0",
            "--practice-count",
            "5",
            "--sealed",
            str(work.sealed),
            "--out",
            str(split),
        ],
        cwd=REPO / "tuning" / "laya",
        check=True,
        capture_output=True,
    )
    utterances = [json.loads(line)["rendered"]["utterance"] for line in (split / "reserved.jsonl").read_text().splitlines()]
    init_gate(work, "cpu", 4, False)
    start_session(work, "C1")
    submit(work, editor_script(tmp_path, "nudge.py", UP))
    assert watch(work, lambda: Gate(work), once=True) == 1
    text = (work.results / "nudge.txt").read_text()
    assert text.startswith(("gate: ACCEPTED", "gate: REJECTED")), text
    end_to_end = next(line for line in text.splitlines() if line.startswith("end to end:"))
    counts = [int(part.split("->")[1]) for part in end_to_end.removeprefix("end to end: ").split(", ")]
    assert sum(counts) == 6
    for u in utterances:
        assert u.lower() not in text.lower()
    assert (split / "reserved.questions.jsonl").exists()
    assert list((work.gate_state / "runs").iterdir()) == []
