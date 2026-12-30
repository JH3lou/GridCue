from __future__ import annotations

import math
from fractions import Fraction

import pytest

from laya_harness.mcnemar import exact_p, mcnemar


def binomial_two_sided(b: int, c: int) -> float:
    """The exact p-value in rational arithmetic, as the reference."""
    n, k = b + c, min(b, c)
    tail = Fraction(sum(math.comb(n, i) for i in range(k + 1)), 2**n)
    return float(min(Fraction(1), 2 * tail))


@pytest.mark.parametrize(
    ("b", "c"),
    [(0, 0), (0, 1), (1, 1), (0, 5), (2, 9), (10, 3), (7, 7), (30, 12), (40, 20), (300, 240), (2000, 1850), (5, 900)],
)
def test_the_p_value_is_the_exact_two_sided_binomial_for_any_count(b: int, c: int):
    assert exact_p(b, c) == pytest.approx(binomial_two_sided(b, c), rel=1e-9)


def test_known_values():
    # Six discordant pairs all one way: 2 * (1/2)^6.
    assert exact_p(0, 6) == pytest.approx(0.03125)
    # Far in the tail, where an approximation would drift, the value stays positive and exact.
    tiny = exact_p(5, 900)
    assert 0 < tiny < 1e-200


def test_only_discordant_questions_count():
    a = {"q1": True, "q2": True, "q3": False, "q4": False, "q5": True}
    b = {"q1": True, "q2": False, "q3": True, "q4": False, "q5": False}
    result = mcnemar(a, b)
    assert (result.both_right, result.both_wrong, result.a_only, result.b_only) == (1, 1, 2, 1)
    assert result.p == pytest.approx(binomial_two_sided(2, 1))
    assert result.summary()["method"] == "exact binomial"


def test_many_discordant_questions_stay_exact():
    a = {f"q{i}": i < 70 for i in range(100)}
    b = {f"q{i}": i >= 30 for i in range(100)}
    result = mcnemar(a, b)
    assert result.a_only == 30 and result.b_only == 30
    assert result.p == pytest.approx(binomial_two_sided(30, 30))


def test_states_scored_on_different_questions_are_refused():
    with pytest.raises(ValueError, match="different questions"):
        mcnemar({"q1": True}, {"q2": True})
