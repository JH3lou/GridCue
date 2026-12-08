# Laya Direct-Editing Pilot Implementation Plan

Status: approved by the owner on 2026-12-08 ("Yes go").

> **For agentic workers:** steps use checkbox (`- [ ]`) syntax. Each task names the model that runs it and the files it owns. Do not start a task whose "needs" are not done. A task marked **Run** calls Laya and starts only on the owner's "go".

**Spec:** `docs/superpowers/specs/2026-12-08-laya-direct-editing-pilot-design.md`. It was approved on 2026-12-08.
**Decisions:** `docs/planning/laya-tuning-grill.md`, rounds 1 to 3.
**Baseline:** `main` at 6c31e59, merged into `docs/laya-tuning-plan`.

## How the work is run

**Sub-agents, started by the lead.** Inside each PR the stages run in order:

1. **Build.** Tests first, then code, then the gate.
2. **Review.** The reviewer sees the diff and the spec section, nothing else.
3. **Gate.** `pnpm lint`, then `pnpm check`. PR 3 also runs the Python tests locally (`uv run pytest`).

**Models, chosen by what a mistake costs.**

| Work | Model | Why |
| --- | --- | --- |
| The labeller and the oracle check; the gate and the seal | Opus | A wrong label or a leaky gate makes every later number meaningless |
| Grammar B | Sonnet, in a fresh session that sees only spec 5.2 and the schema families | It must be written without sight of grammar A or any generated data (Q5) |
| Schema families, grammar A, the generator, the Laya client, the harness's loading and scoring | Sonnet | Well-specified work with tests to hold it |
| Every review | Opus | |
| Editing sessions | Fable or Opus, the owner's pick for each session | Q14 |

**Branches and order.** One concern per PR. Every PR adds to the `tuning/laya` package and touches nothing in `packages/`, `registry/`, `apps/`, `examples/` or `skills/`.

| PR | Branch | Title | Needs |
| --- | --- | --- | --- |
| 0 | `docs/laya-tuning-plan` | `docs(planning): the Laya tuning grill, pilot spec and plan` | The owner's approval of this plan (given 2026-12-08) |
| 1 | `feat/laya-generator` | `feat(tuning): a generator and labeller for Laya's practice data` | PR 0 |
| 2 | `feat/laya-client` | `feat(tuning): a JevClient for a local laya-serve` | PR 1 (stacked: it reuses the package) |
| 3 | `feat/laya-harness` | `feat(tuning): a gradient-free editing harness with a sealed gate` | PR 1 |
| 4 | `chore/laya-protocol` | `chore(tuning): fix the pilot's protocol and baseline` | PR 2, PR 3, Run A, Run B |

PRs are opened only when the owner asks. Until then each branch is pushed, with no PR.

**Runs, in order.** Each starts on the owner's "go":

| Run | What | Needs |
| --- | --- | --- |
| A | The measurement spike (spec 5.1) | PR 1, PR 2 |
| B | The oracle check and the baseline (spec 5.5) | Run A, PR 3 |
| C1–C3 | Editing sessions (spec 5.6) | PR 4 |
| D | The decision runs and report (spec 5.7) | The last session, or the stop rule being met |

**What the owner sees before a run.**
- Before Run A: `laya-serve`'s request-handling code, as read by the lead.
- Before Run B: the spike report, and any change to split sizes or trimming.
- Before each C session: the previous session's audit result.
- Before PR 4 merges: the oracle check's misses.

**Live runs.** None against Jev. Laya runs only locally, in the Runs above.

## PR 0: The planning record (`docs/laya-tuning-plan`)

### Task 0.1: Record (lead)
- [x] Rounds 1 to 3 of the grill and the owner's answers, verbatim.
- [x] The spec, marked approved.
- [x] This plan, approved by the owner on 2026-12-08.

## PR 1: Generator and labeller (`feat/laya-generator`)

Spec 4 and 5.2.

### Task 1.1: Package scaffold (Sonnet)
**Files:** `tuning/laya/package.json`, `tuning/laya/tsconfig.json`, `tuning/laya/vitest.config.ts`, `pnpm-workspace.yaml`, root `package.json` scripts, `.gitignore`.
- [ ] A private package, `@gridcue-internal/laya-tuning`, that depends on `gridcue` and `@gridcue-internal/evals` through `workspace:*`. Dev dependencies are pinned to the same exact versions `evals/` uses.
- [ ] `tuning/*` added to `pnpm-workspace.yaml`. Its `typecheck` and tests run under `pnpm check`.
- [ ] `.gitignore` covers `tuning/laya/.venv/` and `tuning/laya/out/`. No weights or generated data are ever written inside the repo.
- [ ] A package check confirms that nothing in `packages/gridcue` imports from `tuning/`.

