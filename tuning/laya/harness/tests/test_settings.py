"""The editor's settings deny every sealed or held-out path to Read (and so Grep and Glob), Edit and Bash."""

from __future__ import annotations

import json
import re
from pathlib import Path

import pytest

from laya_harness.paths import Work
from laya_harness.settings import TEMPLATE, render_settings

RULE = re.compile(r"^(Read|Edit|Bash|Grep|Glob)\((.*)\)$")


def deny_rules(text: str) -> dict[str, list[str]]:
    rules: dict[str, list[str]] = {}
    for rule in json.loads(text)["permissions"]["deny"]:
        m = RULE.match(rule)
        assert m, f"not a rule this test understands: {rule}"
        rules.setdefault(m.group(1), []).append(m.group(2))
    return rules


def path_covered(patterns: list[str], path: Path) -> bool:
    """Whether a `//absolute` rule covers ``path``: the path itself, or under a `/**` rule's directory."""
    target = str(path)
    for p in patterns:
        assert p.startswith("//"), f"{p} is not an absolute rule"
        absolute = p[1:]
        if absolute == target or (absolute.endswith("/**") and target.startswith(absolute[:-2])):
            return True
    return False


def bash_denied(patterns: list[str], command: str) -> bool:
    return any(re.fullmatch(".*".join(re.escape(part) for part in p.split("*")), command, re.S) for p in patterns)


@pytest.fixture
def work(tmp_path: Path) -> Work:
    return Work.from_env(tmp_path / "laya-work", tmp_path / "GridCue")


def protected(work: Work) -> dict[str, Path]:
    repo = work.repo
    return {
        "sealed directory": work.sealed,
        "a sealed file": work.sealed / "reserved" / "reserved.jsonl",
        "seeds": work.sealed / "seeds.json",
        "evals": repo / "evals" / "cases-fanout.jsonl",
        "fixtures": repo / "fixtures" / "wealth" / "src" / "index.ts",
        "grammar B": repo / "tuning" / "laya" / "src" / "grammar-b" / "index.ts",
        "the held-out family": repo / "tuning" / "laya" / "src" / "families" / "energy.ts",
        "grammar B's test": repo / "tuning" / "laya" / "test" / "grammar-b.test.ts",
    }


def test_the_template_parses_and_names_no_one_machine(work: Work):
    text = TEMPLATE.read_text()
    json.loads(text)
    assert "/Users/" not in text and "/home/" not in text
    json.loads(render_settings(work))


def test_every_protected_path_is_denied_to_read_and_edit(work: Work):
    rules = deny_rules(render_settings(work))
    for name, path in protected(work).items():
        assert path_covered(rules["Read"], path), f"Read doesn't cover {name}"
        assert path_covered(rules["Edit"], path), f"Edit doesn't cover {name}"


def test_grep_and_glob_are_covered_by_read_rules_not_inert_path_rules(work: Work):
    # Claude Code applies Read(path) denies to Grep and Glob; a Grep(path) or Glob(path) rule matches nothing.
    rules = deny_rules(render_settings(work))
    assert "Grep" not in rules and "Glob" not in rules


def test_every_protected_path_is_denied_to_bash(work: Work):
    rules = deny_rules(render_settings(work))["Bash"]
    for name, path in protected(work).items():
        for command in (f"cat {path}", f"grep -r region {path}", f"python3 -c 'open(\"{path}\")'", f"head -5 {path} | wc"):
            assert bash_denied(rules, command), f"Bash allows `{command}` ({name})"
    for command in (
        "cat ~/laya-work/sealed/seeds.json",
        "pnpm exec tsx tuning/laya/src/cli.ts generate --split reserved --unsealed --seed 3 --out /tmp/x",
        "tsx tuning/laya/src/oracle-cli.ts --split heldout --unsealed --cases 50",
        "cd tuning/laya && npx tsx src/cli.ts generate --split heldout --unsealed --seed 1 --out out/h",
        "uv run harness session-start C2",
        "uv run harness session-end",
    ):
        assert bash_denied(rules, command), f"Bash allows `{command}`"


def test_the_editor_can_still_work_on_practice(work: Work):
    rules = deny_rules(render_settings(work))
    for command in (
        "uv run harness score --questions ~/practice/practice.questions.jsonl --edit edits/0001-x.py",
        "uv run harness gate ~/laya-work/editor/0002-sharpen-dir.py",
        "uv run harness mcnemar a.json b.json",
        "pnpm exec tsx tuning/laya/src/cli.ts generate --split practice --seed 11 --out ~/practice",
        "cat tuning/laya/src/families/crm.ts",
    ):
        assert not bash_denied(rules["Bash"], command), f"Bash denies `{command}`"
    repo = work.repo
    for path in (repo / "tuning" / "laya" / "src" / "labeller.ts", repo / "packages" / "gridcue" / "src" / "server" / "jev.ts"):
        assert not path_covered(rules["Read"], path)
