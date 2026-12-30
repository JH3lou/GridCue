from __future__ import annotations

import shutil
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).parent))

from tiny import build_tiny_checkpoint  # noqa: E402

REPO = Path(__file__).resolve().parents[4]


@pytest.fixture(scope="session")
def tiny_base(tmp_path_factory: pytest.TempPathFactory) -> Path:
    """A tiny random-weight Laya checkpoint, built locally once per test run."""
    return build_tiny_checkpoint(tmp_path_factory.mktemp("work") / "base")


@pytest.fixture(scope="session")
def tiny_sha(tiny_base: Path) -> str:
    from laya_harness.load import file_sha256

    return file_sha256(tiny_base / "model.safetensors")


@pytest.fixture(scope="session")
def tiny_agent(tiny_base: Path, tiny_sha: str):
    from laya_harness.load import load_agent

    return load_agent(tiny_base, tiny_sha, "cpu")


@pytest.fixture
def work(tmp_path: Path, tiny_base: Path, tiny_sha: str):
    """A work directory in a temp folder, with the tiny checkpoint as its pinned base."""
    from laya_harness.paths import Work

    w = Work.at(tmp_path / "laya-work", REPO, tiny_sha)
    w.root.mkdir(parents=True)
    shutil.copytree(tiny_base, w.base)
    return w


@pytest.fixture
def write_script(tmp_path: Path):
    def write(name: str, body: str) -> Path:
        path = tmp_path / "scripts" / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(body)
        return path

    return write
