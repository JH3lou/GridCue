# Claims register

The one source of what GridCue may say about itself. Every other marketing file links here. Checked against the repo on 2026-12-03, at 0.3.0.

A draft cites a claim by ID in its front matter (`claims: [C-ROWS, C-PREVIEW]`). If a claim isn't here, check it against the code, the Site's docs or a primary source, and add it before you use it. Recheck every row on each release.

An ADR is a decision, not proof that something shipped. Several accepted ADRs aren't built, and a few still say "Not yet built" after their feature shipped. Check `packages/gridcue/CHANGELOG.md` and the code.

## What GridCue does today

| ID | Approved wording | Limits to respect | Evidence | Avoid |
| --- | --- | --- | --- | --- |
| C-OSS | GridCue is open source under the MIT license. | The name and logo aren't covered by it. | `LICENSE`, README | |
| C-VIEW | GridCue changes the view: filters, sorts, grouping, totals, columns, pins and density. It never edits records. | What works depends on the Grid Adapter. A total is a sum or an average. | `safety.mdx` | "Answers questions about your data", "analyses", "insights" on their own |
| C-PREVIEW | Every change is previewed before it applies. There is no auto-apply. | | `safety.mdx` | "Instantly rearranges your grid" |
| C-ATOMIC | A request with several parts applies completely or not at all. | | `safety.mdx` | |
| C-UNDO | Every applied change can be undone. | Undo is refused if it would erase a newer change. | `safety.mdx` | "Undo anything, any time" |
| C-CLOSED | The provider picks among choices the app declared. Code builds the plan, validates it and writes the preview. | Structured output doesn't make the pick right. | `intent-protocol.md`, ADR 0022 | "Guarantees correct results", "eliminates hallucinations" |
| C-ASK | When a request is ambiguous, GridCue is built to ask or decline rather than guess. | Not every ambiguity is caught. `product.md` lists a known wrong view. | `safety.mdx`, `product.md` | "Never guesses", "never wrong" |
| C-ROWS | GridCue never sends rows to the provider. | What is sent: the request text, the amounts, dates and names read from it, exposed column metadata, approved enum values, and a summary of the current view. A name the User types is in the request. Say this wherever privacy is the point. | `safety.mdx`, "The data boundary" | "Nothing leaves your app", "private by default", "no application state is sent" |
| C-KEYS | Provider keys stay on the Host's server. | The Host must protect the endpoint. GridCue adds no auth. | `safety.mdx`, `pnpm check:bundles` | "Secure", "enterprise-ready" |
| C-AUDIT | GridCue can emit a structured audit event for each outcome. | Off until the Host passes a handler. | `safety.mdx` | "Full audit trail" |
| C-GRIDS | Works with TanStack Table, AG Grid Community 34 to 36, rows in memory, and rows from your own server. | The AG Grid adapter doesn't group, pin, total, count or change density. Enterprise is untested. | CHANGELOG 0.3.0 | "Works with every grid" |
| C-PROVIDERS | GridCue 0.3.0 ships with Jev as its first Intent Provider. Developers can build their own providers. | Jev is the only model integration in the release. | [Server exports](../packages/gridcue/src/server/index.ts), `build-a-provider.mdx` | "Works with any model" |
| C-LAYA | You can run GridCue with Laya locally or on your own servers. We’re working on a version of Laya with open weights edited for grid requests. | Supply a compatible client through the Jev provider. The package has no separate Laya export. No claims about improvements or pilot results. Untuned Laya is weak on GridCue's questions (Run A, 2026-12-10), so never give a Laya accuracy or latency figure. Laya is Convai Innovations', not TypeSafe's. | [Client option](../packages/gridcue/src/server/jev.ts), [Laya server](https://huggingface.co/convaiinnovations/laya), [integration](https://github.com/JH3lou/GridCue/pull/75), [weight editing](https://github.com/JH3lou/GridCue/pull/76) | “Ships with Laya” |
| C-CONFIDENCE | GridCue uses confidence thresholds for provider answers. Developers can set stricter thresholds. | By default, answers at or above 0.85 can be used, answers from 0.65 to below 0.85 can prompt a question, and lower scores are discarded. Other checks still apply. | [Providers and confidence](../apps/site/content/docs/concepts/providers-and-confidence.mdx), [compiler](../packages/gridcue/src/core/compile.ts) | “85% certain the view is right” |
| C-ROUTE | GridCue can report unsupported parts of a request by category, including navigation and workflow actions. The app can use those categories to offer other options. | The app owns routing, authorization and chat. An unsupported category alone cannot identify a destination or authorize a handoff. | [UnsupportedCategory](../packages/gridcue/src/core/protocol.ts) | “GridCue opens chats” |
| C-SETUP | The GridCue skill helps coding agents connect a grid and configure aliases, permitted values and domain terms. | Developers review the mappings and test the result. | [GridCue skill](../skills/gridcue/SKILL.md) | “Automatic setup” |
| C-BAR | One user adapted GridCue for a single input field that can offer a grid view, an AI chat or a conversation with a person. | Describe only the generic interaction. Use fictional examples or owner-supplied images or recordings of the bar. Never disclose the app name, code, schemas, measurements or real data. | Owner’s review of #81, 2026-12-30 | Customer or endorsement claims, or attributing the whole bar to GridCue |

