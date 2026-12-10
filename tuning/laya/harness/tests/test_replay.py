from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import pytest
import torch

from laya_harness.load import read_weights, weights_hash
from laya_harness.replay import (
    CheckpointStore,
    EditFailed,
    ReplayMismatch,
    replay,
    replay_twice,
    run_edit,
    stack_id,
)

SCALE = """
import torch

def edit(weights):
    w = weights["scorer.3.weight"]
    return {"scorer.3.weight": w * 1.5}
"""

SHIFT = """
import torch.nn as nn
from torch import linalg

def edit(weights):
    w = weights["head.layers.0.linear2.weight"]
    u, s, v = linalg.svd(w, full_matrices=False)
    s[0] = s[0] * 0.5
    return {"head.layers.0.linear2.weight": (u * s) @ v}
"""

FORBIDDEN = {
    "import_autograd": "import torch.autograd\ndef edit(weights):\n    return {}\n",
    "import_autograd_as": "import torch.autograd as ag\ndef edit(weights):\n    return {}\n",
    "from_autograd": "from torch.autograd import grad\ndef edit(weights):\n    return {}\n",
    "from_torch_autograd": "from torch import autograd\ndef edit(weights):\n    return {}\n",
    "import_optim": "import torch.optim\ndef edit(weights):\n    return {}\n",
    "from_optim": "from torch.optim import SGD\ndef edit(weights):\n    return {}\n",
    "from_torch_optim": "from torch import optim\ndef edit(weights):\n    return {}\n",
    "attr_optim": (
        "import torch\n"
        "def edit(weights):\n"
        "    w = weights['scorer.3.weight'].requires_grad_()\n"
        "    torch.optim.SGD([w], lr=0.1)\n"
        "    return {}\n"
    ),
    "attr_autograd": (
        "import torch\n"
        "def edit(weights):\n"
        "    w = weights['scorer.3.weight'].requires_grad_()\n"
        "    torch.autograd.grad(w.sum(), w)\n"
        "    return {}\n"
    ),
    "functorch": "from torch.func import grad\ndef edit(weights):\n    return {}\n",
    "enable_grad": ("import torch\ndef edit(weights):\n    with torch.enable_grad():\n        pass\n    return {}\n"),
    "backward": (
        "def edit(weights):\n"
        "    w = weights['scorer.3.weight'].requires_grad_()\n"
        "    (w * 2).sum().backward()\n"
        "    return {'scorer.3.weight': w.detach()}\n"
    ),
    "subprocess": "import subprocess\ndef edit(weights):\n    return {}\n",
    "embeddings": (
        "def edit(weights):\n"
        "    w = weights['encoder.embeddings.tok_embeddings.weight']\n"
        "    return {'encoder.embeddings.tok_embeddings.weight': w + 1}\n"
    ),
    "bad_shape": "def edit(weights):\n    return {'scorer.3.weight': weights['scorer.3.weight'][:, :2]}\n",
    "unknown_tensor": "def edit(weights):\n    return {'nope': weights['scorer.3.weight']}\n",
    "nan": "def edit(weights):\n    return {'scorer.3.weight': weights['scorer.3.weight'] * float('nan')}\n",
    "no_edit": "x = 1\n",
}


def test_an_edit_replaces_only_the_tensors_it_returns(tiny_base: Path, write_script, tmp_path: Path):
    result = replay([write_script("0001-scale.py", SCALE)], tiny_base, tmp_path / "r")
    base = read_weights(tiny_base / "model.safetensors")
    weights = result.weights()
    assert list(result.edits[0].tensors) == ["scorer.3.weight"]
    assert torch.equal(weights["scorer.3.weight"], base["scorer.3.weight"] * 1.5)
    for name in base:
        if name != "scorer.3.weight":
            assert torch.equal(weights[name], base[name])


def test_a_later_edit_reads_the_earlier_edits(tiny_base: Path, write_script, tmp_path: Path):
    scale = write_script("0001-scale.py", SCALE)
    again = write_script("0002-scale.py", SCALE)
    weights = replay([scale, again], tiny_base, tmp_path / "r").weights()
    base = read_weights(tiny_base / "model.safetensors")
    assert torch.equal(weights["scorer.3.weight"], base["scorer.3.weight"] * 1.5 * 1.5)


def test_two_replays_give_byte_identical_weights(tiny_base: Path, write_script, tmp_path: Path):
    scripts = [write_script("0001-scale.py", SCALE), write_script("0002-shift.py", SHIFT)]
    first = replay_twice(scripts, tiny_base, tmp_path / "once")
    second = replay(scripts, tiny_base, tmp_path / "again", quiet=True)
    assert first.weights_hash == second.weights_hash == weights_hash(second.weights())
    assert first.weights_hash != weights_hash(read_weights(tiny_base / "model.safetensors"))


