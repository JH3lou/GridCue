# Teaching Laya GridCue by editing its weights: pilot design spec

Status: approved by the owner on 2026-12-08 ("Go"). Answers in `docs/planning/laya-tuning-grill.md`.

**Date:** 2026-12-08
**Scope:** grill rounds 1 to 3 in `docs/planning/laya-tuning-grill.md`.
- Answers 1, 2, 3, 7 and 14 as given.
- Answer 13: direct editing first.
- Answers 19 to 22 as recommended. Answer 22 carries 5, 6, 8, 9, 11, 15, 16 and 17, with its two changes.
**Plan:** `docs/superpowers/plans/2026-12-08-laya-direct-editing-pilot.md`, written after this spec is approved.

This is the current best design. Every mechanism has an evidence bar in section 9, fixed before any code. A mechanism that misses its bar is reworked or removed, and the bar does not move. Approving this spec starts no Laya run (section 7).

## 1. Purpose

GridCue's Jev provider asks a fixed set of Noul and Choice questions about each Clause of a request. Laya is an open, Apache-2.0 encoder that answers questions in Jev's shape. Untuned, it scores below the majority baseline on its own benchmark (self-reported).

The owner chose to try paper-style direct weight editing first (arXiv 2611.21885), with Fable or Opus as the editor. No result yet shows that direct edits can teach a model a task, rather than repair one it already does. So this work is a **pilot that answers one question**: can a Claude editor, working without gradients, move Laya's answers to GridCue's questions far enough to be worth continuing?

Success means a clear yes or no under a stop rule fixed before the first session:

- **Yes:** direct editing continues toward the ship bar in section 8.
- **No:** the full fine-tune from answer 2 runs next, and editing resumes on top of it.

Either result is useful. A null result counts.

## 2. Decisions this spec builds on

| Decision | Source |
| --- | --- |
| Laya, Apache-2.0, may be tuned and the result shipped | Grill Q1, Q2 |
| The target is everything GridCue does today, and better | Grill Q3, Q16 |
| Direct, gradient-free editing first; the full fine-tune is the fallback | Grill Q2, Q13 |
| The editor is Fable or Opus in a Claude Code session; every Laya pass runs on the owner's Mac | Grill Q14, Q7 |
| Grades come only from the generator's gold. The editor sees only the practice split | Grill Q15 |
| Held-out schema families, phrasings and capability sets; existing `evals/` cases are never used for editing | Grill Q5 |
| Measure tokens first; trim each question's state only if it overflows | Grill Q6 |
| One harness (`evals/run.ts`), the same cases for every provider; Jev only on the owner's command | Grill Q8 |
| Laya answers exactly the questions Jev answers | Grill Q17 |
| "Any site, any page" means any Host's grid in the Host's own app | Grill Q11 |
| Edits are scripts plus diffs against a pinned base; at most three full checkpoints | Grill Q18, Q22 |
| The stop rule, the pilot's size, and how runs start | Grill Q19, Q20, Q21 |

## 3. Scope

### In

1. **A measurement spike** (5.1): set up Laya locally, count question tokens, and score untuned Laya.
2. **A schema and request generator with a question labeller** (5.2): five synthetic schema families, two phrasing grammars, gold View Plans and per-question gold answers.
3. **A Laya client** (5.3): a `JevClient` for a local `laya-serve`, so Laya runs through today's `createJevProvider({ client })` with no change to the package.
4. **The editing harness** (5.4): load, score, edit, replay, gate and log, in Python, with gradients blocked.
5. **The protocol record and baseline** (5.5): fixed and committed before session 1.
6. **Up to three editing sessions** (5.6), then a decision report (5.7).

### Out

- **Any change to `packages/gridcue`,** the registry, the Site, the examples or the agent skill. The pilot runs on today's public API.
- **The full fine-tune.** It is the fallback, with its own spec if the stop rule triggers.
- **The vegaml engine,** a `createLayaProvider` entry, new questions only Laya answers (Q17), and new confidence bands.
- **Shipping weights, or a Host docs page.** Both wait for the ship bar (section 8) and the owner's sign-off (Q9).
- **Jev runs.** The pilot compares against the Mock Provider only. Jev joins on the owner's command, through `pnpm eval:live` (Q8).
- **TanStack Table and AG Grid capability sets, the other eight schema families, and owner-written cases.** They come after a "yes" (Q20).
- **Pages a Host doesn't own** (Q11).

