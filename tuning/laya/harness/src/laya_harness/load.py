"""Loading Laya, its weights and the bridge's labelled questions (plan task 3.1).

Laya is ``laya.Agent``: a ModernBERT encoder with a decision head (``laya.common.DecisionModel``). The harness always
names a local checkpoint directory and passes ``vegaml=False``, because since laya 0.5.0 an ``Agent()`` that names no
checkpoint loads a different engine (vegaml). Hugging Face is put offline before laya is imported, so a load never
downloads anything: a checkpoint without its ``tokenizer/`` or ``encoder/`` fails instead of fetching them.

The base weights are pinned: every load checks ``model.safetensors`` against the SHA-256 in the lead's config.

Laya runs in one precision, fp32, everywhere. On its own, laya autocasts to fp16 on MPS once a forward pass holds five
questions or more (``LAYA_MPS_AMP_MIN_ROWS``), so the batch size would change the answers. ``load_agent`` turns
autocast off and checks it, and ``check_precision`` checks again after every case, so laya's own switch after repeated
autocast failures can never be in play.
"""

from __future__ import annotations

import hashlib
import json
import os
from collections.abc import Iterable, Iterator, Mapping
from dataclasses import dataclass, field
from pathlib import Path
from typing import TYPE_CHECKING, Any

if TYPE_CHECKING:
    import torch

# Before anything imports transformers or huggingface_hub.
os.environ.setdefault("HF_HUB_OFFLINE", "1")
os.environ.setdefault("TRANSFORMERS_OFFLINE", "1")
os.environ.setdefault("HF_HUB_DISABLE_TELEMETRY", "1")

WEIGHTS = "model.safetensors"
CHECKPOINT_FILES = ("rl_agent_config.json", WEIGHTS, "tokenizer", "encoder")


def pick_device(requested: str | None = None) -> str:
    """``mps`` when it is there, else ``cpu``. A requested device that isn't there falls back to ``cpu``."""
    import torch

    if requested and requested != "auto":
        if requested == "mps" and not torch.backends.mps.is_available():
            return "cpu"
        return requested
    return "mps" if torch.backends.mps.is_available() else "cpu"


def check_checkpoint(directory: Path) -> None:
    missing = [name for name in CHECKPOINT_FILES if not (directory / name).exists()]
    if missing:
        raise FileNotFoundError(f"The checkpoint directory lacks {', '.join(missing)}: nothing is downloaded.")


PRECISION = "fp32"


class BaseMismatch(Exception):
    """The base weights aren't the pinned ones."""


