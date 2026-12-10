"""Runs one edit script in its own process: ``python -I -m laya_harness.edit_runner <job.json>`` (plan task 3.2).

An edit script defines ``edit(weights)``. ``weights`` maps every tensor name to a fresh copy of that tensor, as the
pinned base plus the earlier edits left it, so changing it in place changes nothing. ``edit`` returns the tensors it
replaces, by name, each with its original shape and dtype. Only that return value leaves this process.

**What enforces what.** Be clear about which guard is a wall and which is a guardrail.

- *Data and the machine*: the gate runs this process under macOS ``sandbox-exec``, an OS sandbox, and that is the
  wall. It denies:
  - reads of the sealed directory, the evals, fixtures, grammar B, the held-out family and the repository's history;
  - writes outside the job's own folder, and any write at all to the repository or the interpreter's environment;
  - executing anything but the interpreter itself;
  - all network access.

  In the editor's practice runs, Claude Code's sandbox is the wall. The process starts in an empty folder.
- *A second layer, in process*: once the weights are loaded, the common ways to open a file or start a process are
  replaced with refusals. That covers ``open``, ``io.open``, ``io.FileIO``, ``os.open``, ``posix.open``, listings,
  ``system``, ``fork``, the ``exec`` family and every ``spawn`` and ``posix_spawn`` variant. It is not complete: library
  code that took a reference to ``open`` when it was imported (``tokenize.open``, say) still opens files. File reads
  are walled by the OS sandbox, not by this layer.
- *Gradients*: no OS mechanism can stop arithmetic, so the gradient rule is a guardrail plus the audit. In process:
  - the script's source is scanned and refused if it names gradient machinery or the usual escape hatches
    (``__import__``, ``exec``, ``getattr``, ``sys``, ``gc``, ...);
  - grad mode is off, and turning it on raises, with no reference to the original switch left in Python;
  - imports of ``torch.autograd``, ``torch.optim``, ``torch.func`` and ``functorch`` fail when they come from the
    script's own code, including code it ``exec``s;
  - ``Tensor.backward`` and ``torch.autograd.grad`` raise for anyone, and ``torch.optim`` and ``torch.func`` are
    blocked on the real ``torch`` too, for code that reaches it through a library module.

  A determined script could still get past an in-process guard. The transcript audit searches for gradient use, and
  every accepted script is kept in the edits repository for review. Together those enforce the rule.

A refused script exits with status 3 and says why on stderr. The gate never shows that text to the editor.
"""

from __future__ import annotations

import _io
import builtins
import io
import io as _io_module
import json
import os
import posix
import sys
import sysconfig
import tokenize
import types
from collections.abc import Iterator, Mapping
from pathlib import Path
from typing import Any

EDIT_MODULE = "__laya_edit__"
REFUSED = 3

#: The input embeddings, which no edit may write (spec 5.4, Q20).
INPUT_EMBEDDINGS_PREFIX = "encoder.embeddings.tok_embeddings."

GRADIENT_MODULES = ("torch.autograd", "torch.optim", "torch.func", "torch._functorch", "functorch")
OTHER_MODULES = (
    "subprocess",
    "importlib",
    "ctypes",
    "socket",
    "multiprocessing",
    "torch._C",
    "torch.distributed",
    "gc",
    "inspect",
    "builtins",
    "sys",
    "mmap",
    "_io",
    "posix._exit",
)
TORCH_BLOCKED_ATTRS = {"autograd", "optim", "func", "_functorch", "_C", "enable_grad", "set_grad_enabled", "distributed"}

