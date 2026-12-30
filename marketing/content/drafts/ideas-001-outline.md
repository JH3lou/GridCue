---
publication: ideas
number: 1
status: draft
owner_approved: no
---

# Ideas 001: outline

This outline replaces the structure of the revised draft (`ideas-001-intelligence-without-generation.mdx`), using the owner's feedback of 2026-12-30. Sections 1 and 2 pose the questions that set the outline, each with a proposed answer. Sections 3 to 6 are the outline itself, the evidence it may use, and how it should be written. Prose is written after the owner answers section 2.

## 1. The owner's feedback, as it shapes the outline

| Feedback | What the outline does |
| --- | --- |
| The vibe: the case for a hybrid, or for non-generative intelligence. "You're probably using generative reasoning for classification and extraction and paying the price." "The intelligence between intent and action" is good. | The thesis is the hybrid (Q1, Q2). The title and subtitle carry both halves (Q3). |
| Too focused on portfolio management | The opening spans sales pipelines, executive dashboards, marketing and prospecting, digital engagement, and developer trend dashboards. Wealth data appears only where a real run is quoted, and is labelled. |
| Choppy | Long sentences carry the argument, and short ones land a point. Comma lists replace bullets wherever the items don't need to stand apart (section 6). |
| Name more than Jev: Laya, Clef, Qwen, others | A section on the decision models available now (4.4), each with its maker, licence and status checked |
| A standalone solution, or a hybrid with generative AI, as in the single-line intent bar | Section 4.8, written as a pattern (Q7) |
| GridCue as one interpretation, and an invitation to apply the pattern elsewhere, including other projects | Sections 4.7 and 4.10 |
| The agentic operating system of the future bridges human judgment, extraction and classification models, generative models, and deterministic rules | The closing, 4.11 |
| Benefits: cost, speed, repeatability, traceability, consistency. GridCue runs on Jev or Laya, and a custom Laya is in progress. | Section 4.5 with evidence. Section 4.7 says exactly what runs today (Q9). |

## 2. Questions that set the outline

Each question tests the argument before any prose is written. The proposed answer is what the outline in section 4 assumes.

**Q1. What is the one sentence a reader should leave with?**
Proposed: *Most of the intelligence inside software is a choice among options the application already knows. Asking a generative model to write that choice out costs money, time and consistency, so give those steps to decision models and rules, keep generation for open-ended work, and keep the person in charge of what happens.*

**Q2. A case for non-generative intelligence alone, or for a hybrid?**
Proposed: **the hybrid, with non-generative intelligence as the half most teams are missing.** The evidence won't carry a pure case. On the one independent benchmark of decision models (Artificial Analysis, Decision Index v2, November 2026), the best general LLMs still score a few points higher than the best decision models. Where decision models win clearly is cost and time per task. A hybrid case is also what the single-line intent bar shows. A pure case would invite the first reply anyone would make, "but the LLM is more accurate", and lose it.

**Q3. Title and subtitle?**
Proposed: **"The Intelligence Between Intent and Action"**, subtitled **"You're probably paying a generative model to classify and extract. The case for decision models, rules and generation, each where it fits."**

| Option | For | Against |
| --- | --- | --- |
| The Intelligence Between Intent and Action | The owner likes it. It names the layer the essay is about, and it isn't a slogan. | Doesn't say "generation", so the contrast lives in the subtitle |
| Intelligence Without Generation | Distinctive, and echoes Brooks's "Intelligence Without Representation" | Argues the pure case Q2 rejects |
| You're Paying a Writer to Pick From a List | Sharp, and it states the cost | Reads like a blog post title, not an essay that will last |
| Not Everything Needs to Be Generated | Plain | Defensive, and weaker |

"Intelligence Without Generation" can become a section heading (4.3).

**Q4. Which example opens the essay?**
Proposed: **a sales pipeline**, because nearly every reader has seen one: "Show deals over $50k closing this quarter with no activity in two weeks, grouped by rep, oldest first." The next paragraph names the same kind of request in a marketing dashboard, an executive scorecard, an engagement report and a developer trends dashboard, to make the point that the shape is everywhere. The opening is **illustrative, not a quoted run**. GridCue's only demo data is wealth data, and no sales dataset exists. The first quoted run comes in 4.7, labelled with its dataset, provider and version. The opening still shows the step that matters: the application says what it will change before it changes anything.

