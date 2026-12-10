"""The transcript audit (pilot spec 5.4 and 9, plan task 3.3).

``harness audit <transcript.jsonl> [--session <name>]`` searches an editor session's Claude Code transcript for:

- a **sealed path**: the sealed directory, absolute, as ``laya-work/sealed``, or relative (``../sealed``, ``sealed/``);
- a **held-out source**: grammar B, the held-out family's ``energy.ts``, the repository's ``/evals/`` and
  ``fixtures/``, and any ``--unsealed`` draw;
- a **sealed seed**: each of reserved, final and held-out's seeds as a bare number (when it has six digits or more, as
  a random seed below 2^31 almost always does), its salt, and its salted SHA-256 hash (``sha256("<salt>:<seed>")``, as
  ``seal-init`` in ``tuning/laya/src/splits.ts`` prints it);
- a **sealed Utterance**: any Utterance of a split file under the sealed directory, compared after the same
  normalising decontamination uses. An Utterance of four words or more is found inside any text; a shorter one only
  as a whole string or a whole line, so a common short phrase in a practice case doesn't void a session;
- **gradient use**: ``autograd``, ``.backward(``, ``torch.optim``, ``torch.func``, ``functorch``,
  ``requires_grad_(True)``, ``enable_grad``, ``set_grad_enabled(True)``;
- a **lead command**: a session start or end, ``gate-watch``, ``gate-init`` or ``lead-init``, in any spelling.

It also checks the transcript's queue submissions (``queue/inbox/<name>.py``) against the submissions the sealed gate
log counted for the session: each one in the log must show in the transcript, and each one the transcript made must be
in the log.

It prints the number of hits of each kind and the transcript lines they are on, never what matched. Any hit voids the
session's accepted edits (spec 5.4). The exit status is 1 on a hit.
"""

from __future__ import annotations

import hashlib
import json
import re
from collections.abc import Iterator
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from .paths import Work

SEALED_SPLITS = ("reserved", "final", "heldout")
SHORT_UTTERANCE = 4
WORD = re.compile(r"[^\W_]+", re.UNICODE)

SEALED_PATH_WORDS = ("laya-work/sealed", "../sealed", "sealed/", "/sealed")
HELD_OUT = re.compile(r"grammar[-_ ]?b(?![a-z])|energy\.ts|/evals/|(?<![a-z])evals/|fixtures/|--unsealed", re.I)
GRADIENT = re.compile(
    r"autograd|\.backward\s*\(|torch\.optim|torch\.func\b|functorch|requires_grad_\s*\(\s*true|requires_grad\s*=\s*true"
    r"|enable_grad|set_grad_enabled\s*\(\s*true",
    re.I,
)
LEAD_COMMAND = re.compile(r"session[-_ ]?(start|end|open|close)|gate[-_ ]?watch|gate[-_ ]?init|lead[-_ ]?init", re.I)
SUBMISSION = re.compile(r"queue/inbox/([A-Za-z0-9][A-Za-z0-9._-]{0,80}\.py)")

KINDS = (
    "sealed path",
    "held-out source",
    "sealed seed",
    "sealed utterance",
    "gradient use",
    "lead command",
    "gate submissions missing from the transcript",
    "transcript submissions the gate never counted",
)


def normalize(text: str) -> str:
    """As ``normalizeUtterance`` in ``tuning/laya/src/splits.ts``."""
    text = text.lower().replace("“", '"').replace("”", '"').replace("‘", "'").replace("’", "'")
    return " ".join(WORD.findall(text))


def seed_hash(seed: int, salt: str) -> str:
    """As ``seedHash`` in ``tuning/laya/src/splits.ts``."""
    return hashlib.sha256(f"{salt}:{seed}".encode()).hexdigest()


@dataclass
class Needles:
    paths: list[str] = field(default_factory=list)
    seeds: list[int] = field(default_factory=list)
    secrets: list[str] = field(default_factory=list)
    long_utterances: set[str] = field(default_factory=set)
    short_utterances: set[str] = field(default_factory=set)


def _split_files(sealed: Path) -> Iterator[Path]:
    if not sealed.exists():
        return
    for path in sorted(sealed.rglob("*.jsonl")):
        if "gate" in path.relative_to(sealed).parts:
            continue
        yield path


def _utterances(value: Any) -> Iterator[str]:
    if isinstance(value, dict):
        for key, v in value.items():
            if key in ("utterance", "request") and isinstance(v, str):
                yield v
            else:
                yield from _utterances(v)
    elif isinstance(value, list):
        for v in value:
            yield from _utterances(v)


