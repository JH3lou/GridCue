---
publication: ideas
number: 1
status: draft
owner_approved: no
claims: [C-VIEW, C-PREVIEW, C-ATOMIC, C-UNDO, C-CLOSED, C-ASK, C-PROVIDERS, C-ROWS, C-LAYA, C-CLEF, C-CONFIDENCE, C-ROUTE, C-SETUP, C-BAR]
---

# Not Every Agentic Experience Needs Generative AI

*Optimizing the intelligence between user intent and action*

Ideas 001 · Annotated outline for a 2,400-word essay · title locked by the owner on 2026-12-30

> This revision restructures the combined outline around the owner's direction of 2026-12-30. The continuous experience is the central narrative: four requests made from one input field. The economics come later, to explain why that experience is practical. The thesis is stated as an architectural argument, with each empirical claim limited to where its evidence applies. The model survey is cut to the few models the argument needs.

## The essay's argument

A person should be able to ask for a view, an investigation, a calculation or a conversation from the same input field, without first choosing between a search box, a reporting tool, an AI assistant, a calculator and a messaging app. Software can offer that if it treats "which of these is the person asking for?" as a decision with a known set of answers. It then hands each request to the part built for it: deterministic code for views and arithmetic, classification and extraction for reading the request, a generative model for open investigation, and a person for judgment and conversation. Where the possible answers are known in advance, published comparisons find decision and extraction models much cheaper and faster than generative ones. That is what makes this practical on every request.

## 1. The request that used to take a week · 220 words

A sales leader used to send a request like "Can you pull the deals over $50,000 that slipped into next quarter, and tell me why?" to an analyst or the data team. Someone wrote a query, exported a spreadsheet, chased the account owners for reasons, and sent a summary back. That took hours, and sometimes weeks if the report had to be built first. Many developers have been on one side of that exchange or the other: building the report, or being asked for it.

Now the leader types the first half of that request into the pipeline grid. In our run with Jev [confirm in the live run], the application answered with a preview of exactly what it would change:

```text
Filter Forecast change to Slipped into next quarter
Filter Amount above $50,000

No records will be changed.
```

Nothing changes until the leader applies it, and the change can be undone. The answer is a view the leader can sort, open and adjust, available as soon as the request is typed rather than after someone else's working day. [The owner's measured latency figure goes here.]

## 2. Four requests from one input field · 300 words

The second half of the leader's request ("tell me why") is a different kind of request, and so are the two that usually follow it. The essay's central table, verbatim from the owner:

| What I ask | What I expect |
| --- | --- |
| Show me deals over $50,000 that slipped into next quarter. | A filtered, interactive view |
| Why did these deals slip? | An investigation grounded in the available evidence |
| What would happen to our forecast if half of them closed? | A calculation using explicit assumptions |
| Let me talk to Maya about the largest one. | A conversation with a person |

Today each row lives in a different product: a reporting tool, an AI assistant, a spreadsheet, a messaging app. The person has to decide which tool fits before expressing what they want, and has to carry the context between tools by hand.

The person shouldn't have to choose the tool first. The software should recognize which experience the person is asking for, and keep track of which deals "these" and "the largest one" refer to as the person moves from one request to the next. That is what this essay means by an agentic experience: software that works out what kind of help a request needs, and carries it out with the person's confirmation. Only one of the four rows needs a generative model. The rest of the essay takes the four rows in turn, then shows how software can recognize which row a request belongs to, and why that has become practical.

## 3. Developers used to build every path by hand · 300 words

For decades, developers have been responsible for anticipating the ways people might interact with software and implementing each one explicitly. A request like the leader's became a decision tree that someone identified, coded and maintained. Vendors offered three ways to reduce that work, each with a cost:

- fixed views that limited what people could ask;
- business process management tools that needed less code but grew into logic nobody could follow;
- professional services that built and maintained the rules for each customer.

