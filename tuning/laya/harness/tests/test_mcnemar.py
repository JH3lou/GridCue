from __future__ import annotations

import math

import pytest

from laya_harness.mcnemar import chi_square_p, exact_p, mcnemar


def binomial_two_sided(b: int, c: int) -> float:
    n, k = b + c, min(b, c)
    return min(1.0, 2 * sum(math.comb(n, i) for i in range(k + 1)) / 2**n)


@pytest.mark.parametrize(("b", "c"), [(0, 0), (0, 1), (1, 1), (0, 5), (2, 9), (10, 3), (7, 7), (30, 12)])
def test_the_exact_p_value_is_the_two_sided_binomial(b: int, c: int):
    assert exact_p(b, c) == pytest.approx(binomial_two_sided(b, c), rel=1e-12)


def test_known_values():
    # Six discordant pairs all one way: 2 * (1/2)^6.
    assert exact_p(0, 6) == pytest.approx(0.03125)
    stat, p = chi_square_p(30, 10)
    assert stat == pytest.approx((20 - 1) ** 2 / 40)
    assert p == pytest.approx(math.erfc(math.sqrt(stat / 2)))


def test_only_discordant_questions_count():
    a = {"q1": True, "q2": True, "q3": False, "q4": False, "q5": True}
    b = {"q1": True, "q2": False, "q3": True, "q4": False, "q5": False}
    result = mcnemar(a, b)
    assert (result.both_right, result.both_wrong, result.a_only, result.b_only) == (1, 1, 2, 1)
    assert result.method == "exact"
    assert result.p == pytest.approx(binomial_two_sided(2, 1))


def test_many_discordant_questions_use_the_chi_square():
    a = {f"q{i}": i < 70 for i in range(100)}
    b = {f"q{i}": i >= 30 for i in range(100)}
    result = mcnemar(a, b)
    assert result.method == "chi-square"
    assert result.a_only == 30 and result.b_only == 30
    assert result.p == pytest.approx(1.0)


def test_states_scored_on_different_questions_are_refused():
    with pytest.raises(ValueError, match="different questions"):
        mcnemar({"q1": True}, {"q2": True})