## Measured results

| ID | Approved wording | Limits to respect | Evidence |
| --- | --- | --- | --- |
| C-EVAL-SEP | "186 labelled live requests on a synthetic wealth schema, 0 wrong views (jev-1.13.0, September 2026)" | Always give the whole sentence. Of the 186, fan-out got 159 exactly right and focused 122. The others weren't exact, and none was a wrong view. It predates 0.2.0 and 0.3.0. **Later testing found wrong views in 0.2.0 on other requests (C-EVAL-NOV).** Never use it to mean "GridCue makes no mistakes". | `evals.mdx`, `choosing-a-strategy.mdx`, commit `db3fe39`. ADR 0015 records the run before it: 176 requests. |
| C-EVAL-NOV | "In November 2026, a live Jev run found 4 wrong views on new reading cases. We added three checks, and those four cases now pass live." | The full live run was not repeated after the checks. On four older sets the run had 0 wrong views. | PR #21, ADR 0022 |

**No live Jev run covers the 0.3.0 features.** For those, say what was tested (the adapter contract suite) and give no accuracy figure. Never cite the third-party Host test described in PR #21.

## Not built: say "planned" or nothing

| Topic | Status |
| --- | --- |
| C-CLEF | Clef support is planned. GridCue has not been tested with Clef. The [model card](https://huggingface.co/Cloudflare/clef) describes API compatibility. The roadmap comes from the owner’s review of #81 on 2026-12-30. |
| Local Resolver (reading requests with no provider) | ADR 0020. Not in the code. |
| Saved views, grid routing, editing a Preview, Rows Shown, recent requests | Accepted ADRs (0034 to 0040). Check the CHANGELOG before mentioning any of them. |
| An agent submitting a View Plan for the same Preview, apply and undo | `validatePlan` is public and a plan can be marked `"api"`. The Controller accepts only text, so this is an architectural opportunity, not a feature. |
| Other datasets | The repo has the wealth and ledger fixtures. The shipments dataset in the product brief doesn't exist. |

## Never claim

- **Adopters, pilots, customers, testimonials or "trusted by".** None are on record.
- **The Mock Provider.** Don't mention it in public writing. It was built as the Site demo's rules, not as part of the toolkit (owner, 2026-12-30). Quote only results from a live provider run, with the provider and version stated.
- **Affiliation with, or endorsement by, TypeSafe, AG Grid, TanStack or anyone else.** Say "built for TypeSafe's Jev".
- **Details of the private Host-testing codebase.** C-BAR is the only permitted example.
- **Vendor speed or cost multipliers.** Attribute any vendor result to the vendor, and leave out the multipliers.
- **"Deterministic" about the whole system.** Interpretation is probabilistic when a model is used. Compiling, validating, previewing and applying are deterministic.
- **Competitor gaps without a fresh check.** The product brief's comparison dates from 2026-09-24.

## Known disagreements to fix

- The Site's home page says "Anything ambiguous becomes a question, never a guess". That is stronger than C-ASK allows. Fix it in phase 2.
- The product brief's evidence line says 176 requests. The Site's 186 is the later figure.