Generative AI offered a way around the constraint. A model could accept a request nobody had anticipated. It also added cost on every request, answers that can vary from one run to the next, and code to parse and check whatever the model writes. Classification and extraction models solve parts of the same problem another way. When the application already knows the possible answers, a model can choose among them and report how confident it is, without writing anything.

That is the opening for all four rows. The application declares what it can do, and models help decide which of those things the person meant.

## 4. The view: classification, extraction and code can often finish the job · 380 words

The first row often needs no generative model. A classifier recognizes a request to filter. An extractor finds "$50,000", and code turns it into a number and treats "over" as a strict comparison. "Slipped into next quarter" is one of the values the application declared for its Forecast change column. The developer also declared "slipped" as another name for that value, so the request matches.

GridCue is one way to build this. Its coding agent skill helps a developer:

- connect the grid;
- map the words people use to columns;
- declare the values each column allows.

The provider picks among those declared options. GridCue builds and checks a plan, shows the preview, checks it again when the person applies it, and lets them undo it. The deals themselves never go to the model. GridCue sends the request, the columns and values the developer exposed, and a summary of the current view.

**Who defines "slipped".** The business defines it, and the application records it in the Forecast change column. If the app had defined it only as "close date moved later", a deal that moved by a week inside the quarter would also appear. GridCue can't recover a distinction the application never declared.

## 5. Unusual wording and missing information need different responses · 300 words

This section comes from #79. The owner singled it out: "should for sure include this topic".

- **Unusual wording.** Suppose the leader dictates "The ones we moved out of this quarter, can I get those rep by rep?" In our run [confirm with Jev], GridCue couldn't place "rep by rep" and asked the leader to rephrase that part. This is where a small, bounded generative step can help. The application asks a generative model to restate the request once, keeping every condition the person specified: "Group deals that moved out of this quarter by rep." The person can check the wording before it goes to classification, and the same checks and preview still apply.
- **Missing information.** "Show me the big deals" is a different problem. In our run [confirm with Jev], GridCue asked: "What should 'show me the big deals' filter on? Include a value, such as an amount or a category." If the team has never defined "big", a rewrite that inserts $50,000 invents a business rule. A more capable model can't fix that. The person needs to supply the amount.
- **Confidence thresholds** decide which case applies to each answer. By default, GridCue:
  - uses a provider's answer at 0.85 or above;
  - asks the person between 0.65 and 0.85;
  - discards anything lower.

  Developers can make these stricter after testing the phrases people actually use. A high score never authorizes a change by itself, because the plan is still checked and previewed.

The lesson carries into the next three rows: a rewrite can fix how something was said, but only a person can supply what was never decided.

## 6. The investigation: generative reasoning grounded in evidence · 260 words

"Why did these deals slip?" has no answer the application can list in advance. This is where a generative model earns its place.

With permission to read the deal notes, a model can do three things:

- set out the explanations the evidence supports;
- cite each note it relied on;
- say what the notes don't establish.

In the fictional example, Maya's notes show a request for a revised quote on Friday, and a note on Monday saying the buyer's approver is away until July 1. The model can report both and say that neither confirms why the date changed.

The other kinds of intelligence still help here:

- An extraction model can pull dates and names out of notes before the generative step.
- A reranker can put the relevant notes first.
- If the CRM already records a reason code, showing it may settle the question without any generation.

The generative model handles the part that needs new sentences, and nothing else.

## 7. The calculation: explicit assumptions · 260 words

"What would happen to our forecast if half of them closed?" looks like arithmetic, but "half" can mean several things:

- half of the deals by count, or half of the value;
- which half;
- closing at full value or at a discount;
- in which quarter.

Like "big", that is a judgment the person has to make. A more capable model can't settle it.

The useful answer states its assumptions and lets the person change them:

- a generative model can propose the likely readings;
- the person picks one;
- deterministic code does the arithmetic on the deals in the current view;
- the result shows each assumption beside the number it produced.

