from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import pytest
import torch

from laya_harness.load import BaseMismatch, read_weights, weights_hash
from laya_harness.replay import CheckpointStore, EditFailed, ReplayMismatch, replay, replay_twice, run_edit, stack_id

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

EMPTY = "def edit(weights):\n    return {}\n"

#: Refused by the source scan alone.
NAMED = {
    "import_autograd": "import torch.autograd\n" + EMPTY,
    "from_torch_optim": "from torch import optim\n" + EMPTY,
    "torch_func": "import torch\nf = torch.func\n" + EMPTY,
    "backward": "def edit(weights):\n    (weights['scorer.3.weight'] * 2).sum().backward()\n    return {}\n",
    "dunder_import": "m = __import__('torch')\n" + EMPTY,
    "exec": "exec('x = 1')\n" + EMPTY,
    "getattr": "import torch\nm = getattr(torch, 'auto' + 'grad')\n" + EMPTY,
    "sys_modules": "import sys\n" + EMPTY,
    "open": "def edit(weights):\n    open('x')\n    return {}\n",
    "enable": "import torch\nwith torch.enable_grad():\n    pass\n" + EMPTY,
}

#: Refused by the in-process guards, with the source scan turned off to prove them.
GUARDED = {
    "import_autograd": "import torch.autograd\n" + EMPTY,
    "import_autograd_as": "import torch.autograd as ag\n" + EMPTY,
    "from_autograd": "from torch.autograd import grad\n" + EMPTY,
    "from_torch_autograd": "from torch import autograd\n" + EMPTY,
    "import_optim": "import torch.optim\n" + EMPTY,
    "from_optim": "from torch.optim import SGD\n" + EMPTY,
    "attr_optim": "import torch\ntorch.optim.SGD\n" + EMPTY,
    "attr_autograd": "import torch\ntorch.autograd.grad\n" + EMPTY,
    "func": "from torch.func import grad\n" + EMPTY,
    "dunder_import": "__import__('torch.autograd')\n" + EMPTY,
    "dunder_import_optim": "m = __import__('torch.optim', fromlist=['SGD'])\n" + EMPTY,
    "exec_fresh_globals": "exec('import torch.autograd', {})\n" + EMPTY,
    "exec_dunder": "exec(\"__import__('torch.optim')\", {})\n" + EMPTY,
    "sys_modules": "import sys\nsys.modules['torch.autograd'].grad\n" + EMPTY,
    "importlib": "import importlib\nimportlib.import_module('torch.autograd')\n" + EMPTY,
    "set_grad_true": "import torch\ntorch.set_grad_enabled(True)\n" + EMPTY,
    "enable_grad": "import torch\nwith torch.enable_grad():\n    pass\n" + EMPTY,
    "c_switch": "import torch\ntorch._C._set_grad_enabled(True)\n" + EMPTY,
    "via_library_module": "import torch.nn as nn\nnn.modules.module.torch.set_grad_enabled(True)\n" + EMPTY,
    "via_library_optim": "import torch.nn as nn\nnn.modules.module.torch.optim.SGD\n" + EMPTY,
    "via_library_backward": (
        "import torch.nn as nn\n"
        "def edit(weights):\n"
        "    t = nn.modules.module.torch\n"
        "    w = weights['scorer.3.weight'].requires_grad_()\n"
        "    (w * 2).sum().backward()\n"
        "    return {}\n"
    ),
    "closure": "import torch.nn as nn\nnn.modules.module.torch._C._set_grad_enabled.__closure__[0].cell_contents(True)\n" + EMPTY,
    "subprocess": "import subprocess\n" + EMPTY,
    "open_after_load": "def edit(weights):\n    open('/etc/hosts').read()\n    return {}\n",
    "io_fileio": "import io\ndef edit(weights):\n    io.FileIO('/etc/hosts').read()\n    return {}\n",
    "os_open": "import os\ndef edit(weights):\n    os.open('/etc/hosts', os.O_RDONLY)\n    return {}\n",
    "posix_open": "import posix\ndef edit(weights):\n    posix.open('/etc/hosts', 0)\n    return {}\n",
    "pathlib": "from pathlib import Path\ndef edit(weights):\n    Path('/etc/hosts').read_text()\n    return {}\n",
    "listdir": "import os\ndef edit(weights):\n    os.listdir('/')\n    return {}\n",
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


def _all_refused(tiny_base: Path, write_script, tmp_path: Path, scripts: dict[str, str], **kwargs) -> dict[str, str]:
    """Runs each script in its own process, side by side (each spends seconds importing torch), and returns the ones
    that weren't refused, with why."""

    def attempt(case: str) -> tuple[str, str | None]:
        script = write_script(f"{case}.py", scripts[case])
        out = tmp_path / "jobs" / case / "out.safetensors"
        try:
            run_edit(script, tiny_base / "model.safetensors", [], out, quiet=True, **kwargs)
        except EditFailed as failed:
            if not failed.refused:
                return case, f"failed without being refused: {failed.message}"
            return case, "wrote output" if out.exists() else None
        return case, "ran"

    with ThreadPoolExecutor(max_workers=8) as pool:
        return {case: why for case, why in pool.map(attempt, sorted(scripts)) if why}


def test_an_edit_replaces_only_the_tensors_it_returns(tiny_base: Path, tiny_sha: str, write_script, tmp_path: Path):
    result = replay([write_script("0001-scale.py", SCALE)], tiny_base, tiny_sha, tmp_path / "r")
    base = read_weights(tiny_base / "model.safetensors")
    weights = result.weights()
    assert list(result.edits[0].tensors) == ["scorer.3.weight"]
    assert torch.equal(weights["scorer.3.weight"], base["scorer.3.weight"] * 1.5)
    for name in base:
        if name != "scorer.3.weight":
            assert torch.equal(weights[name], base[name])


def test_a_later_edit_reads_the_earlier_edits(tiny_base: Path, tiny_sha: str, write_script, tmp_path: Path):
    scale = write_script("0001-scale.py", SCALE)
    again = write_script("0002-scale.py", SCALE)
    weights = replay([scale, again], tiny_base, tiny_sha, tmp_path / "r").weights()
    base = read_weights(tiny_base / "model.safetensors")
    assert torch.equal(weights["scorer.3.weight"], base["scorer.3.weight"] * 1.5 * 1.5)


def test_two_replays_give_byte_identical_weights(tiny_base: Path, tiny_sha: str, write_script, tmp_path: Path):
    scripts = [write_script("0001-scale.py", SCALE), write_script("0002-shift.py", SHIFT)]
    first = replay_twice(scripts, tiny_base, tiny_sha, tmp_path / "once", os_sandbox=True)
    second = replay(scripts, tiny_base, tiny_sha, tmp_path / "again", quiet=True)
    assert first.weights_hash == second.weights_hash == weights_hash(second.weights())
    assert first.weights_hash != weights_hash(read_weights(tiny_base / "model.safetensors"))


def test_replay_twice_raises_when_a_script_is_not_deterministic(tiny_base: Path, tiny_sha: str, write_script, tmp_path: Path):
    noisy = write_script(
        "0001-noisy.py",
        "import time, torch\n"
        "def edit(weights):\n"
        "    w = weights['scorer.3.weight']\n"
        "    return {'scorer.3.weight': w + (time.perf_counter_ns() % 997) * 1e-3}\n",
    )
    with pytest.raises(ReplayMismatch):
        replay_twice([noisy], tiny_base, tiny_sha, tmp_path / "r", quiet=True)


def test_a_replay_refuses_a_base_that_is_not_the_pinned_one(tiny_base: Path, write_script, tmp_path: Path):
    with pytest.raises(BaseMismatch):
        replay([write_script("0001-scale.py", SCALE)], tiny_base, "0" * 64, tmp_path / "r")
    with pytest.raises(BaseMismatch, match="pinned"):
        replay([], tiny_base, None, tmp_path / "r2")


def test_the_source_scan_refuses_gradient_names_and_escape_hatches(tiny_base: Path, write_script, tmp_path: Path):
    assert _all_refused(tiny_base, write_script, tmp_path, NAMED) == {}


def test_the_guards_refuse_every_route_even_without_the_scan(tiny_base: Path, write_script, tmp_path: Path):
    assert _all_refused(tiny_base, write_script, tmp_path, GUARDED, scan=False) == {}


def test_the_os_sandbox_denies_a_blocked_file_even_to_a_c_level_read(tiny_base: Path, write_script, tmp_path: Path):
    sealed = tmp_path / "sealed"
    sealed.mkdir()
    (sealed / "seeds.json").write_text('{"reserved": 1}')
    reader = (
        "import torch\n"
        "def edit(weights):\n"
        f"    torch.from_file({str(sealed / 'seeds.json')!r}, size=4, dtype=torch.uint8)\n"
        "    return {}\n"
    )
    script = write_script("from-file.py", reader)
    # Without the OS sandbox, a C-level read gets past the in-process guards: the reason the gate always sandboxes.
    run_edit(script, tiny_base / "model.safetensors", [], tmp_path / "open" / "out.safetensors", quiet=True, scan=False)
    with pytest.raises(EditFailed) as failed:
        run_edit(
            script,
            tiny_base / "model.safetensors",
            [],
            tmp_path / "sandboxed" / "out.safetensors",
            blocked=[sealed],
            quiet=True,
            os_sandbox=True,
            scan=False,
        )
    assert failed.value.refused


def test_the_script_runs_in_an_empty_folder_of_its_own(tiny_base: Path, write_script, tmp_path: Path):
    script = write_script(
        "where.py",
        "import os\ndef edit(weights):\n    assert os.path.basename(os.getcwd()).startswith('cwd-')\n"
        "    return {'scorer.3.weight': weights['scorer.3.weight'] * 2}\n",
    )
    result = run_edit(script, tiny_base / "model.safetensors", [], tmp_path / "job" / "out.safetensors", quiet=True, os_sandbox=True)
    assert list(result.tensors) == ["scorer.3.weight"]


def test_a_script_that_changes_its_copy_in_place_changes_nothing(tiny_base: Path, tiny_sha: str, write_script, tmp_path: Path):
    script = write_script(
        "0001-in-place.py",
        "def edit(weights):\n    weights['encoder.embeddings.tok_embeddings.weight'].add_(1)\n    return {}\n",
    )
    result = replay([script], tiny_base, tiny_sha, tmp_path / "r")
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
    paths = []
    for i in range(5):
        paths.append(store.save({"w": torch.full((2,), float(i))}, stack=f"{i:064x}"))
    assert [p.exists() for p in paths] == [False, False, True, True, True]
    assert [int(e["seq"]) for e in store.entries()] == [3, 4, 5]
    assert store.find(f"{4:064x}") == paths[4]
    assert store.find(f"{0:064x}") is None
    assert len(list((tmp_path / "checkpoints").iterdir())) == 6
