# Run B: the oracle check and untuned Laya's fp32 baseline (2026-12-30)

Laya 0.5.3, English checkpoint, base weights pinned by sha256 in the lead's config. torch 2.12.1, MPS, **fp32**, batch 16,
trimming on. Scored by the editing harness's own code (`harness score` and the gate's scorer), so these are the numbers
edits are judged against. Synthetic data only; no network.

## 1. Splits

| Split | Seed | Cases | Notes |
| --- | --- | --- | --- |
| practice | 0 | 2,000 | the editor's working split |
| dev | 0 | 400 | 35 repeats of practice dropped |
| reserved | sealed | 60 | the gate's split; sized so one scoring takes under 15 minutes |
| final, held-out | sealed | not drawn | drawn once, in Run D, at 400 each |

The three sealed seeds were drawn by `seal-init`; only their salted hashes were printed. The reserved split is 60 cases,
not the spec's starting 400. fp32 runs at about 14 questions a second on this machine, a case averages about 170–210
questions, and the spec caps a reserved run at 15 minutes (5.1). Each gate verdict scores reserved once (the "before"
state is cached), and 60 cases is still about 10,000 scored questions for the paired test.

## 2. Oracle check (spec 9, labeller bar)

A provider that answers every labelled question from its label, at p = 0.99 or 0.01, runs through the Controller on the
dev split (seed 0, 400 cases).

| Kind | Verdict |
| --- | --- |
| operations | 339 exact |
| reset | 5 exact |
| unsupported | 34 rejected |
| not-request | 22 safe abstentions |

0 unsafe, 100% exact on cases whose gold is ready, 0 misses. **Bar met.**

Unlabelled questions per type: `f` 10 of 9,766 (0.1%, `only-overlap`); every other type 0, except the two kinds the
owner put outside the bar (2026-12-10): `adds` 647 of 734 (`premise-false`) and `kind` 66 of 734 (`no-option`).
**Bar met.**

The owner's 100-label spot-check is in [`label-spot-check.md`](label-spot-check.md).

## 3. Baseline, untuned, fp32

Each split ran twice from a fresh load. **Both pairs match exactly** (every per-type number and every case's verdict).

| | dev (400) | reserved (60) |
| --- | --- | --- |
| questions scored | 70,010 | 9,927 |
| macro accuracy | 0.429 | 0.469 |
| pooled accuracy | 0.264 | 0.250 |
| Brier | 0.960 | 0.977 |
| ECE | 0.494 | 0.510 |
| end to end: exact | 11 | 5 |
| mismatch | 328 | 40 |
| rejected | 34 | 11 |
| safe abstention | 20 | 2 |
| unsafe | 7 | 2 |
| seconds per run | 5,237 / 5,670 | 975 / 703 |

The reserved first run includes the one-time question export; a gate scoring takes the second run's time, about 12
minutes. Dev matches Run A's mixed-precision numbers to three places (macro 0.429, the same verdict counts), so MPS's
fp16 autocast did not change Run A's answers in aggregate.

Per type, dev / reserved:

| type | dev | reserved |
| --- | --- | --- |
| dir | 0.960 | 0.956 |
| reading | 0.786 | 1.000 (1 question) |
| lit | 0.573 | 0.833 |
| f | 0.534 | 0.512 |
| outer | 0.500 | 0.500 (2) |
| val | 0.492 | 0.459 |
| kind | 0.370 | 0.353 |
| role | 0.223 | 0.215 |
| col | 0.131 | 0.126 |
| adds | 0.115 | 0.167 |
| bool | 0.036 | 0.034 |

## 4. Laya client against the harness (spec 9, client bar)

200 seeded dev questions went untrimmed through the real client, with trimming on, to a keyed laya-serve on loopback, one
question per request (so the server stays in fp32). **200 of 200** gave the same argmax as the harness. All 200 trimmed
bodies equal the harness's byte for byte, and all keep exactly the columns the question names. **Bar met.**

## How it was made

`baseline.py` (lead only) scores the base weights twice per split: dev through the harness's scorer and the bridge's
end-to-end verdicts, reserved through the gate's own `score_state`, whose result it caches as the empty stack's state.
`agree.ts` is the client check. `spotcheck.py` draws the spot-check sheet from the oracle's dev labels. `summary.json`
holds every number here; reserved holds only what the gate itself prints.
