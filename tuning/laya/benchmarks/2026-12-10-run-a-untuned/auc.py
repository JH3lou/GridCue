"""AUC and best-threshold accuracy per noul type, from a score.py result that holds per-question p."""
import json, sys
from collections import defaultdict
rows = json.load(open(sys.argv[1]))["rows"]
by = defaultdict(list)
for r in rows:
    if r.get("p") is not None:
        by[r["type"]].append((r["p"], bool(r["label"])))
def auc(xs):
    pos = [p for p, y in xs if y]; neg = [p for p, y in xs if not y]
    if not pos or not neg:
        return None
    wins = sum((a > b) + 0.5 * (a == b) for a in pos for b in neg)
    return wins / (len(pos) * len(neg))
def best(xs):
    ts = sorted({p for p, _ in xs})
    out = (0.5, sum((p > 0.5) == y for p, y in xs) / len(xs))
    for t in ts:
        acc = sum((p > t) == y for p, y in xs) / len(xs)
        if acc > out[1]:
            out = (t, acc)
    return out
for t, xs in sorted(by.items()):
    pos = sum(y for _, y in xs)
    a = auc(xs); th, acc = best(xs)
    at = sum((p > 0.5) == y for p, y in xs) / len(xs)
    ps = sorted(p for p, y in xs if not y); pp = sorted(p for p, y in xs if y)
    med = lambda v: v[len(v) // 2] if v else None
    print(f"{t:6} n={len(xs):5} true={pos:4} auc={a if a is None else round(a, 3)} acc@0.5={at:.3f} "
          f"best t={th:.3f} acc={acc:.3f} median p: false={med(ps)} true={med(pp)}")
