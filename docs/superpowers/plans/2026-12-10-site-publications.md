# Ideas and the Blog on the Site: Implementation Plan

Status: waiting for the owner's approval.

> **For agentic workers:** steps use checkbox (`- [ ]`) syntax. Each task names the model that runs it and the files it owns. Do not start a task whose "needs" are not done.

**Goal:** Ideas and the Blog on the Site, with checked content, figures, cards, feeds and metadata, the three content scripts, and Ideas 001 published once the owner approves it.

**Architecture:** Two Fumadocs MDX collections share one zod schema in `apps/site/content/schema.ts`. Thin React Router routes render shared article components, and every page is prerendered. Article cards are rendered to PNG by a root script and committed. The content scripts run with `tsx` from the root and import the same schema.

**Tech stack:** React Router 8 with `ssr: false` and prerender, Fumadocs MDX 15 (`fumadocs-mdx/macro`), Tailwind 4, zod 4.6.5, satori and `@resvg/resvg-js` (root devDependencies), Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-10-site-publications-design.md` (approved 2026-12-30). **Decisions:** `docs/planning/brand-and-editorial-grill.md`, and the owner's reviews of #79, #81 and #82.

## How the work is run

**PRs.** Each is a branch stacked on the one before, and merging is the owner's. The planning record (the spec, this plan and the grill log) is #73, on `docs/site-publications-spec`.

| PR | Branch | What | Needs |
| --- | --- | --- | --- |
| 0 | outside the repo | Throwaway prototype: essay page, three figures, interactive example | Plan approved |
| 1 | `feat/site-publications` | Schema, collections, routes, layouts, chips, navigation, `<Figure>`, `<Request>`, `<PreviewLines>` | Prototype reviewed |
| 2 | `feat/site-article-metadata` | `og:image`, article tags, JSON-LD, RSS, `_headers`, `llms.txt`, build check | PR 1, and #57 merged (or this branch rebased on it) |
| 3 | `feat/content-scripts` | `content:new`, `content:check`, `content:promote`, `assets:render`, fonts, marketing doc updates | PR 1 |
| 4 | `feat/site-intent-bar-demo` | `<IntentBarDemo>` | PR 1 |
| 5 | `fix/site-home-ambiguity` | The home page sentence, plus #57's two rows if #57 has merged | none |
| 6 | `feat/ideas-001` | Sales fixture, live Jev runs, final figures, the essay promoted, its card | PRs 1 to 4, the owner's go for the runs, and `owner_approved: yes` |

**Models**, chosen by what a mistake costs:

| Work | Model |
| --- | --- |
| Schema, collections, prerender paths, metadata and JSON-LD, `content:check` rules, the build check, and every review | Opus |
| Routes, layouts, components, the interactive example, figures, scripts, the prototype and docs | Sonnet |
| Changelog-style lines, link checks | Haiku |

**The gate for every PR:** `pnpm lint`, then `pnpm check`. Every UI change is checked in a real browser, light and dark, at 360, 768 and 1280 px, with before and after screenshots in the PR (`gh pr create --attach`).

**What needs the owner:**
- the prototype (PR 0);
- the go for each live Jev run (PR 6);
- `owner_approved: yes` on the essay (PR 6);
- every merge.

Nothing is posted outside the Site, and no deploy runs without the owner (`docs/operations/site.md`).

## Global constraints

Values are copied from the spec.

- **Type:** Inter only, loaded as today. Code and requests use the system mono stack. Figure labels use Inter with tabular numbers.
- **Dependencies:** `zod` 4.6.5 is a direct Site dependency. `satori` and `@resvg/resvg-js` are pinned root devDependencies and never enter the Site bundle or the package. No other new dependency.
- **Tags:**
  - **Ideas:** `interfaces`, `agentic-ux`, `model-architecture`, `semantic-decisions`, `hci`, `application-architecture`, `practical-ai`.
  - **Blog:** `engineering`, `release`, `tutorial`, `integration`, `experiment`, `benchmark`, `project`.
  - **Labels:** as in spec 4.3.
  - **Per article:** 1 to 3 tags.
- **Front matter:**
  - `title`: 1 to 80 characters.
  - `subtitle`: up to 140 characters, required for Ideas.
  - `description`: 50 to 160 characters.
  - `number`: Ideas only, unique, no gaps, shown as `001`.
  - `date`, and an optional `updated` on or after it.
  - `author`.
  - `claims`: IDs from `CLAIMS.md`.
  - `og`: optional, defaulting to `/og/<publication>/<slug>.png`.
  - **Drafts also carry:** `publication`, `status` (`draft` or `review`) and `owner_approved` (`yes` or `no`). A Site article that still has any of these three fails the check.
- **Reading time:** 230 words a minute, rounded up, at least 1. Front matter doesn't count.
- **Figures:**
  - **Wide:** `viewBox` 960 wide, labels at 16 px, shown when the container is 720 px or more.
  - **Narrow:** `viewBox` 400 wide, labels at 15 px, at most 480 px wide.
  - **Colour:** only from `var(--fig-*, fallback)`, with the six properties in spec 6.2.
- **Layout and motion:** spec 7.2, 7.3, 7.4 and 7.6, with exact values. Reading pages don't animate.
- **Routes:**
  - `/ideas`, `/ideas/:slug`, `/ideas/tags/:tag`, `/ideas/rss.xml`, and the same four under `/blog`;
  - Ideas 001 is at `/ideas/not-every-agentic-experience-needs-generative-ai`;
  - canonical URLs have no trailing slash.
- **Public writing:**
  - never mention the Mock Provider;
  - every quoted GridCue result comes from a live provider run, with the provider and version stated;
  - the intent bar appears only as C-BAR allows.

## Review focus

The inputs most likely to bite that no task's tests would otherwise exercise. Each line has its test in the task named.

1. **A slug or tag in the URL that doesn't exist** must give the 404 page, not a crash or an empty list (Task 1.3).
2. **A publication with no articles:**
   - its list shows its empty state;
   - its navigation link is absent;
   - its feed is valid and empty;
   - the build passes (Tasks 1.3, 2.2).

   Ideas has no articles until PR 6, so this is the state of `main` for most of the work.
3. **A title or caption with quotation marks, an ampersand or a non-ASCII character** must stay correct in the HTML, the feed XML, the JSON-LD and the card (Tasks 2.1, 2.2, 3.4).
4. **Dark mode in figures:** an SVG that uses a literal colour instead of `var(--fig-*)` must fail the check (Task 3.2).
5. **Typing in the interactive example:** empty input, a very long line, or text that matches two experiences must give "Which did you mean?", never an error or a stale response (Task 4.1).

---

## PR 0: The prototype (outside the repo)

### Task 0.1: Prototype the essay page, the figures and the interactive example (Sonnet)

**Files:** one HTML file in the session scratchpad, published as a private artifact for the owner. No repo files.

- [ ] Build the essay page from spec 7.2 with the first prose draft (`marketing/content/drafts/ideas-001-not-every-agentic-experience-needs-generative-ai.mdx`).
- [ ] Draw the three figures from spec 6.3, wide and narrow, using the `--fig-*` properties.
- [ ] Build the interactive example from spec 6.5 and 7.6.
- [ ] Show it in light and dark at 360, 768 and 1280 px.
- [ ] The owner reviews it. Changes go into spec sections 6 and 7 before PR 1's component code. The owner also decides whether `four-requests` stays, or whether the interactive example replaces it.

## PR 1: The publications (`feat/site-publications`)

### Task 1.1: Schema, tags and reading time (Opus)

**Files:**
- Create: `apps/site/content/schema.ts`, `apps/site/content/front-matter.ts`
- Modify: `apps/site/package.json`
- Test: `apps/site/test/schema.test.ts`

**Interfaces:**
- Produces:
  - `type Publication = "ideas" | "blog"`
  - `tags: Record<Publication, Record<string, string>>`, mapping tag IDs to labels
  - `ideasSchema` and `blogSchema` (zod object schemas for Site articles)
  - `draftSchema` (either one, plus the three draft fields)
  - `readingMinutes(markdown: string): number`
  - `parseFrontMatter(source: string): { data: unknown; content: string }` in `front-matter.ts`, wrapping `fumadocs-core/content/md/frontmatter`

Steps:
- [ ] Write the failing tests. Each rule in Global constraints gets one passing case and one failing case. For example:
  - `ideasSchema` rejects a missing `subtitle`;
  - `blogSchema` rejects `number`;
  - a description of 49 characters fails and one of 50 passes;
  - `tags: ["engineering"]` fails for Ideas;
  - `updated` before `date` fails;
  - a Site article with `status` fails.
- [ ] Test reading time: `readingMinutes` of 230 words is `1`, of 231 words is `2`, and of an empty body is `1`.
- [ ] Add `zod` at `4.6.5` to the Site's dependencies.
- [ ] Implement until the tests pass.
- [ ] Commit.

### Task 1.2: The collections and their loader (Opus)

**Files:**
- Modify: `apps/site/app/lib/source.ts`
- Create: `apps/site/app/lib/articles.ts`, `apps/site/content/ideas/.gitkeep`, `apps/site/content/blog/.gitkeep`, `apps/site/content/figures/.gitkeep`
- Test: `apps/site/test/articles.test.ts`, with fixture articles in `apps/site/test/fixtures/content/`

**Interfaces:**
- Consumes: Task 1.1's schemas, `readingMinutes` and `parseFrontMatter`.
- Produces:
  - `ideas` and `blog`, from `defineCollections({ type: "doc", dir, schema })`
  - `type ArticleSummary = { publication; slug; url; title; subtitle?; description; date; updated?; number?; tags: string[]; readingMinutes: number; og: string }`
  - `listArticles(publication: Publication): ArticleSummary[]`, sorted newest first
  - `getArticle(publication, slug): ArticleSummary | undefined`
  - `tagsInUse(publication): string[]`

Steps:
- [ ] Write the failing tests against the fixture articles:
  - newest first;
  - `url` is `/ideas/<slug>` with no trailing slash;
  - `og` defaults to `/og/ideas/<slug>.png`;
  - `tagsInUse` lists only tags some article uses;
  - an empty publication gives `[]`.
- [ ] Implement until they pass.
- [ ] **If the collection can't supply reading time at build** (spec risk 1), compute it in the content parser and write `apps/site/app/data/articles.json`, which the loader imports. Record that choice in the PR body.
- [ ] Commit.

### Task 1.3: Routes, prerender paths and the 404 (Sonnet)

**Files:**
- Modify: `apps/site/app/routes.ts`, `apps/site/react-router.config.ts`
- Create: `apps/site/app/routes/ideas/index.tsx`, `apps/site/app/routes/ideas/article.tsx`, `apps/site/app/routes/ideas/tag.tsx`, and the same three under `apps/site/app/routes/blog/`
- Delete: `apps/site/app/routes/blog.tsx`
- Test: `apps/site/test/routes.test.ts`

**Interfaces:**
- Consumes: Task 1.2's loader.
- Produces: one prerendered path for each list, each article and each tag in use.

Steps:
- [ ] Write the failing tests:
  - the prerender path list contains `/ideas`, `/blog`, each fixture article and each tag in use, and no tag nobody uses;
  - an unknown slug and an unknown tag each throw a 404 response.
- [ ] Implement the routes as thin modules over shared components (Task 1.4). `react-router.config.ts` reads `content/ideas` and `content/blog` with `parseFrontMatter`, as it already reads `content/docs`.
- [ ] Run `pnpm build:site` and confirm `postbuild.mjs` passes with no articles at all.
- [ ] Commit.

### Task 1.4: Article layout, lists, chips and navigation (Sonnet)

**Files:**
- Create: `apps/site/app/components/articles/article-page.tsx`, `article-list.tsx` and `tag-chip.tsx`
- Modify: `apps/site/app/app.css` (the essay scale), `apps/site/app/lib/layout.shared.tsx`

**Interfaces:**
- Consumes: `ArticleSummary` and `tags`.
- Produces:
  - `<ArticlePage article={ArticleSummary}>{children}</ArticlePage>`
  - `<ArticleList articles={ArticleSummary[]} />`
  - `<TagChip publication tag current?: boolean />`
  - navigation links Demo, Docs, Ideas, Blog, Changelog, where Ideas and Blog appear only when `listArticles(...)` is non-empty

Steps:
- [ ] Build to spec 5.2, 5.3, 7.2 and 7.3 with exact values:
  - the whole-entry link is the title's `::after`;
  - chips sit above it, with a 32 px hit area made with `::before`;
  - the current chip has `aria-current="page"`;
  - the empty states read "No essays yet." (Ideas, with a link to the Blog) and "No posts yet. Every release is in the changelog." (Blog).
- [ ] Apply the Ideas link rule. The spec's rule for the Blog (5.4) also applies to Ideas, because Ideas has no articles until PR 6. A link to an empty page is what the spec ruled out.
- [ ] Check in the browser with a fixture article copied into `content/ideas/` locally and not committed. Then check with none.
- [ ] Commit.

### Task 1.5: `<Figure>`, `<Request>`, `<PreviewLines>` (Sonnet)

**Files:**
- Create: `apps/site/app/components/essay/figure.tsx`, `request.tsx` and `preview-lines.tsx`
- Modify: `apps/site/app/components/mdx.tsx`, `apps/site/app/app.css` (the six `--fig-*` properties for light and dark)
- Test: `apps/site/test/figure.test.ts`

**Interfaces:**
- Produces:
  - `<Figure id caption />`, which inlines `content/figures/<id>.svg` and `<id>.narrow.svg` through `import.meta.glob(..., { query: "?raw", eager: true })`
  - `<Request>{text}</Request>`
  - `<PreviewLines lines={string[]} note />`
  - all three registered in `getMDXComponents`

Steps:
- [ ] Write the failing tests:
  - each SVG's IDs get a prefix for the figure and its variant, so two figures on one page share no ID;
  - figures are numbered in order of appearance;
  - a missing SVG throws at build, naming the file.
- [ ] Implement to spec 6.1 and 7.2. A container query at 720 px switches between the variants, and the hidden copy is `display: none`.
- [ ] Commit, then run the PR gate and attach screenshots.

## PR 2: Article metadata and feeds (`feat/site-article-metadata`)

### Task 2.1: `og:image`, article tags and JSON-LD (Opus)

**Files:**
- Modify: `apps/site/app/lib/seo.ts` (from #57), `apps/site/app/root.tsx`, and the article routes
- Test: `apps/site/test/seo.test.ts`

**Interfaces:**
- Consumes: #57's `pageMeta({ title, description, path })`.
- Produces: `pageMeta({ title, description, path, image?: { url: string; alt: string }, article?: { published: string; modified?: string; tags: string[] } })` and `articleJsonLd(article: ArticleSummary): string`.

Steps:
- [ ] Write the failing tests:
  - an article's meta has exactly one `og:image`, which is its card URL, with its title as the alt text;
  - `og:type` is `article`, with `article:published_time`, an `article:modified_time` only when `updated` is set, and one `article:tag` per tag;
  - a page without `image` gets no `og:image` from `pageMeta`;
  - the JSON-LD parses, and a title with `"`, `&` and `é` comes back intact.
