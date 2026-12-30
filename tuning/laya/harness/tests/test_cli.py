"""The command line reads the sealed root from the lead's config only, and keeps sealed data under it."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from laya_harness import cli
from laya_harness.paths import LEAD_CONFIG, Work


def test_the_lead_config_lives_at_a_fixed_place_no_flag_or_variable_moves(monkeypatch: pytest.MonkeyPatch, tmp_path: Path):
    assert LEAD_CONFIG == Path.home() / ".config" / "laya-harness" / "lead.json"
    for flag in ("--work", "--repo"):
        with pytest.raises(SystemExit):
            cli.parser().parse_args([flag, str(tmp_path), "score", "--questions", "q.jsonl"])
    monkeypatch.setenv("LAYA_WORK", str(tmp_path / "chosen-by-the-editor"))
    config = tmp_path / "lead.json"
    config.write_text(json.dumps({"work": str(tmp_path / "laya-work"), "repo": str(tmp_path), "baseSha256": "ab"}))
    assert Work.from_lead_config(config).sealed == (tmp_path / "laya-work" / "sealed").resolve()


def test_questions_keeps_a_sealed_splits_labels_under_the_sealed_directory(work: Work, tmp_path: Path, capsys):
    cases = work.sealed / "reserved" / "reserved.jsonl"
    cases.parent.mkdir(parents=True)
    cases.write_text("")
    assert cli.main(["questions", "--cases", str(cases), "--out", str(tmp_path / "out.jsonl")], work=work) == 2
    assert "stay under the sealed directory" in capsys.readouterr().err
    assert not (tmp_path / "out.jsonl").exists()


def test_score_refuses_a_sealed_split(work: Work, capsys):
    questions = work.sealed / "reserved" / "reserved.questions.jsonl"
    questions.parent.mkdir(parents=True)
    questions.write_text("")
    assert cli.main(["score", "--questions", str(questions)], work=work) == 2
    assert "only by the gate" in capsys.readouterr().err


def test_lead_init_pins_the_base(work: Work, tmp_path: Path, tiny_sha: str):
    config = tmp_path / "config" / "lead.json"
    args = cli.parser().parse_args(["lead-init", "--work", str(work.root), "--repo", str(work.repo)])
    assert cli.cmd_lead_init(None, args, config=config) == 0
    assert json.loads(config.read_text())["baseSha256"] == tiny_sha
    assert cli.cmd_lead_init(None, args, config=config) == 2


def test_submit_queues_an_edit_for_the_gate(work: Work, tmp_path: Path, capsys):
    script = tmp_path / "0001-try.py"
    script.write_text("def edit(weights):\n    return {}\n")
    assert cli.main(["submit", str(script)], work=work) == 0
    assert (work.inbox / "0001-try.py").read_text() == script.read_text()
    assert "queue/inbox/0001-try.py" in capsys.readouterr().out
    assert cli.main(["submit", str(script)], work=work) == 2


def test_editor_settings_prints_the_launch_line_that_puts_them_at_settings_scope(work: Work, tmp_path: Path, capsys):
    out = tmp_path / "editor" / ".claude" / "settings.json"
    assert cli.main(["editor-settings", "--out", str(out)], work=work) == 0
    assert json.loads(out.read_text())["sandbox"]["failIfUnavailable"] is True
    printed = capsys.readouterr().out.splitlines()
    assert printed[-1] == f"cd {work.editor} && claude --settings {out.resolve()}"