## 4. Where things live

| What | Where | Why |
| --- | --- | --- |
| Generator, labeller, Laya client, run scripts (TypeScript) | `tuning/laya/` in the repo, a private workspace package `@gridcue-internal/laya-tuning` | Q9: the recipe lives in the repo, outside the npm package. Adds no dependency to `gridcue` |
| Editing harness (Python) | `tuning/laya/harness/`, with `pyproject.toml` and a `uv.lock` pinning exact versions and hashes | The same recipe, reproducible |
| Editor brief | `tuning/laya/EDITOR.md` | Every session reads the same rules |
| Protocol record and baseline numbers | `tuning/laya/protocol.json` | Fixed in advance and visible in git history (5.5) |
| Base weights, checkpoints, edit scripts and diffs, run logs, reports | `~/laya-work/`, outside the repo; `edits/` is its own local git repo | Research output stays out of the repo. Edits are kept as commits, as the paper keeps them |
| Reserved and held-out seeds and data | `~/laya-work/sealed/` | The editor must not read them (5.4) |

`tuning/laya`'s TypeScript tests (generator, labeller, client) join `pnpm check`. They are fast and call no model. The Python harness doesn't run in CI, because CI has neither Laya nor its weights.

## 5. Units

### 5.1 Measurement spike

Runs on the owner's "go" (section 7).

1. **Pin Laya.**
   - Download `convaiinnovations/laya` at a fixed Hugging Face revision and record its hash. Check the LICENSE and NOTICE.
   - Install PyPI `laya==0.5.3` into an isolated `uv` environment with hashes.
   - Read `laya-serve`'s request handling before the first run, because it is third-party code.
2. **Serve safely.** Start `laya-serve` bound to `127.0.0.1` (its default is `0.0.0.0`), with `LAYA_API_KEY` set to a random local value that is never committed.
3. **Protocol check.**
   - Confirm `laya-serve` accepts GridCue's real requests: `noul` and `choice` questions with path references into `state`.
   - Confirm it returns per-option probabilities in the shape `jev.ts` reads.
   - Record any difference. If the shapes can't be bridged in the client, stop and bring it to the owner.
4. **Tokens.**
   - With Laya's own tokenizer, count tokens for every question GridCue sends: the existing `evals/` requests from `payloads.jsonl`, plus generated schemas of 3 to 60 columns.
   - Report how many overflow 512 tokens, and how many overflow 1,024.
   - This settles Q6. If any overflow, the client trims (5.3).
5. **Speed.**
   - Time Laya on MPS and on CPU.
   - Set each split's size so a reserved-split run takes 15 minutes or less.
   - Starting sizes, pending the spike: practice 2,000 requests, dev 400, reserved 400, held-out 400.
6. **Untuned scores.**
   - Score untuned Laya on the dev split: question accuracy (5.4), and end-to-end verdicts through the Controller.
   - Also score the Mock Provider on the same cases.

The spike writes a short report to `~/laya-work/reports/spike.md` and adds its key numbers to the grill log as facts.

### 5.2 Generator and labeller

**Schema families.** Each family is a hand-written pool of 30 to 60 synthetic columns:
- labels, kinds, aliases, enum values and value groups;
- descriptions, a row noun and entities;
- restricted columns.

The pilot uses five families:

| Role | Families |
| --- | --- |
| Practice, dev and reserved | CRM, logistics, HR, retail |
| Held out | energy |

None reuses the wealth or ledger fixtures, which stay as eval-only fixtures (Q5).

**Schemas.**
- A seed draws 3 to 60 columns from a family's pool.
- It also picks a naming style for the IDs and labels: snake_case, camelCase, abbreviations, or jargon labels with aliases.
- Every schema passes GridCue's own schema validation.

**Capability sets.**
- The Rows Adapter's default.
- A Query Adapter with `without: ["group.set"]` and `maxSorts: 1`.
- The Rows Adapter on a table that draws pins, density and totals (`renders: ["pinning", "density", "totals"]`), so those operations reach practice too.

The held-out set pairs the energy family with all three of these, plus one combination never used in practice: the Query Adapter with grouping allowed and `maxSorts: 2`.

