---
publication: ideas
number: 1
status: draft
owner_approved: no
claims: [C-VIEW, C-PREVIEW, C-ATOMIC, C-UNDO, C-CLOSED, C-ASK, C-AUDIT, C-KEYLESS, C-PROVIDERS, C-LAYA, C-LAYA-BASELINE]
---

# The Intelligence Between Intent and Action

*When software can classify a request and extract what it needs, what are you paying a generative model to do?*

Editorial outline for Ideas 001 · GridCue · Target length of 1,900 words

For engineers and designers deciding what should happen when someone types a sentence into their product. The argument is that **the result a person needs should determine where generation enters the design, if it enters at all**. A useful application can finish the work with classification, extraction and ordinary code. The next request in the same box might deserve a generative model or a conversation with a colleague.

## 1. Which deal slipped? · 220 words

> Two deals worth $80,000 apiece have moved since Friday. Maya thought the first would close on June 6 and now expects June 13. The second moved just one day, from June 30 to July 1.
>
> At Monday’s pipeline review, you type “Show slipped deals over $50,000, grouped by owner.” Should you see both deals, or just the second?
>
> If you’re planning the week’s calls, you probably want both. If you’re explaining the hole in the quarter’s forecast, the one-day delay is the one that matters.

Stay with the meeting. Someone asks why the date changed, then asks to talk to Maya. In a single minute the team has asked for a view, an explanation and a person. Let the reader guess which of those jobs needs a generative model. Come back to Maya at the end.

Widen the opening through the same disagreement. A marketing lead looking for prospects who “went quiet” might mean no replies or no digital engagement at all. An engineering lead reading a technology adoption dashboard might count projects that installed a library or projects that still use it. An executive looking at either trend needs to know which definition made the chart.

## 2. What would you do with the model’s answer? · 260 words

Follow the developer who already has a working generative implementation. It returns valid JSON. The next line of code reads a field to pick a handler, copies an amount and discards the rest. That line is a clue about what the application needed.

Unpack the request in one paragraph. Classification identifies a view change. Extraction finds “$50,000” in the sentence. A parser turns it into a number, “over” excludes the boundary, and “by owner” selects the grouping. A regular expression may be enough for the amount. Semantic judgment earns its place where people use different words for the same thing.

Now ask who gets to define “slipped.” The business supplies the definition, code compares the dates, and the person chooses between meanings when both fit. A model can return a perfectly valid label for the wrong meeting.

*Transition* — Could we stop once the person has the right deals in front of them?

## 3. A view can be a complete answer · 310 words

Introduce GridCue here as one implementation. The sales application has already compared the dates and exposed a **Movement** column. For the forecast meeting it marks deals that moved out of the quarter as **Slipped**. Show the actual preview for the opening request.

```text
Filter Movement to Slipped
Filter Amount above $50,000
Group by Owner

No records will be changed.
```

This path is complete without a generative model. The provider chooses among options the application supplies. GridCue builds and checks the plan, shows the preview, then checks again when the person applies it. The changes take effect together. The person can cancel, adjust the resulting grid by hand or undo the change while the view remains current.

**Turn the example against itself.** Recompute Movement for any later close date. The same preview now leads to both deals. A better sales application would label the choice “Moved out of this quarter” or “Close date moved later” and offer both when needed. GridCue cannot recover a distinction the application left out. Contrast that blind spot with a missing threshold. “Show me the big deals” produced this question in the same test.

> What should “show me the big deals” filter on? Include a value, such as an amount or a category.

*Transition* — If the end result is a choice, a number or a few words copied from a source, how many ways are there to get it?

## 4. What does the model return? · 250 words

Organize the examples around work in the meeting. Keep the names inside the story.