### Task 1.2: Schema families (Sonnet)
**Files:** `tuning/laya/src/families/{crm,logistics,hr,retail,energy}.ts`, `tuning/laya/src/families/index.ts`.
- [ ] Each family is a pool of 30 to 60 synthetic columns with:
  - labels and kinds (string, number, date, boolean, enum);
  - aliases, enum values with value groups, and descriptions;
  - a row noun, entities, and at least three restricted columns.
- [ ] No column label or enum value copies the wealth or ledger fixtures. A test compares them.
- [ ] Energy is marked `heldOut: true`. Only the sealed-split code paths may draw from it.

### Task 1.3: Schemas and capability sets (Sonnet)
**Files:** `tuning/laya/src/schemas.ts`, `tuning/laya/test/schemas.test.ts`.
- [ ] `schemaFor(seed, family, style)` draws 3 to 60 columns in one of four naming styles: snake_case, camelCase, abbreviations, or jargon labels with aliases.
- [ ] Every drawn schema passes GridCue's schema validation. This is tested over 1,000 seeds.
- [ ] Capability sets:
  - **practice:** the Rows Adapter default, and the Query Adapter with `without: ["group.set"]` and `maxSorts: 1`;
  - **held-out only:** the Query Adapter with grouping and `maxSorts: 2`.

### Task 1.4: Gold requests (Sonnet)
**Files:** `tuning/laya/src/gold.ts`, `tuning/laya/test/gold.test.ts`.
- [ ] A starting view from `generateView`.
- [ ] Gold of 1 to 3 operations from `operationsFor` on a second generated view, kept only where `validatePlan` accepts them from the starting view.
- [ ] Unsupported gold (data edits, exports, navigation, workflow actions) and non-requests, each with its gold status.
- [ ] Determinism: the same seed gives byte-identical output (spec 9).

### Task 1.5: Grammar A (Sonnet)
**Files:** `tuning/laya/src/grammar-a/`, `tuning/laya/test/grammar-a.test.ts`.
- [ ] Renders gold into an Utterance, and records the span of each piece of gold.
- [ ] Covers every operation family in `FAMILY_TEXT`, both directions, literals of every kind, aliases, value groups, row-noun and entity readings, and the reversal wording that the `outer` question needs.
- [ ] Each rendered case becomes an `EvalCase`.

### Task 1.6: Grammar B (Sonnet, a separate session)
**Files:** `tuning/laya/src/grammar-b/` only.
- [ ] Started fresh. Its context is spec 5.2, the family files and the `EvalCase` type, and nothing from `grammar-a/` or any generated data.
- [ ] The same interface as grammar A, so the generator can switch between them.
- [ ] The lead checks that the session's file reads never touched `grammar-a/`, and records that in the PR.

### Task 1.7: Splits and decontamination (Sonnet)
**Files:** `tuning/laya/src/splits.ts`, `tuning/laya/src/cli.ts`, `tuning/laya/test/splits.test.ts`.
- [ ] `generate --split practice|dev|reserved|final|heldout --seed <n> --out <dir>`.
- [ ] Grammar A for practice, dev, reserved and final. Grammar B and the energy family for heldout.
- [ ] Drops any Utterance equal to an `evals/` Utterance after normalising, and reports 8-gram overlap with `evals/` for each split.
- [ ] `seal-init --dir ~/laya-work/sealed` draws random seeds for reserved, final and heldout, writes them there, and prints only their SHA-256 hashes.
- [ ] `final` is the spec's fresh reserved draw (spec 6). It is generated once, at Run D.

### Task 1.8: Labeller (Opus)
**Files:** `tuning/laya/src/labeller.ts`, `tuning/laya/test/labeller.test.ts`.
- [ ] Builds each case's request the way `evals/payloads.ts` does. A recording `JevClient` captures what `createJevProvider` (fan-out) would send, then throws, so no model is called.
- [ ] Labels every question from the gold by its ID pattern: `f`, `col`, `val`, `is`, `bool`, `role`, `kind`, `adds`, `reading`, `outer`, `lit` and `dir`.
- [ ] Labels attach to GridCue's own Clauses, matched by the renderer's spans. A question that can't be labelled gets `null`, with a reason.
- [ ] An unknown ID pattern fails the labeller, with a test for that.
- [ ] Per-type counts of unlabelled questions. The bar is at most 10% per type (spec 9).

