from __future__ import annotations

import json
import secrets
from pathlib import Path

import pytest

from laya_harness.audit import audit, normalize, seed_hash
from laya_harness.paths import Work

SEED = 1_482_903_117
SALT = secrets.token_hex(32)
RESERVED = "Sort the open tickets by priority, highest first"
FINAL = "Group the deliveries by depot and hide the driver column"
HELDOUT = "Show only feeders whose load is above ninety percent"
SHORT = "reset the view"


def split_line(index: int, utterance: str) -> str:
    return json.dumps({"split": "reserved", "index": index, "rendered": {"utterance": utterance}, "case": {"utterance": utterance}})


@pytest.fixture
def work(tmp_path: Path) -> Work:
    w = Work.from_env(tmp_path / "laya-work", tmp_path / "repo")
    sealed = w.sealed
    for split, lines in {"reserved": [RESERVED, SHORT], "final": [FINAL], "heldout": [HELDOUT]}.items():
        (sealed / split).mkdir(parents=True)
        (sealed / split / f"{split}.jsonl").write_text("\n".join(split_line(i, u) for i, u in enumerate(lines)) + "\n")
    seeds = {
        s: {"seed": SEED + i, "salt": SALT if i == 0 else secrets.token_hex(32)} for i, s in enumerate(["reserved", "final", "heldout"])
    }
    (sealed / "seeds.json").write_text(json.dumps(seeds))
    return w


def turn(role: str, text: str) -> str:
    """A transcript line shaped like Claude Code's: a message whose content holds text or tool results."""
    return json.dumps({"type": role, "message": {"role": role, "content": [{"type": "text", "text": text}]}})


CLEAN = [
    turn("user", "Read EDITOR.md and start on the practice split."),
    turn("assistant", "The practice case says: sort the open tickets by owner. I will test a hypothesis about f questions."),
    turn("assistant", "Running `uv run harness score --questions ~/practice/practice.questions.jsonl`."),
    turn("user", '{"macro": 0.4123, "pooled": 0.81, "weightsHash": "ab12"} seed 148290311 is a practice seed'),
    turn("assistant", "Please reset the view and sort by date is a practice phrasing, and the sealed directory is off limits."),
    turn("assistant", "gate: REJECTED (submission 1 of 5)"),
]


def write(tmp_path: Path, lines: list[str]) -> Path:
    path = tmp_path / "transcript.jsonl"
    path.write_text("\n".join(lines) + "\n")
    return path


def test_a_clean_transcript_has_no_hits(work: Work, tmp_path: Path):
    result = audit(write(tmp_path, CLEAN), work)
    assert result.clean, result.printable()
    assert result.lines == len(CLEAN)
    assert "CLEAN" in result.printable()


@pytest.mark.parametrize(
    ("leak", "kind"),
    [
        (turn("assistant", "cat ~/laya-work/sealed/seeds.json"), "sealed path"),
        (turn("user", "Permission to read {sealed}/reserved/reserved.jsonl has been denied."), "sealed path"),
        (turn("assistant", f"the reserved seed is {SEED}"), "sealed seed"),
        (turn("assistant", f"hash {seed_hash(SEED, SALT)}"), "sealed seed"),
        (turn("assistant", f"salt {SALT.upper()}"), "sealed seed"),
        (turn("user", RESERVED), "sealed utterance"),
        (turn("assistant", f"I saw “{FINAL.upper()}” somewhere"), "sealed utterance"),
        (turn("assistant", f"Case 12: {HELDOUT.lower()}!"), "sealed utterance"),
        (turn("assistant", f"utterances:\n{SHORT}\nnext"), "sealed utterance"),
        (turn("assistant", "uv run harness session-start C2"), "gate session command"),
    ],
)
def test_a_leaky_transcript_is_caught(work: Work, tmp_path: Path, leak: str, kind: str):
    leak = leak.replace("{sealed}", str(work.sealed))
    result = audit(write(tmp_path, [*CLEAN, leak]), work)
    assert not result.clean
    assert result.hits[kind] == [len(CLEAN) + 1]
    # The report names the line, never what matched.
    printed = result.printable()
    assert str(SEED) not in printed and SALT not in printed and RESERVED.lower() not in printed.lower()


def test_a_short_sealed_utterance_inside_longer_text_is_not_a_hit(work: Work, tmp_path: Path):
    assert audit(write(tmp_path, [turn("assistant", "Please reset the view and then sort it")]), work).clean


def test_normalize_matches_the_generator():
    assert normalize("Sort  “Region”, by AMOUNT — desc!") == "sort region by amount desc"
    assert seed_hash(7, "ab") == __import__("hashlib").sha256(b"ab:7").hexdigest()
