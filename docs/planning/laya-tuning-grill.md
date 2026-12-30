# Tuning Laya for GridCue: grilling log

The owner asked how GridCue could fine-tune Laya's open weights so that GridCue reads requests well on any grid, on any page. The tuned model may use only the fields, filters, groupings and sorts that grid offers its User. It should learn the task, turning an Utterance into a View Plan over a View Schema, rather than one domain, one table shape or one grid library.

This log follows `.agents/skills/gridcue-planning`. The grill comes first, then a spec, then a plan. Nothing is trained and no product code is written until the owner approves both the spec and the plan.

## Facts gathered (2026-11-24)

The raw research is kept outside the repo. No API key was used and no model was called.

### What Laya is

- **Laya is not a TypeSafe model.** TypeSafe's models page lists only Jev (`jev-1.14.0`, `jev-1.13.0`, `jev-latest`, `jev-preview`). The word "laya" appears nowhere in `llms-full.txt`. TypeSafe has no Laya page, no Hugging Face models, and no Laya repo on GitHub. *Verified: docs.typesafe.ai/models.md, docs.typesafe.ai/llms-full.txt, typesafe.ai/sitemap.xml, the Hugging Face and GitHub APIs.* docs.typesafe.ai was reachable, so these come from the live docs, not from the SDK's types.
- **Jev is closed.** TypeSafe says Jev "is not fine-tuned or LoRA-adapted with customer data" and that "the same weights serve every account." GridCue cannot tune Jev. *Verified: docs.typesafe.ai/models.md.*
- **Who makes Laya.** Laya is a third-party model from Convai Innovations (`convaiinnovations/laya` on Hugging Face; code at github.com/NandhaKishorM/laya; PyPI `laya` 0.5.3). The Hugging Face repo was created on 2026-09-18 and is not gated. The typed-decisions dataset it trains on says it is "not affiliated with TypeSafe". *Verified: Hugging Face API, model card, PyPI.*
- **Licence: Apache-2.0** for the weights, the code and the dataset. Apache-2.0 allows commercial use, derived models, and redistribution of tuned weights. A redistribution must carry the licence and any NOTICE file and must mark the files it changed. The licence grants no trademark rights and sets no cap on users or revenue. *Verified: model card front matter, LICENSE.*
- **Two engines in one package.**
  - **Classic encoder.** `laya` has 421M parameters: ModernBERT-large (395M) plus a decision head with 2 transformer layers, an option-marker scorer and an act/escalate head. Its budget is 512 tokens per question (`head_max_len` 192). `laya-typed-decisions` uses the same encoder with 1,024 tokens. `laya-multilingual` has 322M parameters on mmBERT-base, with 1,024 tokens by default and up to 8,192. The weights are F16 safetensors. *Verified: model card.*
  - **The 0.5 "vegaml" engine.** A frozen LLM "reader" (0.8B to 27B) reads the input once, and a small trained decision engine on top picks the answer. It adds `abstain`, conformal `prediction_set`, `unbound` and `route`. It claims 73,728 tokens of context and images, audio and video input. `laya.Learner` learns from confirmed answers on a CPU "with no fine-tuning". *Verified as the card's claims.* **Unverified:** which LLMs serve as readers and under what licences.
- **Laya speaks Jev's protocol.** It generates no text. Each option is scored at its own `[MASK]`, and every question runs in one forward pass. Answers are typed `choice`, `score` and `noul` results with per-option probabilities and a confidence. `laya-serve` exposes `POST /v1/systemone` with the same request and response shape as Jev, "so existing TypeSafe clients work by changing their base URL". The server has no authentication unless `LAYA_API_KEY` is set, and it binds to `0.0.0.0` by default. *Verified as the card's claim; not run.*
- **Fine-tuning tools.** There is an official notebook for 2× T4 GPUs on Kaggle: build the data, train, fit calibration temperatures, evaluate. There is also an Apple Silicon (MPS) script. Both do a full fine-tune with "RLCD": proper-scoring-rule rewards with a GRPO-style update. The project gives no LoRA guidance. According to the card, fine-tuning the encoder on 300 rows takes 89 s on a 9 GB GPU. *Verified as the card's claims.*
- **The published numbers are all self-reported, and Jev's figures in them are third-party.**

  | Checkpoint or setting | Laya | Jev |
  | --- | --- | --- |
  | Base `laya` on typed-decisions | 0.362, below the 0.461 majority baseline | |
  | `laya-typed-decisions` after tuning | 0.766 | 0.727 (1.13) |
  | Banking77, classic encoder | 0.425 | 0.870 |
  | Banking77, vegaml after 4,928 rows | 87.5% | |
  | Calibration (ECE) of the shipped encoder | 0.466, then 0.081 after temperature fitting | |

  **Untuned Laya cannot be used for GridCue as it ships.** *Unverified: every number.*
