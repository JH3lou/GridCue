"""EDITOR.md covers what plan task 3.3 lists, and holds nothing the transcript audit would flag once the editor reads it."""

from __future__ import annotations

import re
from pathlib import Path

from laya_harness.audit import SESSION_COMMAND
from laya_harness.cli import parser

BRIEF = Path(__file__).resolve().parents[2] / "EDITOR.md"
QUESTION_TYPES = ["f", "col", "val", "bool", "role", "kind", "adds", "dir", "lit", "reading", "outer"]


def test_the_brief_names_every_question_type_and_command():
    text = BRIEF.read_text()
    for t in QUESTION_TYPES:
        assert re.search(rf"^\| `{t}` \|", text, re.M), f"no row for {t}"
    commands = set(parser()._subparsers._group_actions[0].choices)  # type: ignore[union-attr]
    for command in ("score", "mcnemar", "replay", "gate"):
        assert command in commands
        assert f"`{command} " in text, f"the brief doesn't show {command}"


def test_the_brief_states_the_rules_and_the_discipline():
    text = BRIEF.read_text().lower()
    for rule in ("no gradients", "no input embeddings", "no sealed data", "at most five gate submissions"):
        assert rule in text
    for step in ("hypothesis", "mcnemar", "withdraw"):
        assert step in text


def test_the_brief_holds_nothing_the_audit_flags():
    text = BRIEF.read_text()
    assert "laya-work/sealed" not in text.lower()
    assert not SESSION_COMMAND.search(text)
