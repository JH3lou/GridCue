# GridCue npm downloads

## Facts gathered on 2026-12-29

- The [product brief](product-brief.md#7-success-metrics-free-to-measure-targets-are-guesses) uses weekly npm downloads as a success metric. Downloads include repeat requests and can include automation. They cannot identify distinct users.
- The [registry](https://registry.npmjs.org/gridcue) dates the first release to September 25, 2026 UTC. Through December 28, the [95 daily counts](https://api.npmjs.org/downloads/range/2026-09-25:2026-12-28/gridcue) sum to 808, matching the [aggregate](https://api.npmjs.org/downloads/point/2026-09-25:2026-12-28/gridcue). The latest seven days account for 17 against 21 in the preceding week. The latest 30 days account for 109 against 271 in the preceding 30 days.
- The [version breakdown](https://api.npmjs.org/versions/gridcue/last-week) reports 8 downloads for 0.3.0, 5 for 0.2.0 and 4 for 0.1.0. This weekly snapshot has no date fields. Never combine it with the daily counts or label it with a selected historical period.
- [TanStack's investigation](https://tanstack.com/blog/npm-stats-the-right-way) found that npm silently truncates long requests. Use sequential ranges of at most 500 UTC days from publication through [the last available day](https://api.npmjs.org/downloads/point/last-day/gridcue). [npm includes both endpoints](https://github.com/npm/registry/blob/main/docs/download-counts.md), so advance one day after each end. Reject missing dates, repeated dates and invalid counts before updating a cached result.
- [The Site](../operations/site.md) serves static assets with public branch previews and no sign-in. A hidden route would still be public. A separate local tool needs no hosted service, secrets or package telemetry.
- [dashboardcn](https://dashboardcn.com/r/period-tabs.json) offers period controls and a [delta badge](https://dashboardcn.com/r/delta-badge.json). [LiveDocs](https://github.com/berlified/livedocsxyz/blob/main/apps/docs/components/ui/chart.tsx) supplies chart primitives. Both use MIT licenses. The LiveDocs domain did not resolve during research.

## Round 1

1. Where should the owner open the dashboard? Recommend a loopback-only app launched with `pnpm dev:admin`. A separate deployment with Cloudflare Access would support remote viewing. A page on the existing Site would be public.
2. Should the owner review the design and plan separately or delegate the remaining steps? Proposed scope is the npm package `gridcue`, a weekly comparison, a daily trend and a verified lifetime total.

| Question | Owner's answer |
| --- | --- |
| 1 | Local dashboard on this machine |
| 2 | Proceed through design, plan, implementation and review autonomously |
