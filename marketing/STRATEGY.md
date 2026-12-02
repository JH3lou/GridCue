# GridCue marketing strategy

Status: draft for the owner, 2026-12-01. Built on `docs/planning/product-brief.md` (approved 2026-09-24) and updated for 0.3.0. Where this file and the brief disagree, the brief's owner decisions win until this file is approved.

## Where we are

| Fact | Status |
| --- | --- |
| Release | `gridcue` 0.3.0 on npm (2026-11-25): AG Grid Community adapter, Query Adapter and Query Check, counts, totals, pins and density |
| Site | gridcue.dev is live but **lags 0.3.0**. Redeploy from `main` before pointing launch traffic at 0.3.0 features. |
| Adoption | **None on record.** No adopters, pilots or outside PRs yet. |
| Live accuracy evidence | Two live runs on record: **September 2026** (ADR 0015: 176 cases, 0 wrong views, jev-1.13.0, synthetic wealth schema) and **PR #21**. 0.3.0 features had **no live Jev run**. |
| Maintainers | One |

## Goal for the next 90 days

**Get the first outside developers to a working command bar in their own app, and hear what breaks.** Stars are a side effect. The brief's targets still stand as guesses:

| Metric | Source | 30 days | 90 days |
| --- | --- | --- | --- |
| npm weekly downloads | npm downloads API | 75 | 300 |
| GitHub stars / forks | GitHub | 150 / 10 | 500 / 40 |
| Issues or Discussions by people other than the owner | GitHub | 10 | 40, plus 3 merged outside PRs |
| `/demo` visits; quick-start visits | Cloudflare Web Analytics | 2,000; 400 | 6,000; 1,500 |
| Time to first success | Three new people, keyless | ≤ 10 min | ≤ 5 min |
| Named adopters or pilots | Discussions "Show and tell" | 1 | 3 |
| Wrong views in the live eval | `pnpm eval:live` | **0 (gate)** | 0 on ≥ 2 schemas |

Record each month's numbers in `analytics/`, one file per month (`YYYY-MM.md`).

## Audiences

| Audience | What they need to hear | Where they are |
| --- | --- | --- |
| **Product engineer** on TanStack, shadcn or AG Grid (adopter) | "Ship an 'ask your table' feature this sprint without an LLM pipeline or leaking rows." | X, r/reactjs, TanStack and shadcn Discords, HN |
| **Platform or security lead** in a regulated firm (approver) | "It can't edit data, doesn't see rows, and previews and audits every change." | LinkedIn, long-form posts |
| **AI-engineering crowd** | "Intelligence without generation: typed judgments plus deterministic code, not an LLM writing state." | X, HN, TypeSafe Discord |

End Users (advisors, ops leads) are who the demo is about, not who we market to.

## Message hierarchy

1. **Outcome:** ask a dense grid a plain question, see the view that answers it.
2. **Architecture:** interpret intent probabilistically, validate and execute deterministically. The model never writes the filter.
3. **Proof:** Preview, atomic apply, undo, Clarification; rows stay in your app; a public labelled eval with its scope.
4. **Ease:** one npm package, keyless first run, TanStack, AG Grid Community, any array, rows on your server.

The owner's seed copy leads with 2. That's the right lead for the AI-engineering audience. Lead with 1 for product engineers.

## Differentiation

AG Grid's AI Toolkit and MUI X's "Ask Your Table" are paid-tier only, and both let an LLM write grid state. openstatus data-table-filters is MIT but filters only, with no preview. GridCue's edge (brief §3):

1. The model never writes the plan.
2. Preview, atomic apply, undo, Clarification and Abstention are built in.
3. Free and grid-agnostic, including AG Grid **Community**.
4. A public labelled eval, scoped honestly.
5. Rows aren't sent by design.

Honest weaknesses to say out loud when asked: narrower operations than AG Grid and MUI (no pivot or charts), one real provider, English only, React-only UI, one maintainer at 0.x.

## Launch sequence

The brief's gated plan, updated for 0.3.0. Each step waits for its gate.

| # | Step | Gate |
| --- | --- | --- |
| 0 | Redeploy gridcue.dev from `main` so the Site matches 0.3.0 | Owner merges; check the demo and docs live |
| 1 | Record the demo clip (`assets/demos/`) | Site or local `main` build; provider labelled; Preview and undo shown |
| 2 | **Launch post** (`content/drafts/2026-12-launch-post.md`) on X, LinkedIn and Bluesky | Steps 0–1; VOICE.md checklist passes |
| 3 | Soft launch: TypeSafe Discord, awesome-typesafe-jev PR, TanStack and shadcn channels | Owner can answer questions for a week |
| 4 | shadcn registry directory PR | Registry live at `gridcue.dev/r/` |
| 5 | Technical post: "Why we don't let the model write the filter" | Real failure stories (ADRs 0012, 0015); eval with scope |
| 6 | Show HN, then r/reactjs | Soft-launch fixes in; demo stable; owner free for 6 hours; Tue–Thu morning US time |

**Optional before step 5:** a live Jev run covering 0.3.0 features, so the technical post can cite current evidence. Without it, the post cites September 2026 and PR #21 only, and says so.

## Content pillars

| Pillar | Example pieces |
| --- | --- |
| **The architecture** | "Intelligence without generation"; "Interpret probabilistically, execute deterministically"; closed choices vs JSON generation |
| **Failure stories** | "Roth IRAs grouped by rep" dropped its filter (ADR 0012); "Not at Northgate or Harborline" (ADR 0015); "Largest households first" now asks |
| **How-tos** | Keyless in 10 minutes; AG Grid Community; rows on your server with the Query Check; protecting the endpoint |
| **Data posture** | What leaves the browser, and what never does |

## Content workflow

```
content/drafts/      → being written; not yet checked
content/scheduled/   → passed the VOICE.md checklist; filename starts with the go-live date
content/published/   → live; add the URL and date at the top
```

Name files `YYYY-MM-DD-<slug>.md`. Front matter: `channel`, `status`, `owner_approved` (yes/no), `assets`, `claims` (which claims-register rows it uses).

## Open questions for the owner

1. What does PR #21's live run show, so BRAND.md can state it?
2. Run a live Jev eval over 0.3.0 features before the technical post?

Settled: `marketing/` stays in this repo, at least for now (owner, 2026-12-01). The wider brand and editorial system is being planned in `docs/planning/brand-and-editorial-grill.md`, which will replace parts of this file.
