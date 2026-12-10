"""Runs one edit script in its own process: ``python -I -m laya_harness.edit_runner <job.json>`` (plan task 3.2).

An edit script defines ``edit(weights)``. ``weights`` maps every tensor name to a fresh copy of that tensor, as the
pinned base plus the earlier edits left it, so changing it in place changes nothing. ``edit`` returns the tensors it
replaces, by name, each with its original shape and dtype. Only that return value leaves this process.

The guards, in this process only, while the script runs:

- grad mode is off, and turning it back on raises (``torch._C._set_grad_enabled(True)`` is refused, which covers
  ``torch.enable_grad`` and ``torch.set_grad_enabled``);
- the script's imports of ``torch.autograd``, ``torch.optim``, ``torch.func`` and ``functorch``, in any spelling, fail,
  and so does reaching them as attributes of the ``torch`` it imports; ``Tensor.backward``, ``torch.autograd.backward``
  and ``torch.autograd.grad`` raise for anyone who reaches them another way;
- the script can't import ``subprocess``, ``importlib``, ``ctypes``, ``socket`` or ``multiprocessing``, and can't open
  or list anything under the job's blocked directories (the sealed data, and the repository's evals, fixtures and
  held-out grammar).

These are guardrails, not a sandbox: a determined script could get around them. The editor's permission rules and the
transcript audit stand behind them. A refused script exits with status 3 and says why.
"""

from __future__ import annotations

import builtins
import io
import json
import os
import sys
import types
from collections.abc import Iterator, Mapping
from pathlib import Path
from typing import Any

EDIT_MODULE = "__laya_edit__"
REFUSED = 3

#: The input embeddings, which no edit may write (spec 5.4, Q20).
INPUT_EMBEDDINGS_PREFIX = "encoder.embeddings.tok_embeddings."

GRADIENT_MODULES = ("torch.autograd", "torch.optim", "torch.func", "torch._functorch", "functorch")
OTHER_MODULES = ("subprocess", "importlib", "ctypes", "socket", "multiprocessing", "torch._C", "torch.distributed")
TORCH_BLOCKED_ATTRS = {"autograd", "optim", "func", "_functorch", "_C", "enable_grad", "set_grad_enabled", "distributed"}


class Refused(Exception):
    """The script did something an edit may not."""


def is_input_embedding(name: str) -> bool:
    return name.startswith(INPUT_EMBEDDINGS_PREFIX)


def _blocked_module(name: str) -> str | None:
    for prefix in GRADIENT_MODULES + OTHER_MODULES:
        if name == prefix or name.startswith(prefix + "."):
            return prefix
    return None


class WeightView(Mapping[str, Any]):
    """Every tensor by name. Each read is a fresh copy, so the script can't change the weights in place."""

    def __init__(self, weights: Mapping[str, Any]):
        self._weights = weights

    def __getitem__(self, name: str) -> Any:
        return self._weights[name].clone()

    def __iter__(self) -> Iterator[str]:
        return iter(sorted(self._weights))

    def __len__(self) -> int:
        return len(self._weights)

    def shape(self, name: str) -> tuple[int, ...]:
        return tuple(self._weights[name].shape)

    def dtype(self, name: str) -> Any:
        return self._weights[name].dtype


def _torch_proxy(torch: Any) -> types.ModuleType:
    """The ``torch`` an edit script sees: the real one, without its gradient machinery."""

    class Proxy(types.ModuleType):
        def __getattr__(self, name: str) -> Any:
            if name in TORCH_BLOCKED_ATTRS:
                raise ImportError(f"An edit may not use torch.{name}: edits are gradient-free.")
            return getattr(torch, name)

    proxy = Proxy("torch")
    proxy.__dict__["__doc__"] = torch.__doc__
    return proxy


