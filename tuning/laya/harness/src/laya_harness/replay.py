"""Replaying edit scripts into weights, and keeping checkpoints (pilot spec 5.4, plan task 3.2).

An edit stack is an ordered list of scripts. Replaying it runs each script in a fresh process (``edit_runner``), on
the pinned base plus the earlier scripts' output, and keeps each script's output as a diff: the tensors it replaced.
The weights are the base with the diffs laid over it in order.

Scripts run on the CPU, on one thread, with torch's deterministic algorithms, so replaying the same scripts twice
gives byte-identical weights; ``replay_twice`` checks that by hash.

Each run gets its own job folder, holding a copy of the script, the job file and the diff, and starts in an empty
working folder. With ``os_sandbox`` (the gate always sets it), the process runs under macOS ``sandbox-exec``, which
denies reads of the blocked paths, writes outside the job folder, and the network. The base weights are checked
against their pinned hash before every replay and every assembly.
"""

from __future__ import annotations

import hashlib
import json
import os
import shutil
import subprocess
import sys
import tempfile
from collections.abc import Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import TYPE_CHECKING

from .edit_runner import REFUSED, is_input_embedding
from .load import check_base, read_weights, tensor_hash, weights_hash

if TYPE_CHECKING:
    import torch

KEEP_CHECKPOINTS = 3
SANDBOX_EXEC = "/usr/bin/sandbox-exec"


class EditFailed(Exception):
    """An edit script was refused, or failed. ``message`` may quote the script's own output: the gate never prints it."""

    def __init__(self, script: Path, message: str, refused: bool):
        super().__init__(f"{script.name}: {message}")
        self.script = script
        self.message = message
        self.refused = refused


class ReplayMismatch(Exception):
    """Two replays of the same scripts gave different weights, or an accepted edit no longer gives its tensors."""


@dataclass(frozen=True)
class EditResult:
    script: Path
    diff: Path
    #: Each replaced tensor's hash (``load.tensor_hash``).
    tensors: dict[str, str]


@dataclass(frozen=True)
class Replay:
    base_dir: Path
    base_sha256: str
    edits: list[EditResult]
    weights_hash: str

    def weights(self) -> dict[str, torch.Tensor]:
        return assemble(self.base_dir, self.base_sha256, [e.diff for e in self.edits])


def assemble(base_dir: Path, base_sha256: str | None, diffs: Sequence[Path]) -> dict[str, torch.Tensor]:
    """The pinned base weights with each diff laid over them, in order."""
    weights = read_weights(check_base(base_dir, base_sha256))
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


def _esc(text: str) -> str:
    return text.replace("\\", "\\\\").replace('"', '\\"')


def _sb(path: Path) -> str:
    return _esc(str(path.resolve()))


#: The GridCue checkout that holds this harness, and the interpreter's environment: an edit may write to neither.
REPO = Path(__file__).resolve().parents[5]


def interpreter_paths() -> list[str]:
    """The executables ``sandbox-exec`` must be allowed to start: the venv's ``python``, the interpreter it links to,
    and, for a framework build such as Homebrew's, the ``Python.app`` binary that interpreter re-executes. Nothing
    else may be executed."""
    paths = {sys.executable, os.path.realpath(sys.executable)}
    real = Path(os.path.realpath(sys.executable))
    app = real.parent.parent / "Resources" / "Python.app" / "Contents" / "MacOS" / "Python"
    if app.exists():
        paths |= {str(app), os.path.realpath(app)}
    return sorted(paths)


def sandbox_profile(job_dir: Path, blocked: Sequence[Path], no_write: Sequence[Path] | None = None) -> str:
    """The ``sandbox-exec`` profile for one edit:
    - no reads of the blocked paths;
    - no writes outside the job folder, and none at all to the repository or the interpreter's environment, whose
      ``.pth`` files run at every Python start;
    - no executing anything but the interpreter itself;
    - no network."""
    reads = " ".join(f'(subpath "{_sb(p)}")' if not p.is_file() else f'(literal "{_sb(p)}")' for p in blocked)
    protected = no_write if no_write is not None else [REPO, Path(sys.prefix), Path(sys.base_prefix)]
    lines = ["(version 1)", "(allow default)", "(deny network*)"]
    if reads:
        lines.append(f"(deny file-read* {reads})")
    lines += [
        "(deny file-write*)",
        f'(allow file-write* (subpath "{_sb(job_dir)}") (literal "/dev/null"))',
        f"(deny file-write* {' '.join(f'(subpath {chr(34)}{_sb(p)}{chr(34)})' for p in protected)})",
        "(deny process-exec*)",
        f"(allow process-exec {' '.join(f'(literal {chr(34)}{_esc(p)}{chr(34)})' for p in interpreter_paths())})",
    ]
    return "\n".join(lines)


