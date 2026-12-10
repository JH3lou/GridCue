from __future__ import annotations

import json
from pathlib import Path

import pytest

from laya_harness.load import BaseMismatch, check_precision, load_agent, parse_case, read_question_cases
from laya_harness.score import QUESTION_TYPES, CaseAnswers, answer_case, ece, score

STATE = {
    "request": "sort shipments by amount, largest first",
    "clauses": [{"text": "sort shipments by amount, largest first"}],
    "columns": [{"id": "amount", "label": "Amount", "kind": "number"}, {"id": "region", "label": "Region", "kind": "enum"}],
    "view": {"sorts": [], "groupBy": []},
}
DIR = {"none": "No direction given", "asc": "Smallest, earliest, or A first", "desc": "Largest, latest, or Z first"}


def raw_case(index: int = 0) -> dict:
    return {
        "index": index,
        "id": f"case-{index}",
        "requests": [
            {
                "state": STATE,
                "questions": {
                    "c0_f0": {"type": "noul", "instructions": "Does the request step ask to sort the rows?"},
                    "c0_f1": {"type": "noul", "instructions": "Does the request step ask to hide columns?"},
                    "c0_col0": {"type": "noul", "instructions": "Does the request step refer to the grid column Amount?"},
                    "c0_dir": {"type": "choice", "instructions": "Which direction does it ask for?", "criteria": DIR},
                    "c0_adds": {"type": "noul", "instructions": "If it sorts, does it add another level?"},
                },
            }
        ],
        "labels": {
            "c0_f0": {"type": "f", "form": "noul", "label": True},
            "c0_f1": {"type": "f", "form": "noul", "label": False},
            "c0_col0": {"type": "col", "form": "noul", "label": True},
            "c0_dir": {"type": "dir", "form": "choice", "label": "desc"},
            "c0_adds": {"type": "adds", "form": "noul", "label": None, "reason": "premise-false", "outsideBar": True},
        },
    }


def answers(**by_id) -> CaseAnswers:
    return CaseAnswers(index=0, answers=by_id)


def test_a_noul_is_right_only_past_one_half_on_the_gold_side_and_a_choice_by_its_argmax():
    case = parse_case(raw_case())
    report = score(
        [case],
        {
            0: answers(
                c0_f0={"noul": 0.7},
                c0_f1={"noul": 0.5},
                c0_col0={"noul": 0.2},
                c0_dir={"choice": "desc", "probabilities": {"none": 0.1, "asc": 0.2, "desc": 0.7}},
                c0_adds={"noul": 0.9},
            )
        },
    )
    assert report.correct == {"0:c0_f0": True, "0:c0_f1": False, "0:c0_col0": False, "0:c0_dir": True}
    # f: 1 of 2; col: 0 of 1; dir: 1 of 1. Macro is their mean; pooled is 2 of 4.
    assert report.per_type["f"].accuracy == 0.5
    assert report.macro == pytest.approx((0.5 + 0.0 + 1.0) / 3)
    assert report.pooled == 0.5
    assert report.per_type["adds"].unlabelled == 1 and report.per_type["adds"].outside_bar == 1
    assert report.unlabelled_reasons == {"premise-false": 1}
    expected_brier = [2 * 0.3**2, 2 * 0.5**2, 2 * 0.8**2, 0.1**2 + 0.2**2 + 0.3**2]
    assert report.brier == pytest.approx(sum(expected_brier) / 4)


def test_a_question_laya_could_not_answer_counts_as_wrong():
    case = parse_case(raw_case())
    report = score([case], {0: answers(c0_f0={"noul": 0.9})})
    assert report.failed == 3
    assert report.correct["0:c0_f0"] is True
    assert report.correct["0:c0_dir"] is False


def test_ece_is_zero_when_confidence_matches_accuracy_and_large_when_not():
    assert ece([(1.0, True)] * 10) == pytest.approx(0.0)
    assert ece([(0.95, False)] * 10) == pytest.approx(0.95)
    half = [(0.55, True)] * 5 + [(0.55, False)] * 5
    assert ece(half) == pytest.approx(0.05)


def test_the_summary_carries_aggregates_only():
    case = parse_case(raw_case())
    summary = score([case], {0: answers(c0_f0={"noul": 0.9})}).summary()
    text = json.dumps(summary)
    assert "c0_f0" not in text and "sort shipments" not in text
    assert set(summary) >= {"macro", "pooled", "brier", "ece", "perType", "unlabelledReasons"}


def test_labels_and_requests_must_name_the_same_questions():
    raw = raw_case()
    del raw["labels"]["c0_dir"]
    with pytest.raises(ValueError, match="different questions"):
        parse_case(raw)