### Task 1.9: Oracle check (Opus)
**Files:** `tuning/laya/src/oracle.ts`, `tuning/laya/test/oracle.test.ts`.
- [ ] An oracle `JevClient` answers each labelled question at p = 0.99 for the gold side and 0.01 for the other. Unlabelled questions get their most cautious answer: `none`, or 0.01.
- [ ] Runs every dev case through the tuning runner (spec 5.2), which builds the adapter and Controller the way `runCase` does, and through `judge`.
- [ ] The bar is 0 `unsafe` and at least 95% `exact` on ready cases. Every miss is listed with its cause.
- [ ] A 200-case version runs in `pnpm check`. The full dev split runs locally.
- [ ] The lead hands the owner 100 random labels to spot-check. 0 may be wrong.

### Task 1.10: Review (Opus), gate

## PR 2: Laya client (`feat/laya-client`)

Spec 5.3.

### Task 2.1: Client (Sonnet)
**Files:** `tuning/laya/src/laya-client.ts`, `tuning/laya/test/laya-client.test.ts`.
- [ ] A `JevClient` that sends `POST {baseUrl}/v1/systemone` with a bearer key read from the environment, never from a file in the repo.
- [ ] Refuses any `baseUrl` whose host isn't `127.0.0.1` or `localhost`.
- [ ] Maps `laya-serve`'s response to the shape `jev.ts` validates. The tests use recorded synthetic responses and a fake `fetch`.
- [ ] Trimming, off by default and turned on by Run A's finding:
  - one request per question;
  - the Utterance, the question's Clause and only the columns it names;
  - `columns[i]` and `clauses[p]` paths rewritten.

  A test checks that every rewritten question names the same label and Clause text.
- [ ] `provider.ts` exports `layaProvider(options)`, which is `createJevProvider({ client, model })` and nothing more.

### Task 2.2: Review (Opus), gate

## Run A: Measurement spike (on "go")

Spec 5.1. The lead runs it, with Sonnet for the setup.