- [ ] Implement until they pass. `root.tsx` writes the site-wide `og.png` only when the deepest route match has no `og:image`.
- [ ] Commit.

### Task 2.2: RSS feeds, `_headers` and `llms.txt` (Sonnet)

**Files:**
- Create: `apps/site/app/routes/ideas/rss.ts`, `apps/site/app/routes/blog/rss.ts`, `apps/site/app/lib/rss.ts`
- Modify: `apps/site/public/_headers`, `apps/site/app/llms/index.ts`, `apps/site/app/root.tsx` (the two `rel="alternate"` links)
- Test: `apps/site/test/rss.test.ts`

**Interfaces:**
- Produces: `rssFeed(publication: Publication, articles: ArticleSummary[]): string`.

Steps:
- [ ] Write the failing tests:
  - the feed is RSS 2.0, newest first;
  - each item has its title, link, `guid` (the URL), `pubDate`, description and one category per tag;
  - an empty list gives a valid feed with no items;
  - `&` and `<` in a title are escaped.
- [ ] Implement until they pass. `_headers` serves both feeds as `application/rss+xml; charset=utf-8`. `llms.txt` gains "Ideas" and "Blog" sections after the docs, as `[title](url): description`.
- [ ] Commit.

### Task 2.3: The `og:image` build check (Opus)