#: Names an edit script may not contain at all: gradient machinery, and the usual ways around an import guard.
FORBIDDEN_NAMES = {
    "autograd",
    "optim",
    "functorch",
    "backward",
    "enable_grad",
    "set_grad_enabled",
    "_set_grad_enabled",
    "requires_grad",
    "requires_grad_",
    "__import__",
    "importlib",
    "exec",
    "eval",
    "compile",
    "getattr",
    "setattr",
    "globals",
    "locals",
    "vars",
    "__builtins__",
    "__dict__",
    "__closure__",
    "__globals__",
    "__subclasses__",
    "__code__",
    "sys",
    "gc",
    "_C",
    "open",
    "subprocess",
    "ctypes",
    "_io",
    "posix",
    "system",
    "popen",
    "fork",
    "forkpty",
    "execl",
    "execle",
    "execlp",
    "execlpe",
    "execv",
    "execve",
    "execvp",
    "execvpe",
    "spawn",
    "spawnl",
    "spawnle",
    "spawnlp",
    "spawnlpe",
    "spawnv",
    "spawnve",
    "spawnvp",
    "spawnvpe",
    "posix_spawn",
    "posix_spawnp",
    "__traceback__",
    "tb_frame",
    "tb_next",
    "f_back",
    "f_globals",
    "f_locals",
    "f_builtins",
    "gi_frame",
    "cr_frame",
    "ag_frame",
}


#: Every call that starts a process: a child would run outside every in-process guard.
PROCESS_CALLS = (
    "system",
    "popen",
    "fork",
    "forkpty",
    "execl",
    "execle",
    "execlp",
    "execlpe",
    "execv",
    "execve",
    "execvp",
    "execvpe",
    "spawn",
    "spawnl",
    "spawnle",
    "spawnlp",
    "spawnlpe",
    "spawnv",
    "spawnve",
    "spawnvp",
    "spawnvpe",
    "posix_spawn",
    "posix_spawnp",
)


class Refused(Exception):
    """The script did something an edit may not."""


def is_input_embedding(name: str) -> bool:
    return name.startswith(INPUT_EMBEDDINGS_PREFIX)


def _blocked_module(name: str) -> str | None:
    for prefix in GRADIENT_MODULES + OTHER_MODULES:
        if name == prefix or name.startswith(prefix + "."):
            return prefix
    return None


def scan_source(source: str) -> None:
    """Refuses a script that names gradient machinery or an escape hatch, anywhere outside a string or comment."""
    names = [t for t in tokenize.generate_tokens(io.StringIO(source).readline) if t.type == tokenize.NAME]
    for i, tok in enumerate(names):
        if tok.string in FORBIDDEN_NAMES:
            raise Refused(f"line {tok.start[0]}: an edit may not use `{tok.string}`.")
        if tok.string == "func" and i > 0 and names[i - 1].string == "torch":
            raise Refused(f"line {tok.start[0]}: an edit may not use `torch.func`.")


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


def _library_roots() -> tuple[str, ...]:
    paths = sysconfig.get_paths()
    roots = {paths[k] for k in ("stdlib", "platstdlib", "purelib", "platlib") if k in paths}
    roots |= {sys.prefix, sys.base_prefix, sys.exec_prefix}
    return tuple(os.path.realpath(r) + os.sep for r in roots)


LIBRARY = _library_roots()


RUNNER = os.path.realpath(__file__)


def _from_library(filename: str) -> bool:
    if filename.startswith("<frozen"):
        return True
    if filename == __file__ or os.path.realpath(filename) == RUNNER:
        return True
    return os.path.realpath(filename).startswith(LIBRARY) if filename.startswith(os.sep) else False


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


class _Blocked(types.ModuleType):
    """Stands in for ``torch.optim`` and ``torch.func`` on the real ``torch``, for code that reaches them without an
    import."""

    def __getattr__(self, name: str) -> Any:
        raise ImportError(f"An edit may not use {self.__name__}: edits are gradient-free.")


def _refuse(*_args: Any, **_kwargs: Any) -> None:
    raise RuntimeError("An edit may not compute gradients.")


def _grad_switch(mode: bool) -> None:
    """Stands in for torch's grad-mode switch: grad mode is already off, so turning it off is a no-op and turning it
    on raises. It holds no reference to the real switch."""
    if mode:
        raise RuntimeError("Grad mode stays off while an edit runs: edits are gradient-free.")