- **Unverified risks.**
  - The licences of the ModernBERT-large and mmBERT backbones (believed to be Apache-2.0 and MIT).
  - Whether any of Laya's training labels came from Jev's outputs. TypeSafe's acceptable-use policy forbids deriving the data used to develop its services.
  - Laya's NOTICE file.
  - The preprint at DOI 10.20944/preprints202611.0781.v1, which was not read.
  - The project is two months old and led by one author. The star and like counts come from the APIs and were not checked.

### The paper the owner sent (arXiv 2611.21885v2, 18 Nov 2026)

- "Language Models Can Rewrite Their Own Weights" (UIUC, CMU, Rutgers, Princeton, Stanford, Yale). **It does not mention Laya.** It studies "self-rewriting": a model reads its own weights and hidden states in a Python session, writes edits with no gradient and no optimizer, tests them against its unedited self on the same problems and seeds, and then submits each edit or withdraws it. *Verified: read in full where relevant.*
- The models are Qwen3.5 at 2B, 4B, 9B and 27B, with thinking turned on and up to 16,384 tokens per answer. The task is math (3,000 DeepScaleR practice problems, with a held-out set). Only the 27B model improves itself: +6.6 points on 490 unseen problems in a paired test fixed in advance (p < 10⁻⁵). The 2B model makes no edit, and the 4B and 9B models break themselves. *Verified.*
- **What the gain is.** The largest gain comes from one uniform change: "it raises the time-step bias of every linear-attention layer by 0.5," so fewer answers run out of tokens. That fixes a general decoding failure, not new task knowledge. *Verified.*
- **The parts that carry over to GridCue** are its discipline, not its method:
  - a paired test with the same seeds;
  - an evaluation fixed before any edit;
  - an edit kept only when held-out problems support it, and withdrawn otherwise;
  - every change treated as a reviewable diff;
  - "confirmed by a person before it is used".

  This matches the existing rule that the bar is never lowered.

### GridCue today (`main` at d3f63b2, plus the unmerged `feat/query-check`)

- **The provider seam.** `IntentProvider.resolve(ResolutionRequest) → ResolutionResult`, in `packages/gridcue/src/core/resolution.ts`.
  - The request holds the Utterance, deterministic Clauses with their literals and Mentions, the closed candidates (families, and exposed columns with their kinds, operators, enum values, aliases, descriptions and value groups), and a small summary of the View State. It holds no rows.
  - The result is a set of picks with confidences per Clause.
  - **The protocol already matches rule 4, and the training input would be exactly this request.**
- **The Jev provider** (`packages/gridcue/src/server/jev.ts`) asks a fan-out of Noul and Choice questions for each Clause. Deterministic code compiles the answers.
  - `JevClient` is injectable: `createJevProvider({ client })`. A client pointed at `laya-serve` would send GridCue's existing questions to Laya **with no change to the package**.
  - The SDK is still loaded to build the questions.
  - The confidence thresholds (ADRs 0014 and 0015) are tuned against `jev-1.13.0`. They will not carry over to Laya.
