# The Site

The Site is `apps/site`: the marketing page at `/`, the demo at `/demo`, the docs at `/docs`, the changelog, and the Component Registry at `/r/`. It is fully static (ADR 0016).

## Run it locally

```bash
pnpm install
pnpm dev:site        # builds the package and registry, then serves http://localhost:5173
```

After the first run, `pnpm --filter @gridcue-internal/site dev` is enough unless the package or registry changed.

`pnpm build:site` writes the static Site to `apps/site/build/client`: prerendered HTML for every page, `404.html`, `sitemap.xml`, `robots.txt`, the RFC 9727 API catalog, the static search index, and `llms.txt`. It also copies `_headers`, which adds the Site's agent-discovery `Link` headers to `/` and the catalog response. To serve that output the way Cloudflare does, run `npx wrangler dev` in `apps/site`.

## Refresh the recorded strategy runs

The demo's "Compare strategies" tab shows live Jev runs recorded locally. The Site never calls Jev. With your key in the repo-root `.env.local`:

```bash
pnpm eval:record     # writes apps/site/app/data/strategy-runs.json
```

Review the diff before committing it. Every "ready" preview must be the view the request asked for.

## Deploy

It runs on Cloudflare's free plan, as the Worker `gridcue-site` with the custom domain `gridcue.dev`, both set in `apps/site/wrangler.jsonc`. There is no Worker code and there are no secrets. Cloudflare Workers Static Assets reads `apps/site/public/_headers` to add response headers without origin code.

**`main` is what's live.** Cloudflare builds and deploys every push to `main`, so nothing reaches gridcue.dev without a merge. A merge doesn't promote a Preview: Cloudflare builds `main` again and runs `wrangler deploy`, so the live Site is the merged code, not the Preview's files.

**Every pull request gets a Preview.** Cloudflare builds each push to a branch and runs `wrangler preview`, an open beta. The Preview is served at `<branch>-gridcue-site.<subdomain>.workers.dev`, and Cloudflare posts its link in a comment on the pull request. Look at a Site change there before merging. A Preview never touches gridcue.dev. Its URL is public but marked `noindex`. Later pushes update the same Preview. The free plan keeps 100 Previews and deletes the least recently deployed one first. To remove one sooner, run `npx wrangler preview delete --name <branch> --config apps/site/wrangler.jsonc`. CI's site build (broken MDX, broken internal links, the canary-key check) still runs on every pull request.

### Connect the repository (owner, once)

1. In the Cloudflare dashboard, open **Workers & Pages → gridcue-site → Settings → Build**, and connect the `JH3lou/GridCue` repository.
2. Set:
   - **Production branch:** `main`
   - **Non-production branch builds:** on
   - **Root directory:** `/`
   - **Build command:** `pnpm install --frozen-lockfile && pnpm build:site`
   - **Deploy command:** `cd apps/site && npx wrangler deploy`
   - **Preview command:** `cd apps/site && npx wrangler preview`
   - **Build variables:** optionally `VITE_CF_ANALYTICS_TOKEN` for Cloudflare Web Analytics (a public beacon token, not a secret). Leave `NODE_VERSION` unset: the build reads the Node version from `.node-version`, which CI and release use too.
3. Turn on the Worker's Preview URLs. `"preview_urls": true` in `wrangler.jsonc` sets them on the next production `wrangler deploy`, but `wrangler preview` never does, and until then each Preview builds with no URL.
4. Open a pull request, and check that Cloudflare comments with a Preview link that works. Merge it, then check the build log and https://gridcue.dev.

Never add `JEV_API_KEY`, or any other secret, to the Site's build settings. `pnpm check:bundles` builds the Site with a canary key and fails if it appears in the output.

### Manual deploy (fallback)

Only from an up-to-date `main`, so the live Site never differs from it:

```bash
git checkout main && git pull
npx wrangler login              # once; opens the browser
pnpm build:site
cd apps/site && npx wrangler deploy
```

`html_handling` is `drop-trailing-slash`, so pages are served at the slashless URLs the Site links to and lists in its sitemap. Missing paths get `404.html`.
