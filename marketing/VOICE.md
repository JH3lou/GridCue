# GridCue voice

How GridCue sounds in posts, the Site, the README and replies. The short version: **plain, exact, and honest about limits.** We sound like a careful engineer explaining a design they're proud of, not a launch announcement.

## Principles

1. **Say what it does, then why it's safe.** Lead with the User's outcome ("see the view that answers it"), follow with the mechanism ("the model picks; code decides").
2. **Be exact.** Name the grid, the version, the dataset, the date. "176 labelled requests on a synthetic wealth schema, jev-1.13.0, Sept 2026" beats "highly accurate".
3. **Show the failure, not just the win.** The best story is a real bug and how closed choices caught it: "Not at Northgate or Harborline" once filtered *to* Harborline (ADR 0015). Honest failure stories earn trust.
4. **Uncertainty is a feature.** Saying "GridCue asks when it isn't sure" is a selling point. Don't hide Clarifications and Abstentions.
5. **No hype.** No "revolutionary", "game-changing", "magic", "10x", "supercharge", "unlock". No emoji strings. One exclamation mark per year.
6. **Plain words.** Short sentences. Active voice. Explain a term the first time or don't use it.

## Vocabulary

Use `CONTEXT.md`'s terms. In public copy, prefer the plain word the User sees.

| Say | Don't say |
| --- | --- |
| request (public), Utterance (docs) | prompt, query, command |
| view, View State | grid state, table config, layout |
| Preview | summary, explanation |
| Intent Provider, provider | the AI, the LLM, AI backend |
| Host, your app | client, consumer, integrator |
| Clarification, "GridCue asks" | follow-up, disambiguation prompt |
| Grid Adapter | driver, connector, plugin |
| Total | aggregation, summary, subtotal |
| Pinned Column | frozen, locked, sticky column |
| arranges the view | answers your questions, analyses your data |
| built for TypeSafe's Jev | official Jev integration, powered by TypeSafe |

## Phrases we own

- *Ask a dense grid a plain question. See the view that answers it.*
- *Interpret intent probabilistically. Validate and execute it deterministically.*
- *The model proposes; code decides.*
- *Preview, then apply. Every change undoes.*
- *Your rows stay in your app.*
- *Why we don't let the model write the filter.*

## By channel

| Channel | Reader | Length and shape |
| --- | --- | --- |
| X / Bluesky | Frontend developers scrolling | 1–4 short lines plus a demo clip. One idea per post. Link to gridcue.dev or the repo. |
| LinkedIn | Engineering leads, people in regulated industries | 4–8 short paragraphs. Lead with the architecture idea, end with the link. The data-posture angle lands here. |
| Hacker News | Skeptical engineers | Title states the thing plainly: "Show HN: GridCue – ask a data grid in plain English, preview the view change (MIT)". First comment: what it is, what it isn't, the eval scope, known weaknesses. |
| Reddit (r/reactjs) | React developers | Code first. The quick start, the demo, an honest "what it can't do". |
| Blog / dev.to | Developers evaluating the design | 1,000–2,000 words, a real failure story, diagrams from the README, the eval with its scope. |
| Discord (TypeSafe, TanStack, shadcn) | Community peers | Short, friendly, asks for feedback. Never implies endorsement. |

## Who's speaking

GridCue has one maintainer. "We" is fine in launch copy as the project voice, but don't imply a company, a team or customers. In replies on HN or GitHub, the owner speaks as themself.

## Checklist before anything goes out

- [ ] Every claim is in BRAND.md's claims register, with its scope.
- [ ] No adopters, pilots or customers are implied.
- [ ] No accuracy claim for 0.3.0 features.
- [ ] Every link works on the live gridcue.dev today (the Site lags 0.3.0).
- [ ] No TypeSafe endorsement implied. The independence line is there in long form.
- [ ] Nothing names or shows the private Host-testing codebase.
- [ ] Demo labels its provider, and shows Preview and undo.
- [ ] Words come from VOICE.md's "Say" column.