- **The Server Handler** runs on edge runtimes (ADR 0011). A Laya model can't run inside a Worker, so the Host would run `laya-serve` (Python or ONNX) as its own service, and the provider would call it over HTTP from the Host's side. Rows and keys stay with the Host.
- **What a "wrong view" is** (`evals/run.ts`, `judge`): a ready plan where none was expected, or a ready plan whose operations differ from the expected view. That verdict is `unsafe`. A question or refusal where a view was expected is a safe miss (`mismatch`).
- **Every eval on `main` runs on one schema: the wealth fixture.** `feat/query-check` is 205 commits ahead and unmerged. It adds:
  - a second fixture (`ledger`);
  - about 90 eval files, including many held-out sets (dates, house terms, names, counts, can't-group, provider picks, not-requests);
  - a seeded `view-generator.ts`;
  - the Query Check itself, which holds a Host's Data Query to the rows GridCue would keep.

  Those two schemas are all the schema variety that exists today.

## Round 1: open decisions

Each decision has a recommended answer. Facts above are not up for decision.

1. **Laya is a third-party, Apache-2.0 model from Convai Innovations, not TypeSafe's, and it is two months old. Do we build on it?**
   *Recommended:* yes, as a measured experiment that ships nothing at first.
   - Pin an exact Hugging Face revision hash.
   - Check the backbone licences and the NOTICE file before any weights are shared.
   - Never describe it as TypeSafe's.

2. **Which Laya engine do we tune?**
   *Recommended:* the classic encoder (`laya`, 421M, ModernBERT-large) with a full fine-tune.
   - It is small enough that a full tune is cheap.
   - Its output is closed by construction, because each option is scored at a mask. No constrained decoding is needed and no out-of-set answer is possible.
   - It also has the project's documented tuning path.

   Measure the 0.5 vegaml engine (frozen reader plus trained head) only as a comparison arm, after its reader's licence is confirmed.

3. **What does Laya answer: GridCue's existing questions, or a whole resolution?**
   *Recommended:* the existing questions. The tuned model answers the same fan-out Noul and Choice questions that Jev answers today, through `laya-serve`'s Jev-compatible endpoint. The compiler, validation and preview stay exactly as they are, so "the model proposes, code decides" holds unchanged.

   The alternative arm is a decoder LLM that emits a whole `ResolutionResult` under grammar-constrained decoding. It is not recommended: it needs a larger model, loses per-question calibrated probabilities, and moves the compilation the compiler owns into the model.

4. **Where do training labels come from?**
   *Recommended:* only from the synthetic generator's own structured intent. The generator knows the gold Clause, families, columns, values and roles, so every question's label follows deterministically.
   - **Never use Jev's answers as labels**, because TypeSafe's acceptable-use policy forbids deriving its data.
   - Never let a model assign labels.
   - A model may paraphrase training Utterances for variety. Every paraphrase is checked by the deterministic parser, plus a sampled human review, for drift from its label.

5. **How do we hold out schemas and phrasings?**
   *Recommended:*
   - **Schema families.** Generate about 13: finance, ops, CRM, logistics, science, healthcare-synthetic, HR, retail, IoT, education, energy, media and gaming. Hold out 3 whole families. Vary the column kinds, sizes from 3 to 60 columns, naming styles (snake_case, camelCase, abbreviations, jargon labels, aliases), enum sizes, value groups, row nouns and entities, and restricted columns.
   - **Adapter capabilities.** Generate capability sets for the Rows Adapter, TanStack Table, AG Grid, and the Query Adapter's narrower sets (no grouping, one sort). Hold out the combinations.
   - **Phrasings.** Write held-out phrasings by a different method from the training ones: a separate template grammar plus cases the owner writes.
   - **Existing evals.** The wealth and ledger fixtures and every existing `evals/` case are never trained on. An n-gram decontamination check proves it.
   - **Thresholds.** Fit them on a dev split and freeze them before any held-out run.
   - **The gate.** 0 wrong views and 0 unsafe results on every held-out set, in two consecutive runs. Then no regression against the Mock Provider and Jev on the same cases. The bar never moves.

6. **Laya's encoder reads 512 tokens per question (1,024 for `laya-typed-decisions`), while a 60-column schema with aliases will not fit. May Laya's questions carry a trimmed state?**
   *Recommended:* first run a measurement spike, with no training, that counts tokens for GridCue's real questions over generated schemas.
   - If they overflow, the Laya questions carry only their own Clause and the columns relevant to that question. This is a subset of the already approved payload, so rule 4 still holds.
   - The longer-context checkpoints are the fallback.

7. **Where do we train, and at what budget?**
   *Recommended:* a rented single GPU (one A100 or H100, or a 24 GB card) for each training run, after a first smoke run on the owner's Mac with the MPS script. The data is synthetic, so no Host data leaves anywhere.
   - These are **estimates, not measured:** tens of thousands of Utterances, which make a few hundred thousand to two million question-answer pairs, then hours per run and roughly tens of dollars a run.
   - The spec should fix a cap on spending.
   - LoRA is not needed for a 421M encoder. Consider it only if per-Host deltas are ever wanted.

8. **How do we compare against Jev and the Mock Provider?**
   *Recommended:* one harness. `evals/run.ts` runs the full Controller on every set, and the generated schema families are added as new fixtures. For each provider, report exact, safe abstention, rejected, mismatch and unsafe. For each question, report accuracy, ECE and Brier score.
   - The arms are the Mock Provider, base Laya, tuned Laya, and (later) vegaml.
   - **Jev runs live only on the owner's explicit command** (`pnpm eval:live`), once the held-out sets exist.
   - Pairs use the same cases and seeds, following the paper.

9. **If it passes, what ships?**
   *Recommended:*
   - **In the repo:** the generator and the training recipe, outside the npm package, so `gridcue` gains no dependency.
   - **For Hosts:** a docs page showing `createJevProvider({ client })` pointed at a Host-run `laya-serve` (with `LAYA_API_KEY` set).
   - **Weights:** published on Hugging Face under Apache-2.0 with NOTICE, under a name that implies no TypeSafe or Convai endorsement, only after the gate passes and the owner signs off.
   - **New provider entry:** a named `createLayaProvider` with its own confidence defaults waits for evidence. It would need an ADR, because confidence defaults are ADR territory.

10. **Do we use the paper's self-rewriting as a tuning method?**
    *Recommended:* no.
    - It needs a 27B decoder that reasons, and smaller models broke themselves.
    - It found a general decoding fix on math, not task knowledge.
    - Laya's encoder cannot run such a session.

    Adopt only its discipline: paired tests, an evaluation fixed in advance, withdraw unless the held-out sets improve, and a person confirms before use.

11. **What does "any site, any page" mean?**
    *Recommended:* any Host's grid, on any page of that Host's own app. That is in scope, and the held-out schema families are what test it.

    Reading grids on pages the Host does not own, such as a browser extension, departs from AGENTS.md:
    - rule 4: the Host owns the data and the secrets;
    - rule 5: it works through the Host's integration;
    - the Host's ownership of the View Schema, so no closed candidate set exists.

    That would be a separate product with its own risk model, and it would need the owner's explicit decision and an ADR. It should not be part of this work.

12. **What do we build on?**
    *Recommended:* merge `feat/query-check` first and build the schema generator on its `view-generator.ts`, the ledger fixture and the held-out sets. Don't fork them from `main`, which has only the wealth schema.

## Owner's answers (round 1, 2026-12-03)

| # | Owner's answer, verbatim |
| --- | --- |
| 1 | yes |
| 2 | yes full fine tune of the weights |
| 3 | everything gridcue can do today, and to make it better |
| 4 | we are directly editing weights, see https://arxiv.org/pdf/2611.21885 also attached |
| 7 | run locally |
| 5, 6, 8–12 | Not answered. The owner asked for a check of whether they still hold. |

## Facts gathered for round 2 (2026-12-03)

- **The paper is now v3** (arXiv 2611.21885v3, 2 Dec 2026). The owner attached v3; round 1 read v2. The text length is unchanged, and the method and setup read the same. *Verified on the attached file. The two versions were not compared line by line.*
- **What "directly editing weights" means in the paper.**
  - An *editor* model runs a Python session with gradients and optimizers blocked. It reads the weights, runs paired tests and reads hidden states, and writes replacement tensors.
  - Most edits are directional: `W − α·u·uᵀ·W`, or a uniform bias shift.
  - Every tensor can be edited except the input embedding, the final norm and the output layer.
  - The editor generates with vLLM on a GPU, and its replies run to 12,000 thinking tokens. *Verified: Sec. 2, App. D.1.*
- **Only a 27B reasoning model could edit itself.** At 2B, 4B and 9B, models made no edit or broke themselves. In the earlier work (Takehi et al.), the editor was a frontier model editing a much smaller one. *Verified: Fig. 2, Fig. 6, App. B.*
- **Laya cannot edit itself.** It is a 421M encoder that generates no text and cannot reason or run a session. Directly editing Laya therefore needs a separate editor, as in Takehi et al., not self-rewriting. *Follows from the facts above.*
- **The paper's edits fixed a failure; they taught no new task.** The largest gain came from shifting one bias so fewer answers ran out of tokens. Untuned Laya scores 0.362 on typed decisions, below the 0.461 majority baseline. Getting from there to GridCue's bar is a task-learning gap that no paper result shows direct edits can close. *The paper's results are verified; Laya's number is self-reported.*
- **The owner's machine** is an Apple M3 Pro with 18 GB of unified memory and 25 GB of free disk (95% full).
  - Laya's forward passes run comfortably: about 0.85 GB of F16 weights.
  - A 27B editor needs about 54 GB in bf16, or roughly 16 GB at 4-bit before any context. With 12k-token thinking replies, it does not fit in 18 GB.
  - vLLM's GPU engine does not run on Apple Silicon.
  - A gradient full fine-tune of the 421M encoder (weights, gradients and Adam state are about 7 GB in fp32, before activations) probably fits.

  *The machine specs are verified; the sizes are estimates.*
- **`feat/query-check` has merged.** It shipped with 0.3.0. `main` now has the wealth and ledger fixtures, 64 eval sets and the view generator. **Round 1's decision 12 is settled by events.** *Verified: `origin/main` at 0ed287f.*

## Which round 1 questions still hold

| # | Status |
| --- | --- |
| 1, 2, 3, 7 | Answered. Decision 2's "full fine tune" and decision 4's "directly editing" pull in different directions; question 13 settles that. |
| 4 | Changed. Direct editing still needs graded practice problems and a held-out set, so the label question becomes "where do the grades come from". It folds into question 15. |
| 5 | Still open and more important. The paper relies on a practice set the editor uses and a held-out set it never sees. |
| 6 | Still open. Editing weights does not change the 512-token budget. |
| 8 | Still open, with one change. Laya's encoder is deterministic, so "same seeds" reduces to "same cases". |
| 9 | Still open, with a new shape. An edited model can ship as an edit script plus a diff against a pinned base. |
| 10 | Overturned by answer 4. Replaced by question 14. |
| 11 | Still open. |
| 12 | Settled: the branch merged. |

## Round 2: open decisions

13. **"Full fine tune" or "directly editing", or both?** A gradient full fine-tune and the paper's gradient-free editing are different methods.
    *Recommended:* both, in this order.
    1. A gradient full fine-tune teaches Laya the task.
    2. Paper-style direct editing, held to paired tests, repairs the specific failures that remain on held-out sets.

    Direct editing alone has no evidence for closing a task-learning gap of this size.

    If you want direct editing only, the recommendation becomes a pilot with a stop rule fixed in advance. For example: if three sessions don't lift the dev set off the untuned baseline, switch to the fine-tune.

14. **Who is the editor?** Laya cannot edit itself.
    *Recommended:* a Claude Code session as the editor, with every Laya forward pass, test and weight write on your Mac. This is the Takehi et al. setup. The data is synthetic, so nothing private leaves.
    - **A local open model as editor:** not feasible at 18 GB, and the paper shows models below 27B break what they edit.
    - **A rented GPU with a 27B editor:** contradicts "run locally".

15. **Where do the grades come from, and how are practice and held-out kept apart?**
    *Recommended:*
    - Grades come only from the synthetic generator's gold intents, never from Jev's answers and never from a model.
    - The editor sees only the practice split. Held-out schema families, phrasings and capability sets, and every `evals/` case, stay outside its session, as in the paper's protocol.
    - An edit is submitted only when a reserved split, which the editor can't read, agrees with its own tests.

16. **What does "make it better" mean, as a fixed target?**
    *Recommended:* all of these, on the same sets:
    - 0 wrong views and 0 unsafe results on every held-out set, in two runs in a row;
    - more exact plans than the Jev fan-out on the shared held-out sets;
    - no regression on any existing eval set.

    "Everything GridCue can do today" means every operation family and every eval set on `main` at 0.3.0: filters, sorts, groups, columns, pin, density, totals, counts, dates, house terms and the Query Adapter's limits.

17. **Must the gains stay inside GridCue's existing questions?** Making it better could also mean new questions that only Laya answers well.
    *Recommended:* yes, at first. Laya answers exactly the questions Jev answers, so the compiler, thresholds and comparison stay fixed. A new question waits for evidence and its own spec, as ADR 0014's questions did.

18. **Disk space.** 25 GB is free, and each full checkpoint is about 0.85 GB.
    *Recommended:* keep edits as scripts plus diffs against the pinned base, as the paper treats them like commits. Keep at most three full checkpoints. Free up space or use an external disk before the first fine-tune.

Round 1's questions 5, 6, 8, 9 and 11 are still open, with the recommendations above.

## Owner's answers (round 2, 2026-12-03)

| # | Owner's answer, verbatim |
| --- | --- |
| 14 | We can use fable or opus to edit layas weights :) |
| — | Commit and push the plan and all the groundwork, we will execute it later once I free up space |
| 13 | Let's start with direct editing to see if it can accomplish what we need. |
| 5, 6, 8, 9, 11, 15–17 | Not answered yet. |
| 18 | Settled by events: the owner freed disk space (see round 3's facts). |

The editor is a Claude model, Fable or Opus, working in a Claude Code session. Every Laya forward pass, test and weight write runs on the owner's Mac (question 14). Direct editing goes first, as a pilot (question 13). The fine-tune from answer 2 is the fallback if the pilot's stop rule triggers.

## Facts gathered for round 3 (2026-12-03)

- **Disk.** 63 GB is free after the cleanup, up from 25 GB. Question 18's space problem is gone. Its checkpoint policy still applies: edits as scripts plus diffs against a pinned base, and at most three full checkpoints. *Verified: `df -h`.*
- **The editor needs no API key.** The editor is a Claude Code session on the owner's subscription. It runs Laya through local Python. *Follows from answer 14.*
- **Nothing shows that direct edits can teach a task.** The paper's gains repaired a failure in a model that could already do the task. Untuned Laya scores below the majority baseline on its own typed-decision benchmark (self-reported). The pilot is what answers this. It needs a stop rule fixed before the first session, so a null result counts as a result.
- **The rules still require the owner's command for a live Laya run.** That includes a local one.

## Round 3: open decisions

19. **What is the pilot's stop rule?**
    *Recommended:* fix it before session 1.
    - **Baseline:** untuned Laya on GridCue's existing questions, measured on the dev split.
    - **Continue if:** after at most 3 editing sessions, question accuracy on the reserved split (which the editor can't read) rises by at least 10 points over untuned Laya. The rise must pass a paired test (McNemar, p < 0.01), with no new unsafe results.
    - **Otherwise stop:** run the full fine-tune from answer 2, then resume direct editing on top of it to repair what remains.
    - **Either way:** the pilot only decides whether direct editing continues. Question 16's target is the bar for shipping, and it doesn't move.

20. **How big is the pilot?**
    *Recommended:* smaller than the full plan, enough to show whether edits move Laya at all.
    1. **Measurement spike:** token counts for GridCue's questions, plus untuned Laya's scores on them (this also settles question 6).
    2. **Generator:** 5 schema families, 1 of them held out, with capability sets for the Rows Adapter and the Query Adapter.
    3. **Editor's reach:** every tensor except the input embeddings, following the paper's rule, with the editor choosing where to edit. Each edit is a script plus a diff, kept only if it passes paired tests on the practice split and the reserved split agrees.

    The full 13 families and every adapter come after the pilot passes.

21. **How do you give the command for Laya runs?**
    *Recommended:* approving the spec and plan does not start anything.
    - Each editing session and each held-out run starts when you say "go".
    - Runs are local only, on synthetic data.
    - Live Jev runs stay separate, behind `pnpm eval:live` and your explicit command.

22. **Do the remaining recommendations stand as written?**
    *Recommended:* yes for 5, 6, 8, 9, 11, 15, 16 and 17, with two changes from direct editing:
    - **15 matters most now:** the editor sees only the practice split.
    - **9 changes shape:** an edited model ships as edit scripts plus a diff against a pinned base.

## Owner's answers (round 3, 2026-12-08)

| # | Owner's answer, verbatim |
| --- | --- |
| 19–22 | All as recommended |

Every decision is now made. Question 22 carries 5, 6, 8, 9, 11, 15, 16 and 17 as recommended, with its two changes. The spec is `docs/superpowers/specs/2026-12-08-laya-direct-editing-pilot-design.md`.

## Decisions during the build (2026-12-10)

Building the generator raised three questions.

1. **Six GridCue core bugs the generator reproduced.** They are: "isn't X" keeps X; mixed sort directions in one part; an entity-word column placed after a named one; a chatty non-request that applies a filter; "then drop the filters" read as a sort; and "X and no X" on a yes/no column keeping one of them.
   *Recommended:* fix each on `main` in its own `fix(core)` PR, outside the pilot. Gold leaves them out until then.
2. **Questions with no true answer.** These are an `adds` question about a part that neither sorts nor groups, and a `kind` question about a pin, total, density or count.
   *Recommended:* leave them unlabelled, keep them out of the 10% bar, and report their raw shares.
3. **Pull requests.**
   *Recommended:* open them only when the owner asks.

| # | Owner's answer, verbatim |
| --- | --- |
| 1 | agree |
| 2 | agree |
| 3 | one or for both set of planning docs |

Answer 3 means one PR carries this log, the spec and the plan. The generator and client branches stay unopened. The spec's section 5.2 records answers 1 and 2.

## Facts gathered in Run A (2026-12-10)

Run A measured untuned Laya 0.5.3 (English checkpoint, pinned by hash) on the synthetic dev split, through a keyed laya-serve on loopback. *All verified on the owner's machine unless marked.*

- **Trimming is on (Q6).** Untrimmed dev states have a median of 856 tokens; 90% of questions overflow the English checkpoint's 512 and 62% overflow 1,024. Trimmed, the median is 150 and 14 of 70,733 questions overflow 512, all `lit`. Laya right-truncates without an error, so overflow would have silently changed the questions.
- **Untuned Laya says yes to almost everything.** Accuracy at GridCue's 0.5 reading is 43% averaged over the 11 question types and 26% pooled over 70,010 labelled questions. Column and role questions score 99% when the answer is yes and 4–21% when it is no, whether or not the request names the column anywhere. On the yes/no-column question it picks "neither" 1.8% of the time when that is the answer. Only the sort direction question does well (96%).
- **The probabilities still rank.** On a 40-case sample, AUC is 0.86 for role, 0.86 for the family questions and 0.75 for column questions, but the median p on a true "no" is 0.77–0.80. The first fault is the threshold and calibration, with weak separation underneath. This guides where the editor looks first; it does not move the bar.
- **End to end on 400 dev cases** (provider time limit raised so speed doesn't decide the verdict): untuned Laya gets 11 exact, 328 mismatch, 34 rejected, 20 safe abstentions and 7 unsafe. The Mock Provider gets 225, 125, 21, 19 and 10. Laya mostly fails closed: 278 of its mismatches end `unsupported`.
- **Speed.** On MPS in mixed precision, with the machine shared, Laya answers 9–12 questions a second; CPU is about 10× slower. A request takes 9.0 s at the median and 25 s at p90, past the Controller's default 8 s provider limit. A 15-minute reserved run fits about 11,000 questions. The harness scores in fp32, which is slower, so split sizes are set from Run B's fp32 baseline.
- **Setup facts the build now depends on.**
  - torch 2.15.0 aborts on MPS on macOS 14.5; 2.12.1 works.
  - Since 0.5.0, `laya.Agent()` with no checkpoint loads a 0.8B decoder instead; every call passes the local checkpoint path.
  - laya-serve takes at most 64 questions a request, and its default 16 admission slots fill with slow requests and return 503. Run with `LAYA_MAX_CONCURRENT=64` and one warm-up call; the first call on a fresh server took about 5 minutes.
  - On MPS, a forward pass of 5 or more rows runs in fp16.
  - The checkpoint's temperature for choices with 11 or more options is invalid and clamped, so those choices are uncalibrated.
- **A wording slip in today's questions.** `jev.ts` builds "Does The request step …" with a capital T mid-sentence. Jev and Laya both read it. The pilot keeps the question set fixed, so this is noted, not changed.

## Decisions after Run A (2026-12-30)

Run A's report raised four questions.

1. **Run B,** the oracle check and the fp32 baseline. *Recommended:* go.
2. **A value-only aside** ("Just border was a topic at lunch!") still filters, because GridCue's Jev client drops Jev's "no change" answer. *Recommended:* an ADR to pass "no change" through, then its own `fix(core)` PR.
3. **The tuning code branches** have no PRs. *Recommended:* keep them unopened until the pilot shows a result.
4. **"Does The request step …"**, a capital T mid-sentence in every Jev question. *Recommended:* leave it during the pilot so the question set stays fixed, and fix it afterwards.

| # | Owner's answer, verbatim |
| --- | --- |
| 1 | Rub B: go |
| 2 | Agree that Just border was a topic at lunch! Should be no change and pls fix |
| 3 | Create draft PRs for the tuning code branches so we have remote copies of our progress |
| 4 | Agree on 4 |

The owner also asked for the untuned benchmarks in the repo, with a PR showing progress (#77). Answer 3 overrides the plan's "no PR until asked" for the tuning branches: they are open as drafts (#74 to #76).