**Files:** modify `apps/site/scripts/postbuild.mjs`.

- [ ] Add a check that every `og:image` on `gridcue.dev` in the built HTML points at a file in `build/client`, with the same reporting as the broken-link check.
- [ ] Prove it fails: delete one card locally, build, and see the failure name the page and the image. Restore the card.
- [ ] Commit, then run the PR gate.

## PR 3: Content scripts (`feat/content-scripts`)

### Task 3.1: `pnpm content:new` (Sonnet)

**Files:**
- Create: `scripts/content/new.ts`
- Modify: root `package.json`, root `vitest.config.ts` (a new project, `content-scripts`, with `root: "scripts"`)
- Test: `scripts/content/new.test.ts`

**Interfaces:**
- Produces: `newDraft(publication: Publication, slug: string, opts: { draftsDir: string; siteDir: string }): string` (the path written).

Steps:
- [ ] Write the failing tests:
  - it writes `<draftsDir>/<slug>.mdx` with every field filled or `TODO`, including `status: draft`, `owner_approved: no` and the next Ideas `number`;
  - it refuses a slug that exists as a draft or on the Site;
  - it refuses a slug that isn't lowercase kebab case.
- [ ] Implement until they pass.
- [ ] Commit.

### Task 3.2: `pnpm content:check` (Opus)

