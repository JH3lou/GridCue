# GridCue voice

Write like a thoughtful engineer who understands product design and enjoys explaining an interesting idea. Confidence comes from the argument, not from the intensity of the language.

## Principles

1. **Be specific.** Name the grid, the version, the dataset and the date.
2. **Show the thing.** Put an example before the abstraction it illustrates.
3. **State the limit next to the claim.** Uncertainty, questions and refusals are part of the design.
4. **Explain an unfamiliar term the first time,** preferably through an example.
5. **Let a point stand.** Don't announce that it matters.

## Words

`CONTEXT.md` defines the project's terms. This table only maps them to public wording.

| Topic | In public copy | In docs and code | Avoid |
| --- | --- | --- | --- |
| What the User types | request | Utterance | prompt, query |
| The arrangement on screen | view | View State | table config, layout |
| The check before applying | preview | Preview | summary, explanation |
| What interprets a request | provider, or name Jev | Intent Provider | "the AI" |
| The embedding app | your app | Host | client, consumer |
| When GridCue is unsure | "GridCue asks" | Clarification | follow-up |

"Application state" is fine in an essay about architecture. Don't use it to describe what a provider does or doesn't receive. Use C-ROWS for that.

**Prefer:** intent, interpretation, decision, capability, validation, execution, direct manipulation, inspectable, reversible, bounded, human control.

**Don't use:** AI-powered, supercharge, unlock, unleash, revolutionize, revolutionary, seamless, effortless, game-changing, cutting-edge, next-generation, magical, transformative, empower. Don't use "agentic" as an empty adjective, and explain what differs instead of saying "AI-native".

## Rewrites

| Instead of | Write |
| --- | --- |
| Unlock the power of AI with revolutionary natural-language data exploration. | Describe the view you want. GridCue translates it into validated grid operations. |
| Eliminate AI hallucinations with deterministic intelligence. | Constrain model decisions to known capabilities, then validate the proposed operations before applying them. |
| Replace outdated interfaces with conversational AI. | Natural language can complement existing controls without replacing them. |
| LLMs are unnecessary. | Not every intelligent task requires a generative model. |
| Our powerful AI understands your data. | GridCue interprets requests using schema metadata and declared capabilities. It never sends rows to the provider. |

## The anti-slop pass

Do this as a separate read, after the facts are right. Look for:

- "Not X, but Y" contrasts used more than once or twice in a piece
- one-line fragments used for drama ("Absolutely." "Not necessarily.")
- lists of exactly three, again and again
- openings about a fast-changing world, and conclusions that repeat the introduction
- "experts agree", "many believe", "the industry is recognizing" with no source
- em dashes where a comma or full stop would do
- several paragraphs in a row with the same shape
- heavy bold, and a call to action at the end of an essay

Fix the thought, not only the phrase. If a sentence says nothing once the pattern is gone, cut it.

## Good and bad, by format

**Essay opening**
- Bad: "In today's rapidly evolving AI landscape, one thing is clear: everything is changing."
- Good: "A support request arrives: 'Handle this as a priority.' The application needs one of five values."

**Engineering post**
- Bad: "We're thrilled to share how our robust engine handles complex queries."
- Good: "'Not at Northgate or Harborline' filtered to Harborline. The negation covered only the first name. Here is the rule that replaced it."

**Release announcement**
- Bad: "GridCue 0.3.0 is here, and it's a game-changer!"
- Good: "GridCue 0.3.0 adds an AG Grid Community adapter. It filters, sorts and arranges columns. It doesn't group yet."

**Social post**
- Bad: "Most developers get AI wrong. Here's why 🧵"
- Good: "'Show the big accounts' has no threshold in it. GridCue asks for one instead of picking a number."

**Demo caption**
- Bad: "Watch the magic happen."
- Good: "One request, four changes, previewed before any apply. Mock Provider, synthetic data, 0.3.0."

**Reply in a community thread**
- Bad: "Great question! You should check out GridCue."
- Good: "I work on GridCue, so I'm biased. For filters alone, a schema plus structured output may be enough. The preview step is where it got harder for us."
