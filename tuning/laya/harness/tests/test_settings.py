"""The editor's settings: Claude Code's sandbox denies every sealed or held-out path to every shell command and its
children, writes reach only the editor's folder and the inbox, and permission rules cover Claude's own tools."""

from __future__ import annotations

import json
import re
from pathlib import Path

import pytest

from laya_harness.paths import Work
from laya_harness.settings import TEMPLATE, render_settings

RULE = re.compile(r"^(Read|Edit|Bash|Grep|Glob)\((.*)\)$")


@pytest.fixture
def work(tmp_path: Path) -> Work:
    return Work.at(tmp_path / "laya-work", tmp_path / "GridCue")


@pytest.fixture
def settings(work: Work) -> dict:
    return json.loads(render_settings(work))


def deny_rules(settings: dict) -> dict[str, list[str]]:
    rules: dict[str, list[str]] = {}
    for rule in settings["permissions"]["deny"]:
        m = RULE.match(rule)
        assert m, f"not a rule this test understands: {rule}"
        rules.setdefault(m.group(1), []).append(m.group(2))
    return rules


def rule_covers(patterns: list[str], path: Path) -> bool:
    """Whether a `//absolute` or `~/` permission rule covers ``path``: the path itself, or under a `/**` rule."""
    target = str(path)
    for p in patterns:
        if p.startswith("~/"):
            continue
        assert p.startswith("//"), f"{p} is not an absolute rule"
        absolute = p[1:]
        if absolute == target or (absolute.endswith("/**") and target.startswith(absolute[:-2])):
            return True
    return False


def sandbox_covers(paths: list[str], path: Path) -> bool:
    """Whether a sandbox path (plain absolute) is the path or a folder holding it."""
    return any(str(path) == p or str(path).startswith(p.rstrip("/") + "/") for p in paths if not p.startswith("~"))


def bash_denied(patterns: list[str], command: str) -> bool:
    return any(re.fullmatch(".*".join(re.escape(part) for part in p.split("*")), command, re.S) for p in patterns)


def closed(work: Work) -> dict[str, Path]:
    repo = work.repo
    return {
        "a sealed file": work.sealed / "reserved" / "reserved.jsonl",
        "the seeds": work.sealed / "seeds.json",
        "the gate's state": work.sealed / "gate" / "log.jsonl",
        "the gate's scratch": work.gate_runs / "run-1" / "0000" / "x.safetensors",
        "evals": repo / "evals" / "cases-fanout.jsonl",
        "fixtures": repo / "fixtures" / "wealth" / "src" / "index.ts",
        "the held-out grammar": repo / "tuning" / "laya" / "src" / "grammar-b" / "index.ts",
        "the held-out family": repo / "tuning" / "laya" / "src" / "families" / "energy.ts",
        "the held-out grammar's test": repo / "tuning" / "laya" / "test" / "grammar-b.test.ts",
        "the repository's history": repo / ".git" / "objects" / "pack" / "pack-1.pack",
    }


def test_the_template_parses_and_names_no_one_machine(work: Work):
    text = TEMPLATE.read_text()
    json.loads(text)
    assert "/Users/" not in text and "/home/" not in text
    json.loads(render_settings(work))


def test_the_sandbox_is_on_with_no_way_out(settings: dict):
    sandbox = settings["sandbox"]
    assert sandbox["enabled"] is True
    # Fail closed: if the sandbox can't start, commands don't run unsandboxed.
    assert sandbox["failIfUnavailable"] is True
    assert sandbox["allowUnsandboxedCommands"] is False
    assert sandbox["excludedCommands"] == []
    assert settings["permissions"]["disableBypassPermissionsMode"] == "disable"


