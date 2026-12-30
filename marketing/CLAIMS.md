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
| C-KEYLESS | Try it with no key: the Mock Provider runs in the browser. | The Mock follows fixed rules. It says nothing about model accuracy. | README, `gridcue/mock` | |
| C-PROVIDERS | Providers are pluggable. Jev is the first. | Jev is the only real provider that ships. No reference non-Jev provider exists yet. | `gridcue/server`, `build-a-provider.mdx` | "Works with any model" |
| C-LAYA | GridCue can be run on Laya, locally or on your own servers. | Through the Jev provider's `client` option, because Laya serves Jev's protocol. Untuned Laya is weak on GridCue's questions (Run A, 2026-12-10), so never give a Laya accuracy figure. Laya is Convai Innovations', not TypeSafe's. | `server/jev.ts`, `chore/laya-benchmarks`, owner 2026-12-30 | "Runs great on Laya", "Laya-powered" |
| C-CONFIDENCE | GridCue uses a provider's answer only above a confidence threshold, asks the User in a middle band, and discards answers below it. The app can set stricter thresholds. | Defaults: 0.85 or above is used, 0.65 to 0.85 asks a Clarification, and below 0.65 is discarded. GridCue abstains if nothing is left. The docs show stricter bands, not looser ones. | `api/create-grid-cue.mdx`, `concepts/providers-and-confidence.mdx` | |
| C-ROUTE | GridCue can be one part of a larger solution. When part of a request isn't a view change, it says so with a category, such as navigation or a workflow action, so the app can send it somewhere else. | The app does the routing. GridCue only reports the category. | `UnsupportedCategory` in `core/protocol.ts`, `api/protocol.mdx` | "GridCue routes requests to chat" |

## Measured results

| ID | Approved wording | Limits to respect | Evidence |
| --- | --- | --- | --- |
| C-EVAL-SEP | "186 labelled live requests on a synthetic wealth schema, 0 wrong views (jev-1.13.0, September 2026)" | Always give the whole sentence. Of the 186, fan-out got 159 exactly right and focused 122. The others weren't exact, and none was a wrong view. It predates 0.2.0 and 0.3.0. **Later testing found wrong views in 0.2.0 on other requests (C-EVAL-NOV).** Never use it to mean "GridCue makes no mistakes". | `evals.mdx`, `choosing-a-strategy.mdx`, commit `db3fe39`. ADR 0015 records the run before it: 176 requests. |
| C-EVAL-NOV | "In November 2026, a live Jev run found 4 wrong views on new reading cases. We added three checks, and those four cases now pass live." | The full live run was not repeated after the checks. On four older sets the run had 0 wrong views. | PR #21, ADR 0022 |

**No live Jev run covers the 0.3.0 features.** For those, say what was tested (the Mock Provider, the adapter contract suite) and give no accuracy figure. Never cite the third-party Host test described in PR #21.

## Not built: say "planned" or nothing

| Topic | Status |
| --- | --- |
| Local Resolver (reading requests with no provider) | ADR 0020. Not in the code. |
| Clef (Cloudflare's decision models) | Not run with GridCue. On the roadmap (owner, 2026-12-30). Cloudflare says Clef's API is compatible with Jev's. |
| A version of Laya edited for GridCue | In progress. Say "we're working on it", with no results until the pilot reports them. |
| Saved views, grid routing, editing a Preview, Rows Shown, recent requests | Accepted ADRs (0034 to 0040). Check the CHANGELOG before mentioning any of them. |
| An agent submitting a View Plan for the same Preview, apply and undo | `validatePlan` is public and a plan can be marked `"api"`. The Controller accepts only text, so this is an architectural opportunity, not a feature. |
| Other datasets | The repo has the wealth and ledger fixtures. The shipments dataset in the product brief doesn't exist. |

## Never claim

- **Adopters, pilots, customers, testimonials or "trusted by".** None are on record.
- **Affiliation with, or endorsement by, TypeSafe, AG Grid, TanStack or anyone else.** Say "built for TypeSafe's Jev".
- **The private codebase used for Host testing, by name or in technical detail.** Since 2026-12-30 its intent bar may be described, made generic, as one user's application of GridCue adapted to their app. It may be shown in screenshots or recordings the owner supplies, logo included. Never say "an application we built GridCue into", and never give its schemas, code or numbers (owner's review of PR #81).
- **Vendor speed or cost multipliers.** Attribute any vendor result to the vendor, and leave out the multipliers.
- **"Deterministic" about the whole system.** Interpretation is probabilistic when a model is used. Compiling, validating, previewing and applying are deterministic.
- **Competitor gaps without a fresh check.** The product brief's comparison dates from 2026-09-24.

## Known disagreements to fix

- The Site's home page says "Anything ambiguous becomes a question, never a guess". That is stronger than C-ASK allows. Fix it in phase 2.
- The product brief's evidence line says 176 requests. The Site's 186 is the later figure.
