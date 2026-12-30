---
publication: ideas
number: 1
status: draft
owner_approved: no
---

# Ideas 001: outline

This outline replaces the structure of the revised draft (`ideas-001-intelligence-without-generation.mdx`). It uses the owner's feedback of 2026-12-30 and the owner's review of PR #81 the same day.

- Section 2 holds the questions that set the outline. Where the owner has ruled, the ruling is recorded. Where a question is still open, it carries a proposed answer.
- Sections 3 to 6 are the outline itself, the evidence it may use, and how it should be written.
- Section 7 lists changes this needs elsewhere.

Prose is written once the open questions are settled.

## 1. The owner's feedback, as it shapes the outline

| Feedback | What the outline does |
| --- | --- |
| The vibe: the case for a hybrid, or for non-generative intelligence. "You're probably using generative reasoning for classification and extraction and paying the price." "The intelligence between intent and action" is good. | The thesis is the hybrid, in the owner's terms (Q1, Q2). "Between intent and action" names the architecture section (4.6). |
| Too focused on portfolio management | The opening spans sales pipelines, executive dashboards, marketing and prospecting, digital engagement, and developer trend dashboards. Wealth data appears only where a real run is quoted, and is labelled. |
| Choppy | Long sentences carry the argument, and short ones land a point. Comma lists replace bullets wherever the items don't need to stand apart (section 6). |
| Name more than Jev: Laya, Clef, Qwen, others | A section on the decision models available now (4.4) |
| A standalone solution, or a hybrid with generative AI, as in the single-line intent bar | Section 4.8, with an interactive demo of the bar (Q7) |
| GridCue as one interpretation, and an invitation to apply the pattern elsewhere | Sections 4.7 and 4.10 |
| The agentic operating system of the future bridges human judgment, extraction and classification models, generative models, and deterministic rules | The closing, 4.11 |
| Benefits: cost, speed, repeatability, traceability, consistency. GridCue runs on Jev or Laya, and a custom Laya is in progress. | Section 4.5 with evidence. Section 4.7 in Q9's wording. |
| How this used to be done, and what GridCue makes simple (review, §3) | A new section on what came before (4.2) |

## 2. Questions that set the outline

**Q1. What is the one sentence a reader should leave with?** *Open; rewritten after review.*
Proposed: *Most of the AI inside an application is picking from a list, and a model built to pick does that faster, cheaper and more consistently than a model built to write.*

**Q2. A case for non-generative intelligence alone, or for a hybrid?** *Ruled; the ruling sharpens the case.*

> "for requests with relatively standard phrasing, such as how users might describe viewing data in a grid in an outcome oriented perspective vs the raw data, the added precision of an llm is not value additive compared to a classification model approach. when things are not clearly understood, a tightly bound and small generative step can be used to intermediate the user input and the actual classification task."

So the case is **decision models by default, with generation as a small, bounded step only where it earns its place.** The generative step is used in two ways:

- as an intermediary that restates an unclear request before it is classified;
- for open-ended work such as an answer in a chat.

The accuracy evidence fits this case. General LLMs lead on general benchmarks, but on standard phrasing within one task, that extra precision doesn't change the outcome. The essay says that directly, and cites the independent index for cost and time.

**Q3. Title.** *Open. "Far too lengthy and not punchy, or catchy, or attention grabbing."*

Proposed: **Overqualified**, subtitled *Your LLM is picking from a list.*

| Option | Subtitle | Note |
| --- | --- | --- |
| **Overqualified** | Your LLM is picking from a list. | One word with a joke a developer gets at once. The subtitle names the problem. |
| Stop Paying Your LLM to Pick From a List | — | Punchy and clear, but sounds like a blog post |
| Choose, Don't Generate | Most AI in software is a choice. | Short, and it's an instruction |
| Intent, Then Action | The case for models that decide. | Keeps the owner's phrase, and is less catchy |

**Q4. Which example opens the essay?** *Open.*
Proposed: a sales pipeline request: "Show deals over $50k closing this quarter with no activity in two weeks, grouped by rep, oldest first." The next paragraph shows the same shape in:

- a marketing list;
- an executive scorecard;
- an engagement report;
- a developer trends dashboard.

The opening is illustrative, not a quoted run, because GridCue's only demo data is wealth data. The application still shows what it will change before it changes anything.