**Files:**
- Create: `scripts/content/check.ts`
- Modify: root `package.json` (`content:check`, and `check` runs it right after `pnpm lint`)
- Test: `scripts/content/check.test.ts`

**Interfaces:**
- Produces: `checkContent(files: string[], opts): { file: string; level: "warn" | "error"; message: string }[]`. A draft's problem is `warn`, and a Site article's problem is `error`.

Steps:
- [ ] Write the failing tests, one per rule, each on a fixture file:
  - the schema;
  - a claim ID missing from `CLAIMS.md`;
  - a word from VOICE.md's "Don't use" line, read from the file;
  - the check fails loudly when that line can't be found;
  - more than one em dash per 400 words;
  - a `<Figure id>` without both SVGs;
  - an SVG without `<title>` and `<desc>`;
  - an SVG with a literal colour instead of `var(--fig-*)`;
  - a Site article without its card;
  - a Site article with a draft-only field;
  - a gap in Ideas numbers.

  Every message names the file, the field and the fix.
- [ ] Implement until they pass.
- [ ] Run `pnpm content:check` on the repo. The current drafts may warn. No Site article exists to fail.
- [ ] Commit.

### Task 3.3: `pnpm content:promote` (Sonnet)

**Files:**
- Create: `scripts/content/promote.ts`
- Test: `scripts/content/promote.test.ts`

