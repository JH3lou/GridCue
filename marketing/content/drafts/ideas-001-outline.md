---
publication: ideas
number: 1
status: draft
owner_approved: no
claims: [C-VIEW, C-PREVIEW, C-ATOMIC, C-UNDO, C-CLOSED, C-ASK, C-AUDIT, C-KEYLESS, C-PROVIDERS, C-LAYA, C-CLEF, C-CONFIDENCE, C-ROUTE, C-SETUP, C-BAR]
---

# The Cost of a One-Word Answer

*When a classifier is enough, and where a generative model helps.*

Ideas 001 · Annotated outline for a 1,900-word essay

## 1. The cost of classifying a million news stories · 220 words

Suppose you’re building a news app. You send a headline and a short description to a large language model and ask it to reply with a single word, like “sports.” You’ve cut the answer down to the shortest label your app can use. You’re still paying the model to read every story and the instructions that go with it.

In [a 2026 preprint on news classification](https://arxiv.org/html/2602.06370v1), GPT-4o returned just one token per story on average. The researcher estimated that classifying a million stories would cost $276 with GPT-4o and $5.73 with a version of DistilBERT trained to pick the topic. The median wait per story was 411 milliseconds for GPT-4o and 108 for DistilBERT.

Those estimates cover the cost of running the models on the AG News dataset. The researcher gave GPT-4o no worked examples and assumed steady use of the server running DistilBERT. A team handling a few hundred stories a week might spend more training and hosting its own classifier than it saves.

**When your app already knows the possible answers, test a classifier before paying a generative model to write one.**

## 2. People describe the result they want · 240 words

People make small judgments when they use software, whether they’re talking to a frontier model or clicking through a dashboard. A sales manager who wants to see which deals fell out of this quarter’s forecast has to decide which date to filter, which previous forecast to compare it with and how to group the results.

Before generative AI became widely available, a team building that report might offer a few fixed views, hire specialists to configure each customer’s rules or use a business process management tool to draw the decision tree. A visual editor could save developers some coding, but someone still had to add a branch for each exception and update the rules whenever the business changed.

The same problem turns up when a marketer wants prospects who opened three emails but never booked a call, an executive wants regions that missed plan twice in a row, or an engineer wants packages whose downloads doubled this quarter. Each person can describe a useful result in one sentence, even if getting it means combining filters across several menus.

## 3. A classifier and a few rules can finish the job · 300 words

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

The manager can cancel or apply all three changes together. GridCue checks the view again before applying and allows undo while that change is still current. The manager can inspect the deals or change a filter directly in the table.

## 4. Unusual wording and missing information need different responses · 270 words

Suppose a manager dictates “The ones we moved out of this quarter, can I get those rep by rep?” If the classifier can’t interpret that phrasing, the application could ask a generative model to restate it once, keeping every condition the manager specified. A possible rewrite is “Group deals that moved out of this quarter by rep.” The manager can check the wording before the application submits it for classification. The same checks and preview still apply.

“Show me the big deals” presents a different problem. If the team has never defined “big,” a rewrite that inserts $50,000 invents a business rule. The person needs to supply the amount.

GridCue uses [confidence thresholds](../../../apps/site/content/docs/concepts/providers-and-confidence.mdx) for individual provider answers. By default, a score of 0.85 or higher lets GridCue use an answer. A score of at least 0.65 but less than 0.85 can prompt a clarification. Below 0.65 it discards the answer. A high score never authorizes a change. Developers can tighten these thresholds after testing the phrases people actually use.

## 5. Different models answer different parts of the request · 240 words

[TypeSafe’s Jev](https://docs.typesafe.ai/primitives/choice.md) and [Laya](https://huggingface.co/convaiinnovations/laya) can assign probabilities to choices the developer supplies. [Cloudflare’s Clef](https://huggingface.co/Cloudflare/clef) uses a Qwen model to read the input and scores the allowed answers together. For sales notes, [GLiNER2](https://aclanthology.org/2025.emnlp-demos.10/) can identify people and dates, while [Qwen3-Reranker](https://huggingface.co/Qwen/Qwen3-Reranker-0.6B) can rank the notes by relevance to a question.

GridCue 0.3.0 ships with a Jev integration. You can also run GridCue with Laya locally or on your own servers by connecting a compatible client to the Jev provider. We’re editing Laya’s open weights to specialize it for grid requests. Clef support is planned. We haven’t tested GridCue with Clef yet.

## 6. One input for the grid, the assistant and a colleague · 360 words

One user built GridCue into an input field that lets people change a view, ask an AI assistant a question or start a conversation with a colleague. Here’s a simplified example with fictional deals.

The manager selects Maya’s deal, the one that moved to July, and types “Why did this one move?” The application opens an AI chat beside the grid. With permission to read the deal notes, the assistant finds a request for a revised quote on Friday and a note on Monday saying the buyer’s approver is away until July 1. It can cite both notes and explain that neither confirms why the date changed.

From chat, the manager can ask “Show deals that moved out of this quarter, grouped by owner” to see the full list without the $50,000 cutoff. The app brings up a fresh grid preview. If the manager types “Let me talk to Maya,” the app offers to open a conversation with her. The manager confirms the recipient and chooses what to send.

GridCue handles the view. It can report when a request includes something outside that scope, such as navigation or a workflow action. The surrounding application decides which options to offer and checks permission separately for each. A request the grid can’t handle is never permission to pass its contents to a chat service.

## 7. Measuring the cost of a correct result · 270 words

In an issue tracker, a classifier can choose the affected component, an extractor can identify the version number and code can check the release history. When a developer asks how two regressions might be connected, a generative model can compare the reports and propose a test. [Home Assistant’s Assist](https://www.home-assistant.io/blog/2025/02/13/voice-chapter-9-speech-to-phrase/) offers another design to try. It can handle familiar requests locally before consulting a language model.

To test this approach in your own app, run the same requests through a generative model alone and through a classifier that calls the generative model only when needed. Count errors and retries, measure median and 95th-percentile response times, and divide the total cost of each approach by the number of tasks it completed correctly. If most requests still reach the generative model, the classifier may just add another delay.

On a grid, test repeatability by applying the same checked operations to the same starting view twice. Test consistency by asking for “above $50,000” and “over fifty grand” and comparing the filters. For traceability, GridCue’s optional audit handler can connect an applied change and its undo by plan ID without recording the person’s words.

We think an agentic operating system will feel familiar when you can move from a forecast to a question to a conversation without explaining the deal three times. The software can remember which deal you meant while leaving you in control of which details Maya gets to see.

## Editorial notes

**Proposed interactive example for section 6.** A single screen with synthetic deals lets readers try the view request, an uncertain phrase, a question about a deal, a return to the grid and a request to talk to Maya. Label the example as a scripted simulation. No model runs, no message leaves the page and no real records appear.

**Reproduction.** GridCue 0.3.0, Rows Adapter and rule-based Mock Provider, 2026-12-30. The synthetic schema declares a deal per row, Forecast change with two values (“Moved out of this quarter” and “Still in this quarter”), Amount as the default currency column and Owner as text with the alias “rep.” Two $80,000 deals use the dates in section 3. A third deal worth exactly $50,000 crosses the quarter boundary. Only the $80,000 July deal qualifies. The preview tests application behavior. The suggested rewrite and the request from chat both produced the same filter and grouping without an amount cutoff. The conversations and the rewrite step itself are illustrative.

**Evidence.** [Claims](../../CLAIMS.md) · [Sources](../../operations/source-registry.md) · [Original notes](intelligence-without-generation.md) · [Earlier draft](ideas-001-intelligence-without-generation.mdx). Reserve GridCue performance figures for a new, documented run. The news study measures a different task.

GridCue is an independent project. It is not made, sponsored or endorsed by TypeSafe AI.