def run_edit(
    script: Path,
    base: Path,
    diffs: Sequence[Path],
    out: Path,
    blocked: Sequence[Path] = (),
    quiet: bool = False,
    os_sandbox: bool = False,
    scan: bool = True,
    timeout: float | None = 1800,
) -> EditResult:
    """Runs one script in a fresh process and returns the tensors it replaced, written to ``out``. The job folder is
    ``out``'s parent: the script is copied there, so the process never reads the original."""
    job_dir = out.parent
    job_dir.mkdir(parents=True, exist_ok=True)
    copy = job_dir / f"{out.stem}.edit.py"
    shutil.copyfile(script, copy)
    job = job_dir / f"{out.stem}.job.json"
    job.write_text(
        json.dumps(
            {
                "base": str(base),
                "diffs": [str(d) for d in diffs],
                "script": str(copy),
                "out": str(out),
                "threads": 1,
                "scan": scan,
            }
        )
    )
    command = [sys.executable, "-I", "-m", "laya_harness.edit_runner", str(job)]
    if os_sandbox:
        if not Path(SANDBOX_EXEC).exists():
            raise RuntimeError("The gate runs edits under sandbox-exec, which this machine lacks.")
        command = [SANDBOX_EXEC, "-p", sandbox_profile(job_dir, blocked), *command]
    with tempfile.TemporaryDirectory(prefix="cwd-", dir=job_dir) as cwd:
        proc = subprocess.run(command, cwd=cwd, capture_output=True, text=True, timeout=timeout, check=False)
    if not quiet and proc.stdout:
        sys.stdout.write(proc.stdout)
    if proc.returncode != 0:
        out.unlink(missing_ok=True)
        lines = [line for line in proc.stderr.strip().splitlines() if line.strip()]
        message = lines[-1] if lines else f"exited with status {proc.returncode}"
        raise EditFailed(script, message, refused=proc.returncode == REFUSED)
    return EditResult(script=script, diff=out, tensors={n: tensor_hash(t) for n, t in read_weights(out).items()})


def replay(
    scripts: Sequence[Path],
    base_dir: Path,
    base_sha256: str | None,
    workdir: Path,
    blocked: Sequence[Path] = (),
    quiet: bool = False,
    os_sandbox: bool = False,
) -> Replay:
    """Replays ``scripts`` in order on the pinned base checkpoint in ``base_dir``. Diffs are written under ``workdir``."""
    base = check_base(base_dir, base_sha256)
    workdir.mkdir(parents=True, exist_ok=True)
    edits: list[EditResult] = []
    for i, script in enumerate(scripts):
        out = workdir / f"{i:04d}" / f"{i:04d}-{script.stem}.safetensors"
        edits.append(run_edit(script, base, [e.diff for e in edits], out, blocked, quiet, os_sandbox))
    digest = weights_hash(assemble(base_dir, base_sha256, [e.diff for e in edits]))
    return Replay(base_dir=base_dir, base_sha256=base_sha256 or "", edits=edits, weights_hash=digest)


def replay_twice(
    scripts: Sequence[Path],
    base_dir: Path,
    base_sha256: str | None,
    workdir: Path,
    blocked: Sequence[Path] = (),
    quiet: bool = False,
    os_sandbox: bool = False,
) -> Replay:
    """Replays the scripts twice, each time from scratch, and raises unless both give byte-identical weights."""
    first = replay(scripts, base_dir, base_sha256, workdir / "a", blocked, quiet, os_sandbox)
    second = replay(scripts, base_dir, base_sha256, workdir / "b", blocked, True, os_sandbox)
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