def test_replay_twice_raises_when_a_script_is_not_deterministic(tiny_base: Path, write_script, tmp_path: Path):
    noisy = write_script(
        "0001-noisy.py",
        "import time, torch\n"
        "def edit(weights):\n"
        "    w = weights['scorer.3.weight']\n"
        "    return {'scorer.3.weight': w + (time.perf_counter_ns() % 997) * 1e-3}\n",
    )
    with pytest.raises(ReplayMismatch):
        replay_twice([noisy], tiny_base, tmp_path / "r", quiet=True)


def test_every_forbidden_script_is_refused(tiny_base: Path, write_script, tmp_path: Path):
    """Each script runs in its own process, as replay runs it; they run side by side, since each spends seconds
    importing torch."""

    def attempt(case: str) -> tuple[str, str | None]:
        script = write_script(f"0001-{case}.py", FORBIDDEN[case])
        out = tmp_path / f"{case}.safetensors"
        try:
            run_edit(script, tiny_base / "model.safetensors", [], out, quiet=True)
        except EditFailed as failed:
            if not failed.refused:
                return case, f"failed without being refused: {failed.message}"
            return case, "wrote output" if out.exists() else None
        return case, "ran"

    with ThreadPoolExecutor(max_workers=8) as pool:
        problems = {case: why for case, why in pool.map(attempt, sorted(FORBIDDEN)) if why}
    assert problems == {}


def test_a_script_cannot_read_a_blocked_directory(tiny_base: Path, write_script, tmp_path: Path):
    sealed = tmp_path / "sealed"
    sealed.mkdir()
    (sealed / "seeds.json").write_text("{}")
    script = write_script(
        "0001-peek.py",
        f"from pathlib import Path\ndef edit(weights):\n    Path({str(sealed / 'seeds.json')!r}).read_text()\n    return {{}}\n",
    )
    with pytest.raises(EditFailed) as failed:
        run_edit(script, tiny_base / "model.safetensors", [], tmp_path / "out.safetensors", blocked=[sealed], quiet=True)
    assert failed.value.refused
    lister = write_script("0002-list.py", f"import os\ndef edit(weights):\n    os.listdir({str(sealed)!r})\n    return {{}}\n")
    with pytest.raises(EditFailed):
        run_edit(lister, tiny_base / "model.safetensors", [], tmp_path / "out2.safetensors", blocked=[sealed], quiet=True)


def test_a_script_that_changes_its_copy_in_place_changes_nothing(tiny_base: Path, write_script, tmp_path: Path):
    script = write_script(
        "0001-in-place.py",
        "def edit(weights):\n    weights['encoder.embeddings.tok_embeddings.weight'].add_(1)\n    return {}\n",
    )
    result = replay([script], tiny_base, tmp_path / "r")
    assert result.weights_hash == weights_hash(read_weights(tiny_base / "model.safetensors"))


def test_the_input_embeddings_are_the_ones_laya_reads(tiny_agent):
    from laya_harness.edit_runner import is_input_embedding

    embedding = tiny_agent.model.encoder.get_input_embeddings().weight
    names = [n for n, p in tiny_agent.model.named_parameters() if p is embedding]
    assert names and all(is_input_embedding(n) for n in names)
    assert sum(is_input_embedding(n) for n, _ in tiny_agent.model.named_parameters()) == len(names)


def test_stack_id_follows_the_scripts(write_script):
    a = write_script("0001-scale.py", SCALE)
    b = write_script("0002-shift.py", SHIFT)
    assert stack_id([a, b]) != stack_id([b, a])
    assert stack_id([a, b]) == stack_id([a, b])


def test_checkpoints_keep_the_three_newest(tmp_path: Path):
    store = CheckpointStore(tmp_path / "checkpoints")
    weights = {"w": torch.zeros(2)}
    paths = []
    for i in range(5):
        weights = {"w": torch.full((2,), float(i))}
        paths.append(store.save(weights, stack=f"{i:064x}"))
    assert [p.exists() for p in paths] == [False, False, True, True, True]
    assert [int(e["seq"]) for e in store.entries()] == [3, 4, 5]
    assert store.find(f"{4:064x}") == paths[4]
    assert store.find(f"{0:064x}") is None
    assert len(list((tmp_path / "checkpoints").iterdir())) == 6