def file_sha256(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for block in iter(lambda: f.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


def check_base(directory: Path, expected_sha256: str | None) -> Path:
    """The base weights file, after checking it against the pinned hash. Refuses an unpinned base."""
    weights = directory / WEIGHTS
    if not expected_sha256:
        raise BaseMismatch("The base weights aren't pinned: the lead's config holds no baseSha256.")
    if file_sha256(weights) != expected_sha256:
        raise BaseMismatch("The base weights don't match the pinned hash.")
    return weights


def check_precision(agent: Any) -> None:
    """Raises unless every forward pass of ``agent`` runs in fp32, whatever its number of questions."""
    import torch

    if agent.amp_enabled or any(agent.dtype_for(rows) != torch.float32 for rows in (1, 5, 64, 1 << 20)):
        raise RuntimeError("Laya would autocast: the harness runs fp32 only.")
    if any(p.dtype != torch.float32 for p in agent.model.parameters()):
        raise RuntimeError("Laya's weights aren't all fp32.")


def load_agent(directory: Path, expected_sha256: str | None, device: str | None = None) -> Any:
    """A ``laya.Agent`` on the pinned checkpoint in ``directory``, in fp32, on MPS when it is there and on CPU
    otherwise."""
    import torch

    check_checkpoint(directory)
    check_base(directory, expected_sha256)
    from laya.agent import Agent

    agent = Agent(str(directory), device=pick_device(device), vegaml=False)
    agent.amp_enabled = False
    agent.dtype = torch.float32
    agent.mps_amp_min_rows = 1 << 30
    agent.model.float().eval()
    check_precision(agent)
    return agent


def read_weights(path: Path) -> dict[str, torch.Tensor]:
    from safetensors.torch import load_file

    return load_file(str(path), device="cpu")


def tensor_bytes(t: torch.Tensor) -> bytes:
    """A tensor's raw bytes, whatever its dtype (bfloat16 included)."""
    import torch

    flat = t.detach().to("cpu").contiguous().view(-1)
    return flat.view(torch.uint8).numpy().tobytes()


def tensor_hash(t: torch.Tensor) -> str:
    h = hashlib.sha256()
    h.update(f"{t.dtype}|{tuple(t.shape)}|".encode())
    h.update(tensor_bytes(t))
    return h.hexdigest()


def weights_hash(weights: Mapping[str, torch.Tensor]) -> str:
    """The hex SHA-256 of every tensor's name, dtype, shape and bytes, in name order. Byte-identical weights only."""
    h = hashlib.sha256()
    for name in sorted(weights):
        t = weights[name]
        h.update(name.encode())
        h.update(b"\0")
        h.update(f"{t.dtype}|{tuple(t.shape)}".encode())
        h.update(b"\0")
        h.update(tensor_bytes(t))
        h.update(b"\0")
    return h.hexdigest()


def apply_weights(agent: Any, weights: Mapping[str, torch.Tensor]) -> None:
    """Puts a full set of weights into the agent's model, strictly: every name, and nothing else."""
    import torch

    with torch.no_grad():
        agent.model.load_state_dict(dict(weights), strict=True)
    agent.model.eval()


# ---------------------------------------------------------------------------------------------------------------------
# The bridge's labelled questions (`tuning/laya/src/bridge.ts`, `QuestionCase`).


@dataclass(frozen=True)
class Label:
    type: str
    form: str
    label: bool | str | None
    reason: str | None = None
    outside_bar: bool = False


@dataclass(frozen=True)
class Request:
    state: Any
    questions: Mapping[str, Mapping[str, Any]]


@dataclass(frozen=True)
class QuestionCase:
    index: int
    id: str
    requests: list[Request]
    labels: Mapping[str, Label]
    unsent: str | None = None
    question_ids: list[str] = field(default_factory=list)


def _label(raw: Mapping[str, Any]) -> Label:
    form = raw.get("form")
    if form not in ("noul", "choice"):
        raise ValueError(f"A label has the unknown form {form!r}.")
    value = raw.get("label")
    if form == "noul" and value is not None and not isinstance(value, bool):
        raise ValueError("A noul label must be true, false or null.")
    if form == "choice" and value is not None and not isinstance(value, str):
        raise ValueError("A choice label must be an option id or null.")
    return Label(
        type=str(raw["type"]),
        form=form,
        label=value,
        reason=raw.get("reason"),
        outside_bar=bool(raw.get("outsideBar", False)),
    )


def parse_case(raw: Mapping[str, Any]) -> QuestionCase:
    requests = [Request(state=r["state"], questions=r["questions"]) for r in raw.get("requests", [])]
    labels = {qid: _label(v) for qid, v in raw.get("labels", {}).items()}
    ids = [qid for r in requests for qid in r.questions]
    if sorted(ids) != sorted(labels):
        raise ValueError(f"Case {raw.get('index')}: its requests and labels name different questions.")
    for r in requests:
        for qid, q in r.questions.items():
            if q.get("type") != labels[qid].form:
                raise ValueError(f"Case {raw.get('index')}: a question's type and its label's form differ.")
    return QuestionCase(
        index=int(raw["index"]),
        id=str(raw["id"]),
        requests=requests,
        labels=labels,
        unsent=raw.get("unsent"),
        question_ids=ids,
    )


def read_question_cases(path: Path) -> list[QuestionCase]:
    return list(iter_question_cases(path))


def iter_question_cases(path: Path) -> Iterator[QuestionCase]:
    with open(path, encoding="utf-8") as f:
        for line in f:
            if line.strip():
                yield parse_case(json.loads(line))


def write_jsonl(path: Path, rows: Iterable[Any]) -> None:
    with open(path, "w", encoding="utf-8") as f:
        for row in rows:
            f.write(json.dumps(row, ensure_ascii=False, sort_keys=True))
            f.write("\n")
