---
publication: ideas
number: 1
status: draft
owner_approved: no
claims: [C-VIEW, C-PREVIEW, C-ATOMIC, C-UNDO, C-CLOSED, C-ASK, C-AUDIT, C-KEYLESS, C-PROVIDERS, C-ROWS, C-LAYA, C-CLEF, C-CONFIDENCE, C-ROUTE, C-SETUP, C-BAR]
---

# The Cost of a One-Word Answer

*When a classifier is enough, and where a generative model helps.*

Ideas 001 · Annotated outline for a 2,350-word essay

> This outline combines #79 and #81, after the owner's reviews of both on 2026-12-30. Its base is #79's final revision. From #81 it adds the wider range of models, the independent benchmark, the other costs of generation, the data boundary, other projects working on this, and the owner's fuller closing. The editorial notes at the end list where each part came from.

## 1. The cost of classifying a million news stories · 300 words

Suppose you’re building a news app. You send a headline and a short description to a large language model and ask it to reply with a single word, like “sports.” You’ve cut the answer down to the shortest label your app can use. You’re still paying the model to read every story and the instructions that go with it.

In [a 2026 preprint on news classification](https://arxiv.org/html/2602.06370v1), GPT-4o returned just one token per story on average. The researcher estimated that classifying a million stories would cost $276 with GPT-4o and $5.73 with a version of DistilBERT trained to pick the topic. The median wait per story was 411 milliseconds for GPT-4o and 108 for DistilBERT.

Those estimates cover the cost of running the models on the AG News dataset. The researcher gave GPT-4o no worked examples and assumed steady use of the server running DistilBERT. A team handling a few hundred stories a week might spend more training and hosting its own classifier than it saves.

The bill isn’t the only cost. A generative model can give different answers to the same request: [Thinking Machines](https://thinkingmachines.ai/blog/defeating-nondeterminism-in-llm-inference/) sent one prompt to Qwen3-235B 1,000 times at temperature 0 and got 80 different completions. Asking for structured output narrows the answer, but [JSONSchemaBench](https://arxiv.org/abs/2501.10868) found that structured-output tools still fail on many real-world schemas.

**When your app already knows the possible answers, test a classifier before paying a generative model to write one.**

## 2. People describe the result they want · 240 words

People make small judgments when they use software, whether they’re talking to a frontier model or clicking through a dashboard. A sales manager who wants to see which deals fell out of this quarter’s forecast has to decide which date to filter, which previous forecast to compare it with and how to group the results.

Before generative AI became widely available, a team building that report might offer a few fixed views, hire specialists to configure each customer’s rules or use a business process management tool to draw the decision tree. A visual editor could save developers some coding, but someone still had to add a branch for each exception and update the rules whenever the business changed.

The same problem turns up when a marketer wants prospects who opened three emails but never booked a call, an executive wants regions that missed plan twice in a row, or an engineer wants packages whose downloads doubled this quarter. Each person can describe a useful result in one sentence, even if getting it means combining filters across several menus.

## 3. A classifier and a few rules can finish the job · 360 words

> Show deals over $50,000 that moved out of this quarter, grouped by owner

The sales app compares Friday’s forecast with today’s. A deal that moved from June 6 to June 13 still belongs in the quarter. A deal that moved from June 30 to July 1 falls out. The app records that distinction in a field called Forecast change.

A classifier can identify the request to filter and group the deals, while an extractor can locate “$50,000” in the sentence. Code converts the amount to a number and treats “over” as a strict comparison, so a deal worth exactly $50,000 stays out. Once the application has the correct filters and grouping, calling another model won’t improve the view.

GridCue is one way to build this interaction. Its [coding agent skill](../../../skills/gridcue/SKILL.md) helps developers connect the grid, map familiar terms to columns and declare permitted values. For example, the developer can tell GridCue that “rep” means Owner. The provider picks from the options the developer supplied, and GridCue builds and checks a plan before showing this preview.

```text
Filter Forecast change to Moved out of this quarter
Filter Amount above $50,000
Group by Owner

No records will be changed.
```

The manager can cancel or apply all three changes together. GridCue checks the view again before applying and allows undo while that change is still current. The manager can inspect the deals or change a filter directly in the table. That pairing of an automated step with direct control is an old idea. Eric Horvitz described it in [1999](https://erichorvitz.com/chi99horvitz.pdf) as coupling automated services with direct manipulation.

The deals themselves never go to the model. GridCue sends the provider the request, the columns and values the developer chose to expose, and a summary of the current view. The rows stay in the app.

## 4. Unusual wording and missing information need different responses · 300 words

Suppose a manager dictates “The ones we moved out of this quarter, can I get those rep by rep?” In our test, GridCue couldn’t place “rep by rep” and asked the manager to rephrase that part. Here the application could instead ask a generative model to restate the request once, keeping every condition the manager specified. A possible rewrite is “Group deals that moved out of this quarter by rep.” The manager can check the wording before the application submits it for classification. The same checks and preview still apply.

“Show me the big deals” presents a different problem. If the team has never defined “big,” a rewrite that inserts $50,000 invents a business rule. The person needs to supply the amount.

GridCue uses [confidence thresholds](../../../apps/site/content/docs/concepts/providers-and-confidence.mdx) for individual provider answers. By default, a score of 0.85 or higher lets GridCue use an answer. A score of at least 0.65 but less than 0.85 can prompt a clarification. Below 0.65 it discards the answer. A high score never authorizes a change. Developers can tighten these thresholds after testing the phrases people actually use.

## 5. Different models answer different parts of the request · 380 words

[TypeSafe’s Jev](https://docs.typesafe.ai/primitives/choice.md) and [Laya](https://huggingface.co/convaiinnovations/laya) can assign probabilities to choices the developer supplies. [Cloudflare’s Clef](https://huggingface.co/Cloudflare/clef) uses a Qwen model to read the input and scores the allowed answers together. [Nace.AI’s Drex](https://github.com/nace-ai/drex-decision-models) answers the same kind of typed question. These models range from Laya’s 421 million parameters to Clef’s 27 billion, so a model that doesn’t generate text isn’t necessarily small. Several of them accept the same request format.

Other models handle other parts of the job. For sales notes, [GLiNER2](https://aclanthology.org/2025.emnlp-demos.10/) can identify people and dates, and [NuExtract](https://numind.ai/blog) turns text into structured fields. [Qwen3-Reranker](https://huggingface.co/Qwen/Qwen3-Reranker-0.6B) can rank the notes by relevance to a question, and [Qwen3-Embedding](https://qwenlm.github.io/blog/qwen3-embedding/) lists classification among its uses. Older techniques still work too: a fine-tuned encoder such as ModernBERT, a few-shot classifier trained with SetFit, or a zero-shot classifier built on natural-language inference. In [one study across several classification tasks](https://arxiv.org/abs/2406.08660), fine-tuned encoders outperformed zero-shot GPT-3.5, GPT-4 and Claude Opus on the tasks they were trained for.

On the one independent comparison of decision models, Artificial Analysis’s [Decision Index](https://artificialanalysis.ai/articles/decision-index-v2) of November 2026, the best general LLMs still scored a few points higher. The decision models were far cheaper and faster: about $102 per million tasks for the top decision model, against $1,530 and $6,240 for two leading LLMs, and between 92 and 275 milliseconds per task for the decision models listed, against 11 seconds for GPT-6 Luna.

GridCue 0.3.0 ships with a Jev integration. You can also run GridCue with Laya locally or on your own servers by connecting a compatible client to the Jev provider. We’re editing Laya’s open weights to specialize it for grid requests. Clef support is planned. We haven’t tested GridCue with Clef yet.

## 6. One input for the grid, the assistant and a colleague · 360 words

One user built GridCue into an input field that lets people change a view, ask an AI assistant a question or start a conversation with a colleague. Here’s a simplified example with fictional deals.

The manager selects Maya’s deal, the one that moved to July, and types “Why did this one move?” The application opens an AI chat beside the grid. With permission to read the deal notes, the assistant finds a request for a revised quote on Friday and a note on Monday saying the buyer’s approver is away until July 1. It can cite both notes and explain that neither confirms why the date changed.

From chat, the manager can ask “Show deals that moved out of this quarter, grouped by owner” to see the full list without the $50,000 cutoff. The app brings up a fresh grid preview. If the manager types “Let me talk to Maya,” the app offers to open a conversation with her. The manager confirms the recipient and chooses what to send.

GridCue handles the view. It can report when a request includes something outside that scope, such as navigation or a workflow action. The surrounding application decides which options to offer and checks permission separately for each. A request the grid can’t handle is never permission to pass its contents to a chat service.

## 7. Measuring the cost of a correct result · 330 words

In an issue tracker, a classifier can choose the affected component, an extractor can identify the version number and code can check the release history. When a developer asks how two regressions might be connected, a generative model can compare the reports and propose a test. [Home Assistant’s Assist](https://www.home-assistant.io/blog/2025/02/13/voice-chapter-9-speech-to-phrase/) offers another design to try. It can handle familiar requests locally before consulting a language model.

To test this approach in your own app, run the same requests through a generative model alone and through a classifier that calls the generative model only when needed. Count errors and retries, measure median and 95th-percentile response times, and divide the total cost of each approach by the number of tasks it completed correctly. If most requests still reach the generative model, the classifier may just add another delay. When enough requests stay on the cheaper path, the combination can beat both models alone: [one study](https://arxiv.org/abs/2610.24260) combined a fine-tuned RoBERTa with GPT-3.5 and reached a higher F1 score than either, at 4.4% of GPT-3.5’s cost.

On a grid, test repeatability by applying the same checked operations to the same starting view twice. Test consistency by asking for “above $50,000” and “over fifty grand” and comparing the filters. In our test, GridCue filtered the first and asked about the second, which is the safe failure. For traceability, GridCue’s optional audit handler can connect an applied change and its undo by plan ID without recording the person’s words.

## 8. Other projects take different approaches · 200 words

Other projects let people change an application in plain language, and they differ in what the model is allowed to produce. In [AG Grid’s AI Toolkit](https://www.ag-grid.com/javascript-data-grid/ai-toolkit/) and [MUI X’s AI Assistant](https://mui.com/x/react-data-grid/ai-assistant/), a language model writes the grid’s new state, which the app then applies. [json-render](https://github.com/vercel-labs/json-render) and Google’s [A2UI](https://github.com/google/A2UI) let a model generate interface descriptions from a fixed catalog of components. [CopilotKit](https://github.com/CopilotKit/CopilotKit) can limit an agent to components the developer registered. [semantic-router](https://github.com/aurelio-labs/semantic-router) picks among declared routes, and its newer versions can pass the choice to a decision model. Each makes a different trade between what the model may write and what the application decides. Reading them side by side is a good way to choose where that line belongs in your own product.

## 9. The agentic operating system · 170 words

We think the agentic operating systems people will use bring together human judgment, classification and extraction models, generative models and deterministic rules, each doing the part it does best. To the person, they should feel like one system. You should be able to move from a forecast to a question to a conversation without explaining the deal three times. The software can remember which deal you meant while leaving you in control of which details Maya gets to see.

The useful question for a developer is where an application needs judgment, and the smallest kind of intelligence that can supply it. Often the answer isn’t a language model. Sometimes all you need is a decision.

## Editorial notes

**Title.** "The Cost of a One-Word Answer" (from #79) is the working title. It is concrete, and it names the opening example. #81 proposed "Overqualified", subtitled "Your LLM is picking from a list." That is shorter, but it is a figure of speech, which the owner's review of #79 warned against. The owner chooses.

**Figures.** The P2 spec plans three figures. Revised briefs:

1. A generated answer and a choice from supplied options, both checked by the application.
2. The two close dates followed through the app's definition of Forecast change into the preview.
3. One input field leading to a grid view, an AI conversation or a colleague, with a mark at each point where the person chooses what crosses over.

Drop figure 3 if the interactive example shows the same thing.

**Proposed interactive example for section 6.** One screen with synthetic deals lets readers try:

- the view request;
- an uncertain phrase;
- a question about a deal;
- a return to the grid;
- a request to talk to Maya.

Label it as a scripted simulation. No model runs, no message leaves the page, and no real records appear. This adds an `<IntentBarDemo>` component to the P2 spec.

**Reproduction.**

- **Setup:** GridCue 0.3.0, the Rows Adapter and the rule-based Mock Provider, on 2026-12-30.
- **Schema:** a synthetic schema that declares:
  - one deal per row;
  - Forecast change with two values, "Moved out of this quarter" and "Still in this quarter";
  - Amount as the default currency column;
  - Owner as text, with the alias "rep".
- **Data:**
  - Two $80,000 deals use the dates in section 3.
  - A third deal, worth exactly $50,000, crosses the quarter boundary.
  - Only the $80,000 July deal qualifies.
- **Results, rerun independently on #81's branch the same day:**
  - The section 3 request gives the preview shown.
  - The dictated request in section 4 asks to rephrase "rep".
  - The suggested rewrite previews "Filter Forecast change to Moved out of this quarter; group by Owner".
  - "Show me the big deals" asks for a value.
  - "Above $50,000" filters, and "over fifty grand" asks.
- **For readers to rerun these,** add this schema as a fixture in `fixtures/sales/`, next to wealth and ledger.
- **What is illustrative:** the conversations and the rewrite step itself.

**Evidence.** [Claims](../../CLAIMS.md) · [Sources](../../operations/source-registry.md) · [Original notes](intelligence-without-generation.md) · [Earlier draft](ideas-001-intelligence-without-generation.mdx).

- Reserve GridCue performance figures for a new, documented run, using the owner's updated numbers. The news study and the Decision Index measure different tasks.
- Before review, recheck these against their primary pages:
  - Clef's base model names;
  - NuExtract's licences;
  - every project in section 8.

  `CLAIMS.md` requires a fresh check before any comparison.

**Kept out:**

- untuned Laya results and pilot links (owner's ruling on #81);
- Cloudflare's scores comparing Clef with Jev;
- Karpathy's "autonomy slider", which was seen only in transcripts;
- Tambo, archived on 2026-12-22;
- the full argument about agents submitting their own plans, saved for a later essay.

**Where each part came from.**

- **#79:** sections 1 to 4, 6 and 7 as written; the sales example and its reproduction; the claims rows C-BAR, C-SETUP, C-CLEF and the reworded C-PROVIDERS.
- **#81:**
  - in section 1, the paragraph on nondeterminism and schemas;
  - in section 3, the Horvitz sentence and the data boundary;
  - in section 4, the real run of the dictated phrase;
  - in section 5, the wider set of models and the Decision Index;
  - in section 7, the cascade study and the "fifty grand" result;
  - sections 8 and 9;
  - the Laya accuracy limit in C-LAYA.

GridCue is an independent project. It is not made, sponsored or endorsed by TypeSafe AI or Cloudflare.