**Q5. What is the strongest objection, and is it answered fairly?**
Proposed: *"LLMs are more accurate, they get cheaper every quarter, and one model is simpler to run than three."* The answer has its own section (4.9), and it concedes what's true:
- the accuracy gap is real on general benchmarks;
- it narrows or reverses when an encoder is fine-tuned on the task's own data (Bucher and Martini, 2024; Mathur et al., 2026);
- the cost and time gaps are one to two orders of magnitude on the independent index;
- behind a typed question, the model is swappable, so a team can start with an LLM and move a decision to a decision model when its volume justifies the change.

**Q6. How much GridCue?**
Proposed: **one section, about a fifth of the essay,** presented as "one interpretation of this way of working", plus a paragraph in the hybrid section. GridCue appears where it is the clearest example, as `EDITORIAL_STANDARDS.md` asks of Ideas. No install line, banner or sales ending.

**Q7. How do we use the single-line intent bar?**
`CLAIMS.md` says never to name, describe or show the private codebase used for Host testing, and that rule covers the bar. Proposed: **describe the pattern as a design ("consider a command bar that…"), not as a real deployment**, and take only the pattern from it:
- deterministic rules route most lines;
- a decision model breaks ties among the app's own options, and its answer counts only above a confidence level;
- a generative model handles open questions, reading records through its own permission-checked tools;
- a person is reached by an offer the user chooses;
- an answer from the chat opens back into the grid as a view the person can change;
- nothing is sent or applied without the person's click.

If the owner would rather say "an application we built GridCue into", that changes `CLAIMS.md` and needs the owner's explicit decision.

**Q8. Which numbers go in?**
Proposed: a few, each with its source and conditions in the sentence.
- **Independent:** Artificial Analysis, Decision Index v2: cost per million tasks, time per task, and the accuracy gap.
- **Research:** Thinking Machines on repeated outputs at temperature 0; JSONSchemaBench on structured output.
- **GridCue's own:** Jev's median of about 137 to 153 ms a request on a nine-column synthetic schema, from September 2026.
- **Vendor figures:** Cloudflare's numbers for Clef, and the GLiNER2 and SetFit claims, appear only as "Cloudflare reports…".

No GridCue accuracy figure: it belongs in a Blog post with its full scope. (Round 1, Q12, "if value additive".)

**Q9. What exactly can be said about Laya, Clef and the custom Laya?**
Proposed wording, each checked against the repo:
- *GridCue's first provider is Jev.* Shipped.
- *GridCue's Jev provider accepts any client that speaks Jev's protocol, and Laya and Clef both serve that protocol.* The provider's `client` option is on `main`. Laya's server is described on its model card, and our harness has run it locally. Clef's compatibility is Cloudflare's claim, and GridCue hasn't been run on Clef.
- *Laya's weights are open, which let us try something a closed model doesn't allow: we're running a pilot that edits Laya's weights to answer GridCue's questions.* This is PR #61 and its branches. Laya untuned isn't good enough yet: it got 11 of 400 synthetic requests exactly right, and it fails closed. Proposed: say "isn't good enough yet" without the number. The number belongs in the Blog post about the pilot.

Not allowed: "GridCue runs on Laya" as a present-tense capability, or any tuned-Laya result before the pilot reports one.

**Q10. How long, and how is it written?**
Proposed: 2,400 to 2,800 words, about 11 to 12 minutes, three figures, one bulleted list at most, and a Sources section. Section 6 gives the style rules.

**Q11. The closing vision uses the owner's words "seamless and intuitive". Keep them?**
VOICE.md bans "seamless". Proposed: keep the idea and drop the word. *"The agentic software we think is coming joins human judgment, decision and extraction models, generative models and deterministic rules, each doing the part it's best at, so the person feels one system that understands them, not four."*

## 3. The argument in one paragraph

Software is full of small judgments: which customer, which document type, which column, which workflow, whether to proceed or ask. Since 2023 the default way to make them has been a call to a generative model, with a prompt, a JSON shape, a parser and a validator, and teams pay for that in money, in seconds, in outputs that drift between runs and in decisions that are hard to trace. A newer class of models answers typed questions directly: they score a set of options the application declared and return a probability, without writing text. Combined with deterministic rules, a person's confirmation, and a generative model kept for the open-ended work, they make software that is cheaper, faster and easier to audit, without giving up what generation is good at. GridCue is one interpretation, built for data grids, and the same pattern applies wherever an application already knows what it can do.

## 4. Outline

Word budgets add up to about 2,650.

### 4.0 Front matter

Eyebrow `GRIDCUE / IDEAS / 001`. Title and subtitle as Q3. Description, under 160 characters: *Most intelligence in software is choosing among known options. Decision models, rules and generation each have a place, and that saves cost, time and trust.* Tags: `agentic-ux`, `model-architecture`, `semantic-decisions`.

