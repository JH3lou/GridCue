"""The editor's Claude Code settings (plan task 3.3).

``tuning/laya/editor-settings.json`` is the template: valid JSON naming the work directory and the repository as
``{{WORK}}`` and ``{{REPO}}``. ``render_settings`` fills both in with absolute paths. The lead writes the result to
``~/laya-work/editor/.claude/settings.json`` with ``harness editor-settings``.

Two layers, from Claude Code's docs (permissions, sandboxing, settings):

- **The sandbox is the wall.** ``sandbox.enabled`` puts every Bash command, and every process it starts, in an OS
  sandbox. ``sandbox.filesystem.denyRead`` covers:
  - the sealed directory and the gate's scratch;
  - the repository's evals and fixtures, the held-out grammar, the held-out family and its test;
  - the repository's ``.git``, whose history holds all of those, so ``git log -p`` or a search over it prints none of
    them.

  Writes reach only the editor's own folder, the queue's inbox and the temp folder, and ``denyWrite`` names the rest
  outright. ``allowUnsandboxedCommands: false`` removes the retry outside the sandbox, and
  ``permissions.disableBypassPermissionsMode`` removes bypassPermissions. ``failIfUnavailable`` makes Claude Code
  refuse to run commands when the sandbox can't start, rather than run them unsandboxed. The sandbox paths are plain
  absolute paths.
- **Where the settings sit.** The docs make ``allowUnsandboxedCommands: false`` authoritative in user, managed or
  ``--settings`` scope, so a project file alone isn't enough. ``launch_line`` gives the command that starts the
  editor's session with the same file passed by ``--settings``.
- **Permission rules are the second layer,** for Claude's own tools, which the sandbox doesn't cover:
  - ``Read(//path)`` denies Read, and Claude Code applies it to Grep and Glob. A ``Grep(path)`` or ``Glob(path)`` rule
    is accepted but matches nothing, so the template has none.
  - ``Edit(//path)`` denies Edit and Write.
  - ``Bash(*text*)`` denies commands that name sealed or held-out files, the lead's commands, and git.
"""

from __future__ import annotations

import json
import shlex
from pathlib import Path

from .paths import Work

TEMPLATE = Path(__file__).resolve().parents[3] / "editor-settings.json"


def render_settings(work: Work, template: Path = TEMPLATE) -> str:
    text = template.read_text(encoding="utf-8")
    # In a permission rule, the template's `/{{WORK}}` and the absolute path's own slash make the `//path` Claude Code
    # reads as absolute; in a sandbox path, `{{WORK}}` alone is the plain absolute path the sandbox takes.
    rendered = text.replace("{{WORK}}", str(work.root)).replace("{{REPO}}", str(work.repo))
    json.loads(rendered)
    return rendered


def launch_line(work: Work, settings: Path) -> str:
    """The command that starts the editor's Claude Code session from its folder, with the settings at ``--settings``
    scope."""
    return f"cd {shlex.quote(str(work.editor))} && claude --settings {shlex.quote(str(settings))}"
