"""Run B (lead only): untuned Laya's fp32 baseline on dev and reserved, each run twice; the two must match exactly.

Reserved runs through the gate's own scorer, so its numbers are what the gate compares edits against, and the result is
cached as the empty stack's state. Reserved per-case verdicts stay sealed: only aggregates are printed.
Usage (from tuning/laya/harness): uv run --frozen python -I ~/laya-work/runb/baseline.py dev|reserved
"""
import json
import shutil
import sys
import tempfile
import time
from pathlib import Path

from laya_harness import bridge
from laya_harness.gate import Gate, GateConfig
from laya_harness.load import apply_weights, check_base, iter_question_cases, load_agent, read_weights, weights_hash, write_jsonl
from laya_harness.paths import Work
from laya_harness.replay import stack_id
from laya_harness.score import answer_cases, score

which = sys.argv[1]
work = Work.from_lead_config()
weights = read_weights(check_base(work.base, work.base_sha256))
digest = weights_hash(weights)
out = Path.home() / "laya-work" / "runb"


def dev_run(n: int) -> dict:
    config = GateConfig.load(work)
    cases_file = work.root / "splits" / "dev" / "dev.jsonl"
    questions = work.root / "splits" / "dev" / "dev-questions.jsonl"
    agent = load_agent(work.base, work.base_sha256, config.device)
    apply_weights(agent, weights)
    t = time.perf_counter()
    cases = list(iter_question_cases(questions))
    answers = answer_cases(agent, cases, config.batch_size)
    report = score(cases, {a.index: a for a in answers})
    answers_file = out / f"dev-answers-{n}.jsonl"
    write_jsonl(answers_file, (a.to_json() for a in answers))
    e2e = bridge.verdicts(work, cases_file, answers_file, out / f"dev-verdicts-{n}.json", trim=config.trim)
    return {"seconds": round(time.perf_counter() - t, 1), "report": report.summary(),
            "verdicts": {str(k): v for k, v in e2e["verdicts"].items()}, "counts": e2e["counts"]}


def reserved_run(n: int) -> dict:
    gate = Gate(work)
    work.gate_state.mkdir(parents=True, exist_ok=True, mode=0o700)
    scratch = Path(tempfile.mkdtemp(prefix="baseline-", dir=work.gate_state))
    try:
        t = time.perf_counter()
        result = gate.score_state(weights, digest, scratch)
        seconds = round(time.perf_counter() - t, 1)
    finally:
        shutil.rmtree(scratch, ignore_errors=True)
    if n == 2:
        gate.cache(stack_id([]), result)
    return {"seconds": seconds, "report": result.report, "verdicts": {str(k): v for k, v in result.verdicts.items()},
            "counts": result.counts}


run = dev_run if which == "dev" else reserved_run
a, b = run(1), run(2)
same = a["report"] == b["report"] and a["verdicts"] == b["verdicts"]
summary = {"split": which, "weightsHash": digest, "runsMatch": same, "seconds": [a["seconds"], b["seconds"]],
           "report": a["report"], "counts": a["counts"]}
if which == "dev":
    (out / "dev-baseline.json").write_text(json.dumps({**summary, "verdicts": a["verdicts"]}, indent=1))
else:
    (work.sealed / "reserved" / "baseline.json").write_text(json.dumps({**summary, "verdicts": a["verdicts"]}, indent=1))
print(json.dumps(summary, indent=1))
sys.exit(0 if same else 1)
