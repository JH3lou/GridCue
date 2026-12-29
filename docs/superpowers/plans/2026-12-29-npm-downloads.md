# Local npm downloads implementation plan

> Use Superpowers executing-plans for the two tasks below. The owner delegated review and implementation.

**Goal:** Open verified GridCue download trends locally with `pnpm dev:admin`.

**Architecture:** A private workspace app reads npm in the browser. Keep the public Site and package independent.

**Tech stack:** Workspace Vite, React, TypeScript, Vitest, CSS and SVG.

**Spec:** [Local npm dashboard](../specs/2026-12-29-npm-downloads-design.md)

## Global constraints

Bind to 127.0.0.1 only. Use no credentials, telemetry, server storage or public routes. Start on 2026-09-25 UTC and request at most 500 inclusive days per range.

## Review focus

- The 501st day appears once, even across a year boundary.
- Gaps and duplicate dates cannot overwrite a good snapshot.
- A zero baseline cannot generate an infinite percentage.
- A failed versions request leaves history usable.
- A narrow viewport and keyboard input both allow exact daily inspection.

### Task 1: npm history

- [x] Register `apps/admin` in `vitest.config.ts` and add its private manifest and TypeScript config. Use the existing workspace versions.
- [x] Write `apps/admin/downloads.test.ts` and run `pnpm test --project admin`. Expect the missing module to fail. Assert 501 distinct days from two ranges, malformed history rejection, valid zeroes, unavailable versions, retry, corrupt cache and equal-period comparisons.
- [x] Implement `loadDownloads(): Promise<Snapshot>`, `readCache(): Snapshot | null` and `summarize(days: Day[], period: number)` in `apps/admin/downloads.ts`. A snapshot contains daily counts, optional weekly versions and a check timestamp.
- [x] Repeat the tests and typecheck. Expect all to pass.

### Task 2: dashboard

- [x] Confirm the root script is missing. Add `dev:admin` in `package.json`, `apps/admin/index.html`, `main.tsx`, `chart.tsx`, `style.css` and MIT notices. Use task 1's snapshot and comparison. Follow the spec's design pass.
- [x] Document startup in `docs/operations/development.md`. Check both themes, phone width, range controls, daily inspection, refresh, unavailable data and recovery. Compare live totals with npm.
- [x] Run `pnpm lint` and `pnpm check` in a clean copy if nested worktrees interfere. Expect zero failures. Review the whole diff, resolve material findings, and commit locally.
