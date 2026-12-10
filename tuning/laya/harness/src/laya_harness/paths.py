"""Where the harness reads and writes. Every path is configurable, so tests use temporary directories.

``LAYA_WORK`` (or ``--work``) is the work directory, ``~/laya-work`` by default. Inside it:

- ``base/``: the pinned Laya checkpoint (``rl_agent_config.json``, ``model.safetensors``, ``tokenizer/``, ``encoder/``);
- ``sealed/``: the sealed seeds, the reserved, final and held-out splits, and the gate's own state;
- ``edits/``: the accepted edits, a git repository;
- ``checkpoints/``: at most three full weight files.

``LAYA_REPO`` is the GridCue checkout, found from this file by default. ``LAYA_TSX`` is the ``tsx`` binary, by
default the one the ``tuning/laya`` package installs.
"""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path


def _repo_default() -> Path:
    # src/laya_harness/paths.py -> harness -> laya -> tuning -> repo
    return Path(__file__).resolve().parents[5]


@dataclass(frozen=True)
class Work:
    root: Path
    repo: Path

    @classmethod
    def from_env(cls, work: str | os.PathLike[str] | None = None, repo: str | os.PathLike[str] | None = None) -> Work:
        root = Path(work or os.environ.get("LAYA_WORK") or "~/laya-work").expanduser()
        repo_path = Path(repo or os.environ.get("LAYA_REPO") or _repo_default()).expanduser()
        return cls(root=root.resolve(), repo=repo_path.resolve())

    @property
    def base(self) -> Path:
        return self.root / "base"

    @property
    def sealed(self) -> Path:
        return self.root / "sealed"

    @property
    def edits(self) -> Path:
        return self.root / "edits"

    @property
    def checkpoints(self) -> Path:
        return self.root / "checkpoints"

    @property
    def gate_state(self) -> Path:
        """The gate's own state: the session counter, its log and cached verdicts. Sealed, so the editor can't read it."""
        return self.sealed / "gate"

    @property
    def tsx(self) -> Path:
        given = os.environ.get("LAYA_TSX")
        return Path(given).expanduser() if given else self.repo / "tuning" / "laya" / "node_modules" / ".bin" / "tsx"

    def bridge_cli(self) -> Path:
        return self.repo / "tuning" / "laya" / "src" / "bridge-cli.ts"

    def generate_cli(self) -> Path:
        return self.repo / "tuning" / "laya" / "src" / "cli.ts"
