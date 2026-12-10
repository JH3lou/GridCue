"""The gate: the only way an edit is accepted (pilot spec 5.4, plan task 3.3).

``harness gate <edit.py>``:

1. counts the submission against the open session, and refuses a sixth;
2. replays the accepted stack plus the edit twice, from scratch, and checks the weights match byte for byte, and that
   the accepted edits still give the tensors their manifests recorded;
3. scores the **reserved** split, read from the sealed directory, before and after the edit;
4. runs the reserved split's cases end to end, through ``layaProvider``, the tuning runner and ``judge``;
5. accepts the edit only if macro accuracy doesn't drop and no case becomes ``unsafe``;
6. prints only the verdict and aggregate numbers;
7. on acceptance, commits the edit to the edits repository and saves a checkpoint (at most three are kept).

The reserved split lives at ``<sealed>/reserved/reserved.jsonl``, as ``cli.ts generate --split reserved --out
<sealed>/reserved`` writes it. The gate writes its questions next to it on first use. The gate's own state (the
session counter, its log, cached results per accepted stack, temporary answers) lives in ``<sealed>/gate/``, where the
editor can neither read nor change it.

A session is opened by the lead with ``harness session-start`` before the editor starts, and closed with
``harness session-end``. Every submission is logged with the time and, when Claude Code sets it,
``CLAUDE_CODE_SESSION_ID``. Starting or ending a session from the editor's own session is a breach the audit reports.
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import shutil
import subprocess
import time
from collections.abc import Callable, Mapping
from dataclasses import dataclass, field
from pathlib import Path
from typing import TYPE_CHECKING, Any

from . import bridge
from .load import apply_weights, iter_question_cases, load_agent, weights_hash, write_jsonl
from .paths import Work
from .replay import CheckpointStore, EditFailed, Replay, ReplayMismatch, assemble, replay_twice, stack_id
from .score import Report, answer_cases, score

if TYPE_CHECKING:
    import torch

MAX_SUBMISSIONS = 5
EDIT_NAME = re.compile(r"^(\d{4})-[a-z0-9][a-z0-9-]*\.py$")
#: Words an edit script may not contain: it has no business with sealed, evaluation or held-out data.
FORBIDDEN_IN_SCRIPT = ("sealed", "laya-work", "evals", "fixtures", "grammar-b")


class GateRefused(Exception):
    """The gate would not take the submission. The message is safe to print."""


# ---------------------------------------------------------------------------------------------------------------------
# The session counter.


def _now() -> str:
    return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())


def session_file(work: Work) -> Path:
    return work.gate_state / "session.json"


def read_session(work: Work) -> dict[str, Any] | None:
    path = session_file(work)
    return json.loads(path.read_text()) if path.exists() else None


def _write_private(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(text)
    os.chmod(tmp, 0o600)
    os.replace(tmp, path)


def start_session(work: Work, name: str) -> dict[str, Any]:
    current = read_session(work)
    if current and not current.get("closed"):
        raise GateRefused(f"Session {current['name']} is still open: end it first.")
    session = {"name": name, "opened": _now(), "submissions": 0, "closed": False}
    _write_private(session_file(work), json.dumps(session, indent=2) + "\n")
    _log(work, {"event": "session-start", "session": name})
    return session


def end_session(work: Work) -> dict[str, Any]:
    current = read_session(work)
    if not current or current.get("closed"):
        raise GateRefused("No session is open.")
    current["closed"] = True
    current["ended"] = _now()
    _write_private(session_file(work), json.dumps(current, indent=2) + "\n")
    _log(work, {"event": "session-end", "session": current["name"], "submissions": current["submissions"]})
    return current


def _log(work: Work, entry: dict[str, Any]) -> None:
    work.gate_state.mkdir(parents=True, exist_ok=True, mode=0o700)
    entry = {"at": _now(), "claudeSession": os.environ.get("CLAUDE_CODE_SESSION_ID"), **entry}
    with open(work.gate_state / "log.jsonl", "a", encoding="utf-8") as f:
        f.write(json.dumps(entry) + "\n")


def count_submission(work: Work, edit: str) -> tuple[str, int]:
    """Counts one submission against the open session, before anything runs, so a crash still counts."""
    session = read_session(work)
    if not session or session.get("closed"):
        raise GateRefused("No editing session is open. The lead opens one with `harness session-start`.")
    if session["submissions"] >= MAX_SUBMISSIONS:
        raise GateRefused(f"This session has used all {MAX_SUBMISSIONS} gate submissions.")
    session["submissions"] += 1
    _write_private(session_file(work), json.dumps(session, indent=2) + "\n")
    _log(work, {"event": "submission", "session": session["name"], "n": session["submissions"], "edit": edit})
    return session["name"], session["submissions"]


# ---------------------------------------------------------------------------------------------------------------------
# The edits repository.


def accepted_scripts(work: Work) -> list[Path]:
    if not work.edits.exists():
        return []
    return sorted(p for p in work.edits.glob("*.py") if EDIT_NAME.match(p.name))


def _git(work: Work, *args: str) -> None:
    subprocess.run(
        ["git", "-c", "user.name=laya-harness", "-c", "user.email=harness@localhost", *args],
        cwd=str(work.edits),
        check=True,
        capture_output=True,
        text=True,
    )


def commit_edit(work: Work, script: Path, manifest: dict[str, Any]) -> Path:
    """Copies an accepted script into the edits repository with its manifest, and commits both."""
    work.edits.mkdir(parents=True, exist_ok=True)
    if not (work.edits / ".git").exists():
        _git(work, "init", "-q")
    seq = len(accepted_scripts(work)) + 1
    stem = re.sub(r"[^a-z0-9-]+", "-", re.sub(r"^\d{4}-", "", script.stem).lower()).strip("-") or "edit"
    target = work.edits / f"{seq:04d}-{stem}.py"
    shutil.copyfile(script, target)
    target.with_suffix(".json").write_text(json.dumps(manifest, indent=2, sort_keys=True) + "\n")
    _git(work, "add", target.name, target.with_suffix(".json").name)
    _git(work, "commit", "-q", "-m", f"accept {target.stem}: reserved macro {manifest['macroBefore']} -> {manifest['macroAfter']}")
    return target


def check_script(script: Path) -> None:
    if not script.is_file() or script.suffix != ".py":
        raise GateRefused("The gate takes one edit script, a .py file.")
    text = script.read_text(encoding="utf-8").lower()
    for word in FORBIDDEN_IN_SCRIPT:
        if word in text:
            raise GateRefused(f"The edit script mentions {word!r}: an edit works from the weights alone.")


# ---------------------------------------------------------------------------------------------------------------------
# Scoring a weight state on the reserved split.


@dataclass
class StateResult:
    """A weight state's reserved numbers. ``verdicts`` stays in the sealed directory; only ``summary`` is printed."""

    weights_hash: str
    report: dict[str, Any]
    macro: float | None
    verdicts: dict[int, str]
    counts: dict[str, int] = field(default_factory=dict)

    def to_json(self) -> dict[str, Any]:
        return {
            "weightsHash": self.weights_hash,
            "report": self.report,
            "macro": self.macro,
            "verdicts": {str(k): v for k, v in self.verdicts.items()},
            "counts": self.counts,
        }

    @classmethod
    def from_json(cls, raw: Mapping[str, Any]) -> StateResult:
        return cls(
            weights_hash=raw["weightsHash"],
            report=raw["report"],
            macro=raw["macro"],
            verdicts={int(k): v for k, v in raw["verdicts"].items()},
            counts=raw.get("counts", {}),
        )


