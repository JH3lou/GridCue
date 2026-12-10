from __future__ import annotations

import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).parent))

from tiny import build_tiny_checkpoint  # noqa: E402


@pytest.fixture(scope="session")
def tiny_base(tmp_path_factory: pytest.TempPathFactory) -> Path:
    """A tiny random-weight Laya checkpoint, built locally once per test run."""
    return build_tiny_checkpoint(tmp_path_factory.mktemp("work") / "base")


@pytest.fixture(scope="session")
def tiny_agent(tiny_base: Path):
    from laya_harness.load import load_agent

    return load_agent(tiny_base, "cpu")


@pytest.fixture
def write_script(tmp_path: Path):
    def write(name: str, body: str) -> Path:
        path = tmp_path / "scripts" / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(body)
        return path

    return write