### 4.1 Opening: the request (200 words)

- A sales lead types the pipeline request from Q4 above a grid of deals. The application answers by saying what it is about to do: filter by amount and close date, filter by last activity, group by rep, sort oldest first. Nothing changes until they apply it, and they can undo it.
- One sentence extends the scene. A marketing team asks its prospect list for accounts that opened three emails but never booked a call. An executive asks a scorecard for the regions that missed plan two months running. A platform team asks its dependency dashboard for the packages whose downloads doubled this quarter.
- The turn: somewhere between that sentence and that view, something had to understand the request. The question the essay asks is what kind of intelligence that took, and what it should cost.

### 4.2 You're probably paying a writer to pick from a list (300 words)

- How such a feature is usually built today, told as one flowing paragraph: describe the app in a system prompt, ask for JSON, parse it, validate it, retry when it fails.
- The ordinary tasks inside it, as a comma list rather than bullets: which customer, which document type, which amount and date, which workflow, which column, whether to proceed or ask. None of them needs new text. Each is recognition, classification, extraction or selection.
- What generation charges for that, with evidence:
  - tokens and seconds on every call;
  - outputs that differ between identical calls at temperature 0 (Thinking Machines: 80 distinct completions in 1,000);
  - structured output that still fails real schemas (JSONSchemaBench);
  - a decision whose reasons live in prose, if anywhere.
- Close: the question isn't whether a large model can do these tasks, because it can. It's whether generation is the right primitive for them.

### 4.3 Intelligence without generation (300 words)

- The intelligent switch statement: software is good at acting once it knows which condition holds, and the hard part has always been turning messy input into that condition.
- The bounded question: given the request, pick one of critical, high, normal, low, or not enough information. The application defines the answers, the model contributes judgment about meaning and a probability, and the code decides what happens next.
- What that buys at once: the answer is one of a known set, so there is nothing to parse; it carries a probability, so there is a threshold to set; and it is a named decision, so there is something to log.
- **Figure 1, `two-approaches`.** It needs one change from the spec: a generative row and a decision row, each ending in the application's check.

### 4.4 Decision models are already here (450 words)

Prose, not a catalogue: each family is one or two sentences, with the maker and licence stated once.

- **Typed decision models.**
  - TypeSafe's Jev, "the first System One model": closed weights, the same for every account.
  - Cloudflare's Clef and Clef-flash: Apache-2.0, post-trained from Qwen bases at 27B and 9B, returning "one logit per allowed option".
  - Convai Innovations' Laya: Apache-2.0, a 421M ModernBERT encoder with a decision head.
  - Nace.AI's Drex.

  The point to land: non-generative doesn't mean small or experimental. Clef is a 27B model from a large infrastructure company. Several of these models now share one request shape.
- **Extraction:** GLiNER and GLiNER2 (schema-driven, CPU-first), and NuExtract (text and documents to JSON).
- **Embeddings and routing:** Qwen3-Embedding (Apache-2.0, lists classification among its uses), and semantic-router (MIT), whose newer versions can hand a route to a decision model.
- **The older toolkit that still works:** fine-tuned encoders such as ModernBERT, SetFit's few-shot classifiers, and NLI zero-shot classification.
- The SLM position paper (Belcak et al.) and Anthropic's note on routing, as the context for why this is getting attention now.

### 4.5 What it buys you (450 words)

Five benefits, each given a paragraph rather than a bullet, each with evidence and a limit:

| Benefit | Evidence | Limit to state |
| --- | --- | --- |
| Cost | AA Decision Index v2: about $102 per million tasks for the top decision model, against $1,530 and $6,240 for two leading LLMs | Prices change. Give the date. |
| Speed | AA: 92 to 275 ms a task for decision models, against seconds for an LLM. GridCue's Jev requests had a median of about 137 to 153 ms (September 2026, nine-column synthetic schema). | Scope every figure |
| Repeatability | A typed answer feeds deterministic code, so the same decisions always build the same plan, preview and result | The model's own answers can still vary. Don't claim the model is deterministic. |
| Consistency | Reworded questions should get the same answer. AA's symmetry test found 67% to 91% across decision models. | Consistency is measured, not given. Say so. |
| Traceability | Each decision is a named question with options, a choice and a probability, and can be logged as one. In GridCue every plan carries that evidence, and audit events go to a handler the Host provides. | Audit is off until the Host passes a handler (C-AUDIT) |

