"""McNemar's test between two weight states on the same questions (pilot spec 5.4 and 6).

Only the discordant questions count: ``b`` is right under A and wrong under B, ``c`` the other way. Under the null
hypothesis each discordant question is a fair coin, so with ``n = b + c`` the exact two-sided p-value is
``min(1, 2 * P(X <= min(b, c)))`` for ``X ~ Binomial(n, 1/2)``. The exact test is used while ``n`` is below
``EXACT_BELOW``; above it, the chi-square statistic with continuity correction, ``(|b - c| - 1)^2 / n`` on one degree
of freedom, is close enough and cheap.
"""

from __future__ import annotations

import math
from collections.abc import Mapping
from dataclasses import dataclass

EXACT_BELOW = 50


@dataclass(frozen=True)
class McNemar:
    questions: int
    both_right: int
    both_wrong: int
    #: Right under A, wrong under B.
    a_only: int
    #: Right under B, wrong under A.
    b_only: int
    method: str
    statistic: float | None
    p: float

    def summary(self) -> dict[str, object]:
        return {
            "questions": self.questions,
            "bothRight": self.both_right,
            "bothWrong": self.both_wrong,
            "aOnly": self.a_only,
            "bOnly": self.b_only,
            "method": self.method,
            "statistic": None if self.statistic is None else round(self.statistic, 6),
            "p": self.p,
        }


def exact_p(b: int, c: int) -> float:
    """The exact two-sided p-value for ``b`` and ``c`` discordant pairs."""
    n = b + c
    if n == 0:
        return 1.0
    k = min(b, c)
    # Sum in log space so large n doesn't underflow.
    logs = [math.lgamma(n + 1) - math.lgamma(i + 1) - math.lgamma(n - i + 1) - n * math.log(2) for i in range(k + 1)]
    top = max(logs)
    tail = math.exp(top) * sum(math.exp(x - top) for x in logs)
    return min(1.0, 2 * tail)


def chi_square_p(b: int, c: int) -> tuple[float, float]:
    """The continuity-corrected statistic and its p-value on one degree of freedom."""
    n = b + c
    if n == 0:
        return 0.0, 1.0
    stat = (abs(b - c) - 1) ** 2 / n if abs(b - c) >= 1 else 0.0
    return stat, math.erfc(math.sqrt(stat / 2))


def mcnemar(a: Mapping[str, bool], b: Mapping[str, bool], exact_below: int = EXACT_BELOW) -> McNemar:
    """Paired test of two states' right and wrong answers. Both must cover exactly the same questions."""
    if set(a) != set(b):
        raise ValueError("The two states were scored on different questions: McNemar's test needs the same ones.")
    both_right = both_wrong = a_only = b_only = 0
    for key, right_a in a.items():
        right_b = b[key]
        if right_a and right_b:
            both_right += 1
        elif not right_a and not right_b:
            both_wrong += 1
        elif right_a:
            a_only += 1
        else:
            b_only += 1
    n = a_only + b_only
    if n < exact_below:
        return McNemar(len(a), both_right, both_wrong, a_only, b_only, "exact", None, exact_p(a_only, b_only))
    stat, p = chi_square_p(a_only, b_only)
    return McNemar(len(a), both_right, both_wrong, a_only, b_only, "chi-square", stat, p)
