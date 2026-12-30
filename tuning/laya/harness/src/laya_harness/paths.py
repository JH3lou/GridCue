"""Where the harness reads and writes.

The lead's config, at a fixed location the editor can't write (``~/.config/laya-harness/lead.json``), says where the
work directory and the repository are, and pins the base weights' hash. ``harness lead-init`` writes it. Nothing the
editor controls (a flag or an environment variable) moves the sealed directory: the commands read the lead's config,
and tests pass a ``Work`` of their own.

Inside the work directory:

- ``base/``: the pinned Laya checkpoint (``rl_agent_config.json``, ``model.safetensors``, ``tokenizer/``, ``encoder/``);
- ``sealed/``: the sealed seeds, the reserved, final and held-out splits, and the gate's own state in ``sealed/gate/``;
- ``edits/``: the accepted edits, a git repository the gate alone commits to;
- ``checkpoints/``: at most three full weight files;
- ``queue/inbox/``: where the editor puts an edit to submit it, and ``queue/results/``, where the gate answers;
- ``gate-runs/``: the gate's per-run scratch for replays, read by the sandboxed edit runner;
- ``editor/``: the editor's working directory.
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path

LEAD_CONFIG = Path.home() / ".config" / "laya-harness" / "lead.json"


@dataclass(frozen=True)
class Work:
    root: Path
    repo: Path
    #: The hex SHA-256 of ``base/model.safetensors``, checked on every load. None only before ``lead-init``.
    base_sha256: str | None = None

    @classmethod
    def at(cls, root: str | Path, repo: str | Path, base_sha256: str | None = None) -> Work:
        return cls(root=Path(root).expanduser().resolve(), repo=Path(repo).expanduser().resolve(), base_sha256=base_sha256)

    @classmethod
    def from_lead_config(cls, path: Path = LEAD_CONFIG) -> Work:
        if not path.exists():
            raise FileNotFoundError(f"No lead config at {path}: the lead runs `harness lead-init` first.")
        raw = json.loads(path.read_text())
        return cls.at(raw["work"], raw["repo"], raw.get("baseSha256"))

    def to_lead_config(self) -> dict[str, str | None]:
        return {"work": str(self.root), "repo": str(self.repo), "baseSha256": self.base_sha256}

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
    def inbox(self) -> Path:
        return self.root / "queue" / "inbox"

    @property
    def results(self) -> Path:
        return self.root / "queue" / "results"

    @property
    def gate_runs(self) -> Path:
        return self.root / "gate-runs"

    @property
    def editor(self) -> Path:
        return self.root / "editor"

    @property
    def gate_state(self) -> Path:
        """The gate's own state: its config, lock, session counter, logs and cached results. Sealed."""
        return self.sealed / "gate"

    def bridge_cli(self) -> Path:
        return self.repo / "tuning" / "laya" / "src" / "bridge-cli.ts"

    def held_out_sources(self) -> list[Path]:
        """What the editor must never read: the evals, fixtures, grammar B, the held-out family, its test, and the
        repository's history, which holds all of them."""
        laya = self.repo / "tuning" / "laya"
        return [
            self.repo / "evals",
            self.repo / "fixtures",
            laya / "src" / "grammar-b",
            laya / "src" / "families" / "energy.ts",
            laya / "test" / "grammar-b.test.ts",
            self.repo / ".git",
        ]

    def blocked(self) -> list[Path]:
        """Everything an edit script must not read."""
        return [self.sealed, *self.held_out_sources()]


def within(path: Path, root: Path) -> bool:
    try:
        path.resolve().relative_to(root.resolve())
        return True
    except ValueError:
        return False
