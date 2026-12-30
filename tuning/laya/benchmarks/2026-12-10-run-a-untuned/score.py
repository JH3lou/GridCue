"""Run A, step 6: untuned Laya's question accuracy on labelled, trimmed questions (spec 5.4 scoring).

Questions sharing an identical trimmed state are sent in one predict call. A noul is right when p(true) > 0.5 matches
the label; a choice when the argmax is the gold option. Unlabelled questions are counted, not scored.
Usage: python -I score.py <trimmed.jsonl> <checkpoint dir> <device> <out.json> [case limit]
"""
import json, math, os, sys, time
from collections import defaultdict
os.environ["HF_HUB_OFFLINE"] = "1"
from laya.agent import Agent

path, ckpt, device, out_path = sys.argv[1:5]
limit = int(sys.argv[5]) if len(sys.argv) > 5 else None
agent = Agent(os.path.expanduser(ckpt), device=device)

groups = defaultdict(dict)  # (case, state json) -> {qid: (question, record)}
cases = []
for line in open(path):
    r = json.loads(line)
    if r["case"] not in cases:
        if limit and len(cases) >= limit:
            break
        cases.append(r["case"])
    (qid, q), = r["body"]["questions"].items()
    groups[(r["case"], json.dumps(r["body"]["state"], sort_keys=True))][qid] = (q, r)

def p_true(a):
    for k in ("probabilities", "probs", "distribution"):
        if isinstance(a.get(k), dict):
            d = a[k]
            return d.get("true", d.get(True))
    if "probability" in a:
        return a["probability"]
    if "noul" in a and isinstance(a["noul"], (int, float)):
        return a["noul"]
    return None

def dist(a):
    for k in ("probabilities", "probs", "distribution"):
        if isinstance(a.get(k), dict):
            return a[k]
    return None

per_type = defaultdict(lambda: {"n": 0, "right": 0, "brier": 0.0, "unlabelled": 0})
rows = []
t0 = time.perf_counter()
calls = 0
for (case, _), qs in groups.items():
    state = next(iter(qs.values()))[1]["body"]["state"]
    res = agent.predict(state, {qid: q for qid, (q, _) in qs.items()})
    calls += 1
    for qid, (q, r) in qs.items():
        t = r.get("type", "?")
        if r.get("label") is None:
            per_type[t]["unlabelled"] += 1
            continue
        a = res["answers"][qid]
        if r["form"] == "noul":
            p = p_true(a)
            if p is None:
                raise SystemExit(f"no noul probability in answer keys {sorted(a)}")
            right = (p > 0.5) == bool(r["label"])
            brier = (p - (1.0 if r["label"] else 0.0)) ** 2
        else:
            d = dist(a)
            choice = a.get("choice") if d is None else max(d, key=d.get)
            right = choice == r["label"]
            brier = sum((v - (1.0 if k == r["label"] else 0.0)) ** 2 for k, v in d.items()) if d else float("nan")
        s = per_type[t]
        s["n"] += 1
        s["right"] += right
        s["brier"] += brier
        p_label = p if r["form"] == "noul" else (d or {}).get(r["label"])
        rows.append({"case": case, "id": qid, "type": t, "right": bool(right), "label": r["label"],
                     "p": round(p, 4) if r["form"] == "noul" else None,
                     "p_label": round(p_label, 4) if p_label is not None else None})
elapsed = time.perf_counter() - t0
types = {t: {"n": s["n"], "accuracy": round(s["right"] / s["n"], 4) if s["n"] else None,
             "brier": round(s["brier"] / s["n"], 4) if s["n"] else None, "unlabelled": s["unlabelled"]}
         for t, s in sorted(per_type.items())}
scored = [v for v in types.values() if v["n"]]
summary = {
    "checkpoint": ckpt, "device": str(agent.device), "cases": len(cases), "calls": calls,
    "questions_scored": len(rows), "seconds": round(elapsed, 1),
    "questions_per_second": round(sum(len(q) for q in groups.values()) / elapsed, 2),
    "macro_accuracy": round(sum(v["accuracy"] for v in scored) / len(scored), 4),
    "pooled_accuracy": round(sum(r["right"] for r in rows) / len(rows), 4),
    "by_type": types,
}
json.dump({"summary": summary, "rows": rows}, open(out_path, "w"))
print(json.dumps(summary, indent=1))