def _refuse_file(*_args: Any, **_kwargs: Any) -> Any:
    raise PermissionError("An edit may not open files.")


class _NoFileIO(_io_module.FileIO):
    def __init__(self, *_args: Any, **_kwargs: Any) -> None:
        raise PermissionError("An edit may not open files.")


def install_gradient_guards(torch: Any) -> None:
    torch.set_grad_enabled(False)
    torch._C._set_grad_enabled = _grad_switch
    torch.Tensor.backward = _refuse
    torch.autograd.backward = _refuse
    torch.autograd.grad = _refuse
    for name in ("optim", "func"):
        setattr(torch, name, _Blocked(f"torch.{name}"))

    real_import = builtins.__import__
    proxy = _torch_proxy(torch)

    def guarded_import(name: str, globals: Any = None, locals: Any = None, fromlist: Any = (), level: int = 0) -> Any:
        caller = sys._getframe(1).f_code.co_filename
        if not _from_library(caller) and level == 0:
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


def install_file_guards() -> None:
    """From here on, no Python-level file open succeeds, except the interpreter reading its own library's modules."""
    real_open_code = io.open_code

    def library_open_code(path: Any) -> Any:
        if not _from_library(os.fspath(path)):
            raise PermissionError("An edit may not open files.")
        return real_open_code(path)

    builtins.open = _refuse_file
    io.open = _refuse_file
    io.open_code = library_open_code
    io.FileIO = _NoFileIO
    # `_io.open` stays: the interpreter's own `open_code` calls it to read library modules. Scripts can't import `_io`.
    _io.FileIO = _NoFileIO
    _io.open_code = library_open_code
    os.open = _refuse_file
    posix.open = _refuse_file
    for name in ("listdir", "scandir", *PROCESS_CALLS):
        if hasattr(os, name):
            setattr(os, name, _refuse_file)
    # `posix.listdir` and `posix.scandir` stay: the import system lists library folders with them.
    for name in PROCESS_CALLS:
        if hasattr(posix, name):
            setattr(posix, name, _refuse_file)


def run_script(source: str, path: Path, weights: Mapping[str, Any]) -> Any:
    module = types.ModuleType(EDIT_MODULE)
    module.__file__ = str(path)
    exec(compile(source, str(path), "exec"), module.__dict__)
    edit = module.__dict__.get("edit")
    if not callable(edit):
        raise Refused("The script defines no edit(weights) function.")
    return edit(WeightView(weights))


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
    script = Path(job["script"])
    source = script.read_text(encoding="utf-8")
    import torch
    from safetensors.torch import load_file, save

    torch.set_num_threads(int(job.get("threads", 1)))
    torch.manual_seed(0)
    torch.use_deterministic_algorithms(True)
    weights = load_file(job["base"], device="cpu")
    for diff in job["diffs"]:
        for name, t in load_file(diff, device="cpu").items():
            weights[name] = t
    # The output is opened now, before the file guards go up; the script can't open anything afterwards.
    sink = open(job["out"], "wb")  # noqa: SIM115 -- closed below, after the guards
    try:
        # Only the harness writes the job file; tests turn the scan off to prove the guards behind it.
        if job.get("scan", True):
            scan_source(source)
        install_gradient_guards(torch)
        install_file_guards()
        result = run_script(source, script, weights)
        if torch.is_grad_enabled():
            raise Refused("The script turned grad mode back on.")
        out = check_result(result, weights, torch)
    except Refused as error:
        print(f"edit refused: {error}", file=sys.stderr)
        return REFUSED
    except Exception as error:  # noqa: BLE001 -- whatever the script raised, the edit is refused
        sink.close()  # left empty: the parent removes it
        print(f"edit refused: {type(error).__name__}: {error}", file=sys.stderr)
        return REFUSED
    sink.write(save(out))
    sink.close()
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
