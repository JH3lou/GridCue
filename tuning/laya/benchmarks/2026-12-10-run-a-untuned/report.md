# Run A: the untuned Laya spike (2026-12-10)

Laya 0.5.3, English checkpoint (ModernBERT-large, 421M, max_len 512), pinned by sha256 (`summary.json`, `laya.files`).
torch 2.12.1 (2.15.0 aborts on MPS on macOS 14.5). Synthetic data only. Loopback, keyed laya-serve; no network.

## 1. Tokens (spec Q6: trimming)

| | state p50 | over 512 | over 1,024 |
| --- | --- | --- | --- |
| evals, untrimmed | 400 | 2.5% of questions (`kind` 99%) | 0 |
| dev, untrimmed | 856 (max 1,627) | 90% | 62% |
| dev, trimmed | 150 (max 729) | 14 of 70,733 (all `lit`) | 0 |
| evals, trimmed | – | 0 | 0 |

Decision: trimming is on. Untrimmed dev states don't fit the English checkpoint, and Laya right-truncates silently
except in `usage.truncated_questions`.

## 2. Protocol

- No key or a wrong key gets 401. Answers bridge through `toJevAnswers` unchanged.
- CPU and MPS give the same answers (`c0_f0` 0.8406).
- Server limits: 64 questions per request; admission semaphore default 16 (`LAYA_MAX_CONCURRENT`). Slow or abandoned
  requests hold slots and later calls get 503, which `jev.ts` reports as "Jev request failed". Run with 64.
- The first call on a fresh server took about 307 s (past Node fetch's 300 s header limit). Warm up before timing.
- `laya.Agent()` with no checkpoint defaults to the vega-U decoder since 0.5.0: always pass a local path.
- `choice:11+` ships an invalid temperature (0.10, clamped to 0.5): those choices are uncalibrated.

## 3. Question accuracy, untuned (dev, 396 cases, 70,010 labelled questions, MPS mixed precision)

Macro 0.429, pooled 0.264.

| type | n | accuracy | Brier |
| --- | --- | --- | --- |
| dir | 693 | 0.960 | 0.167 |
| reading | 28 | 0.786 | 0.348 |
| lit | 75 | 0.573 | 0.492 |
| f | 9,756 | 0.535 | 0.333 |
| outer | 26 | 0.500 | 0.367 |
| val | 2,134 | 0.493 | 0.701 |
| kind | 668 | 0.370 | 0.803 |
| role | 43,191 | 0.223 | 0.501 |
| col | 11,834 | 0.131 | 0.543 |
| adds | 87 | 0.115 | 0.699 |
| bool | 1,518 | 0.036 | 1.461 |

Raw answers were checked against labels by hand; the parsing is right. The failure is a strong yes bias:

| type | label | accuracy |
| --- | --- | --- |
| col | true | 0.989 |
| col | false, column named in another step | 0.044 |
| col | false, column named nowhere | 0.048 |
| role | true | 0.989 |
| role | false | 0.16–0.21 |
| f | true / false | 0.935 / 0.506 |
| bool | "none" / a side | 0.018 / 0.651 |

The probabilities still rank (40-case sample, 8,290 questions): AUC role 0.864, f 0.857, col 0.751. Median p for a
false label is 0.77–0.80 on role and col. So the untuned model's main fault is calibration and threshold, with real
but weak separation underneath. The pilot target is unchanged (accuracy at the fixed 0.5 reading GridCue uses); this
only tells the editor where to look first.

## 4. Speed

- MPS, mixed precision, machine shared with other work: 8.95 questions/s over the full dev run (2 h 12 min); 12.2/s on
  the 40-case sample (2.35 calls/s, about 5.1 questions per call).
- CPU under the same load: about 10× slower than MPS.
- A reserved run of 15 minutes fits about 11,000 questions (about 60 cases) on MPS. fp32 (the harness's policy) will
  be slower; time it in Run B's baseline before fixing split sizes.

## 5. End to end, dev, 400 cases

| provider | exact | mismatch | rejected | safe abstention | unsafe |
| --- | --- | --- | --- | --- | --- |
| Mock | 225 | 125 | 21 | 19 | 10 |
| untuned Laya | 11 | 328 | 34 | 20 | 7 |

Untuned Laya fails closed: 278 of its mismatches end `unsupported` and 50 ask a Clarification, so the yes bias reads
each step as several conflicting operations. 7 unsafe (6 operations, 1 not-request) against the Mock's 10.

Latency (provider time raised to 600 s so speed doesn't decide the verdict): p50 9.0 s, p90 25.2 s, max 39.8 s per
request on MPS, against the Controller's default `providerTimeoutMs` of 8,000. At the default, most requests would end
in a provider timeout on this machine. The pilot's verdicts must keep the raised limit, and latency is reported beside
them, never folded in.

## 6. What this changes

- Trimming on; torch pinned to 2.12.1; always pass a checkpoint path; run laya-serve with `LAYA_MAX_CONCURRENT=64`
  and a warm-up call.
- Split sizes come from fp32 timing in Run B, not from this mixed-precision run.

## How it was made

All data is synthetic: the generator's dev split at seed 0, and the recorded request bodies of `evals/`. Laya ran
locally on the pinned checkpoint at `~/laya-work/base`, in a uv environment with `laya[serve]==0.5.3` and
`torch==2.12.1`, with the Hugging Face hub offline. The end-to-end run used a keyed laya-serve on 127.0.0.1 with
`LAYA_MAX_CONCURRENT=64`, after one warm-up call.

1. `bodies.ts <dir> 400` records the exact `systemOne` bodies GridCue's Jev provider sends, with every question's label.
2. `trim.ts <dir>/dev-cases.jsonl <dir>/dev-trimmed.jsonl` writes each question trimmed, one body per question.
3. `python -I tokens.py <bodies.jsonl> <label>` measures sequences with Laya's own encoding path (section 1).
4. `python -I score.py <dir>/dev-trimmed.jsonl ~/laya-work/base mps <out.json> [cases]` scores questions (section 3).
   `python -I auc.py <out.json>` gives the ranking numbers from a run that kept probabilities (the 40-case sample).
5. `e2e.ts mock|laya <out.json> 400` runs the Controller and `judge` end to end (section 5).

`summary.json` holds every number in this report. Per-question rows stay local. Run B's fp32 baseline, scored by the
harness, supersedes these numbers for the pilot's decisions; this run measured the setup.
