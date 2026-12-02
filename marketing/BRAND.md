# GridCue brand

What GridCue is, how it looks, and what it may claim. Sources: `README.md`, `docs/planning/product-brief.md`, `CONTEXT.md`, the Site (`apps/site`), and the ADRs cited inline. When one of those changes, change this file to match. Don't keep two accounts.

## The one-liner

> **Ask a dense grid a plain question. See the view that answers it.**

The Site hero says "Ask your data a plain question…". Use the README form ("a dense grid") wherever a developer is the reader, and the Site form for a broader audience.

**One paragraph:** GridCue is an open-source TypeScript toolkit that turns a plain-language request into a checked, previewable, undoable change to a data grid's view: filter, sort, group, totals, columns. The model only picks among choices the Host declared, and deterministic code validates and applies the result. Rows stay in the Host's app by default. MIT, headless, and built for TypeSafe's Jev.

## The idea behind it

**Interpret intent probabilistically. Validate and execute it deterministically.** (owner's line)

This is the brand's spine. Every claim should trace back to it:

| Probabilistic part | Deterministic part |
| --- | --- |
| An Intent Provider (Jev, or your own) scores closed Candidates | Code finds Mentions, compiles the View Plan, checks it against the View Schema and policy, writes the Preview, applies atomically, and undoes |

## Three pillars

Each pillar is something the product does today (brief §1).

| Pillar | Claim | Proof |
| --- | --- | --- |
| **Ask, don't configure** | One sentence replaces a dozen filter, sort and group clicks, including compound and "also" requests. | ADRs 0014, 0015 |
| **See it before it happens** | A deterministic Preview, atomic apply, and undo. Ambiguity gets a Clarification, not a guess. | AGENTS.md principles 2 and 3 |
| **Your data stays yours** | Only column metadata, the current View State and Host-approved values go to the provider. Keys stay server-side. View changes only, never edits. | Intent protocol; `pnpm check:bundles`; ADR 0025 |

## The boundary (what GridCue is not)

Not a new data grid, not a chatbot over your data, not natural-language-to-SQL, not a row editor or workflow agent, not speech transcription. It arranges the view. It doesn't compute answers, write charts, or edit records.

## Claims register

Every public claim must be one of these, with its scope. If a claim isn't here, check it against the repo and add it before using it.

### Allowed

| Claim | Scope to state with it | Source |
| --- | --- | --- |
| Open source, MIT | Code and docs. The name and logo are not covered by MIT. | `LICENSE`, README |
| One npm package, `gridcue` | Current release 0.3.0 (2026-11-25) | ADR 0007, `packages/gridcue/CHANGELOG.md` |
| Works with TanStack Table, AG Grid Community 34–36, rows in memory, and rows from the Host's own server | AG Grid Enterprise is untested | README, CHANGELOG 0.3.0, ADRs 0032, 0033 |
| Runs with no key (Mock Provider, Local Resolver) | | ADR 0020 |
| Rows are not sent to the provider by default | Local Values are read in the browser and never sent (ADR 0025) | Intent protocol |
| The model never writes the View Plan | It scores closed choices; code compiles | README, ADR 0015 |
| Every change is previewed, atomic and undoable | | AGENTS.md |
| **Live eval evidence, September 2026:** 176 labelled live requests on a synthetic wealth schema, 0 wrong views (jev-1.13.0) | Always say: synthetic, one schema, that model, that date. Never "100% accurate". | ADR 0015 |
| **Live eval evidence, PR #21** | State only what PR #21's record says, with its date. *Owner: add the figure here before anyone quotes it.* | PR #21 |

### Not allowed

- **Accuracy for 0.3.0 features.** The AG Grid adapter, Query Adapter, Query Check and other 0.3.0 work had no live Jev run. Say "tested against the adapter contract suite and the Mock Provider", never an accuracy number.
- **Adopters, pilots, customers, "teams use", "trusted by".** None are on record. GridCue is pre-adoption.
- **"Official", "partnered with", or "endorsed by" TypeSafe or Jev.** GridCue is independent. Say "built for TypeSafe's Jev". Never use the TypeSafe logo, and never put "Jev" in the product name.
- **"Chat with your data", "AI analyst", "answers your questions about your data".** "Insight" only next to "the view that answers it".
- **"Never sends any state to an LLM".** The current View State and schema metadata are sent. The claim is about rows and keys.
- **Anything about the private third-party codebase used for Host testing.** Don't name it, describe it identifiably, or show it.
- **Live-Site claims ahead of the deploy.** gridcue.dev lags the 0.3.0 release. Don't point a post at a Site feature (for example, AG Grid in the demo) until it's live there.

## Visual identity

From the Site and `apps/site/public/`. Values are exact.

### Logo

- Files: `apps/site/public/logo.svg` (light backgrounds), `logo-dark.svg` (dark), `favicon.svg`, `apple-touch-icon.png`, `og.png` (Open Graph and GitHub social preview, one asset).
- The mark is a hexagonal "G" in ink with an orange cell, followed by the lowercase "gridcue" wordmark.
- In prose, spell it **GridCue**: capital G, capital C, one word. Never "Gridcue", "Grid Cue" or "GRIDCUE". The package and domain are lowercase: `gridcue`, `gridcue.dev`.
- Don't recolour, stretch, outline, or put the mark on a busy image. Use the dark file on dark backgrounds.

### Colour

| Role | Value | Where |
| --- | --- | --- |
| Ink | `#20252C` | Logo mark and wordmark |
| Signal orange | `#F25619` | The logo's one accent cell. Use it sparingly, for one thing per frame. |
| Light background / foreground | `oklch(1 0 0)` / `oklch(0.145 0 0)` | Site, shadcn neutral theme |
| Dark background / foreground | `oklch(0.145 0 0)` / `oklch(0.985 0 0)` | Site dark theme |
| Muted text | `oklch(0.556 0 0)` light, `oklch(0.708 0 0)` dark | Secondary copy |

The product UI stays neutral so it sits inside the Host's design. Orange is a brand accent, not a UI colour.

### Type

- **Inter** for everything (the Site loads it from Google Fonts), semibold with tight tracking for headings.
- The system mono stack for code, Utterances shown as code, and numbers that line up (`tabular-nums`).

### Motion

From `apps/site/app/app.css` (Site spec design pass). Product motion is quick and quiet.

| Token | Value |
| --- | --- |
| `--ease-out` | `cubic-bezier(0.23, 1, 0.32, 1)` |
| `--ease-in-out` | `cubic-bezier(0.77, 0, 0.175, 1)` |
| `--duration-press` | `160ms` |
| `--duration-popover` | `180ms` |
| `--duration-preview` | `240ms` |
| `--duration-exit` | `150ms` |

Marketing effects stay on the Site and never enter the package or registry (ADR 0003).

### Demos and screenshots

- Use the synthetic wealth dataset (the flagship) or the shipments and orders dataset. Never real data, and never the private Host-testing codebase.
- Show the whole loop: Utterance → Preview → apply → undo. Include one Clarification or one refusal ("Sell anything over 10%") when there's room: the safety story is the differentiator.
- Record both light and dark when practical. 15–20 seconds, no music needed, captions for any spoken words.
- Label which provider is running (Mock, Local Resolver, or Jev) and which version. A Mock demo must not imply model accuracy.
- Store sources in `marketing/assets/demos/` and stills in `marketing/assets/screenshots/`, named `YYYY-MM-DD-<what>-<light|dark>.<ext>`.

## Name and independence

GridCue is an independent project. It is not made, sponsored or endorsed by TypeSafe AI or Wispr Flow. Keep that line in long-form posts and on the Site footer.