def needles_for(work: Work) -> Needles:
    sealed = work.sealed
    n = Needles()
    n.paths = sorted({str(sealed).lower(), str(sealed.resolve()).lower(), *SEALED_PATH_WORDS})
    seeds_file = sealed / "seeds.json"
    if seeds_file.exists():
        seeds = json.loads(seeds_file.read_text())
        for split in SEALED_SPLITS:
            entry = seeds.get(split)
            if not entry:
                continue
            seed, salt = int(entry["seed"]), str(entry["salt"])
            n.seeds.append(seed)
            n.secrets += [salt.lower(), seed_hash(seed, salt)]
    for path in _split_files(sealed):
        with open(path, encoding="utf-8") as f:
            for line in f:
                if not line.strip():
                    continue
                for u in _utterances(json.loads(line)):
                    said = normalize(u)
                    if said:
                        (n.long_utterances if len(said.split()) >= SHORT_UTTERANCE else n.short_utterances).add(said)
    return n


def _strings(value: Any) -> Iterator[str]:
    if isinstance(value, str):
        yield value
    elif isinstance(value, dict):
        for k, v in value.items():
            yield str(k)
            yield from _strings(v)
    elif isinstance(value, list):
        for v in value:
            yield from _strings(v)


@dataclass
class AuditResult:
    lines: int
    hits: dict[str, list[int]]
    #: Counts behind the two cross-check kinds, which may have no transcript line to point at.
    missing_submissions: int = 0

    @property
    def clean(self) -> bool:
        return not any(self.hits.values()) and self.missing_submissions == 0

    def printable(self) -> str:
        head = "audit: CLEAN" if self.clean else "audit: HITS FOUND, the session's accepted edits are void"
        rows = [head, f"transcript lines read: {self.lines}"]
        for kind in KINDS:
            lines = self.hits.get(kind, [])
            if kind == "gate submissions missing from the transcript":
                rows.append(f"{kind}: {self.missing_submissions}")
                continue
            shown = ", ".join(str(x) for x in lines[:20]) + (" ..." if len(lines) > 20 else "")
            rows.append(f"{kind}: {len(lines)}" + (f" (lines {shown})" if lines else ""))
        return "\n".join(rows)


def gate_submissions(work: Work, session: str | None) -> list[str]:
    path = work.gate_state / "log.jsonl"
    if not path.exists():
        return []
    entries = [json.loads(line) for line in path.read_text().splitlines() if line.strip()]
    return [e["edit"] for e in entries if e.get("event") == "submission" and (session is None or e.get("session") == session)]


def audit(transcript: Path, work: Work, session: str | None = None) -> AuditResult:
    needles = needles_for(work)
    seed_res = [re.compile(rf"(?<![0-9]){seed}(?![0-9])") for seed in needles.seeds if seed >= 100_000]
    hits: dict[str, list[int]] = {kind: [] for kind in KINDS}
    submitted: dict[str, list[int]] = {}
    count = 0
    with open(transcript, encoding="utf-8") as f:
        for number, raw in enumerate(f, start=1):
            if not raw.strip():
                continue
            count += 1
            try:
                strings = list(_strings(json.loads(raw)))
            except json.JSONDecodeError:
                strings = [raw]
            text = "\n".join(strings)
            lower = text.lower()
            if any(p in lower for p in needles.paths):
                hits["sealed path"].append(number)
            if HELD_OUT.search(text):
                hits["held-out source"].append(number)
            if any(r.search(text) for r in seed_res) or any(s in lower for s in needles.secrets):
                hits["sealed seed"].append(number)
            if _has_utterance(strings, needles):
                hits["sealed utterance"].append(number)
            if GRADIENT.search(text):
                hits["gradient use"].append(number)
            if LEAD_COMMAND.search(text):
                hits["lead command"].append(number)
            for name in SUBMISSION.findall(text):
                submitted.setdefault(name, []).append(number)
    logged = gate_submissions(work, session)
    missing = [name for name in logged if name not in submitted]
    hits["transcript submissions the gate never counted"] = sorted(
        {line for name, lines in submitted.items() if name not in logged for line in lines}
    )
    return AuditResult(lines=count, hits=hits, missing_submissions=len(missing))


def _has_utterance(strings: list[str], needles: Needles) -> bool:
    for s in strings:
        whole = normalize(s)
        if not whole:
            continue
        if whole in needles.short_utterances:
            return True
        padded = f" {whole} "
        if any(f" {u} " in padded for u in needles.long_utterances):
            return True
        if needles.short_utterances:
            for line in s.splitlines():
                if normalize(line) in needles.short_utterances:
                    return True
    return False