**Interfaces:**
- Consumes: `checkContent`, and `renderCard` (Task 3.4).
- Produces: `promote(draft: string, opts): { article: string; card: string }`.

Steps:
- [ ] Write the failing tests:
  - it refuses `owner_approved: no`;
  - it refuses a draft that fails `checkContent`;
  - on success it removes the three draft fields, renders the card, moves the file to `apps/site/content/<publication>/<slug>.mdx`, and moves the figures from `marketing/assets/diagrams/` to `apps/site/content/figures/`;
  - it never commits or pushes.
- [ ] Implement until they pass. Use `git mv` in the real run, and a plain move in tests.
- [ ] Commit.

### Task 3.4: `pnpm assets:render` and the fonts (Sonnet)

**Files:**
- Create: `scripts/assets/render.ts`, `scripts/assets/card.ts`, and `marketing/assets/fonts/` (Inter 4 Regular and SemiBold TTF from the official release, with `OFL.txt`)
- Modify: root `package.json` (`satori` and `@resvg/resvg-js`, pinned, as devDependencies)
- Test: `scripts/assets/render.test.ts`

**Interfaces:**
- Produces:
  - `type CardInput = { publication: Publication; title: string; subtitle?: string; number?: number; tags: string[] }`, in `card.ts`. It's a plain type, because scripts run with `tsx` and can't import `app/lib/articles.ts`, which uses the Fumadocs macro.
  - `renderCard(card: CardInput): Promise<Buffer>`: 1200×630 PNG
  - `inlineVars(svg: string): string`: replaces each `var(--x, fallback)` with its fallback
  - `renderFigures(): Promise<string[]>`: 2× PNGs in `marketing/assets/rendered/`