**Gold.**
1. The seeded view generator (`packages/gridcue/test/view-generator.ts`) draws a starting View State within the schema's and grid's capabilities.
2. A request's gold is one to three operations, taken from `operationsFor` on a second generated view. They are kept only if `validatePlan` accepts them from the starting view. This lets the `adds`, clear and reset questions be tested against a real starting view.
3. The generator also draws unsupported requests (data edits, exports, navigation, workflow actions) and non-requests, each with its gold status.

No model assigns a label (Q15).

**Phrasings.** Two grammars render gold into Utterances:
- **Grammar A** renders the practice, dev and reserved splits.
- **Grammar B** renders the held-out split. A separate agent session writes it, without seeing grammar A or any generated data (Q5: "a different method").

The renderer records which span of the Utterance carries each piece of gold.

**Cases.**
- Each request becomes a case in the `EvalCase` shape (`evals/run.ts`), with its starting view, capabilities and gold `expect`, so `judge` judges it exactly as it judges today's sets.
- `runCase` only takes the named fixture schemas, so generated schemas are not added as fixtures. A small runner in `tuning/laya` builds the adapter and Controller from a schema given as data, the way `runCase` does, and calls `judge`.

**The labeller.**
1. It builds each case's request with GridCue's own code, the same way `evals/payloads.ts` does.
2. A recording `JevClient` captures the questions `createJevProvider` would send. No model is called.
3. It answers each question from the gold:
   - `f`: the Clause's family;
   - `col`, `role`: the Clause's columns and roles;
   - `val`, `bool`: its values;
   - `kind`, `adds`, `dir`, `lit`, `reading` and `outer` from the matching gold.

Labels attach to GridCue's own Clauses, matched by the renderer's spans.

**A label must be true to the words the model sees.** It is the answer that, given every other correct answer, makes GridCue's compiler build the gold plan, and it may not depend on anything the question doesn't show, such as which columns are visible. Where no option is true, the question is left unlabelled with a reason, and never guessed. Every reason is counted and reported. The reasons include:

| Reason | When |
| --- | --- |
| `span-split` | One operation's words run across two of GridCue's parts |
| `literal-unmatched` | GridCue read a literal that no gold words account for |
| `only-overlap` | "Show only a and b" both shows and hides, so the plain show and hide questions have no true answer |
| `premise-false` | A conditional question ("if it sorts or groups, does it add a level?") about a part that does neither |
| `no-option` | A `kind` question about a pin, total, density or count, which none of its options describes |

`premise-false` and `no-option` questions are not labelled. The compiler never reads the first, and the second has no true option. They sit outside the unlabelled bar (section 9), and their raw shares are reported with every run (owner, 2026-12-10).

The labeller reads question IDs such as `c0_f3` and `c0_col2`, which are internal to `jev.ts`. Its tests fail on any ID pattern they don't know, so a change in `jev.ts` stops the labeller loudly instead of mislabelling.

**Decontamination.** No generated Utterance may equal any `evals/` Utterance after normalising. The generator also reports 8-gram overlap with `evals/` for each split.

**Splits.** Seeds pick the splits.
- The practice and dev seeds are in `protocol.json`.
- The reserved, final and held-out seeds are drawn at setup, written only to `~/laya-work/sealed/`, and represented in `protocol.json` by their salted hashes. `final` is the fresh reserved draw the stop rule uses (section 6).
- No case of dev, reserved, final or held-out repeats a practice Utterance, and no held-out case repeats a dev one.

**GridCue bugs the generator finds.** Gold leaves out requests GridCue gets wrong today, each exclusion with its reason. Bugs it reproduces in GridCue's core are fixed on `main` in their own `fix(core)` PRs, outside the pilot (owner, 2026-12-10). The pilot then picks up the fix with the next pinned GridCue commit, and that exclusion comes out.

### 5.3 Laya client

A `JevClient` (`tuning/laya/src/laya-client.ts`) that sends `systemOne` requests to the local `laya-serve`, and returns its answers in the shape `jev.ts` already validates.

The pilot's provider is `createJevProvider({ client: layaClient, model: "<pinned revision>" })`, with the default fan-out strategy. The questions are therefore exactly Jev's (Q17), and nothing in `packages/gridcue` changes.