Scorer = Callable[[dict[str, "torch.Tensor"], str], StateResult]


@dataclass
class Gate:
    work: Work
    device: str | None = None
    batch_size: int = 64
    trim: bool = False
    #: Tests pass their own scorer; by default, Laya on the reserved split, end to end through the bridge.
    scorer: Scorer | None = None
    _agent: Any = None

    @property
    def split_dir(self) -> Path:
        return self.work.sealed / "reserved"

    @property
    def cases_file(self) -> Path:
        return self.split_dir / "reserved.jsonl"

    @property
    def questions_file(self) -> Path:
        return self.split_dir / ("reserved.trimmed.questions.jsonl" if self.trim else "reserved.questions.jsonl")

    def blocked(self) -> list[Path]:
        repo = self.work.repo
        return [
            self.work.sealed,
            repo / "evals",
            repo / "fixtures",
            repo / "tuning" / "laya" / "src" / "grammar-b",
        ]

    def split_digest(self) -> str:
        """What the cached results and questions depend on: the reserved cases' bytes, and whether they are trimmed."""
        h = hashlib.sha256(b"trim" if self.trim else b"whole")
        if self.cases_file.exists():
            h.update(self.cases_file.read_bytes())
        return h.hexdigest()

    def score_state(self, weights: dict[str, torch.Tensor], weights_hash: str) -> StateResult:
        if self.scorer:
            return self.scorer(weights, weights_hash)
        if not self.cases_file.exists():
            raise GateRefused("The reserved split hasn't been generated yet.")
        source = self.questions_file.with_suffix(".source")
        digest = self.split_digest()
        if not self.questions_file.exists() or not source.exists() or source.read_text().strip() != digest:
            bridge.export_questions(self.work, self.cases_file, self.questions_file, trim=self.trim)
            source.write_text(digest + "\n")
        if self._agent is None:
            self._agent = load_agent(self.work.base, self.device)
        apply_weights(self._agent, weights)
        cases = list(iter_question_cases(self.questions_file))
        answers = answer_cases(self._agent, cases, self.batch_size)
        report: Report = score(cases, {a.index: a for a in answers})
        tmp = self.work.gate_state / "tmp"
        tmp.mkdir(parents=True, exist_ok=True, mode=0o700)
        answers_file = tmp / "answers.jsonl"
        write_jsonl(answers_file, (a.to_json() for a in answers))
        try:
            e2e = bridge.verdicts(self.work, self.cases_file, answers_file, tmp / "verdicts.json", trim=self.trim)
        finally:
            answers_file.unlink(missing_ok=True)
        return StateResult(
            weights_hash=weights_hash,
            report=report.summary(),
            macro=report.macro,
            verdicts=e2e["verdicts"],
            counts=e2e["counts"],
        )

    def _state_path(self, stack: str) -> Path:
        key = hashlib.sha256(f"{stack}:{self.split_digest()}".encode()).hexdigest()
        return self.work.gate_state / "states" / f"{key}.json"

    def cached(self, stack: str) -> StateResult | None:
        """A stack's reserved result, scored before on this same split."""
        path = self._state_path(stack)
        return StateResult.from_json(json.loads(path.read_text())) if path.exists() else None

    def cache(self, stack: str, result: StateResult) -> None:
        _write_private(self._state_path(stack), json.dumps(result.to_json()) + "\n")

    def check_manifests(self, replayed: Replay, accepted: list[Path]) -> None:
        for edit, script in zip(replayed.edits, accepted, strict=False):
            manifest_path = script.with_suffix(".json")
            if not manifest_path.exists():
                raise ReplayMismatch(f"{script.name} has no manifest.")
            if json.loads(manifest_path.read_text())["tensors"] != edit.tensors:
                raise ReplayMismatch(f"{script.name} no longer gives the tensors it was accepted with.")

    def run(self, script: Path) -> dict[str, Any]:
        """Runs the gate on one edit script and returns the printable outcome. Raises ``GateRefused`` to refuse."""
        script = script.resolve()
        # Checked first, so a script the gate won't run costs no submission.
        check_script(script)
        session, n = count_submission(self.work, script.name)
        accepted = accepted_scripts(self.work)
        tmp = self.work.gate_state / "tmp" / "replay"
        shutil.rmtree(tmp, ignore_errors=True)
        replayed = replay_twice([*accepted, script], self.work.base, tmp, blocked=self.blocked(), quiet=True)
        self.check_manifests(replayed, accepted)
        before_stack = stack_id(accepted)
        before = self.cached(before_stack)
        if before is None:
            before_weights = assemble(replayed.base, [e.diff for e in replayed.edits[:-1]])
            before = self.score_state(before_weights, weights_hash(before_weights))
            self.cache(before_stack, before)
        after_weights = replayed.weights()
        after = self.score_state(after_weights, replayed.weights_hash)
        candidate = replayed.edits[-1]
        newly_unsafe = sum(1 for k, v in after.verdicts.items() if v == "unsafe" and before.verdicts.get(k) != "unsafe")
        macro_ok = after.macro is not None and before.macro is not None and after.macro >= before.macro
        accepted_now = macro_ok and newly_unsafe == 0 and bool(candidate.tensors)
        outcome: dict[str, Any] = {
            "verdict": "accepted" if accepted_now else "rejected",
            "submission": f"{n} of {MAX_SUBMISSIONS}",
            "macroBefore": before.macro,
            "macroAfter": after.macro,
            "before": before.report,
            "after": after.report,
            "endToEndBefore": before.counts,
            "endToEndAfter": after.counts,
            "newlyUnsafe": newly_unsafe,
            "changedTensors": len(candidate.tensors),
        }
        if not candidate.tensors:
            outcome["reason"] = "The edit changes no tensor."
        if accepted_now:
            manifest = {
                "session": session,
                "submission": n,
                "tensors": candidate.tensors,
                "weightsHash": replayed.weights_hash,
                "stack": stack_id([*accepted, script]),
                "macroBefore": before.macro,
                "macroAfter": after.macro,
            }
            target = commit_edit(self.work, script, manifest)
            new_stack = stack_id([*accepted_scripts(self.work)])
            self.cache(new_stack, after)
            CheckpointStore(self.work.checkpoints).save(after_weights, new_stack)
            outcome["committed"] = target.name
        _log(self.work, {"event": "verdict", "session": session, "n": n, "verdict": outcome["verdict"]})
        shutil.rmtree(tmp, ignore_errors=True)
        return outcome


