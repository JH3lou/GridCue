# Strategy, launch and measurement

Status: draft for the owner, 2026-12-03. Channels are in [DISTRIBUTION.md](DISTRIBUTION.md), the article list is in `content/ideas/backlog.md`, and claims are in [CLAIMS.md](CLAIMS.md).

## Where we are

| Fact | Checked 2026-12-03 |
| --- | --- |
| Release | `gridcue` 0.3.0 on npm |
| Site | The live changelog lists 0.3.0. Check each feature on the live Site before linking to it. |
| Adoption | None on record. The GitHub repo has 1 star and 0 forks. |
| Live accuracy evidence | September and November 2026 only. None for 0.3.0 features. |
| Maintainers | One |

## Goal

Get the first outside developers to a working command bar in their own app, and learn what breaks. Alongside that, publish essays people would share without using GridCue.

## Audiences

| Audience | What they need |
| --- | --- |
| Product engineers on TanStack Table, AG Grid or shadcn/ui | A keyless first run, working code, honest limits |
| Platform and security leads | Exactly what is sent, what can change, and what is logged |
| Engineers, designers and researchers interested in intelligent software | A good argument with real sources |

## Launch plan

Each step waits for its gate, and for the owner.

| # | Step | Gate |
| --- | --- | --- |
| 1 | Ideas and Blog live, with Ideas 001 | Phase 2's spec and plan approved and built |
| 2 | Avatar, banners, templates and project accounts | Phase 3. The owner creates the accounts. |
| 3 | First demo clips | `DEMO_GUIDELINES.md`, with requests rerun on the live demo |
| 4 | Launch post and Ideas 001 on X and Bluesky | Steps 1 to 3 |
| 5 | Soft launch in the TypeSafe, TanStack and shadcn communities | The owner can answer questions for a week |
| 6 | shadcn registry directory PR | The registry is live at `gridcue.dev/r/` |
| 7 | "Why we don't let the model write the filter" on the Blog | Claims rechecked |
| 8 | Show HN, then r/reactjs | Soft-launch fixes are in, and the owner is free for the day |

## Measurement

Analytics changes are **deferred** (owner, 2026-12-03). Until then, use what already exists, and write one short note a month in `analytics/YYYY-MM.md`.

| Signal | Source |
| --- | --- |
| Substantive issues, Discussions and integration requests | GitHub |
| Outside contributors and dependent projects | GitHub |
| Downloads, as a trend (they include bots and CI) | npm |
| Page views for docs, the demo and articles | Cloudflare Web Analytics, if it is turned on |
| Technical backlinks and thoughtful replies | Checked by hand |
| Time to a first working command bar | Watching a new person follow the quick start |

Followers and impressions are secondary. Don't trade credibility for engagement. The 30 and 90 day targets in `docs/planning/product-brief.md` §7 are guesses.

## Open for the owner

- Run live Jev evals over the 0.3.0 features before the technical post? Without that, the post cites the 2026 runs only, and says so.