- [ ] `~/laya-work/` created with `editor/`, `sealed/`, `edits/` (git init), `checkpoints/`, `reports/` and `base/`.
- [ ] Laya downloaded at a pinned revision, with its hash, LICENSE and NOTICE recorded.
- [ ] `uv` environment in `tuning/laya/harness/` (PR 3's lockfile, or a spike lockfile first), with `laya==0.5.3` hash-pinned.
- [ ] The lead reads `laya-serve`'s request handling and sums it up for the owner **before** starting the server.
- [ ] `laya-serve` on `127.0.0.1` with a random `LAYA_API_KEY` kept in `~/laya-work/.serve-key`, never in the repo.
- [ ] Protocol check: 20 real GridCue requests, 10 from `payloads.jsonl` and 10 generated, through `layaProvider`. Record any difference in shape.
- [ ] Token counts with Laya's tokenizer over every `payloads.jsonl` request, plus 500 generated schemas of 3 to 60 columns. Record overflow at 512 and at 1,024 tokens.
- [ ] Timing on MPS and CPU. Set split sizes so a reserved run takes 15 minutes or less.
- [ ] Untuned Laya and the Mock Provider on the dev split.
- [ ] Report written to `~/laya-work/reports/spike.md`. Its key numbers go into the grill log as "Facts gathered for the pilot". If the shapes can't be bridged, stop and bring it to the owner.

## PR 3: Editing harness (`feat/laya-harness`)

Spec 5.4.

### Task 3.1: Loading and scoring (Sonnet)
**Files:** `tuning/laya/harness/pyproject.toml`, `uv.lock`, `src/laya_harness/{load,score,mcnemar}.py`, `tests/`.
- [ ] Loads Laya at the pinned revision from `~/laya-work/base/`, then the accepted edit stack.
- [ ] Scores labelled questions in batches on MPS, with a CPU fallback. Reports macro, pooled and per-type accuracy, Brier and ECE.
- [ ] Paired McNemar's test between two weight states, run on the same questions.
- [ ] Tests run on a tiny random-weight model of the same architecture, so they need no download.

### Task 3.2: Edit replay (Opus)
**Files:** `src/laya_harness/replay.py`, `tests/test_replay.py`.
- [ ] Replays edit scripts in a fresh subprocess with grad mode off, and with `torch.autograd` and `torch.optim` imports blocked. Tests confirm that a script using either one fails.
- [ ] Refuses any write to the input-embedding tensors.
- [ ] Byte-identical weights across two replays, checked by hash.
- [ ] Checkpoints: keeps at most three, removing the oldest.

### Task 3.3: Gate and seal (Opus)
**Files:** `src/laya_harness/gate.py`, `src/laya_harness/audit.py`, `tuning/laya/EDITOR.md`, `tuning/laya/editor-settings.json`, tests.
- [ ] `gate <edit>`:
  1. replays the edit;
  2. scores the reserved split from `~/laya-work/sealed/`;
  3. runs its end-to-end cases through the TypeScript runner and `layaProvider`;
  4. accepts the edit only if macro accuracy doesn't drop and no case becomes `unsafe`;
  5. prints only the verdict and aggregate numbers;
  6. on acceptance, commits the edit to `~/laya-work/edits/`.

  It keeps a per-session count of submissions and refuses a sixth.
- [ ] `editor-settings.json` is copied to `~/laya-work/editor/.claude/settings.json` at setup. It denies Read, Grep, Glob and Bash access to `~/laya-work/sealed/`, the repo's `evals/` and `fixtures/`, and `tuning/laya/src/grammar-b/`.
- [ ] `audit <transcript.jsonl>` searches for sealed paths, sealed seeds and any reserved, final or held-out Utterance. Tests cover a clean transcript and a leaky one.
- [ ] `EDITOR.md`, the editor's brief, covers:
  - the task and the question types, with practice examples;
  - the harness commands;
  - the rules: no gradients, no input embeddings, no sealed data, at most five gate submissions;
  - the paper's discipline: a hypothesis before each edit, a paired test, and withdraw what doesn't help.

### Task 3.4: Review (Opus), gate

## Run B: Oracle and baseline (on "go")

- [ ] `seal-init`, then generate the practice, dev and reserved splits at the sizes Run A set.
- [ ] Oracle check on the full dev split, against the spec 9 bar. If it misses, fix the labeller or generator in PR 1's branch and run it again.
- [ ] Baseline: untuned Laya on dev and reserved, run twice. The two runs must match exactly.
- [ ] Client and harness agree on argmax for 200 sampled questions.

## PR 4: Protocol record (`chore/laya-protocol`)

### Task 4.1: `protocol.json` (lead)
- [ ] Records:
  - the Laya revision and hash, and the scoring code's commit;
  - the practice and dev seeds, plus SHA-256 hashes of the reserved, final and heldout seeds;
  - the split sizes and the trimming setting;
  - the stop rule, word for word from spec 6;
  - the baseline numbers;
  - the oracle check's result and its misses.
- [ ] Review (Opus), gate. After this merges, none of it changes during the pilot.

## Runs C1–C3: Editing sessions (each on "go")

- [ ] The owner picks Fable or Opus. The lead starts a Claude Code session in `~/laya-work/editor/` with the editor settings and `EDITOR.md`, using the `new-session` skill, so the owner can watch it through Remote Control.
- [ ] The session ends when the editor stops, or after its fifth gate submission.
- [ ] The lead runs `audit` on the transcript and reports to the owner: accepted edits, gate numbers, and the audit result. A hit voids the session's edits, which are reverted in `~/laya-work/edits/`.
- [ ] If the reserved numbers already clear the stop rule's lift, the lead may suggest going to Run D early. The owner decides.

## Run D: Decision (on "go")

- [ ] Generate the `final` split from its sealed seed, once. Score untuned and edited Laya on it, applying the stop rule exactly as written in `protocol.json`.
- [ ] The held-out split, once, for information.
- [ ] The Mock Provider, untuned Laya and edited Laya on the generated cases, plus every `evals/` set except the live-only ones. Report verdicts and per-question scores.
- [ ] `~/laya-work/reports/pilot.md`, and a "Pilot result" section in the grill log with the decision and its key numbers.
- [ ] **On a "no":** the next step is a grill round for the full fine-tune's spec.
- [ ] **On a "yes":** the next step is a grill round on reaching the ship bar (spec 8): the other eight families, TanStack Table and AG Grid capability sets, owner-written cases, and band fitting.

## Hit every surface

No entry point, UI, framework, adapter, Site page or agent skill changes.

`tuning/laya` is a private workspace package. Task 1.1's check keeps it out of `packages/gridcue`. Its TypeScript tests join `pnpm check`. The Python tests run locally only.

Failure paths:
- a gate rejection;
- a session voided by the audit;
- the spike stopping on a protocol mismatch;
- the stop rule.