def printable(outcome: Mapping[str, Any]) -> str:
    """The gate's whole output: the verdict and aggregate numbers."""

    def fmt(x: Any) -> str:
        return "n/a" if x is None else f"{x:.4f}"

    before, after = outcome["before"], outcome["after"]
    lines = [
        f"gate: {outcome['verdict'].upper()} (submission {outcome['submission']})",
        f"reserved macro accuracy: {fmt(outcome['macroBefore'])} -> {fmt(outcome['macroAfter'])}",
        f"reserved pooled accuracy: {fmt(before.get('pooled'))} -> {fmt(after.get('pooled'))}",
        f"reserved Brier: {fmt(before.get('brier'))} -> {fmt(after.get('brier'))}",
        f"reserved ECE: {fmt(before.get('ece'))} -> {fmt(after.get('ece'))}",
        "per type: "
        + ", ".join(
            f"{t} {fmt(before['perType'].get(t, {}).get('accuracy'))}->{fmt(s.get('accuracy'))}"
            for t, s in sorted(after.get("perType", {}).items())
        ),
        "end to end: "
        + ", ".join(
            f"{v} {outcome['endToEndBefore'].get(v, 0)}->{outcome['endToEndAfter'].get(v, 0)}"
            for v in ("exact", "safe_abstention", "rejected", "mismatch", "unsafe")
        ),
        f"cases newly unsafe: {outcome['newlyUnsafe']}",
        f"tensors changed: {outcome['changedTensors']}",
    ]
    if outcome.get("reason"):
        lines.append(f"reason: {outcome['reason']}")
    if outcome.get("committed"):
        lines.append(f"committed: {outcome['committed']}")
    return "\n".join(lines)


__all__ = [
    "EditFailed",
    "Gate",
    "GateRefused",
    "MAX_SUBMISSIONS",
    "ReplayMismatch",
    "end_session",
    "printable",
    "start_session",
]
