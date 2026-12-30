"""Answering and scoring labelled questions (pilot spec 5.4, plan task 3.1).

Laya answers through ``Agent.system_one``, the call ``laya-serve`` makes, so its numbers are the server's:

- a ``noul`` answer is ``P(true)``, the softmax of the decision head's two option slots ``[false, true]``;
- a ``choice`` answer is one probability per option, in the order of the question's ``criteria``, and its ``choice``
  is the argmax.

A ``noul`` is right when ``p > 0.5`` on the gold side (``p > 0.5`` for true, ``p < 0.5`` for false); a ``choice`` when
its argmax is the gold option. Questions without a label are skipped and counted. A question Laya could not answer
(its options don't fit the token budget, for example) counts as wrong, and is counted too.

The headline is the **macro** accuracy, the mean of the per-type accuracies over the eleven types of spec 5.4
(``QUESTION_TYPES``), so the many easy "no" answers to ``f`` and ``col`` questions can't hide the rest. A type with no
scored question is reported as missing, never silently dropped. Questions of any other type (``is``, from an opt-in
signal the pilot leaves off) are counted apart and scored in nothing. Pooled accuracy, per-type accuracy, the Brier
score and ECE come with it, over the same eleven types.

Brier is the multi-category score: the sum over a question's options of ``(p - y)^2``, so 0 is perfect and 2 the worst;
a ``noul`` has the two options ``[false, true]``. ECE uses 15 equal-width bins of the chosen option's probability.
"""

from __future__ import annotations

from collections import Counter
from collections.abc import Iterable, Mapping
from dataclasses import dataclass, field
from typing import Any

from .load import QuestionCase, check_precision

ECE_BINS = 15

#: The question types macro accuracy averages over (spec 5.4). The protocol record holds this list.
QUESTION_TYPES = ("f", "col", "val", "bool", "role", "kind", "adds", "dir", "lit", "reading", "outer")


def _chunks(items: list[str], size: int) -> Iterable[list[str]]:
    size = max(1, size)
    for i in range(0, len(items), size):
        yield items[i : i + size]


def _wire(answer: Mapping[str, Any]) -> dict[str, Any]:
    """The part of a Laya answer GridCue reads: a noul's ``P(true)``, or a choice and its probabilities."""
    if answer.get("type") == "noul":
        return {"noul": float(answer["noul"])}
    return {"choice": str(answer["choice"]), "probabilities": {str(k): float(v) for k, v in answer["probabilities"].items()}}


@dataclass
class CaseAnswers:
    index: int
    answers: dict[str, dict[str, Any]] = field(default_factory=dict)
    #: Questions Laya refused (a ``ValueError`` from its own checks, such as options past the token budget).
    #: ``laya-serve`` would answer such a request with an error, and the bridge replays it as one.
    failed: list[str] = field(default_factory=list)

    def to_json(self) -> dict[str, Any]:
        out: dict[str, Any] = {"index": self.index, "answers": self.answers}
        if self.failed:
            out["refused"] = list(self.failed)
        return out


def answer_case(agent: Any, case: QuestionCase, batch_size: int = 64) -> CaseAnswers:
    """Laya's answers to every question of a case, ``batch_size`` questions to a forward pass, in fp32."""
    check_precision(agent)
    out = CaseAnswers(index=case.index)
    for request in case.requests:
        ids = list(request.questions)
        for chunk in _chunks(ids, batch_size):
            questions = {qid: dict(request.questions[qid]) for qid in chunk}
            try:
                result = agent.system_one(request.state, questions)
            except ValueError:
                # Find which question Laya refuses; answer the rest one by one.
                for qid in chunk:
                    try:
                        one = agent.system_one(request.state, {qid: questions[qid]})
                    except ValueError:
                        out.failed.append(qid)
                        continue
                    out.answers[qid] = _wire(one["answers"][qid])
                continue
            for qid in chunk:
                out.answers[qid] = _wire(result["answers"][qid])
    check_precision(agent)
    return out


def answer_cases(agent: Any, cases: Iterable[QuestionCase], batch_size: int = 64) -> list[CaseAnswers]:
    return [answer_case(agent, c, batch_size) for c in cases]


# ---------------------------------------------------------------------------------------------------------------------


def is_right(form: str, label: bool | str, answer: Mapping[str, Any] | None) -> bool:
    if answer is None:
        return False
    if form == "noul":
        p = float(answer["noul"])
        return p > 0.5 if label is True else p < 0.5
    return answer.get("choice") == label


def brier(form: str, label: bool | str, answer: Mapping[str, Any] | None, options: list[str]) -> float:
    if form == "noul":
        p = float(answer["noul"]) if answer is not None else 0.5
        y = 1.0 if label is True else 0.0
        return 2 * (p - y) ** 2
    probs = answer.get("probabilities", {}) if answer is not None else {}
    flat = 1 / max(len(options), 1)
    return sum((float(probs.get(o, flat if answer is None else 0.0)) - (1.0 if o == label else 0.0)) ** 2 for o in options)


