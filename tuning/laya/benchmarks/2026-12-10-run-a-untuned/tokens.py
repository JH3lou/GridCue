"""Run A, step 4: token budgets with Laya's own encoding path (no forward pass).

For every recorded GridCue request body, builds each question's sequence exactly as
`Agent._encode_state` does for the English checkpoint (max_len 512, head_max_len 192), and records:
- whether the state was truncated, and how many tokens a whole sequence would need;
- whether the question's options lost their own spans to the head budget.
Usage: python -I tokens.py <bodies.jsonl> <label> [limit]
"""
import json
import os
import sys
from collections import Counter

os.environ["HF_HUB_OFFLINE"] = "1"
os.environ["TRANSFORMERS_OFFLINE"] = "1"

from laya.agent import Agent  # noqa: E402
from laya.common import build_sequence, encode_text, serialize_state  # noqa: E402

path, label = sys.argv[1], sys.argv[2]
limit = int(sys.argv[3]) if len(sys.argv) > 3 else None
base = os.path.expanduser("~/laya-work/base")
agent = Agent(base, device="cpu")
assert type(agent).__name__ == "Agent", type(agent)
max_len, head_max_len = agent.cfg["max_len"], agent.cfg["head_max_len"]

need_all, by_type_over, by_type_n, collapsed = [], Counter(), Counter(), Counter()
req_over512 = req_over1024 = reqs = 0
state_tokens = []
with open(path) as f:
    for i, line in enumerate(f):
        if limit and i >= limit:
            break
        rec = json.loads(line)
        body = rec["body"]
        state, questions = body["state"], body["questions"]
        ids = list(questions)
        internal = {q: agent._to_internal(questions[q]) for q in ids}
        sids = encode_text(agent.tok, serialize_state(state).replace(agent.tok.mask_token, " "), add_special_tokens=False)["input_ids"]
        state_tokens.append(len(sids))
        worst = 0
        for qid in ids:
            q = internal[qid]
            seq, markers, stats, sst = build_sequence(
                agent.tok, state, q, max_len, head_max_len, option_order=q.get("option_order"),
                state_ids=sids, return_stats=True, return_truncation_stats=True)
            need = len(seq) + sst["state_tokens_dropped"]
            need_all.append(need)
            worst = max(worst, need)
            t = qid.split("_", 1)[1].rstrip("0123456789_")
            by_type_n[t] += 1
            if sst["truncated"]:
                by_type_over[t] += 1
            if stats.get("options_distinct") is not None and stats["options_distinct"] < stats["options"]:
                collapsed[t] += 1
        reqs += 1
        req_over512 += worst > 512
        req_over1024 += worst > 1024

need_all.sort()
state_tokens.sort()
q = len(need_all)
pct = lambda xs, p: xs[min(len(xs) - 1, int(p * len(xs)))]
out = {
    "set": label,
    "requests": reqs,
    "questions": q,
    "checkpoint": {"max_len": max_len, "head_max_len": head_max_len},
    "state_tokens": {"p50": pct(state_tokens, .5), "p90": pct(state_tokens, .9), "max": state_tokens[-1]},
    "question_need": {"p50": pct(need_all, .5), "p90": pct(need_all, .9), "max": need_all[-1]},
    "questions_over_512": sum(n > 512 for n in need_all),
    "questions_over_1024": sum(n > 1024 for n in need_all),
    "requests_over_512": req_over512,
    "requests_over_1024": req_over1024,
    "truncated_share_by_type": {t: round(by_type_over[t] / by_type_n[t], 3) for t in sorted(by_type_n)},
    "options_collapsed_by_type": dict(collapsed),
}
print(json.dumps(out, indent=1))