When a request could belong to the grid or to a conversation, [Jev](https://docs.typesafe.ai/primitives/choice.md) and [Laya](https://huggingface.co/convaiinnovations/laya) can score supplied options. [Cloudflare’s Clef](https://huggingface.co/Cloudflare/clef) uses a Qwen model to read the input, then scores all the supplied options together. A large model can make a choice without composing a reply.

For an unstructured note, [GLiNER2](https://aclanthology.org/2025.emnlp-demos.10/) can classify the text and extract a person or date. To find which notes might explain a delay, [Qwen3-Reranker](https://huggingface.co/Qwen/Qwen3-Reranker-0.6B) can rank passages by relevance. Its reference code compares the scores for “yes” and “no.” A relevant note can still be wrong.

Return briefly to the project. GridCue 0.3.0 ships with Jev. We’ve also run GridCue locally with Laya and are working on a custom version to test whether editing its open weights improves how it reads grid requests. Keep the [pilot](https://github.com/JH3lou/GridCue/pull/76) distinct from the release.

## 5. What does the extra call buy? · 340 words

Give the strongest objection room. One generative model with a fixed output schema may be cheaper to maintain for a lightly used feature with changing requirements. It can use the same validation, preview and audit code. If the classifier passes nearly every request along, people wait for two models and the application pays for both.

Use a surprising detail from [a preprint on text classification](https://arxiv.org/html/2602.06370v1). On AG News, zero-shot GPT-4o returned just one token on average. Even so, its median response took 411 ms compared with 108 ms for fine-tuned DistilBERT. The author estimated $276 and $5.73 per million requests respectively, assuming sustained use of the encoder. Training costs and idle capacity change that calculation. The study compared two deployments, so it can’t isolate the cost of generation itself.

Then bring the argument home. In our [untuned Laya pilot](https://github.com/JH3lou/GridCue/blob/06378d8f9127c302444f4d065e89a19352f07f74/tuning/laya/benchmarks/2026-12-10-run-a-untuned/report.md), a request took a median of nine seconds across 400 synthetic development cases on a shared Mac. Only 11 outcomes matched exactly, and seven were classified as unsafe. This was a development run with the timeout raised to ten minutes, using Laya 0.5.3 on Apple’s GPU in mixed precision. A grid request can involve many judgments. A fast answer to one question tells you little about the wait for a usable view.

Give the reader a comparison they can run. Replay the same representative requests through both designs. Count wrong results, clarifications and retries alongside median and 95th-percentile wait times. Divide total cost, including fallbacks and hosting, by correctly completed tasks. Savings come when enough requests finish on the cheaper path.

Distinguish repeatability from consistency. Replaying the same validated operations against the same state should reproduce the view. Whether “over fifty grand” and “above $50,000” yield equivalent operations is a separate test. For traceability, show how an opt-in GridCue audit handler can link an apply and an undo by plan ID. It records the outcome and operation types by default, without the person’s words. It cannot tell us why Maya moved the date.

## 6. Why did it slip? · 270 words

Return to the second deal with two fictional notes. Friday’s reads “Procurement asked for a revised quote.” On Monday, Maya added “The buyer’s approver is away until July 1.” Which event delayed the signature?

In the same box, “Why did this one slip?” could open an AI conversation beside the selected deal. Given access to the relevant notes, a generative model could lay out the competing explanations, cite each source and say what is still unknown. If the system already has an authoritative reason code, showing it may settle the question.

“Can I talk to Maya?” could open a conversation with her after the user confirms the recipient. Leave the message unsent. The surrounding application owns routing, permissions and both conversations. GridCue handles only the view. When the destination is unclear, offer a choice before sharing context.

Step outside dashboards. [Home Assistant’s Assist](https://www.home-assistant.io/blog/2025/02/13/voice-chapter-9-speech-to-phrase/) can try its built-in conversation agent before turning to a configured language model. A request to switch on a light can finish locally. That design raises a useful question for the sales application. If we can’t tell which Maya the person meant, what would another model know that the person could settle with one click?

## 7. What should an agentic operating system remember? · 250 words

Make the prediction in the project’s own voice.

> We think an agentic operating system will feel intuitive when you can change what you’re asking for without having to explain what you’re working on all over again. As you move from the forecast to the notes to a conversation with Maya, the software has to remember which deal “this one” refers to. It also has to know that permission to read a note says nothing about permission to share it.

Bring human judgment back into the design. Someone who picked “out of this quarter” should be able to see which deals informed the explanation and decide which details Maya receives. A future agent could propose the same view through the same checks. Keep that possibility separate from GridCue’s current text interface.

Show how to try the pattern in an issue tracker. Extract the affected version from a bug report, classify the component and check the release history with code. If the developer asks how two regressions might be connected, a generative model can compare the reports and propose a test. Then give readers a way to inspect their own product.

> Find a place where your application asks a model a question, reads one field from the answer and throws the rest away. What does that field decide? If you can name every acceptable answer, try giving the application those choices directly. Then look for the first moment someone genuinely needs a new sentence.
>
> In Monday’s meeting, it might be the one you write to Maya.

## Editorial notes

**Evidence for the scene.** On 2026-12-30, GridCue 0.3.0 at `f633128`, Rows Adapter, Mock Provider, synthetic sales schema. Row noun `deal`, Movement values Slipped and Unchanged, Amount the default currency column, Owner text. The two $80,000 rows above were joined by a $50,000 deal that crossed the quarter boundary. That third deal stayed out under both definitions. The Mock uses fixed rules. The scene tests application behavior, independent of model accuracy. The conversations are hypothetical.

**Pacing.** Carry the meeting through longer paragraphs, using the short questions at the turns. Fold examples into sentences. Keep the preview line breaks because each line represents a separate change.

**Figures.** Use the first diagram to compare a generated tool call with selection from supplied choices, both checked. For the second, follow the two dates through one definition into the preview. Let the third trace the same input field to a view, an AI conversation or a colleague, marking each point where the person chooses what crosses over.

**Sources and credit.** Use the [source registry](../../operations/source-registry.md) and the [claims register](../../CLAIMS.md). GridCue is an independent project. It is not made, sponsored or endorsed by TypeSafe AI.

**Draft lineage.** [Original essay and notes](intelligence-without-generation.md) · [First MDX revision](ideas-001-intelligence-without-generation.mdx). Keep the sales scene as the thread through the piece. Save the full argument about agent access for a later essay.