**Trimming, only if the spike finds overflow (Q6).**
- The client splits a request into one request per question.
- Each one keeps the Utterance, the question's own Clause and only the columns the question names, with its `columns[i]` and `clauses[p]` paths rewritten to the trimmed positions.
- This sends a subset of what rule 4 already allows.
- A test checks that every rewritten question still names the same column label and Clause text.

### 5.4 Editing harness

A Python package in `tuning/laya/harness/` that runs Laya directly, without HTTP, on labelled questions.

**Scoring.**
- **Question accuracy** is the share of labelled questions answered right. For a `noul`, right means p > 0.5 on the gold side. For a `choice`, it means the argmax is the gold option.
- The headline figure is the **macro** accuracy: the mean over question types (`f`, `col`, `val`, `bool`, `role`, `kind`, `adds`, `dir`, `lit`, `reading`, `outer`). This stops the many easy "no" answers to `f` and `col` questions from hiding everything else.
- It also reports pooled accuracy, per-type accuracy, Brier score and ECE (Q8).

**Edits.**
- An edit is a Python script that reads the pinned base plus earlier accepted edits, and writes replacement tensors.
- It may change any tensor except the input embeddings (Q20).
- The harness replays every edit in a fresh process, with `torch` grad mode off and `torch.autograd` and `torch.optim` imports blocked. An edit that tries to use them fails.
- Replaying the same scripts twice must give byte-identical weights, checked by hash.

**Paired tests.** The editor runs any test it likes on the practice split. This includes McNemar's test between two weight states on the same questions, which the harness provides.

**The gate.** `harness gate <edit>` is the only way an edit is accepted:
1. It replays the edit stack.
2. It scores the **reserved** split, read from `~/laya-work/sealed/`.
3. It accepts the edit when the reserved split agrees with the practice tests: macro accuracy is no lower than before the edit, and no reserved case's end-to-end verdict becomes `unsafe`.
4. It prints only the verdict and aggregate numbers, never questions, answers or Utterances.
5. On acceptance it commits the edit to `~/laya-work/edits/` and keeps at most three full checkpoints.

**Keeping the sealed data sealed.**
- The editor's Claude Code session runs in `~/laya-work/editor/`. Its settings deny reads of `~/laya-work/sealed/`, of the repo's `evals/` and `fixtures/`, and of grammar B, which renders the held-out phrasings.
- After each session, an audit script checks the session transcript for any sealed path, sealed seed or reserved Utterance. A hit voids that session's accepted edits.
- This is enforced by permission rules plus the audit, not by cryptography. The audit is what makes a breach visible.

### 5.5 Protocol record and baseline

Before session 1, these are committed in `tuning/laya/protocol.json`:
- the pinned Laya revision and hash;
- the commit of the scoring code;
- the split seeds, with sealed ones as hashes, and their sizes;
- the stop rule (section 6);
- untuned Laya's scores on the dev split and the reserved split.

The baseline is run twice, and the two runs must match exactly, because the encoder is deterministic. After this commit, none of it changes during the pilot.

### 5.6 Editing sessions

- **At most three sessions,** each started by the owner's "go". The owner picks Fable or Opus, and the session log records which.
- **Each session** reads `EDITOR.md`, works only on the practice split, and may submit at most **five** edits to the gate. The cap limits how much the reserved split can be fitted by trial and error.
- **The editor's brief** covers:
  - the task and the question types;
  - the harness commands;
  - the rules: no gradients, no input embeddings, no sealed data;
  - the paper's guidance: write a hypothesis before each edit, test it paired, and withdraw anything that doesn't help.

### 5.7 Decision and report

After the last session, or earlier if the stop rule is met:

1. Run the stop rule's check (section 6).
2. Run the held-out split **once**, for information only. It never feeds an edit.
3. Run the Mock Provider, untuned Laya and edited Laya on the same generated cases, plus every existing `evals/` set except the live-only ones. The verdicts are exact, safe abstention, rejected, mismatch and unsafe (Q8).
4. Write `~/laya-work/reports/pilot.md`, and record the decision, with its key numbers, in the grill log.

## 6. The stop rule (Q19)

Fixed in `protocol.json` before session 1.

