"""Calls the TypeScript bridge (``tuning/laya/src/bridge-cli.ts``) for the gate's end-to-end check.

The harness answers questions in Python; GridCue's own runner and ``judge`` are TypeScript. The bridge goes through
files and no server: ``questions`` writes each case's requests and labels, Python writes its answers, and ``verdicts``
replays those answers through ``layaProvider``, the runner and ``judge``. See ``bridge.ts`` for why one round of answers
is the whole exchange.

It runs through the repository's own ``pnpm exec tsx``. Neither command's output is echoed: on the reserved split, an
error message could carry a path or worse. A failure raises ``BridgeFailed`` with the exit status only.
"""

from __future__ import annotations

import json
import subprocess
from pathlib import Path
from typing import Any

from .paths import Work


class BridgeFailed(Exception):
    def __init__(self, command: str, status: int):
        super().__init__(f"The TypeScript bridge's {command} step failed (status {status}).")
        self.command = command
        self.status = status


def _run(work: Work, args: list[str], timeout: float) -> str:
    proc = subprocess.run(
        ["pnpm", "--dir", str(work.repo / "tuning" / "laya"), "exec", "tsx", str(work.bridge_cli()), *args],
        cwd=str(work.repo),
        capture_output=True,
        text=True,
        timeout=timeout,
        check=False,
    )
    if proc.returncode != 0:
        raise BridgeFailed(args[0], proc.returncode)
    return proc.stdout


def export_questions(work: Work, cases: Path, out: Path, trim: bool = False, timeout: float = 3600) -> dict[str, Any]:
    """Writes ``out``: each case's requests and labels, one JSON line per case. Returns the counts it printed."""
    args = ["questions", "--cases", str(cases), "--out", str(out)] + (["--trim"] if trim else [])
    return json.loads(_run(work, args, timeout).strip().splitlines()[-1])


def verdicts(
    work: Work,
    cases: Path,
    answers: Path,
    out: Path,
    trim: bool = False,
    model: str | None = None,
    timeout: float = 3600,
) -> dict[str, Any]:
    """Replays ``answers`` end to end. Returns ``{"verdicts": {index: verdict}, "counts": {...}, "mismatched": [...]}``."""
    args = ["verdicts", "--cases", str(cases), "--answers", str(answers), "--out", str(out)]
    args += ["--trim"] if trim else []
    args += ["--model", model] if model else []
    _run(work, args, timeout)
    result = json.loads(out.read_text())
    result["verdicts"] = {int(k): v for k, v in result["verdicts"].items()}
    return result