def test_macro_covers_the_eleven_types_and_reports_the_missing_ones():
    raw = raw_case()
    raw["requests"][0]["questions"]["c0_is1_0"] = {"type": "noul", "instructions": "Does it mean rows whose region is North?"}
    raw["labels"]["c0_is1_0"] = {"type": "is", "form": "noul", "label": True}
    report = score(
        [parse_case(raw)],
        {
            0: answers(
                c0_f0={"noul": 0.9},
                c0_col0={"noul": 0.9},
                c0_dir={"choice": "desc", "probabilities": {"desc": 1.0}},
                c0_is1_0={"noul": 0.1},
            )
        },
    )
    assert QUESTION_TYPES == ("f", "col", "val", "bool", "role", "kind", "adds", "dir", "lit", "reading", "outer")
    # `is` comes from an opt-in signal the pilot leaves off: counted apart, scored in nothing.
    assert report.other_types == {"is": 1}
    assert "0:c0_is1_0" not in report.correct
    assert report.missing_types == ["val", "bool", "role", "kind", "adds", "lit", "reading", "outer"]
    assert report.macro == pytest.approx((0.5 + 1.0 + 1.0) / 3)
    summary = report.summary()
    assert summary["missingTypes"] == report.missing_types and summary["questionTypes"] == list(QUESTION_TYPES)
    assert set(summary["perType"]) == set(QUESTION_TYPES)


def test_laya_answers_every_question_identically_in_any_batch_size(tiny_agent, tmp_path: Path):
    path = tmp_path / "q.jsonl"
    path.write_text("\n".join(json.dumps(raw_case(i)) for i in range(2)) + "\n")
    [case, _] = read_question_cases(path)
    runs = {size: answer_case(tiny_agent, case, batch_size=size).answers for size in (1, 2, 3, 64)}
    assert set(runs[64]) == set(case.labels)
    assert runs[1] == runs[2] == runs[3] == runs[64]
    for a in runs[64].values():
        if "noul" in a:
            assert 0 <= a["noul"] <= 1
        else:
            assert list(a["probabilities"]) == list(DIR)
            assert a["choice"] == max(a["probabilities"], key=a["probabilities"].get)


def test_laya_runs_in_fp32_only(tiny_base: Path, tiny_sha: str):
    import torch

    agent = load_agent(tiny_base, tiny_sha, "cpu")
    check_precision(agent)
    assert agent.dtype_for(1) == agent.dtype_for(1 << 20) == torch.float32
    agent.amp_enabled = True
    with pytest.raises(RuntimeError, match="fp32"):
        check_precision(agent)
    with pytest.raises(RuntimeError, match="fp32"):
        answer_case(agent, parse_case(raw_case()))


def test_a_base_that_is_not_the_pinned_one_does_not_load(tiny_base: Path):
    with pytest.raises(BaseMismatch, match="don't match"):
        load_agent(tiny_base, "0" * 64, "cpu")
    with pytest.raises(BaseMismatch, match="pinned"):
        load_agent(tiny_base, None, "cpu")


def test_a_question_laya_refuses_is_passed_on_and_the_rest_are_answered(tiny_agent):
    raw = raw_case()
    many = {f"opt{i}": f"option number {i} with a long description" for i in range(90)}
    raw["requests"][0]["questions"]["c0_val1"] = {"type": "choice", "instructions": "Which value?", "criteria": many}
    raw["labels"]["c0_val1"] = {"type": "val", "form": "choice", "label": "opt3"}
    out = answer_case(tiny_agent, parse_case(raw), batch_size=64)
    assert out.failed == ["c0_val1"]
    assert set(out.answers) == {"c0_f0", "c0_f1", "c0_col0", "c0_dir", "c0_adds"}
    assert out.to_json()["refused"] == ["c0_val1"]


def test_laya_answers_on_mps_where_the_mac_has_it(tiny_base: Path, tiny_sha: str):
    """torch 2.15.0 aborted on MPS under macOS 14.5 on the first encoder forward; the pinned torch must not. In fp32,
    MPS and the CPU agree on every pick."""
    import torch

    if not torch.backends.mps.is_available():
        pytest.skip("no MPS on this machine")
    case = parse_case(raw_case())
    on_mps = answer_case(load_agent(tiny_base, tiny_sha, "mps"), case)
    on_cpu = answer_case(load_agent(tiny_base, tiny_sha, "cpu"), case)
    assert set(on_mps.answers) == set(on_cpu.answers)
    for qid, a in on_mps.answers.items():
        b = on_cpu.answers[qid]
        if "noul" in a:
            assert a["noul"] == pytest.approx(b["noul"], abs=1e-3)
        else:
            assert a["choice"] == b["choice"]