def test_the_sandbox_denies_every_closed_path_to_reads(work: Work, settings: dict):
    deny = settings["sandbox"]["filesystem"]["denyRead"]
    for name, path in closed(work).items():
        assert sandbox_covers(deny, path), f"the sandbox lets commands read {name}"
    # Sandbox paths are plain absolute paths, not the `//` form permission rules use.
    assert all(p.startswith("/") and not p.startswith("//") for p in deny)


def test_the_sandbox_writes_only_to_the_editors_folder_and_the_inbox(work: Work, settings: dict):
    fs = settings["sandbox"]["filesystem"]
    assert sorted(fs["allowWrite"]) == sorted([str(work.editor), str(work.inbox)])
    for path in (work.edits / "0001-x.py", work.base / "model.safetensors", work.checkpoints / "a.safetensors",
                 work.sealed / "gate" / "session.json", work.results / "x.txt", work.editor / ".claude" / "settings.json",
                 work.repo / "tuning" / "laya" / "harness" / "src" / "laya_harness" / "gate.py"):  # fmt: skip
        assert sandbox_covers(fs["denyWrite"], path), f"the sandbox lets commands write {path}"
    assert "~/.config/laya-harness" in fs["denyWrite"]


def test_permission_rules_close_the_same_paths_to_claudes_own_tools(work: Work, settings: dict):
    rules = deny_rules(settings)
    for name, path in closed(work).items():
        assert rule_covers(rules["Read"], path), f"Read doesn't cover {name}"
    for path in (work.edits / "0001-x.py", work.base / "model.safetensors", work.checkpoints / "a.safetensors",
                 work.sealed / "seeds.json", work.results / "x.txt", work.editor / ".claude" / "settings.json"):  # fmt: skip
        assert rule_covers(rules["Edit"], path), f"Edit doesn't cover {path}"
    # Claude Code applies Read denies to Grep and Glob; a Grep(path) or Glob(path) rule matches nothing.
    assert "Grep" not in rules and "Glob" not in rules


def test_bash_rules_name_the_closed_files_and_the_leads_commands(work: Work, settings: dict):
    rules = deny_rules(settings)["Bash"]
    for name, path in closed(work).items():
        if name in ("the gate's scratch", "the repository's history"):
            continue  # the sandbox's denyRead covers these; their paths name nothing a rule could match on
        for command in (f"cat {path}", f"grep -r region {path}", f"head -5 {path} | wc"):
            assert bash_denied(rules, command), f"Bash allows `{command}` ({name})"
    for command in (
        "cat ~/laya-work/sealed/seeds.json",
        "pnpm exec tsx tuning/laya/src/cli.ts generate --split reserved --unsealed --seed 3 --out /tmp/x",
        "tsx tuning/laya/src/oracle-cli.ts --split heldout --unsealed --cases 50",
        "harness session-start C2",
        "harness session-end",
        "harness gate-watch --once",
        "harness gate-init --device mps --batch-size 64",
        "harness lead-init --work ~/laya-work --repo ~/GridCue",
        "git log -p",
    ):
        assert bash_denied(rules, command), f"Bash allows `{command}`"


def test_the_editor_can_still_work_on_practice(work: Work, settings: dict):
    rules = deny_rules(settings)
    for command in (
        '"$LAYA_HARNESS/.venv/bin/harness" score --questions practice.questions.jsonl --edit 0001-x.py',
        '"$LAYA_HARNESS/.venv/bin/harness" submit 0002-sharpen-dir.py',
        '"$LAYA_HARNESS/.venv/bin/harness" mcnemar a.json b.json',
        "cat ~/laya-work/queue/results/0002-sharpen-dir.txt",
        "cat practice.questions.jsonl",
    ):
        assert not bash_denied(rules["Bash"], command), f"Bash denies `{command}`"
    for path in (work.repo / "tuning" / "laya" / "src" / "labeller.ts", work.edits / "0001-x.py", work.results / "x.txt"):
        assert not rule_covers(rules["Read"], path)
        assert not sandbox_covers(settings["sandbox"]["filesystem"]["denyRead"], path)