Close with accuracy, honestly: general LLMs still lead on the independent index by a few points, and fine-tuned encoders beat zero-shot LLMs on specific tasks in the studies cited. A cascade or ensemble can have both (Mathur et al.: 97.5% F1 at 4.4% of the LLM's cost; FrugalGPT).

### 4.6 The interface is the answer (250 words)

- Chat isn't always the destination. Often the useful response is a change to what the application shows, in a form the person can inspect, refine, correct and undo.
- Horvitz (1999) on coupling automated services with direct manipulation. Amershi et al. (2019) on efficient correction and scoping services when in doubt.
- **Figure 2, `intent-to-action`.** It is redrawn for the sales request, and stays illustrative, because no run is quoted.

### 4.7 GridCue, one interpretation (400 words)

- Why grids make a good testbed: their capabilities are explicit (columns, types, filters, groupings, sorts), and they are everywhere, from CRMs and marketing lists to operations consoles and admin dashboards.
- How it works, in prose: deterministic parsing first; the provider picks among choices the application declared; code builds a typed view plan, checks it against the app's columns and permissions, writes the preview, and applies it atomically; every change can be undone. Use C-PREVIEW, C-CLOSED, C-ATOMIC and C-UNDO with their limits.
- The data boundary, in C-ROWS's wording.
- One real run, labelled: the wealth request and its preview from the current draft, and the variant that comes back with a question. State that it ran on the Mock Provider at 0.3.0 with synthetic wealth data, and that the Mock follows fixed rules. Re-run it on the version current at publication.
- Models: Jev first, the `client` option, Laya and Clef speaking the same protocol, and the open-weights pilot, in Q9's wording.
- Mention that it also runs with no model at all, on the rule-based Mock Provider, as a way to try it (C-KEYLESS). The Local Resolver isn't built, so don't mention it.

### 4.8 A bar that knows when to hand off (350 words)

- The hybrid, as a design (Q7):
  - rules route most lines;
  - a decision model settles ties among declared options above a confidence level, and the rules' result stands if it fails;
  - a view request becomes a preview;
  - an open question goes to a generative model that reads through its own permission-checked tools;
  - "talk to a person" becomes an offer the user chooses;
  - an answer in the chat opens back into the grid as a view.
- GridCue's part in it: when part of a request isn't a view change, GridCue says so with a category, such as navigation or a workflow action. The bar can then route it elsewhere instead of showing a refusal.
- **Figure 3, `one-capability-layer`.** It is redrawn as the router: rules, decision model, generative model and person, all ending at the same preview, apply and undo, or at a draft the person sends.
- Agents as a second kind of user, briefly: an agent could propose the same typed plan through the same rules. Say plainly that GridCue's path for that isn't built (`CLAIMS.md`).

### 4.9 The objection (250 words)

The answer from Q5, written as a fair exchange rather than a rebuttal. End with the practical version: ask the LLM first if you must, but put the decision behind a typed question, so you can move it later.

### 4.10 Taking the pattern into your own software (250 words)

- Five questions to ask of any feature, written as prose:
  - where you are generating a choice;
  - what the options are, and who declares them;
  - what happens when the model isn't sure;
  - who confirms before anything changes;
  - how it's undone.
- Others exploring nearby, each in a clause that says how it differs:
  - semantic-router (routing among declared routes);
  - CopilotKit (its controlled UI picks among registered components);
  - json-render and Google's A2UI (the model generates UI as data, within a catalogue);
  - AG Grid's AI Toolkit and MUI X's AI Assistant (the model generates the grid's state).

  Recheck each against its docs at publication. `CLAIMS.md` asks for a fresh check before any comparison.

### 4.11 Closing (150 words)

Q11's sentence about the agentic software to come. Then the question for developers: "where does this application need judgment, and what is the smallest kind of intelligence that can supply it?" End on the owner's line, "Sometimes all you need is a decision."

### 4.12 Sources

Every source in section 5 that the text cites, plus the note on how the quoted run was made.

## 5. Evidence register for this essay

V means checked on the primary page on 2026-12-30. U means not yet checked there. Every U is checked before the draft goes to review.

| Claim | Source | Status |
| --- | --- | --- |
| Clef and Clef-flash: Cloudflare, 2026-10-01, Apache-2.0, 27B and 9B on Qwen bases, "one logit per allowed option", "fully compatible with Jev and SystemOne" | blog.cloudflare.com/clef-decision-models, huggingface.co/cloudflare/clef | V. Recheck the base model names (Qwen3.8-27B, Qwen3.5-9B). |
| Laya: Convai Innovations, Apache-2.0, 421M, ModernBERT-large plus a decision head, serves Jev's request shape, not affiliated with TypeSafe | huggingface.co/convaiinnovations/laya, the Laya planning log on PR #61 | V |
| Drex: Nace.AI, decision models on `/v1/systemone`, Open RAIL-M | github.com/nace-ai/drex-decision-models, arXiv:2611.07854 | V |
| GLiNER2: Fastino, 205M, Apache-2.0, schema-driven extraction and classification | arXiv:2507.18546 | V |
| NuExtract 2.0: NuMind, 2025-07; licences differ by size | numind.ai/blog | V dates, U licences |
| Qwen3-Embedding: 0.6B to 8B, Apache-2.0, lists classification among its uses | qwenlm.github.io/blog/qwen3-embedding | V |
| semantic-router: Aurelio AI, MIT; 1.6.0 adds `DecisionRouter` | github.com/aurelio-labs/semantic-router | V |
| AA Decision Index v2, 2026-11-08: scores, cost per million tasks, time per task, symmetry | artificialanalysis.ai/articles/decision-index-v2 | V |
| Thinking Machines: 80 unique completions in 1,000 at temperature 0, Qwen3-235B | thinkingmachines.ai/blog/defeating-nondeterminism-in-llm-inference, 2025-09-10 | V |
| JSONSchemaBench: structured output engines fail many real schemas | arXiv:2501.10868 | V |
| Fine-tuned encoders beat zero-shot LLMs on task-specific classification | Bucher and Martini, arXiv:2406.08660 | V |
| An encoder and LLM ensemble: 97.5% F1 at 4.4% of the LLM's cost | Mathur et al., arXiv:2610.24260 | V |
| LLM cascades: up to 98% cost reduction at GPT-4 quality | FrugalGPT, arXiv:2305.05176 | V |
| Compound AI systems | BAIR, 2024-02-18 | V |
| Jev, System One, "unstructured state in, typed probabilistic decisions out" | TypeSafe blog, 2026-09-15 | V |
| SLMs suit agentic work | Belcak et al., arXiv:2506.02153 (v3, 2026-09-22). The page lists no affiliation, so don't say NVIDIA unless the PDF does. | V |
| Routing by classification | Anthropic, "Building effective agents", 2024-12-19 | V |
| Horvitz 1999; Amershi et al. 2019 | CHI papers | V |
| GridCue Jev median latency about 137 to 153 ms | `choosing-a-strategy.mdx`, `jev-1.13.0`, nine-column synthetic schema | V (repo) |
| Untuned Laya: 11 of 400 exact, fails closed | `chore/laya-benchmarks`, Run A | V (repo). Not for the essay (Q9). |
| GridCue's Jev provider takes a `client` | `packages/gridcue/src/server/jev.ts` | V (repo) |
| GridCue reports when a part of a request isn't a view change, with a category such as `navigation` or `workflow_action`, so an app can route it elsewhere | `UnsupportedCategory` in `packages/gridcue/src/core/protocol.ts`, documented in `api/protocol.mdx` | V (repo) |

**Kept out:** Cloudflare's Clef-versus-Jev scores and latency, which are one vendor scoring against another. The Laya latency figure in Cloudflare's post. Karpathy's "autonomy slider", which was seen only in transcripts. Tambo, whose repo was archived on 2026-12-22.

## 6. How it's written

- **Rhythm.** Most paragraphs are three to six sentences, with at least one long sentence that carries the reasoning across clauses. A short sentence is used to land a point, never more than one per paragraph, and never as a run of fragments.
- **Lists.** Items that don't need to stand apart go in a comma list inside a sentence. The essay has at most one bulleted list, and only where readers will scan it. The five questions in 4.10 are prose.
- **Examples rotate.** Each section that needs an example takes a different domain: sales in the opening, support triage in 4.2, ticket priority in 4.3, and grids generally in 4.7.
- **Attribution in the sentence.** "Cloudflare reports", "the paper found", "in our September run". Opinion as "we think".
- **No "Not X, but Y" more than twice.** No "seamless", "unlock" or "revolutionize". No em dashes. No call to action.
- **GridCue's terms** follow VOICE.md: request, view, preview, provider, your app.

## 7. Next

1. The owner answers or changes Q1 to Q11.
2. Section 5's U items are checked, and the outline is updated.
3. The prose draft is written from this outline into `ideas-001-intelligence-without-generation.mdx`, which is renamed if the title changes. The figures in spec section 6.3 are revised as 4.3, 4.6 and 4.8 say.