- **Continue with direct editing if,** within three sessions, the accepted edit stack lifts **macro question accuracy by at least 10 points** over untuned Laya. Three checks must also hold:
  - McNemar's test on all labelled questions, pooled, gives **p < 0.01**;
  - **no case becomes `unsafe`** end to end that wasn't `unsafe` untuned;
  - all of it is measured on a **fresh reserved draw**: a second sealed seed, used once at the end of the pilot.
- **Otherwise:** stop, and write the full fine-tune's spec. Direct editing resumes later, on top of the fine-tuned model, to repair what remains.
- **Either way,** the pilot decides only whether direct editing continues. The ship bar in section 8 is unchanged.

**The fresh reserved draw is this spec's choice; the grill didn't decide it.** The gate uses the reserved split to accept edits, so up to 15 acceptances could fit it a little by trial and error. Measuring the stop rule on a draw no gate has seen removes that bias. It is still a reserved split the editor never reads.

## 7. How runs start (Q21)

- Approving this spec, or the plan, starts nothing.
- Building the generator, labeller, client and harness needs no model run, and goes ahead once the plan is approved.
- These steps each start only on the owner's "go":
  - the spike's Laya runs;
  - the baseline;
  - each editing session;
  - the final runs.
- Every run is local, on synthetic data. No API key is used. The editor is a Claude Code session on the owner's subscription.
- Live Jev runs stay behind `pnpm eval:live` and the owner's explicit command.

## 8. The ship bar, unchanged (Q16)

The pilot ships nothing. Before any tuned Laya ships, it must meet all of these, on freshly generated held-out sets that include owner-written cases:

- 0 wrong views and 0 unsafe results on every held-out set, in two runs in a row;
- more exact plans than Jev's fan-out on the shared held-out sets;
- no regression on any existing eval set.

## 9. Evidence bars

Each bar is fixed before its code exists.

| Mechanism | Bar | What would change it |
| --- | --- | --- |
| Generator | The same seed gives the same cases on any machine. Every schema and gold plan validates. 0 generated Utterances equal an `evals/` Utterance | A validation failure means a generator bug, fixed at the source |
| Labeller | **An oracle check.** A provider that answers every labelled question from its label, at p = 0.99 or 0.01, runs through the Controller on the dev split. It gives 0 `unsafe` and at least 95% `exact` on cases whose gold is ready. Every miss is listed with its cause. The owner spot-checks 100 labels, and 0 may be wrong | Below 95% means the labels or the generator disagree with the compiler. Fix them before any Laya run. This is also the ceiling any provider can reach on these cases |
| Unlabelled questions | At most 10% of questions are unlabelled, per type, not counting `premise-false` and `no-option` (5.2). Those two are reported as raw shares | Above that, the renderer's spans need work before the baseline |
| Laya client | The client and the harness give the same argmax on 200 sampled questions. Trimmed questions name the same columns as the untrimmed ones | A mismatch blocks the baseline |
| Harness replay | The baseline run twice matches exactly. An edit stack replayed twice gives byte-identical weights | A mismatch blocks session 1 |
| Seal | The transcript audit finds 0 sealed paths, seeds or reserved Utterances in every session | A hit voids that session's edits |

## 10. Risks

- **Laya's numbers are self-reported.** The spike measures them on GridCue's questions before anything else depends on them.
- **`laya-serve` may not match Jev's shape exactly.** The client bridges small differences. Anything bigger goes back to the owner (5.1).
- **GridCue's confidence bands are tuned to Jev.** End-to-end verdicts use them unchanged, so edited and untuned Laya are compared on the same bands. Fitting bands for Laya waits for the ship work (Q5).
- **The labeller depends on `jev.ts`'s internal question IDs.** Its tests fail loudly on an unknown pattern (5.2).
- **The seal is a policy, not cryptography.** The audit makes a breach visible and voids the session (5.4).
- **Direct editing may not teach the task.** That is the pilot's question, and the stop rule answers it in at most three sessions.

## 11. Hit every surface

None of AGENTS.md's surfaces apply:
- no package entry point, UI, framework, adapter, Site page or agent skill changes;
- no protocol or provider interface changes, so no ADR is needed;
- no new glossary terms, since "editor", "practice split" and "reserved split" are used only here.

`tuning/laya` is a private workspace package. Its TypeScript tests run in `pnpm check`. Failure paths are the stop rule, the gate's rejection, and the session void.