**Q5. The strongest objection.** *Open.*
Proposed: "LLMs are more accurate, they get cheaper every quarter, and one model is simpler to run than three." Section 4.9 answers it with the owner's point from Q2: on standard phrasing within one task, the extra precision doesn't change the result. The cost and time gaps are one to two orders of magnitude. Fine-tuned encoders match or beat zero-shot LLMs on specific tasks. And a typed question makes the model swappable, so the team can move the decision later.

**Q6. How much GridCue?** *Open.*
Proposed: one section, about a fifth of the essay, as one interpretation of the pattern, plus its part in the bar (4.8). There is no install line or sales ending.

**Q7. The single-line intent bar.** *Ruled.*

> "describe the single line intent bar as one users application of the gridcue library adapted to their application. genericise"

How it is described:

- **The bar is one user's application of GridCue, made generic.** No name, no technical details. "An application we built GridCue into" is **not** used.
- **It shows the pattern, without the claim that deterministic rules route most lines.** The essay shows:
  - a request becoming a previewed view change;
  - a decision model settling close calls, with its answer used only above a confidence threshold;
  - an open question handed to a generative model in a chat, which reads records through its own permission-checked tools;
  - a request for a person becoming an offer the user chooses;
  - a chat answer opening back into the grid as a view.
- **Two points are highlighted:**
  - **Confidence thresholds are a pattern to copy.** GridCue uses a provider's answer at 0.85 or above, asks the User between 0.65 and 0.85, and discards anything lower. An app can set stricter bands (C-CONFIDENCE).
  - **GridCue can be one part of a larger solution.** When part of a request isn't a view change, GridCue says so with a category, such as navigation or a workflow action, so the app can route it elsewhere.
- **The visual.** It is an interactive component on the page, rather than only screenshots (section 7). It is a simplified but representative UI with one input and a few example requests, one for each path. A reader can click them, or type lightly, and watch where each one goes. It is labelled as a simulation, with scripted routing and no model. The owner may also supply screenshots or a recording, and the bar's logo may appear in them.

**Q8. Which numbers go in?** *Partly ruled.*
- **Vendor figures:** fine, attributed as "Cloudflare reports…" and so on (owner: "this is fine").
- **GridCue's own:** "we will have updated numbers to use". Until the owner supplies them, the essay holds a placeholder. September 2026's Jev latency isn't used.
- **Independent and research figures:**
  - Artificial Analysis's Decision Index v2: cost per million tasks and time per task;
  - Thinking Machines on repeat outputs at temperature 0;
  - JSONSchemaBench on structured output.

  No GridCue accuracy figure, unless the owner's updated numbers include one with its scope.

**Q9. Laya, Clef and the custom Laya.** *Ruled.* The wording:
- GridCue's first provider is Jev.
- **GridCue can be run on Laya, locally or on your own servers.** That is through the Jev provider's `client` option, since Laya serves Jev's protocol.
- **GridCue hasn't been run on Clef yet. Support is on the roadmap.** Cloudflare says Clef's API is compatible with Jev's.
- Laya's weights are open, which lets us do something a closed model can't: we are working on a version of Laya edited to answer GridCue's questions.
- The essay gives no pilot numbers and no PR references.

**Q10. Length and style.** *Open.*
Proposed: 2,400 to 2,800 words, about 11 to 12 minutes, three figures and the interactive bar, at most one bulleted list, and a Sources section.

**Q11. The closing's "seamless and intuitive".** *Open.*
VOICE.md bans "seamless". Proposed: *"The agentic software we think is coming joins human judgment, decision and extraction models, generative models and deterministic rules, each doing the part it's best at, so the person feels one system that understands them, not four."*

## 3. The argument in one paragraph

Human interaction with technology, whether frontier AI models or traditional software, is full of judgments, many of them small: which customer, which document type, which column, which workflow, whether to proceed or ask. Before 2023, software made them through decision trees that someone identified, codified and maintained by hand. Since then, the default has been a call to a generative model, and teams pay for it in money, in seconds, and in answers that drift between runs and are hard to trace. Decision models answer typed questions directly: they score the options the application declared and return a probability, without writing text. On standard phrasing within one task, they match what generation adds, at a fraction of the cost and time. A small, bounded generative step handles what they can't read, and a person confirms before anything changes. GridCue is one interpretation of this, for data grids, and the same pattern applies wherever an application already knows what it can do.

## 4. Outline

Word budgets add up to about 2,700. The interactive bar isn't counted.

