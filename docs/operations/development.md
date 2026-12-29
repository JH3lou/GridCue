# Local development

## Setup

Node 24.22.1 or later and pnpm 12.6 (via corepack) are required. `.node-version` holds the exact Node release that CI, release, and the Site build use; bump it there for a Node security release.

```bash
corepack enable
pnpm install
```

`pnpm-workspace.yaml` refuses packages published less than a day ago, and runs no dependency install scripts except esbuild's. If an install fails on either policy, do not loosen it without the owner's agreement.

## Everyday commands

| Command | What it does |
| --- | --- |
| `pnpm check` | The merge gate: lint, build, typecheck, tests, evals, registry build, package checks, bundle leak check |
| `pnpm lint` | Biome, then Oxlint with `@shadcn/lint` on `registry/` and `examples/vite/`. No shadcn rules are enabled yet; the owner adds them in `.oxlintrc.json` |
| `pnpm test` | Unit, contract, UI, registry, and eval tests. The live Jev test skips without a key |
| `pnpm eval` | Runs `evals/cases.jsonl` against the Mock Provider and prints the verdict table |
| `pnpm eval:live`, `pnpm test:live` | The same against real Jev. Requires `JEV_API_KEY` |
| `pnpm eval:payloads` | Records the request sent to the Intent Provider for every labelled request in `evals/payloads.jsonl`. `pnpm test` fails when one differs from its record. Run it after `pnpm build`, only when a change means to alter the request or adds a labelled set, and say why in the pull request |
| `pnpm eval:unplaced` | After `pnpm build`, counts per labelled set how many ready plans hold a word the placed-words lists (`core/placed.ts`) don't place, in any part, and lists the twenty most common. A report with no bar; it only reads results. `--verbose` lists each request |
| `pnpm dev:vite`, `pnpm dev:next` | Rebuild the package and start an example. `examples/ag-grid` has no root script: `pnpm build`, then `pnpm --filter @gridcue-internal/example-ag-grid dev` |
| `pnpm registry:build` | Writes the shadcn registry JSON to `registry/dist/r` |

## View npm downloads

Run `pnpm dev:admin` and open [the local dashboard](http://127.0.0.1:5174). Stop it with Ctrl+C. It binds only to this machine and stays out of the public Site. No account or key is needed.

The browser reads public npm counts for `gridcue` through npm's last available UTC day. Repeat downloads and automation can contribute. The chart compares equal periods when available. The version breakdown always covers npm's latest week and can update separately.

The browser saves the last verified history locally and rechecks on the next UTC day when you open the dashboard. Use **Refresh** for a new check. If npm is unavailable, the dashboard identifies the saved result and its coverage date. Clearing site data removes the cache.

## Using your Jev key

Put `JEV_API_KEY=…` in the git-ignored `.env.local` at the repo root, or export it in your shell (the shell wins). Both examples, `pnpm eval:live`, and `pnpm test:live` read that one file; `pnpm test` never does. Only server code reads it: the examples' `/api/gridcue` endpoints, the eval CLI, and the live test. `pnpm check:bundles` fails if it ever reaches a browser bundle.

## Network notes

`ui.shadcn.com` is blocked in the Claude Code cloud environment, so `shadcn add` fails there. The shadcn primitives in `registry/` and `examples/vite` are vendored from `shadcn-ui/ui` for that reason. `shadcn build` needs no network.

Node's built-in `fetch` ignores the cloud environment's proxy. Run live Jev commands there as `NODE_USE_ENV_PROXY=1 pnpm eval:live` and `NODE_USE_ENV_PROXY=1 pnpm test:live`, after allowing `api.typesafe.ai` in the environment's network access.
