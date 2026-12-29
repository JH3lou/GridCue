# Local npm downloads dashboard

The owner wants to see how downloads of `gridcue` change over time. The [owner's decisions and npm checks](../../planning/npm-downloads-grill.md) establish the local boundary and delegate the design and implementation.

## Approaches

Run a private Vite workspace app under `apps/admin`, bound to 127.0.0.1 by `pnpm dev:admin`. Keep it separate from the public Site, its previews and the published package. A hosted dashboard would require access management. A scheduled collector would require storage and maintenance when npm already holds the entire daily history. Use browser fetch and local storage. Anyone with access to this machine can open the local address while the server runs.

## Design pass

| Before | After | Why |
| --- | --- | --- |
| Separate npm API responses | A daily chart with a 7, 30, 90 day or lifetime selector, period total and change | See the trend and inspect exact days with pointer, touch or keyboard |
| No release context | Weekly version counts and shares beside the chart, clearly labelled with their fixed period | Changing the chart must never imply historical version data |
| A single count without coverage | Persistent lifetime total and latest available UTC date | Spot stale data and keep the launch baseline visible |

Apply the GridCue mark and orange accent to a restrained, layered light or dark surface. Put the chart first on small screens. Adapt dashboardcn's period and delta controls and LiveDocs' chart fill with attribution. Keep transitions short, respect reduced motion and provide an accessible daily table.

## Accuracy and recovery

Request npm's last available day. Read inclusive ranges of at most 500 days from the first publication on September 25, 2026 UTC, starting each range the day after the last. Require the exact package, bounds, consecutive dates and nonnegative integer counts. Never estimate today or substitute zero for missing data. Compare equal periods only when complete and omit percentage change for a zero baseline.

Cache a complete validated result in this browser. Recheck automatically on a later UTC day and allow manual refresh. Bound requests and retry transient failures. If refreshing fails, retain the previous result with a warning. If none exists, show a retry action. Fetch the last-week version breakdown independently of history totals. Its absence must leave the chart usable. No keys, Host data, telemetry, changes to public APIs or deployment.

Verify chunk boundaries, malformed data, cache failures, comparisons, and real npm totals. Inspect both themes, a narrow viewport, keyboard operation, refresh and offline recovery in a browser.