The same request then gives the same number every time, and anyone can check how it was reached. GridCue doesn't do this calculation. It is a view tool, and the surrounding application owns the arithmetic. The point of this row is the pattern: a model proposes, the person decides, and code computes.

## 8. The conversation: a person · 160 words

"Let me talk to Maya about the largest one" needs a colleague, not a model. The application can work out which deal is "the largest one" from the current view. It offers to open a conversation with Maya, and lets the leader confirm the recipient and choose what to send. Permission to read a note isn't permission to share it, so the application checks the two separately. Nothing is sent until the leader sends it.

## 9. Recognizing which experience the person wants · 320 words

Choosing among the four rows is itself a decision with a known set of answers: a view, an investigation, a calculation, a conversation, or "not sure". That makes it a good job for a decision model, gated by the same kind of confidence thresholds. When the model isn't sure, the application asks the person which they meant, which takes one click.

GridCue doesn't make this decision. In our run [confirm with Jev; its answer to these three may differ], it previewed the first request and answered each of the other three with "I'm not sure what to change … Try asking to filter, sort, group, or show or hide columns." That is the right behavior for a view tool, and it shows where the boundary sits. The application recognizes the experience first, and hands view requests to GridCue. GridCue reports some parts of a request it won't handle, such as navigation or a workflow action, by category, so the application can offer something else (C-ROUTE).

One user built GridCue into an input field that works this way, with views, an AI assistant and conversations with colleagues behind one box (C-BAR). The essay shows it through an interactive, scripted example with fictional deals, labelled as a simulation. Home Assistant's Assist is a public example of the same idea in another domain: it handles familiar requests locally before turning to a language model.

## 10. Why this is practical now · 320 words

A router like this runs on every request, so its cost and speed matter more than any single answer's.

**Published comparisons,** each with its scope stated:

- **A 2026 preprint on news classification (AG News).** GPT-4o returned one token per story. The estimated cost was $276 per million stories, against $5.73 for a fine-tuned DistilBERT. The median times were 411 against 108 milliseconds. The researcher assumed steady use of the classifier's server and left training out.
- **Artificial Analysis's Decision Index (November 2026).** Decision models cost far less and answered in a fraction of the time of leading LLMs. The best general LLMs still scored a few points higher on accuracy.
- **Variation between runs.** Thinking Machines sent one prompt 1,000 times at temperature 0 and got 80 different completions.

None of these measures grid requests, so the essay presents them as evidence about the kind of task, not about GridCue. GridCue's own numbers come from the owner's new measurements.

**The models, kept to the few the argument needs:**

- TypeSafe's Jev, the first of what TypeSafe calls System One models, answers typed questions with probabilities. GridCue 0.3.0 ships with it.
- Laya, from Convai Innovations, is open-weights. GridCue can be run on it locally or on your own servers, and we're working on a version of Laya edited for grid requests.
- Cloudflare's Clef answers the same kind of question. GridCue hasn't been tested with it, and support is planned.

## 11. The objection: generative models keep getting better · 280 words

An experienced AI engineer will object that generative models are getting cheaper, more capable and easier to integrate every quarter, and that one model is simpler than several.

Part of that is true, and the essay should say so:

- For a lightly used feature whose requirements keep changing, one generative model with a fixed output format may be simpler to maintain.
- If the classifier passes most requests on anyway, people wait for two models, and the application pays for both.
- On general benchmarks, the best LLMs are still somewhat more accurate.

The response is practical rather than absolute:

- **Measure it.** Replay representative requests through both designs. Count wrong results, questions and retries, measure median and 95th-percentile time, and divide total cost by tasks completed correctly.
- **Keep the decision behind a typed question,** with declared answers. Then the model behind it can change from a generative one to a decision model as volume grows, or back, without touching the rest of the application.
- **Combine the two where it pays.** One study combined a fine-tuned classifier with GPT-3.5 and got a better F1 score than either, at a small fraction of GPT-3.5's cost.

