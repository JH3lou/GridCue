"""Replaying edit scripts into weights, and keeping checkpoints (pilot spec 5.4, plan task 3.2).

An edit stack is an ordered list of scripts. Replaying it runs each script in a fresh process (``edit_runner``), on
the pinned base plus the earlier scripts' output, and keeps each script's output as a diff: the tensors it replaced.
The weights are the base with the diffs laid over it in order. Scripts run on the CPU, one thread, with torch's
deterministic algorithms, so replaying the same scripts twice gives byte-identical weights; ``replay_twice`` checks
that by hash.
"""

from __future__ import annotations

import hashlib
import json
import shutil
import subprocess
import sys
from collections.abc import Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import TYPE_CHECKING

from .edit_runner import REFUSED, is_input_embedding
from .load import WEIGHTS, read_weights, tensor_hash, weights_hash

if TYPE_CHECKING:
    import torch

KEEP_CHECKPOINTS = 3


class EditFailed(Exception):
    """An edit script was refused, or failed."""

    def __init__(self, script: Path, message: str, refused: bool):
        super().__init__(f"{script.name}: {message}")
        self.script = script
        self.message = message
        self.refused = refused


class ReplayMismatch(Exception):
    """Two replays of the same scripts gave different weights."""


@dataclass(frozen=True)
class EditResult:
    script: Path
    diff: Path
    #: Each replaced tensor's hash (``load.tensor_hash``).
    tensors: dict[str, str]


@dataclass(frozen=True)
class Replay:
    base: Path
    edits: list[EditResult]
    weights_hash: str

    def weights(self) -> dict[str, torch.Tensor]:
        return assemble(self.base, [e.diff for e in self.edits])


def assemble(base: Path, diffs: Sequence[Path]) -> dict[str, torch.Tensor]:
    """The base weights with each diff laid over them, in order."""
    weights = read_weights(base)
    for diff in diffs:
        for name, t in read_weights(diff).items():
            if name not in weights:
                raise ValueError(f"A diff names {name}, which the base doesn't hold.")
            if is_input_embedding(name):
                raise ValueError(f"A diff writes the input embeddings ({name}).")
            weights[name] = t
    return weights


def stack_id(scripts: Sequence[Path]) -> str:
    """The identity of an edit stack: the hash of its scripts' names and bytes, in order."""
    h = hashlib.sha256()
    for s in scripts:
        h.update(s.name.encode())
        h.update(b"\0")
        h.update(s.read_bytes())
        h.update(b"\0")
    return h.hexdigest()


def run_edit(
    script: Path,
    base: Path,
    diffs: Sequence[Path],
    out: Path,
    blocked: Sequence[Path] = (),
    quiet: bool = False,
    timeout: float | None = 1800,
) -> EditResult:
    """Runs one script in a fresh process and returns the tensors it replaced, written to ``out``."""
    job = out.with_suffix(".job.json")
    job.write_text(
        json.dumps(
            {
                "base": str(base),
                "diffs": [str(d) for d in diffs],
                "script": str(script.resolve()),
                "out": str(out),
                "blocked": [str(b) for b in blocked],
                "threads": 1,
            }
        )
    )
    proc = subprocess.run(
        [sys.executable, "-I", "-m", "laya_harness.edit_runner", str(job)],
        capture_output=True,
        text=True,
        timeout=timeout,
        check=False,
    )
    if not quiet and proc.stdout:
        sys.stdout.write(proc.stdout)
    if proc.returncode != 0:
        lines = [line for line in proc.stderr.strip().splitlines() if line.strip()]
        message = lines[-1] if lines else f"exited with status {proc.returncode}"
        raise EditFailed(script, message, refused=proc.returncode == REFUSED)
    return EditResult(script=script, diff=out, tensors={n: tensor_hash(t) for n, t in read_weights(out).items()})


def replay(
    scripts: Sequence[Path],
    base_dir: Path,
    workdir: Path,
    blocked: Sequence[Path] = (),
    quiet: bool = False,
) -> Replay:
    """Replays ``scripts`` in order on the base checkpoint in ``base_dir``. Diffs are written under ``workdir``."""
    base = base_dir / WEIGHTS
    workdir.mkdir(parents=True, exist_ok=True)
    edits: list[EditResult] = []
    for i, script in enumerate(scripts):
        out = workdir / f"{i:04d}-{script.stem}.safetensors"
        edits.append(run_edit(script, base, [e.diff for e in edits], out, blocked, quiet))
    return Replay(base=base, edits=edits, weights_hash=weights_hash(assemble(base, [e.diff for e in edits])))


def replay_twice(
    scripts: Sequence[Path],
    base_dir: Path,
    workdir: Path,
    blocked: Sequence[Path] = (),
    quiet: bool = False,
) -> Replay:
    """Replays the scripts twice, each time from scratch, and raises unless both give byte-identical weights."""
    first = replay(scripts, base_dir, workdir / "a", blocked, quiet)
    second = replay(scripts, base_dir, workdir / "b", blocked, quiet=True)
    if first.weights_hash != second.weights_hash:
        raise ReplayMismatch("Two replays of the same edit scripts gave different weights.")
    shutil.rmtree(workdir / "b", ignore_errors=True)
    return first


# ---------------------------------------------------------------------------------------------------------------------


class CheckpointStore:
    """Full weight files, at most ``keep`` of them: saving a new one removes the oldest."""

    def __init__(self, directory: Path, keep: int = KEEP_CHECKPOINTS):
        self.directory = directory
        self.keep = keep

    def entries(self) -> list[dict[str, object]]:
        if not self.directory.exists():
            return []
        metas = [json.loads(p.read_text()) for p in self.directory.glob("*.json")]
        return sorted(metas, key=lambda m: int(m["seq"]))  # type: ignore[arg-type]

    def save(self, weights: dict[str, torch.Tensor], stack: str) -> Path:
        from safetensors.torch import save_file

        self.directory.mkdir(parents=True, exist_ok=True)
        entries = self.entries()
        seq = int(entries[-1]["seq"]) + 1 if entries else 1  # type: ignore[call-overload]
        name = f"{seq:04d}-{stack[:12]}"
        path = self.directory / f"{name}.safetensors"
        save_file({k: v.contiguous() for k, v in weights.items()}, str(path))
        meta = {"seq": seq, "stack": stack, "weightsHash": weights_hash(weights), "file": path.name}
        (self.directory / f"{name}.json").write_text(json.dumps(meta, indent=2) + "\n")
        self.prune()
        return path

    def prune(self) -> None:
        entries = self.entries()
        for meta in entries[: max(0, len(entries) - self.keep)]:
            (self.directory / str(meta["file"])).unlink(missing_ok=True)
            (self.directory / str(meta["file"])).with_suffix(".json").unlink(missing_ok=True)

    def find(self, stack: str) -> Path | None:
        for meta in reversed(self.entries()):
            if meta["stack"] == stack:
                path = self.directory / str(meta["file"])
                return path if path.exists() else None
        return None