### 4.0 Front matter

Eyebrow `GRIDCUE / IDEAS / 001`. Title and subtitle as Q3. Description, under 160 characters: *Most AI in software is picking from a list. Models built to pick do it faster and cheaper, with generation kept for what needs writing.* Tags: `agentic-ux`, `model-architecture`, `semantic-decisions`.

### 4.1 Opening: the request (200 words)

- A sales lead types the pipeline request from Q4 above a grid of deals. The application answers by saying what it is about to do: filter by amount and close date, filter by last activity, group by rep, sort oldest first. Nothing changes until they apply it, and they can undo it.
- One sentence extends the scene:
  - a marketing team asks its prospect list for accounts that opened three emails but never booked a call;
  - an executive asks a scorecard for the regions that missed plan two months running;
  - a platform team asks its dependency dashboard for the packages whose downloads doubled this quarter.
- The turn: between that sentence and that view, something had to understand the request. What kind of intelligence did that take, and what should it cost?

### 4.2 How we used to do this (300 words)

From the owner's review.

- **Before 2023:** someone identified each decision, codified it, and implemented it as a deterministic decision tree, by hand.
- **Software vendors tried to make that easier in three ways:**
  - **Limiting choice:** fixed filters and canned views.
  - **Business process management tools:** they need less code, but grow into webs of logic nobody can follow.
  - **Professional services:** paying someone to build and maintain the tree for you.
- **Then generative AI made unstructured input easy to accept,** and the default became a model call for every small judgment.
- **What GridCue aims for instead:**
  - a developer installs it with help from the GridCue agent skill, which helps configure the mappings;
  - a decision model, alone or with a generative step, lets people work with the data in their own words;
  - the result is cost-effective, maintainable, and fixed in the shape of its output, while still accepting unstructured input.

Written as narrative, not a timeline.

### 4.3 Hiring a novelist to tick a box (300 words)

The heading is a working title, using the owner's "cheeky analogy, made clearer".

- How a feature like the opening one is usually built today, told as one flowing paragraph. A system prompt describes the app. The model is asked for JSON, which is parsed and validated, with a retry when it fails.
- The ordinary tasks inside it, as a comma list: which customer, which document type, which amount and date, which workflow, which column, whether to proceed or ask. None of them needs new text. Each is recognition, classification, extraction or selection.
- What generation charges for that:
  - tokens and seconds on every call;
  - different outputs from identical calls at temperature 0 (Thinking Machines: 80 distinct completions in 1,000);
  - structured output that still fails real schemas (JSONSchemaBench);
  - a decision whose reasons live in prose, if anywhere.
- The intelligent switch statement:
  - the bounded question: pick one of critical, high, normal, low, or not enough information;
  - the application defines the answers;
  - the model contributes judgment about meaning, and a probability;
  - the code decides what happens next.
- **Figure 1, `two-approaches`:** a generative row and a decision row, each ending in the application's check.

### 4.4 Decision models are already here (450 words)

Prose, not a catalogue.

- **Typed decision models:**
  - TypeSafe's Jev, "the first System One model", with closed weights;
  - Cloudflare's Clef and Clef-flash: Apache-2.0, post-trained from Qwen bases at 27B and 9B, returning "one logit per allowed option";
  - Convai Innovations' Laya: Apache-2.0, a 421M ModernBERT encoder with a decision head;
  - Nace.AI's Drex.

  The point to land: non-generative doesn't mean small or experimental, and several of these now share one request shape.
- **Extraction:** GLiNER and GLiNER2, and NuExtract.
- **Embeddings and routing:** Qwen3-Embedding, and semantic-router, which can now hand a route to a decision model.
- **The older toolkit that still works:** fine-tuned encoders such as ModernBERT, SetFit, and NLI zero-shot classification.
- Context for why this is getting attention now: the SLM position paper (Belcak et al.) and Anthropic's note on routing.

### 4.5 What it buys you (450 words)

Five benefits, a paragraph each, each with evidence and a limit.

| Benefit | Evidence | Limit to state |
| --- | --- | --- |
| Cost | AA Decision Index v2: about $102 per million tasks for the top decision model, against $1,530 and $6,240 for two leading LLMs | Prices change. Give the date. |
| Speed | AA: 92 to 275 ms a task for decision models, against seconds for an LLM. GridCue's own figure is the owner's updated number. | Scope every figure |
| Repeatability | A typed answer feeds deterministic code, so the same decisions always build the same plan, preview and result | The model's own answers can still vary |
| Consistency | Reworded questions should get the same answer. AA's symmetry test found 67% to 91% across decision models. | Measured, not given |
| Traceability | Each decision is a named question with options, a choice and a probability. In GridCue every plan carries that evidence, and audit events go to a handler the app provides. | Audit is off until the app passes a handler (C-AUDIT) |

