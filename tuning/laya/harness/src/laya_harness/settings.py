"""The editor's Claude Code settings (plan task 3.3).

``tuning/laya/editor-settings.json`` is the template: valid JSON whose rules name the work directory and the
repository as ``/{{WORK}}`` and ``/{{REPO}}``. ``render_settings`` fills both in, giving absolute ``//path`` rules as
Claude Code reads them, and the lead writes the result to ``~/laya-work/editor/.claude/settings.json`` with
``harness editor-settings``.

What each kind of rule covers, from Claude Code's permission docs:

- ``Read(path)`` denies Read, and Claude Code applies it to Grep and Glob too. A ``Grep(path)`` or ``Glob(path)`` rule is
  accepted but matches nothing, so the template doesn't carry any;
- ``Edit(path)`` denies Edit and Write;
- ``Bash(*text*)`` denies any shell command whose text contains ``text``. It covers the commands Claude usually writes,
  not a program that opens the file itself: the edit runner's own guards and the transcript audit cover that.
"""

from __future__ import annotations

import json
from pathlib import Path

from .paths import Work

TEMPLATE = Path(__file__).resolve().parents[3] / "editor-settings.json"


def render_settings(work: Work, template: Path = TEMPLATE) -> str:
    text = template.read_text(encoding="utf-8")
    # The template's `/{{WORK}}` and an absolute path's own leading slash make the `//path` Claude Code reads as absolute.
    rendered = text.replace("{{WORK}}", str(work.root)).replace("{{REPO}}", str(work.repo))
    json.loads(rendered)
    return rendered