def confidence(form: str, answer: Mapping[str, Any] | None) -> float:
    if answer is None:
        return 0.0
    if form == "noul":
        p = float(answer["noul"])
        return max(p, 1 - p)
    return float(answer["probabilities"].get(answer["choice"], 0.0))


def ece(pairs: list[tuple[float, bool]], bins: int = ECE_BINS) -> float:
    """Expected calibration error over ``(confidence, right)`` pairs, ``bins`` equal-width bins on [0, 1]."""
    if not pairs:
        return 0.0
    totals = [[0, 0.0, 0] for _ in range(bins)]  # count, confidence sum, right
    for conf, right in pairs:
        b = min(int(conf * bins), bins - 1)
        totals[b][0] += 1
        totals[b][1] += conf
        totals[b][2] += int(right)
    n = len(pairs)
    return sum(c / n * abs(r / c - s / c) for c, s, r in totals if c)


@dataclass
class TypeScore:
    asked: int = 0
    scored: int = 0
    right: int = 0
    unlabelled: int = 0
    outside_bar: int = 0
    failed: int = 0

    @property
    def accuracy(self) -> float | None:
        return self.right / self.scored if self.scored else None


@dataclass
class Report:
    cases: int
    unsent_cases: int
    questions: int
    scored: int
    macro: float | None
    pooled: float | None
    brier: float | None
    ece: float | None
    failed: int
    per_type: dict[str, TypeScore]
    unlabelled_reasons: dict[str, int]
    #: Types of ``QUESTION_TYPES`` with no scored question, left out of macro accuracy and reported.
    missing_types: list[str]
    #: Questions of types outside ``QUESTION_TYPES``, by type: counted, scored in nothing.
    other_types: dict[str, int]
    #: ``"<case index>:<question id>"`` -> right, for McNemar's test. Never printed.
    correct: dict[str, bool]

    def summary(self) -> dict[str, Any]:
        """The aggregate numbers only: nothing about any one case or question."""

        def r(x: float | None) -> float | None:
            return None if x is None else round(x, 6)

        return {
            "cases": self.cases,
            "unsentCases": self.unsent_cases,
            "questions": self.questions,
            "scored": self.scored,
            "macro": r(self.macro),
            "pooled": r(self.pooled),
            "brier": r(self.brier),
            "ece": r(self.ece),
            "failed": self.failed,
            "questionTypes": list(QUESTION_TYPES),
            "missingTypes": list(self.missing_types),
            "otherTypes": dict(sorted(self.other_types.items())),
            "perType": {
                t: {
                    "accuracy": r(s.accuracy),
                    "scored": s.scored,
                    "asked": s.asked,
                    "unlabelled": s.unlabelled,
                    "outsideBar": s.outside_bar,
                }
                for t, s in sorted(self.per_type.items())
            },
            "unlabelledReasons": dict(sorted(self.unlabelled_reasons.items())),
        }


def score(cases: Iterable[QuestionCase], answers: Mapping[int, CaseAnswers | Mapping[str, Any]]) -> Report:
    """Scores answers against the labels. ``answers`` maps a case's index to its answers."""
    per_type: dict[str, TypeScore] = {t: TypeScore() for t in QUESTION_TYPES}
    other: Counter[str] = Counter()
    reasons: Counter[str] = Counter()
    correct: dict[str, bool] = {}
    briers: list[float] = []
    pairs: list[tuple[float, bool]] = []
    n_cases = unsent = questions = failed = 0
    for case in cases:
        n_cases += 1
        if case.unsent:
            unsent += 1
        got = answers.get(case.index)
        held = got.answers if isinstance(got, CaseAnswers) else (got or {}).get("answers", {})
        options = {qid: list(q.get("criteria") or {}) for r in case.requests for qid, q in r.questions.items()}
        for qid, label in case.labels.items():
            questions += 1
            if label.type not in per_type:
                other[label.type] += 1
                continue
            t = per_type[label.type]
            t.asked += 1
            if label.label is None:
                t.unlabelled += 1
                if label.outside_bar:
                    t.outside_bar += 1
                reasons[label.reason or "unknown"] += 1
                continue
            answer = held.get(qid)
            if answer is None:
                t.failed += 1
                failed += 1
            right = is_right(label.form, label.label, answer)
            t.scored += 1
            t.right += int(right)
            correct[f"{case.index}:{qid}"] = right
            briers.append(brier(label.form, label.label, answer, options.get(qid, [])))
            pairs.append((confidence(label.form, answer), right))
    accuracies = [s.accuracy for s in per_type.values() if s.accuracy is not None]
    missing = [t for t in QUESTION_TYPES if per_type[t].scored == 0]
    scored = len(correct)
    return Report(
        cases=n_cases,
        unsent_cases=unsent,
        questions=questions,
        scored=scored,
        macro=sum(accuracies) / len(accuracies) if accuracies else None,
        pooled=sum(correct.values()) / scored if scored else None,
        brier=sum(briers) / len(briers) if briers else None,
        ece=ece(pairs) if pairs else None,
        failed=failed,
        per_type=per_type,
        unlabelled_reasons=dict(reasons),
        missing_types=missing,
        other_types=dict(other),
        correct=correct,
    )