Close with accuracy, in the owner's terms. On standard phrasing within one task, an LLM's extra precision doesn't change the outcome. Where a request isn't clear, a small generative step can restate it before the decision model reads it. And the studies show that fine-tuned encoders and cascades can have both (Bucher and Martini; Mathur et al.; FrugalGPT).

### 4.6 Between intent and action (250 words)

- The useful response is often a change to what the application shows, which the person can inspect, refine, correct and undo.
- Horvitz (1999) on coupling automated services with direct manipulation, and Amershi et al. (2019) on efficient correction.
- The architecture:
  - interpretation is probabilistic and kept in one place;
  - confidence thresholds decide whether to preview, ask or decline;
  - execution is deterministic code.
- **Figure 2, `intent-to-action`:** redrawn for the sales request, and illustrative.

### 4.7 GridCue, one interpretation (400 words)

- Why grids: their capabilities are explicit, and they are everywhere, in CRMs, marketing lists, operations consoles and admin dashboards.
- How it works, in prose:
  - deterministic parsing first;
  - the provider picks among choices the application declared;
  - confidence thresholds decide whether to use an answer, ask, or discard it, and an app can make them stricter;
  - code builds a typed view plan, checks it against the app's columns and permissions, writes the preview, and applies it atomically;
  - every change can be undone.

  Claims: C-PREVIEW, C-CLOSED, C-ATOMIC, C-UNDO and the new C-CONFIDENCE.
- The data boundary, in C-ROWS's wording.
- One real run, labelled: the wealth request, its preview, and the variant that comes back with a question. Re-run it on the version current at publication.
- **Models:** in Q9's wording. GridCue also runs with no model, on the rule-based Mock Provider, as a way to try it (C-KEYLESS).
- **Setup:** the GridCue agent skill helps a developer configure it (from 4.2).

### 4.8 One bar, many destinations (350 words, plus the interactive bar)

- The bar from Q7, as one user's application of GridCue adapted to their app.
- **The interactive component** sits here (section 7).
- What to copy:
  - confidence thresholds;
  - GridCue reporting the parts of a request it doesn't handle, so the app can route them;
  - a small generative step where the request isn't clear;
  - a generative chat for open questions;
  - a person when asked;
  - the person confirms everything.
- **Figure 3, `one-capability-layer`:** redrawn as the bar's destinations ending at the same preview, apply and undo, or at a draft the person sends. It may be dropped if the interactive bar shows the same thing.
- Agents as a second kind of user, briefly. Say plainly that GridCue's path for agent plans isn't built.

### 4.9 The objection (250 words)

Q5, written as a fair exchange.

### 4.10 Taking the pattern into your own software (250 words)

- Five questions, as prose:
  - where you are generating a choice;
  - what the options are;
  - what happens when the model isn't sure;
  - who confirms;
  - how it's undone.
- Others exploring nearby, each in a clause that says how it differs:
  - semantic-router;
  - CopilotKit's controlled UI;
  - json-render and Google's A2UI;
  - AG Grid's AI Toolkit and MUI X's AI Assistant.

  Recheck each at publication.

### 4.11 Closing (150 words)

Q11's sentence, then the question for developers: "where does this application need judgment, and what is the smallest kind of intelligence that can supply it?" End on "Sometimes all you need is a decision."

### 4.12 Sources

## 5. Evidence register for this essay

V means checked on the primary page on 2026-12-30. U means not yet checked there.

