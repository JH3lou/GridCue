from __future__ import annotations

import json
import shutil
import subprocess
from pathlib import Path

import pytest

from laya_harness.gate import (
    MAX_SUBMISSIONS,
    Gate,
    GateRefused,
    StateResult,
    accepted_scripts,
    count_submission,
    end_session,
    printable,
    read_session,
    start_session,
)
from laya_harness.paths import Work
from laya_harness.replay import CheckpointStore, EditFailed, ReplayMismatch

REPO = Path(__file__).resolve().parents[4]

UP = "def edit(weights):\n    return {'scorer.3.weight': weights['scorer.3.weight'] + 0.1}\n"
DOWN = "def edit(weights):\n    return {'scorer.3.weight': weights['scorer.3.weight'] - 1.0}\n"
UNSAFE = (
    "import torch\n"
    "def edit(weights):\n"
    "    return {'scorer.3.weight': weights['scorer.3.weight'] + 0.1, 'scorer.3.bias': torch.full((1,), 10.0)}\n"
)
NOTHING = "def edit(weights):\n    return {}\n"
EMBEDDINGS = (
    "def edit(weights):\n    return {'encoder.embeddings.tok_embeddings.weight': weights['encoder.embeddings.tok_embeddings.weight'] * 2}\n"
)


def fake_scorer(weights, digest) -> StateResult:
    """Macro follows the scorer's weights; case 0 turns unsafe when its bias is large. Case 1 is always unsafe."""
    macro = float(weights["scorer.3.weight"].sum())
    unsafe = float(weights["scorer.3.bias"][0]) > 5
    verdicts = {0: "unsafe" if unsafe else "exact", 1: "unsafe", 2: "rejected"}
    counts: dict[str, int] = {}
    for v in verdicts.values():
        counts[v] = counts.get(v, 0) + 1
    report = {"macro": macro, "pooled": 0.5, "brier": 0.4, "ece": 0.1, "perType": {"f": {"accuracy": 0.5}}}
    return StateResult(weights_hash=digest, report=report, macro=macro, verdicts=verdicts, counts=counts)


@pytest.fixture
def work(tmp_path: Path, tiny_base: Path) -> Work:
    w = Work.from_env(tmp_path / "laya-work", REPO)
    w.root.mkdir(parents=True)
    shutil.copytree(tiny_base, w.base)
    return w


def script(tmp_path: Path, name: str, body: str) -> Path:
    path = tmp_path / "editor" / name
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(body)
    return path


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
    log = [json.loads(line) for line in (work.gate_state / "log.jsonl").read_text().splitlines()]
    assert [e["event"] for e in log].count("submission") == MAX_SUBMISSIONS + 1
    # The gate's state is sealed: only its owner can read it.
    assert (work.gate_state / "session.json").stat().st_mode & 0o077 == 0


def test_the_gate_accepts_only_what_helps_and_breaks_no_case(work: Work, tmp_path: Path):
    gate = Gate(work, scorer=fake_scorer)
    start_session(work, "C1")

    # A script that mentions sealed data is refused before it runs, and costs no submission.
    with pytest.raises(GateRefused, match="sealed"):
        gate.run(script(tmp_path, "peek.py", "# read ~/laya-work/sealed first\n" + UP))
    assert read_session(work)["submissions"] == 0

    up = gate.run(script(tmp_path, "0001-raise-scorer.py", UP))
    assert up["verdict"] == "accepted", printable(up)
    assert up["macroAfter"] > up["macroBefore"]
    assert up["committed"] == "0001-raise-scorer.py"
    assert [p.name for p in accepted_scripts(work)] == ["0001-raise-scorer.py"]
    manifest = json.loads((work.edits / "0001-raise-scorer.json").read_text())
    assert list(manifest["tensors"]) == ["scorer.3.weight"] and manifest["session"] == "C1"
    log = subprocess.run(["git", "log", "--oneline"], cwd=work.edits, capture_output=True, text=True, check=True).stdout
    assert "accept 0001-raise-scorer" in log
    assert len(CheckpointStore(work.checkpoints).entries()) == 1

    down = gate.run(script(tmp_path, "lower.py", DOWN))
    assert down["verdict"] == "rejected"
    assert down["macroBefore"] == pytest.approx(up["macroAfter"])

    unsafe = gate.run(script(tmp_path, "unsafe.py", UNSAFE))
    assert unsafe["verdict"] == "rejected"
    assert unsafe["macroAfter"] > unsafe["macroBefore"]
    # Case 1 was unsafe already; only case 0 became unsafe.
    assert unsafe["newlyUnsafe"] == 1

    with pytest.raises(EditFailed) as failed:
        gate.run(script(tmp_path, "embeddings.py", EMBEDDINGS))
    assert failed.value.refused

    nothing = gate.run(script(tmp_path, "nothing.py", NOTHING))
    assert nothing["verdict"] == "rejected" and nothing["reason"] == "The edit changes no tensor."

    with pytest.raises(GateRefused, match="all 5"):
        gate.run(script(tmp_path, "sixth.py", UP))
    assert [p.name for p in accepted_scripts(work)] == ["0001-raise-scorer.py"]

    text = printable(unsafe)
    assert text.startswith("gate: REJECTED (submission 3 of 5)")
    assert "cases newly unsafe: 1" in text
    assert "verdicts" not in text and "'0'" not in text


def test_an_accepted_edit_that_no_longer_replays_stops_the_gate(work: Work, tmp_path: Path):
    gate = Gate(work, scorer=fake_scorer)
    start_session(work, "C1")
    assert gate.run(script(tmp_path, "up.py", UP))["verdict"] == "accepted"
    accepted = accepted_scripts(work)[0]
    accepted.write_text(UP.replace("0.1", "0.2"))
    with pytest.raises(ReplayMismatch):
        gate.run(script(tmp_path, "again.py", UP))


TSX = REPO / "tuning" / "laya" / "node_modules" / ".bin" / "tsx"


@pytest.mark.skipif(not TSX.exists(), reason="the tuning/laya package isn't installed (pnpm install)")
def test_the_gate_end_to_end_on_a_tiny_model_and_a_small_unsealed_split(work: Work, tmp_path: Path):
    """The real path: TypeScript generates and labels a small reserved split (from a plain seed, as tooling development
    may), the tiny model answers it, and the bridge replays the answers through layaProvider and judge."""
    split = work.sealed / "reserved"
    subprocess.run(
        [
            str(TSX),
            "tuning/laya/src/cli.ts",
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
        cwd=REPO,
        check=True,
        capture_output=True,
    )
    utterances = [json.loads(line)["rendered"]["utterance"] for line in (split / "reserved.jsonl").read_text().splitlines()]
    gate = Gate(work, device="cpu")
    start_session(work, "C1")
    outcome = gate.run(script(tmp_path, "nudge.py", UP))
    assert outcome["verdict"] in ("accepted", "rejected")
    assert sum(outcome["endToEndBefore"].values()) == 6
    assert sum(outcome["endToEndAfter"].values()) == 6
    assert outcome["before"]["cases"] == 6 and outcome["before"]["scored"] > 0
    text = printable(outcome)
    for u in utterances:
        assert u.lower() not in text.lower()
    # The questions are cached next to the split; the temporary answers are gone.
    assert (split / "reserved.questions.jsonl").exists()
    assert not (work.gate_state / "tmp" / "answers.jsonl").exists()
