"""McNemar's test between two weight states on the same questions (pilot spec 5.4 and 6).

Only the discordant questions count: ``a_only`` are right under A and wrong under B, ``b_only`` the other way. Under the
null hypothesis each discordant question is a fair coin, so with ``n = a_only + b_only`` the two-sided p-value is
``min(1, 2 * P(X <= min(a_only, b_only)))`` for ``X ~ Binomial(n, 1/2)``. It is always the exact binomial, summed in log
space so it stays exact and finite for any ``n``: the stop rule's p < 0.01 must not depend on an approximation.
"""

from __future__ import annotations

import math
from collections.abc import Mapping
from dataclasses import dataclass


@dataclass(frozen=True)
class McNemar:
    questions: int
    both_right: int
    both_wrong: int
    #: Right under A, wrong under B.
    a_only: int
    #: Right under B, wrong under A.
    b_only: int
    p: float

    def summary(self) -> dict[str, object]:
        return {
            "questions": self.questions,
            "bothRight": self.both_right,
            "bothWrong": self.both_wrong,
            "aOnly": self.a_only,
            "bOnly": self.b_only,
            "method": "exact binomial",
            "p": self.p,
        }


def exact_p(b: int, c: int) -> float:
    """The exact two-sided p-value for ``b`` and ``c`` discordant pairs."""
    n = b + c
    if n == 0:
        return 1.0
    k = min(b, c)
    logs = [math.lgamma(n + 1) - math.lgamma(i + 1) - math.lgamma(n - i + 1) - n * math.log(2) for i in range(k + 1)]
    top = max(logs)
    log_tail = top + math.log(math.fsum(math.exp(x - top) for x in logs))
    return min(1.0, math.exp(log_tail + math.log(2)))


def mcnemar(a: Mapping[str, bool], b: Mapping[str, bool]) -> McNemar:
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
    return McNemar(len(a), both_right, both_wrong, a_only, b_only, exact_p(a_only, b_only))