| Claim | Source | Status |
| --- | --- | --- |
| Clef and Clef-flash: Cloudflare, 2026-10-01, Apache-2.0, 27B and 9B on Qwen bases, "one logit per allowed option", "fully compatible with Jev and SystemOne" | blog.cloudflare.com/clef-decision-models, huggingface.co/cloudflare/clef | V. Recheck the base model names. |
| Laya: Convai Innovations, Apache-2.0, 421M, serves Jev's request shape | huggingface.co/convaiinnovations/laya | V |
| GridCue can be run on Laya, locally or on your own servers | The Jev provider's `client` option on `main`, and our harness | V (repo) |
| Clef support is on the roadmap | Owner, 2026-12-30 | Owner's statement |
| Drex: Nace.AI, `/v1/systemone`, Open RAIL-M | github.com/nace-ai/drex-decision-models | V |
| GLiNER2: Fastino, 205M, Apache-2.0 | arXiv:2507.18546 | V |
| NuExtract 2.0: NuMind, 2025-07 | numind.ai/blog | V dates, U licences |
| Qwen3-Embedding, Apache-2.0, lists classification among its uses | qwenlm.github.io/blog/qwen3-embedding | V |
| semantic-router 1.6.0 adds `DecisionRouter` | github.com/aurelio-labs/semantic-router | V |
| AA Decision Index v2, 2026-11-08: cost, time, symmetry, scores | artificialanalysis.ai/articles/decision-index-v2 | V |
| Thinking Machines: 80 unique completions in 1,000 at temperature 0 | thinkingmachines.ai, 2025-09-10 | V |
| JSONSchemaBench | arXiv:2501.10868 | V |
| Fine-tuned encoders beat zero-shot LLMs on task classification | Bucher and Martini, arXiv:2406.08660 | V |
| An encoder and LLM ensemble: 97.5% F1 at 4.4% of the LLM's cost | Mathur et al., arXiv:2610.24260 | V |
| LLM cascades: up to 98% cost reduction | FrugalGPT, arXiv:2305.05176 | V |
| Compound AI systems | BAIR, 2024-02-18 | V |
| Jev and System One | TypeSafe blog, 2026-09-15 | V |
| SLMs suit agentic work | Belcak et al., arXiv:2506.02153 v3. Don't say NVIDIA unless the PDF does. | V |
| GridCue's confidence bands: 0.85 or above is used, 0.65 to 0.85 asks, lower is discarded, and an app can set stricter bands | `api/create-grid-cue.mdx`, `concepts/providers-and-confidence.mdx` | V (repo) |
| GridCue reports parts it doesn't handle, by category | `UnsupportedCategory`, `core/protocol.ts`, `api/protocol.mdx` | V (repo) |
| The GridCue agent skill helps an agent set GridCue up, including the app's columns, aliases, approved values and domain words | `skills/gridcue/SKILL.md` | V (repo) |
| GridCue's latency and other figures | The owner's updated numbers | Waiting |
| History: hand-built decision trees, BPM tools, professional services | Owner's review | Opinion and experience. Write it as such. |

**Kept out:** Cloudflare's Clef-versus-Jev scores (one vendor scoring another), the Laya latency in Cloudflare's post, pilot numbers and PR references, Karpathy's "autonomy slider" (seen only in transcripts), and Tambo (archived 2026-12-22).

## 6. How it's written

- **Rhythm.** Most paragraphs are three to six sentences, with at least one long sentence carrying the reasoning. A short sentence lands a point, at most one per paragraph, never a run of fragments.
- **Lists.** Comma lists inside sentences. At most one bulleted list in the essay.
- **Examples rotate:** sales in the opening, support triage and ticket priority in 4.3, grids generally in 4.7.
- **Attribution in the sentence.** Opinion and experience as "we think" or "in our experience".
- **No "Not X, but Y" more than twice.** No "seamless", "unlock" or "revolutionize". No em dashes. No call to action.
- **GridCue's terms** follow VOICE.md.

## 7. Changes this needs elsewhere

- **`marketing/CLAIMS.md`.** On this branch, from the owner's review:
  - the rule on the Host-testing codebase now allows its intent bar to be described, made generic;
  - new claims: C-LAYA, C-CONFIDENCE and C-ROUTE;
  - Clef goes under "Not built" as planned.
- **`marketing/AGENTS.md` and `EDITORIAL_STANDARDS.md`.** They are updated to match the new rule. On this branch.
- **The P2 spec, #73.** It gets a fourth essay component, `<IntentBarDemo>`, for the interactive bar:
  - a simplified, representative UI with one input and about five example requests (a view change, a close call settled above a threshold, an open question to chat, a request for a person, and a chat answer that opens a view);
  - a reader clicks one or types lightly;
  - scripted routing, with no model and no network, labelled as a simulation;
  - built to the spec's design-pass rules, keyboard operable, and with motion that respects reduced-motion settings.

  The spec change waits until the owner picks between this outline and #79.