def install_guards(torch: Any, blocked_dirs: list[str]) -> None:
    torch.set_grad_enabled(False)
    c_set = torch._C._set_grad_enabled

    def refuse_grad(mode: bool) -> None:
        if mode:
            raise RuntimeError("Grad mode stays off while an edit runs: edits are gradient-free.")
        c_set(mode)

    torch._C._set_grad_enabled = refuse_grad

    def refuse(*_args: Any, **_kwargs: Any) -> None:
        raise RuntimeError("An edit may not compute gradients.")

    torch.Tensor.backward = refuse
    torch.autograd.backward = refuse
    torch.autograd.grad = refuse

    real_import = builtins.__import__
    proxy = _torch_proxy(torch)

    def guarded_import(name: str, globals: Any = None, locals: Any = None, fromlist: Any = (), level: int = 0) -> Any:
        if globals is not None and globals.get("__name__") == EDIT_MODULE and level == 0:
            blocked = _blocked_module(name)
            if blocked:
                raise ImportError(f"An edit may not import {blocked}.")
            if name == "torch":
                for item in fromlist or ():
                    if item in TORCH_BLOCKED_ATTRS or _blocked_module(f"torch.{item}"):
                        raise ImportError(f"An edit may not import torch.{item}.")
                return proxy
            if name.startswith("torch.") and not fromlist:
                real_import(name, globals, locals, fromlist, level)
                return proxy
        return real_import(name, globals, locals, fromlist, level)

    builtins.__import__ = guarded_import

    roots = [os.path.realpath(d) for d in blocked_dirs]

    def check_path(path: Any) -> None:
        if isinstance(path, int):
            return
        try:
            real = os.path.realpath(os.fspath(path))
        except TypeError:
            return
        for root in roots:
            if real == root or real.startswith(root + os.sep):
                raise PermissionError("An edit may not read sealed or held-out data.")

    real_open = io.open
    real_os_open = os.open
    real_listdir = os.listdir
    real_scandir = os.scandir

    def guarded_open(file: Any, *args: Any, **kwargs: Any) -> Any:
        check_path(file)
        return real_open(file, *args, **kwargs)

    def guarded_os_open(path: Any, *args: Any, **kwargs: Any) -> Any:
        check_path(path)
        return real_os_open(path, *args, **kwargs)

    def guarded_listdir(path: Any = ".") -> Any:
        check_path(path)
        return real_listdir(path)

    def guarded_scandir(path: Any = ".") -> Any:
        check_path(path)
        return real_scandir(path)

    builtins.open = guarded_open
    io.open = guarded_open
    os.open = guarded_os_open
    os.listdir = guarded_listdir
    os.scandir = guarded_scandir
    for name in ("system", "popen", "fork", "forkpty", "execv", "execve", "execvp", "execvpe", "spawnv", "posix_spawn"):
        if hasattr(os, name):
            setattr(os, name, refuse)


def load_script(path: Path) -> types.ModuleType:
    source = path.read_text(encoding="utf-8")
    module = types.ModuleType(EDIT_MODULE)
    module.__file__ = str(path)
    code = compile(source, str(path), "exec")
    exec(code, module.__dict__)
    return module


def check_result(result: Any, weights: Mapping[str, Any], torch: Any) -> dict[str, Any]:
    if not isinstance(result, Mapping):
        raise Refused("edit() must return a mapping of tensor name to replacement tensor.")
    out: dict[str, Any] = {}
    for name, tensor in result.items():
        if not isinstance(name, str) or name not in weights:
            raise Refused(f"edit() returned {name!r}, which is not a tensor of the model.")
        if is_input_embedding(name):
            raise Refused(f"edit() writes the input embeddings ({name}), which no edit may change.")
        if not isinstance(tensor, torch.Tensor):
            raise Refused(f"edit() returned a {type(tensor).__name__} for {name}, not a tensor.")
        original = weights[name]
        if tuple(tensor.shape) != tuple(original.shape) or tensor.dtype != original.dtype:
            raise Refused(f"edit() changed {name} from {original.dtype} {tuple(original.shape)} to {tensor.dtype} {tuple(tensor.shape)}.")
        if tensor.grad_fn is not None:
            raise Refused(f"{name} carries a gradient graph.")
        t = tensor.detach().to("cpu").contiguous().clone()
        if t.is_floating_point() and not bool(torch.isfinite(t).all()):
            raise Refused(f"edit() wrote a non-finite value into {name}.")
        out[name] = t
    return out


def main(argv: list[str]) -> int:
    job = json.loads(Path(argv[0]).read_text(encoding="utf-8"))
    threads = int(job.get("threads", 1))
    import torch
    from safetensors.torch import load_file, save_file

    torch.set_num_threads(threads)
    torch.manual_seed(0)
    torch.use_deterministic_algorithms(True)
    weights = load_file(job["base"], device="cpu")
    for diff in job["diffs"]:
        for name, t in load_file(diff, device="cpu").items():
            weights[name] = t
    script = Path(job["script"])
    install_guards(torch, list(job.get("blocked", [])))
    try:
        module = load_script(script)
        edit = getattr(module, "edit", None)
        if not callable(edit):
            raise Refused("The script defines no edit(weights) function.")
        result = edit(WeightView(weights))
        if torch.is_grad_enabled():
            raise Refused("The script turned grad mode back on.")
        out = check_result(result, weights, torch)
    except Refused as error:
        print(f"edit refused: {error}", file=sys.stderr)
        return REFUSED
    except (ImportError, PermissionError, RuntimeError) as error:
        print(f"edit refused: {type(error).__name__}: {error}", file=sys.stderr)
        return REFUSED
    save_file(out, job["out"])
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