## 12. Closing · 150 words

The more interesting change isn't that one kind of model is cheaper than another. It's that software can now meet a person at the level of what they're trying to do. The person asks once, in their own words, and the right combination of human judgment, deterministic code, classification, extraction and generative reasoning does the work, each part where it fits. The economics explain why it's practical. The experience is the reason to build it.

## Editorial notes

**The argument, as stated above.** It replaces #81's "Most of the AI inside an application is picking from a list…", which made broad claims the evidence doesn't establish universally (feedback relayed by the owner, 2026-12-30). Every empirical sentence is limited to where its source applies.

**Title, locked by the owner on 2026-12-30.** "Not Every Agentic Experience Needs Generative AI", subtitled "Optimizing the intelligence between user intent and action". The audience is developers, so the title is technical and relevant rather than catchy for end users. VOICE.md says not to use "agentic" as an empty adjective, so section 2 must say what the essay means by an agentic experience: software that recognizes which of the four kinds of request a person is making and carries it out, with the person's confirmation.

**What was cut, and where it goes.** The wider survey moves to the source registry, and could become a Blog post: Drex, NuExtract, Qwen3-Embedding, ModernBERT, SetFit, NLI classifiers, semantic-router, CopilotKit, A2UI, json-render, AG Grid's AI Toolkit and MUI X's AI Assistant. The JSONSchemaBench paragraph and the Horvitz citation are cut for length. Either can return if the draft runs short.

**Figures.**

1. The four requests entering one field, each reaching its destination, with the router marked as a decision.
2. The view request, followed through the app's definition of Forecast change to the preview.
3. The calculation, with its assumptions shown beside the number.

The interactive example in section 9 may replace figure 1.

**Interactive example.** One screen with synthetic deals. The reader can try:

- the four requests;
- "Show me the big deals";
- an unclear phrase that the router asks about.

It is scripted, with no model, no network and no real records, and labelled as a simulation. This adds `<IntentBarDemo>` to the P2 spec.

**Runs the essay needs.** The owner ruled on 2026-12-30 that the essay says nothing about the Mock Provider. Every quoted result must come from a live provider run, with the provider and version stated, and each live run needs the owner's go.

- **Setup:** GridCue at the version current at publication, with the Rows Adapter and Jev. Run Laya too if the owner wants it.
- **Schema:** a synthetic sales schema with:
  - one deal per row;
  - Forecast change, with "Slipped into next quarter" (aliases "slipped" and "moved out of this quarter") and "Still in this quarter";
  - Amount as the default currency column;
  - Owner, with the alias "rep".
- **Requests to run:**
  - the four requests in section 2;
  - "Show me the big deals";
  - the dictated "rep by rep" request and its rewrite;
  - "above $50,000" and "over fifty grand", for the consistency test.
- **What each run decides:**
  - Section 1's preview stays only if Jev produces it.
  - Sections 5 and 9 quote whatever Jev actually does.
  - If Jev handles a request differently, the text changes. The run does not get rerun until it agrees.
- **For readers to rerun these,** add the schema as `fixtures/sales/`.
- **What is illustrative:** the investigation, the calculation, the conversation and the router.

**What GridCue does and doesn't do, for the writer.**

- **It does:** the view in row 1, the question for "big", confidence thresholds, and categories for navigation and workflow actions.
- **It doesn't:**
  - recognize investigations, calculations or conversations;
  - calculate what-ifs;
  - open chats.

Never imply otherwise.

**Kept out:**

- untuned Laya results and pilot links;
- Cloudflare's Clef-versus-Jev scores;
- the full argument about agents submitting plans, saved for a later essay;
- Tambo.

GridCue is an independent project. It is not made, sponsored or endorsed by TypeSafe AI or Cloudflare.