Steps:
- [ ] Write the failing tests:
  - `inlineVars` replaces nested and repeated `var()`s and leaves other text alone;
  - `renderCard` returns a PNG 1200 by 630;
  - a title with `é`, `&` and quotation marks renders without throwing.
- [ ] Implement the card to spec 9.4's exact values. That includes an eyebrow `GRIDCUE / IDEAS / 001`, or `GRIDCUE / BLOG / <first tag>`.
- [ ] Commit.

### Task 3.5: Marketing docs follow the code (Haiku)

**Files:** `marketing/EDITORIAL_STANDARDS.md`, `marketing/VISUAL_IDENTITY.md`, `marketing/operations/publishing-workflow.md`, `marketing/operations/source-registry.md`.

- [ ] `EDITORIAL_STANDARDS.md`: the tag lists link to `apps/site/content/schema.ts` instead of repeating it.
- [ ] `VISUAL_IDENTITY.md`: figure labels use Inter, the figure sizes and breakpoint follow spec 6.2, and `assets:render` is now built.
- [ ] `publishing-workflow.md`: the three scripts exist, so drop "until then, move the files by hand".
- [ ] `source-registry.md`: add the Inter fonts and their licence.
- [ ] Commit, then run the PR gate.

## PR 4: The interactive example (`feat/site-intent-bar-demo`)

### Task 4.1: `<IntentBarDemo>` (Sonnet)

**Files:**
- Create: `apps/site/app/components/essay/intent-bar-demo.tsx`, `apps/site/app/components/essay/intent-bar-routes.ts`
- Modify: `apps/site/app/components/mdx.tsx`
- Test: `apps/site/test/intent-bar-routes.test.ts`

**Interfaces:**
- Produces:
  - `type Experience = "view" | "investigation" | "calculation" | "conversation" | "question" | "unsure"`
  - `routeRequest(text: string): { experience: Experience; choices?: [Experience, Experience] }`
  - `<IntentBarDemo />`

Steps:
- [ ] Write the failing tests:
  - each of the six example chips' texts (spec 6.5) gives its experience;
  - empty text gives `unsure`;
  - a 2,000-character line gives a result without throwing;
  - text that matches two experiences gives `unsure` with those two as `choices`;
  - unmatched text gives `unsure`.
- [ ] Implement `routeRequest` as keyword rules written for the demo. It uses no model and no network.
- [ ] Build the component to spec 7.6:
  - the label reads "Simulation: scripted, no model runs and nothing is sent.";
  - the response panel has `min-height: 200px` and `aria-live="polite"`;
  - motion is 180 ms on `--ease-out`, with exits at 150 ms, and opacity only under reduced motion;
  - every state can be reached by keyboard.

  The demo's responses are its own fixed text. The preview lines in it must match the essay's.
- [ ] Commit, then run the PR gate in the browser, and record a short video of the interaction for the PR.

## PR 5: The home page sentence (`fix/site-home-ambiguity`)

### Task 5.1: C-ASK on the home page (Sonnet)

**Files:** `apps/site/app/routes/home.tsx`, and #57's Questions data if #57 has merged.

- [ ] Line 101: "Anything ambiguous becomes a question, never a guess." becomes "When a request is ambiguous, GridCue is built to ask rather than guess."
- [ ] If #57 has merged, apply spec section 10's two rows to its Questions section. If it is still open, propose them as a comment on #57 for the owner instead.
- [ ] Remove "Known disagreements to fix" from `marketing/CLAIMS.md` for each line fixed.
- [ ] Commit, then run the PR gate, with screenshots.

## PR 6: Ideas 001 (`feat/ideas-001`)

