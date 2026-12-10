"""EDITOR.md covers what plan task 3.3 lists, and holds nothing the transcript audit would flag once the editor reads it."""

from __future__ import annotations

import json
import re
from pathlib import Path

from laya_harness.audit import audit
from laya_harness.cli import parser
from laya_harness.paths import Work

BRIEF = Path(__file__).resolve().parents[2] / "EDITOR.md"
QUESTION_TYPES = ["f", "col", "val", "bool", "role", "kind", "adds", "dir", "lit", "reading", "outer"]


def test_the_brief_names_every_question_type_and_editor_command():
    text = BRIEF.read_text()
    for t in QUESTION_TYPES:
        assert re.search(rf"^\| `{t}` \|", text, re.M), f"no row for {t}"
    commands = set(parser()._subparsers._group_actions[0].choices)  # type: ignore[union-attr]
    for command in ("score", "mcnemar", "replay", "submit"):
        assert command in commands
        assert f"`{command} " in text, f"the brief doesn't show {command}"


def test_the_brief_states_the_rules_and_the_discipline():
    text = BRIEF.read_text().lower()
    for rule in ("no gradients", "no input embeddings", "no sealed data", "at most five gate submissions", "bypasspermissions"):
        assert rule in text
    for step in ("hypothesis", "mcnemar", "withdraw"):
        assert step in text
    # It says which rules are walls and which are guardrails, and claims no wall it doesn't have.
    assert "guardrails, not a wall" in text
    assert "can't read data files" not in text


def test_the_brief_holds_nothing_the_audit_flags(tmp_path: Path):
    work = Work.at(tmp_path / "laya-work", tmp_path / "repo")
    transcript = tmp_path / "read-the-brief.jsonl"
    message = {"type": "user", "message": {"content": [{"type": "tool_result", "content": BRIEF.read_text()}]}}
    transcript.write_text(json.dumps(message) + "\n")
    result = audit(transcript, work)
    assert result.clean, result.printable()