### Task 6.1: The sales fixture (Sonnet)

**Files:**
- Create: `fixtures/sales/package.json`, `fixtures/sales/src/index.ts`, `fixtures/sales/tsconfig.json`, modelled on `fixtures/wealth/`
- Test: `fixtures/sales/src/index.test.ts`

**Interfaces:**
- Produces:
  - `salesSchema` (the schema in the outline's run notes: one deal per row; Forecast change with "Slipped into next quarter", aliased "slipped" and "moved out of this quarter", and "Still in this quarter"; Amount as currency; Owner with the alias "rep")
  - `salesInitialState`
  - `generateDeals(count = 200, seed = 42)`, synthetic only

Steps:
- [ ] Write the failing test: the generator is deterministic for a seed, every row passes the schema, and no value looks like real data.
- [ ] Implement until it passes.
- [ ] Commit.

### Task 6.2: The live Jev runs (lead, with the owner's go)

**Files:** `marketing/content/drafts/ideas-001-not-every-agentic-experience-needs-generative-ai.mdx`

- [ ] Ask the owner for the go. No run starts without it.
- [ ] Run the requests the outline lists against Jev, with the sales fixture, on the current GridCue version. That means the four rows, "Show me the big deals", the dictated "rep by rep" request and its rewrite, and "above $50,000" against "over fifty grand".
- [ ] Replace every `PLACEHOLDER (Jev run)` with what Jev did. Where Jev behaves differently, change the essay's text. Never rerun until a run agrees.
- [ ] State the provider, version, dataset and date in the essay. Add the owner's measurements in place of `[latency]` and the measurements paragraph.
- [ ] Commit.

### Task 6.3: Final figures, sources and promotion (Sonnet, then the owner)

**Files:**
- Create: `marketing/assets/diagrams/four-requests.svg` (unless PR 0 dropped it), `defining-slipped.svg`, `explicit-assumptions.svg`, and each one's `.narrow.svg`
- Modify: the draft
- Then: `pnpm content:promote`

Steps:
- [ ] Draw the figures from the prototype, following spec 6.2 and 6.3.
- [ ] Check every source in the essay against its primary page (spec 11.2), and update `operations/source-registry.md` with the date checked.
- [ ] Run `pnpm content:check` on the draft until it shows no warnings.
- [ ] The owner sets `owner_approved: yes`. Then run `pnpm content:promote`, which moves the essay and its figures and renders the card.
- [ ] Run `pnpm build:site`. Check the essay in the browser, light and dark, at 360, 768 and 1280 px, and run the browser checks in spec section 13.
- [ ] Commit, then run the PR gate. The PR carries screenshots of `/ideas`, the essay, a tag page and `/blog`, in light and dark.

## Spec coverage

| Spec | Task |
| --- | --- |
| 3.1 collections and schema; 4.2 front matter; 4.3 tags; 4.4 reading time | 1.1, 1.2 |
| 3.2 pages and navigation; 5.1 to 5.4 | 1.3, 1.4 |
| 3.3 essay components; 6.1, 6.4 | 1.5 |
| 6.5 and 7.6 interactive example | 0.1, 4.1 |
| 3.4 and 6.3 Ideas 001's figures | 0.1, 6.3 |
| 3.5 metadata; 8.1, 8.2 | 2.1 |
| 3.6 feeds and `llms.txt`; 8.3, 8.5 | 2.2 |
| 8.4 build check | 2.3 |
| 3.7 cards; 9.4 | 3.4 |
| 3.8 scripts; 9.1 to 9.3 | 3.1 to 3.3 |
| 3.9 home sentence; section 10 | 5.1 |
| 3.10 and section 11 Ideas 001 | 6.2, 6.3 |
| 3.11 sales fixture | 6.1 |
| Section 12 surfaces: marketing files | 3.5, 5.1 |
| Section 13 testing and order of work | The gate, and 0.1, 6.3 |

**One deviation from the spec, for the owner to confirm.** Spec 5.4 hides the Blog link until the Blog has a post. Task 1.4 applies the same rule to Ideas, because Ideas has no published essay until PR 6, and PRs 1 to 5 merge before then.
