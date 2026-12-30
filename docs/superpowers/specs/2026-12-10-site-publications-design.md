# Ideas and the Blog on the Site: design spec

Status: draft for the owner's review. Answers are in `docs/planning/brand-and-editorial-grill.md`, rounds 1 and 2.

**Date:** 2026-12-10
**Scope:** phase 2 of the brand and editorial mandate (`docs/planning/brand-and-editorial-mandate.md`): the two publications, their figures and images, feeds and metadata, the content scripts, two Site copy fixes, and the revised Ideas 001.
**Plan:** written after this spec is approved, at `docs/superpowers/plans/2026-12-10-site-publications.md`.

## 1. Purpose

The Site has docs, a demo and a changelog. It has nowhere to publish an argument, and its `/blog` is a placeholder that promises a post. The mandate asks for two publications:

- **Ideas** (`/ideas`): essays about how intelligent software should be built, worth reading without using GridCue.
- **Blog** (`/blog`): posts about GridCue itself, sorted by tags. `engineering` is one tag.

A reader who follows a link to an essay should land on a page that reads well on a phone, says who wrote it and when, shows figures that work in light and dark, and doesn't interrupt them. Someone who shares the link should get a card for that essay, not the Site's generic one. An agent writing the next piece should have one command to start it, one to check it, and one to move it to the Site once the owner approves it.

Success means:

- Ideas 001 is live at `/ideas/intelligence-without-generation`, with its three figures and its own card;
- every claim in it is in `marketing/CLAIMS.md`, and every outside quote matches its source;
- `pnpm check` fails on a Site article with a bad tag, an unknown claim ID, a missing figure or a missing card;
- every new page passes in a real browser, light and dark, at 360, 768 and 1280 px wide.

## 2. Decisions this spec builds on

| Decision | Source |
| --- | --- |
| The essay publication is **Ideas** at `/ideas`. The docs' "Concepts" section doesn't change. | Round 2, Q1 |
| `/blog` is the **Blog**. Tags show as chips on the post and in the list. | Round 2, Q2 |
| Articles are Fumadocs MDX collections with a checked front matter schema. No third-party CMS. Small content utilities are welcome. | Round 1, Q4; round 2, Q4 |
| Inter only, loaded as today. Essays get their own layout and type scale. | Round 1, Q5 |
| Orange marks the probabilistic part of a figure, and every element also has a shape cue. | Round 1, Q6 |
| Figures are hand-written SVG, themed by CSS custom properties. | Round 1, Q7 |
| Social images are SVG rendered to PNG by a script, and the PNGs are committed. | Round 2, Q3 |
| `robots.txt` allows AI training, search and AI answers (`ai-train=yes, search=yes, ai-input=yes`). It is already on `main`, so this spec doesn't touch it. | Round 1, Q9, then the owner's commit `d810f34` (2026-12-04) |
| One title, one description, a canonical URL and `og:title`, `og:description` and `og:url` on every page come from PR #57's `app/lib/seo.ts`. This spec builds on it. | Draft PR #57 |
| Ideas 001 may change in any way. Eval numbers appear only where they add to the argument. | Round 1, Q11 and Q12 |
| No analytics change and no cookies. | Round 2, Q5 |
| Nothing is posted outside the Site, and nothing is published without the owner's approval. | Mandate §15, §18 |

## 3. Scope

### In

1. Two content collections, one schema, and a fixed tag list.
2. Pages: the Ideas list, an essay, the Blog list, a post, and a page per tag in use. Ideas and Blog in the navigation.
3. Three MDX components for essays: `<Figure>`, `<Request>` and `<PreviewLines>`.
4. Ideas 001's three figures.
5. Article metadata on top of PR #57's `seo.ts`: each article's own card as `og:image`, article tags and JSON-LD.
6. RSS feeds for Ideas and the Blog. Both publications listed in `llms.txt`.
7. A card per article, rendered to PNG by `pnpm assets:render` and committed.
8. `pnpm content:new`, `content:check` and `content:promote`. `content:check` joins `pnpm check`.
9. One home page sentence that claims more than the evidence (section 10).
10. The revised Ideas 001, published once the owner approves its text.

### Out

- Analytics, cookies, comments, newsletters, search inside the publications, and pagination. Add pagination at 20 articles.
- Phase 3's logo variants, avatar, banners and square social templates. Only the article card is built here, because a shared essay needs it.
- Phase 4's demo capture tooling.
- Per-article Markdown endpoints for agents. `llms.txt` lists the articles, and the HTML is static and readable.
- A Blog post. The Blog ships empty and stays out of the navigation until its first post (section 5.4).

## 4. Content model

### 4.1 Where things live

| What | Where |
| --- | --- |
| Drafts, any publication | `marketing/content/drafts/<slug>.mdx` |
| Published Ideas | `apps/site/content/ideas/<slug>.mdx` |
| Published Blog posts | `apps/site/content/blog/<slug>.mdx` |
| Figures, in drafts | `marketing/assets/diagrams/<id>.svg` and `<id>.narrow.svg` |
| Figures, published | `apps/site/content/figures/<id>.svg` and `<id>.narrow.svg` |
| Article cards | `apps/site/public/og/<publication>/<slug>.png` |
| Schema and tag list | `apps/site/content/schema.ts`, imported by the Site and by the scripts |
| Fonts for rendering PNGs | `marketing/assets/fonts/` (Inter 4 Regular and SemiBold TTF, with `OFL.txt`) |

Drafts are written as MDX from the start, so promoting one moves the file without converting it. The Site holds the only copy of a published article, as `marketing/operations/publishing-workflow.md` already says.

### 4.2 Front matter

One `zod` schema in `schema.ts`, used by `defineCollections` in `app/lib/source.ts` and by `content:check`. `zod` becomes a direct Site dependency, pinned to the version Fumadocs already installs (4.6.5).

| Field | Ideas | Blog | Rule |
| --- | --- | --- | --- |
| `title` | required | required | 1 to 80 characters |
| `subtitle` | required | optional | Up to 140 characters |
| `description` | required | required | 50 to 160 characters. Used for search results, cards and feeds. |
| `number` | required | absent | A whole number, unique, one more than the last published essay. Shown as `001`. |
| `date` | required | required | ISO date of first publication |
| `updated` | optional | optional | ISO date, on or after `date`. Set when the text changes in substance. |
| `author` | required | required | "GridCue" unless a person signs the piece |
| `tags` | 1 to 3 | 1 to 3 | From that publication's list (4.3) |
| `claims` | required | required | Claim IDs from `marketing/CLAIMS.md`. May be empty. |
| `og` | optional | optional | Overrides the card path. Defaults to `/og/<publication>/<slug>.png`. |

Drafts also carry `publication` (`ideas` or `blog`), `status` (`draft` or `review`) and `owner_approved` (`yes` or `no`). `content:promote` removes them. A Site article that still has them fails the check, so draft state can't leak onto the Site.

The slug is the file name, in lowercase kebab case.

### 4.3 Tags

The lists in `EDITORIAL_STANDARDS.md` move into `schema.ts` with a display label each, and that file links to it:

| Publication | Tag: label |
| --- | --- |
| Blog | `engineering`: Engineering, `release`: Release, `tutorial`: Tutorial, `integration`: Integration, `experiment`: Experiment, `benchmark`: Benchmark, `project`: Project |
| Ideas | `interfaces`: Interfaces, `agentic-ux`: Agentic UX, `model-architecture`: Model architecture, `semantic-decisions`: Semantic decisions, `hci`: HCI, `application-architecture`: Application architecture, `practical-ai`: Practical AI |

A tag gets a page only when a published article uses it, so no page lists nothing.

### 4.4 Reading time

Computed at build from the article's words at 230 a minute, rounded up, at least 1. Code blocks, JSX attributes and the Sources section count. Front matter doesn't. Ideas 001 comes to 9 minutes.

## 5. Pages

### 5.1 Routes

| Path | Shows |
| --- | --- |
| `/ideas` | Every essay, newest first |
| `/ideas/:slug` | One essay |
| `/ideas/tags/:tag` | Essays with that tag |
| `/ideas/rss.xml` | RSS 2.0 feed |
| `/blog` | Every post, newest first |
| `/blog/:slug` | One post |
| `/blog/tags/:tag` | Posts with that tag |
| `/blog/rss.xml` | RSS 2.0 feed |

All are prerendered. `react-router.config.ts` adds a path for each article and each tag in use, as it does for docs pages today. The existing `/blog` placeholder is replaced.

### 5.2 An essay

From the top:

1. The site header, as on every page.
2. An eyebrow: `GRIDCUE / IDEAS / 001`.
3. The title, then the subtitle.
4. A meta line: author, date, reading time. Then the tag chips.
5. The body, with figures breaking wider than the text on wide screens.
6. Sources, as the essay's last section.
7. A rule, then a link back to Ideas and a link to the feed. No call to action, no newsletter box, no "related posts".

Essays have no table of contents. Exact values are in section 7.

### 5.3 The lists

Each entry is one link covering the whole entry, with its chips above that link so each chip stays a separate target. An Ideas entry shows the number, title, subtitle, date, reading time and chips. A Blog entry shows the same without the number, and the subtitle only when the post has one.

The page opens with a title and one sentence:

- **Ideas:** "Essays on the design and architecture of intelligent software."
- **Blog:** "Notes on building GridCue: engineering, releases and tutorials."

A tag page has the title "Ideas tagged Agentic UX" (or the Blog equivalent), the same list filtered, and an "All essays" or "All posts" link. The chip for the current tag is marked with `aria-current="page"`.

### 5.4 Navigation

The header's links become **Demo, Docs, Ideas, Blog, Changelog**. The Blog link appears only when at least one post is published. That is decided at build, so the published HTML never links to an empty page. Until then `/blog` still answers: "No posts yet. Every release is in the changelog," linking to `/changelog`.

## 6. Figures and essay components

### 6.1 `<Figure id caption />`

The component inlines `content/figures/<id>.svg` and `<id>.narrow.svg` (imported with `?raw`, all at build), and shows the wide one when its container is at least 720 px wide and the narrow one below that. CSS on a container query does the switch. The hidden copy is `display: none`, so a screen reader meets one figure.

- The `<figure>` holds the SVG with `role="img"`, and the SVG's own `<title>` and `<desc>`. Its `<figcaption>` reads "Figure 1." followed by the caption. Figures are numbered in order of appearance.
- IDs inside each SVG carry a prefix for the figure and its variant, so two figures on one page can't collide.
- The SVGs are our own files, checked into the repo, so inlining them is safe.

### 6.2 Drawing rules for figure SVGs

These narrow `marketing/VISUAL_IDENTITY.md` for code, and that file is updated to match.

- **Wide:** `viewBox` 960 wide, labels at 16 px. It shows at 720 px or more, so labels never render below 12 px.
- **Narrow:** `viewBox` 400 wide, flowing top to bottom, labels at 15 px, at most 480 px wide on the page. At a 360 px screen (328 px of content) labels render at 12.3 px.
- **Colour** comes only from custom properties with a fallback, such as `fill="var(--fig-ink, #20252C)"`. The Site sets them for light and dark in `app.css`. The render script replaces each `var()` with its fallback, because the PNG renderer doesn't read custom properties.
- **Type:** figure labels use Inter with tabular numbers, not mono. The system mono stack differs by platform, and an SVG box can't grow to fit wider glyphs. The square-cornered box stays the cue for a typed decision. This changes one row of the identity's diagram table.
- The roles, colours and shape cues are the identity's table: orange dashed for probabilistic interpretation, a double rule for a check, solid ink for code, a grid fill for application state, and an outline for intent.

| Property | Light | Dark |
| --- | --- | --- |
| `--fig-ink` (code boxes, rules, text) | `#20252C` | `oklch(0.985 0 0)` |
| `--fig-on-ink` (text in code boxes) | `#FFFFFF` | `#20252C` |
| `--fig-orange` | `#F25619` | `#F25619` |
| `--fig-muted` (secondary text) | `oklch(0.556 0 0)` | `oklch(0.708 0 0)` |
| `--fig-state` (grid fill and lines) | `oklch(0.922 0 0)` | `oklch(0.269 0 0)` |
| `--fig-ground` | `oklch(1 0 0)` | `oklch(0.145 0 0)` |

Orange measures 3.43:1 on the light ground and 5.77:1 on the dark one. Orange is used only for strokes 2 px or wider and dash patterns, never for label text, so the light value passes the 3:1 bar for meaningful shapes.

### 6.3 Ideas 001's figures

| ID | Shows | Caption |
| --- | --- | --- |
| `two-approaches` | Two rows. **Generate:** request, model (orange dashed) "writes text or JSON", parse (code), check (double rule), application. **Decide:** request plus the app's declared choices, model (orange dashed) "picks one, with a probability", typed decision, code builds the plan, check, application. A one-line key under this first figure names the five cues. | "Two ways to get a decision from a model. Both still need the application to check the result. They differ in what the model is asked to produce." |
| `intent-to-action` | The opening request, then interpretation (orange dashed) listing its questions, then four typed decisions matching the Preview lines exactly, a double rule "checked against the app's columns and permissions", the Preview, the person approving, apply (code), and the grid (grid fill). An undo arrow runs from the grid back to the view before. | "The model resolves what the request means. Code builds the plan, checks it against what the application allows, and shows it before anything changes." |
| `one-capability-layer` | A person (controls and plain language) and an agent (a typed plan). The person's words pass through interpretation (orange dashed). The agent's plan doesn't. Both cross the same double rule "same rules", reach one box "preview, apply, undo", and end at application state. The figure shows an architecture. It doesn't say GridCue ships the agent path, and the essay's text says it doesn't. | "People and agents reach the application through one set of declared capabilities, with one set of rules and one way to review and undo." |

They are drawn by hand, or in Vector Craft and then cleaned by hand. The plan's first step is a throwaway HTML page with the three figures, for the owner to look at in light and dark before any Site code (section 13).

### 6.4 `<Request>` and `<PreviewLines>`

- **`<Request>`** shows a typed request the way the command bar would: a 13 px "Request" label above a box with the text in the mono stack.
- **`<PreviewLines lines note />`** shows a Preview as GridCue writes it: a 13 px "Preview" label, the lines in order, and the note.

Neither has buttons. They are records of a run, not controls that look clickable and do nothing. Any request an essay shows as working must have been run, with the provider, version and date stated in the essay (as `EDITORIAL_STANDARDS.md` requires). `content:check` can't verify that, so it stays on the review checklist.

## 7. UI design pass

Done with `emil-design-eng`, `better-ui` and `principle-experience-first`. The Site's tokens in `app.css` stay authoritative, and values below are exact.

### 7.1 Before and after

| Before | After | Why |
| --- | --- | --- |
| `/blog` is a placeholder promising "Why we don't let the model write the filter" | `/blog` lists posts by tag, with an honest empty state, and stays out of the navigation until it has a post | A promise with no date is a dead end. An empty page in the nav reads as abandoned. |
| No place for essays | `/ideas`, with its own reading layout | The mandate's main publication |
| Prose at the docs' size, 16 px, in a column sized for docs | Essays at 18 px with a 1.7 line height in a 680 px column, about 70 characters a line | Long reading needs a larger size and a measure near 65 to 75 characters |
| One `og.png` for every page | A card per article, from one template in the `og.png` style | A shared essay should show its own title |
| No article metadata (PR #57 adds canonical, `og:title`, `og:description` and `og:url` to every page) | Articles add their own `og:image`, article tags and JSON-LD | Correct cards and search results |
| No feed | `/ideas/rss.xml` and `/blog/rss.xml`, linked from every page's head | Readers follow essays through feeds |
| Tags only as words in a list | Chips on the article and in lists, each a link to its tag page | The owner asked for chips |
| Figures: none | `<Figure>` with wide and narrow SVGs, themed for light and dark | Diagrams must stay legible at 360 px |
| Home: "Anything ambiguous becomes a question, never a guess." | "When a request is ambiguous, GridCue is built to ask rather than guess." | C-ASK: not every ambiguity is caught |
| Two nav links to product pages, then Changelog | Demo, Docs, Ideas, Blog, Changelog | The publications are findable from every page |

### 7.2 Essay page values

| Element | Values |
| --- | --- |
| Text column | `max-width: 680px`, centred, 24 px side padding below 768 px |
| Top spacing | 64 px above the eyebrow at 768 px and up, 40 px below |
| Eyebrow | 13 px, system mono, uppercase, `letter-spacing: 0.08em`, `--muted-foreground` |
| Title | 44 px at 768 px and up, 34 px below; weight 600; `line-height: 1.08`; `letter-spacing: -0.025em`; `text-wrap: balance`; 12 px below the eyebrow |
| Subtitle | 21 px, `line-height: 1.45`, `--muted-foreground`, `text-wrap: pretty`, 16 px below the title |
| Meta line | 14 px, `--muted-foreground`, `tabular-nums`, 24 px below the subtitle. "GridCue · December 10, 2026 · 9 min read". An `updated` date adds "· Updated …". |
| Chips row | 12 px below the meta line, 8 px between chips. Then 32 px and a 1 px `--border` rule, then 40 px before the body. |
| Body | 18 px, `line-height: 1.7`, `--foreground`, 24 px between paragraphs, `text-wrap: pretty` |
| `h2` | 26 px, `line-height: 1.25`, weight 600, `letter-spacing: -0.015em`, `text-wrap: balance`; 56 px above, 16 px below |
| `h3` | 20 px, `line-height: 1.35`, weight 600; 32 px above, 12 px below |
| Lists | 18 px, 24 px indent, 8 px between items |
| Links | underlined, 1 px thick, offset 3 px; decoration `--border` at rest, `--foreground` on hover, `transition: text-decoration-color 150ms ease` |
| Inline code | system mono at 0.88 em, `--muted` background, 4 px radius, 1 px by 4 px padding |
| Figure | up to 960 px wide on screens 1024 px and up, centred on the page; else the column width. 48 px above and below. |
| Caption | 14 px, `line-height: 1.5`, `--muted-foreground`, 12 px below the figure, held to the 680 px column; "Figure 1." in weight 600 and `--foreground` |
| `<Request>` | label 13 px `--muted-foreground`, 8 px above the box; box 1 px `--input` border, 10 px radius, 14 px by 16 px padding; text 16 px system mono, `line-height: 1.5`; 32 px above and below |
| `<PreviewLines>` | `--card` background, `--shadow-raised`, 14 px radius, 16 px by 20 px padding; label as above; lines 16 px, `line-height: 1.5`, 6 px apart; the note 14 px `--muted-foreground`, 12 px below the lines. Nothing inside has its own radius, so no concentric fix is needed. |
| Sources | 15 px, `line-height: 1.6`, under the normal `h2` |
| Footer | 64 px above a 1 px rule, then 24 px and two 15 px links: "More from Ideas" and "RSS" |

### 7.3 Lists and chips

| Element | Values |
| --- | --- |
| Page title | 36 px, weight 600, `line-height: 1.1`, `letter-spacing: -0.025em` |
| Page sentence | 18 px, `--muted-foreground`, 12 px below the title, 680 px max |
| Entry | 28 px padding above and below, a 1 px `--border` rule between entries, 680 px max |
| Entry number | 13 px mono, `--muted-foreground`, 8 px above the title |
| Entry title | 24 px, weight 600, `line-height: 1.25`, `letter-spacing: -0.015em`; underlines on hover, as body links do |
| Entry subtitle | 17 px, `--muted-foreground`, `line-height: 1.45`, 6 px below the title |
| Entry meta | 14 px, `--muted-foreground`, `tabular-nums`, 12 px below |
| Chip | 13 px weight 500, `line-height: 20px`, 2 px by 10 px padding, full radius, 1 px `--border`, `--muted-foreground` text; on hover `--accent` background and `--foreground` text with `transition: background-color 150ms ease, color 150ms ease`; the Site's `.press` class, so `scale: 0.96` for 160 ms on press; focus ring 3 px `--ring` at 50% |
| Chip hit area | a `::before` that extends it to 32 px tall, without moving its neighbours |
| Current chip | `--foreground` background, `--background` text, no hover change |

The whole-entry link is the title's `::after` stretched over the entry. The chips sit above it with `position: relative` and a higher `z-index`, so clicking a chip goes to the tag, and clicking anywhere else goes to the article.

### 7.4 Motion

Reading pages don't animate. The only transitions are colour and underline changes at 150 ms, and the chips' press. Nothing staggers in, nothing moves on scroll, and figures are still. The theme switch already suppresses transitions for a frame (`root.tsx`).

### 7.5 Experience first

- **The first screen of an essay is the essay:** title, subtitle, who wrote it and when, and how long it takes. No banner, modal, cookie notice, or newsletter prompt. The opening request is on the first screen on a 1280 px laptop.
- **Fewer, finished pieces.** Cut from this phase: per-article Markdown endpoints, search in the publications, pagination, related posts and a table of contents. Each can come back when a reader needs it.
- **The next writer is a user too.** The three scripts and their error messages are how agents and the owner will meet this system. Every failure names the file, the field and the fix.
- **Prototype first.** The figures and the essay layout are shown to the owner as a throwaway HTML page before Site code is written.

## 8. Metadata, feeds and discovery

### 8.1 Every page

- **Title, description, canonical, `og:title`, `og:description`, `og:url`:** from PR #57's `seo.ts`, which every route's `meta` calls. The new routes call it too. If #57 hasn't merged when this work starts, the plan merges it first or rebases onto it.
- **`og:image`:** `root.tsx` writes it once in `Layout`, because a route's `meta` replaces its parent's. `seo.ts` gains an optional image and alt text, and `Layout` writes the site-wide `og.png` only when the page's `meta` doesn't give one, so a page never has two.
- **Feeds:** `<link rel="alternate" type="application/rss+xml">` for both feeds in the root.

### 8.2 Articles

- `og:type` `article`, `article:published_time`, `article:modified_time` when updated, an `article:tag` per tag, and `og:image` set to the article's card with the title as its alt text.
- JSON-LD `Article`: `headline`, `description`, `datePublished`, `dateModified`, `author` (an `Organization` named GridCue unless a person signs it), `publisher`, `image`, `url`.

### 8.3 Feeds

RSS 2.0, newest first, all articles. Each item has its title, link, `guid` (the URL), `pubDate`, description and categories. The items hold descriptions rather than full text. Full text in a feed means rendering MDX components outside the page, and a link to a well-made page serves the reader better. `_headers` serves both feeds as `application/rss+xml; charset=utf-8`.

### 8.4 Build checks

`scripts/postbuild.mjs` gains a check that every `og:image` on `gridcue.dev` points at a file in the build, so a missing card fails the build. Today only `href`s are checked. The sitemap picks the new pages up as it does now.

### 8.5 `llms.txt`

`llms.txt` gains an "Ideas" section and a "Blog" section, each listing articles as `[title](url): description`, after the docs. `llms-full.txt` stays docs only, because it is what coding agents load to set GridCue up.

## 9. Scripts

All are TypeScript run with `tsx` from the root `package.json`, which already uses it for evals. They live in `scripts/content/` and `scripts/assets/`.

### 9.1 `pnpm content:new <ideas|blog> <slug>`

Writes `marketing/content/drafts/<slug>.mdx` with every front matter field filled or marked `TODO`, including the next `number` for Ideas, `status: draft` and `owner_approved: no`. It refuses if the slug exists as a draft or on the Site.

### 9.2 `pnpm content:check [files…]`

With no files, checks every draft and every Site article. A problem in a draft is a warning. In a Site article it fails.

- The front matter passes the schema in `schema.ts`.
- Every claim ID is a row in `marketing/CLAIMS.md`.
- No word from VOICE.md's "Don't use" list. The script reads that line from VOICE.md, so the list lives in one place, and it fails loudly if it can't find the line.
- At most one em dash per 400 words.
- Every `<Figure id>` has both SVG files, each with a `<title>` and a `<desc>`.
- A Site article has its card PNG, and no `status`, `publication` or `owner_approved`.
- Ideas numbers are unique, with no gaps.

It can't check that the private Host-testing codebase isn't named, because naming it in the script would publish it. That stays on the review checklist.

It runs in `pnpm check` right after `pnpm lint`.

### 9.3 `pnpm content:promote <draft>`

Refuses unless `owner_approved: yes` and `content:check` passes on the draft. Then it removes the draft-only fields, renders the article's card, and moves the file with `git mv` to `apps/site/content/<publication>/<slug>.mdx`. Moving a figure from `marketing/assets/diagrams/` is part of the same step. It doesn't commit, push or deploy. The owner still sees the change in review, and the Site deploys by hand (`docs/operations/site.md`).

### 9.4 `pnpm assets:render [slug…]`

- **Article cards.** 1200×630, built with `satori` from the article's front matter, then turned to PNG with `@resvg/resvg-js`. Light ground with faint 40 px grid lines in `oklch(0.922 0 0)`. An eyebrow `GRIDCUE / IDEAS / 001` (or `GRIDCUE / BLOG / ENGINEERING`, from the first tag) in 22 px Inter SemiBold uppercase with `0.08em` tracking in `#737373`. The title in 64 px Inter SemiBold `#20252C`, `line-height: 1.05`, at most three lines. The subtitle in 30 px Inter Regular `#737373`, at most two lines. The logo 40 px tall, bottom left, 64 px from the edges. The logo's orange is the card's only orange. Output: `apps/site/public/og/<publication>/<slug>.png`.
- **Figures.** Each `content/figures/*.svg` to a 2× PNG in `marketing/assets/rendered/`, for social posts, with `var()` replaced by fallbacks.

`satori` handles line wrapping, which plain resvg can't. Round 2 approved "SVG rendered to PNG", and this is still that: satori writes the SVG, resvg renders it. Both are pinned root devDependencies. Neither enters the Site's bundle or the package. Inter's TTFs come from the official Inter 4 release, under the OFL, and are recorded in `operations/source-registry.md`.

Text past three title lines is cut with an ellipsis. The card is committed, so a reviewer sees any cut title in the PR.

## 10. Site copy

| Where | Now | Change to | Why |
| --- | --- | --- | --- |
| `app/routes/home.tsx:101` | "Anything ambiguous becomes a question, never a guess." | "When a request is ambiguous, GridCue is built to ask rather than guess." | C-ASK. `CLAIMS.md` lists this under "Known disagreements to fix". |
| `app/routes/blog.tsx` | The placeholder promising the first post | The Blog list (5.3) | |
| PR #57's Questions section, the ambiguity answer | "It never guesses a view that merely looks plausible." | "It's built to ask rather than guess, though no check catches every ambiguity." | C-ASK. `product.md` lists a known wrong view. |
| PR #57's Questions section, the data answer | "A model sees the request, the columns your app exposes, the current view, and values your app approves." | "… the columns your app exposes, a summary of the current view, and values your app approves." | C-ROWS: the provider gets a summary of the view, not the view itself |

The two PR #57 rows apply in #57 if it is still open when this work starts, and in this work's home page PR if #57 has merged by then. PR #57 already replaces the description that said "get insights from complicated data", so the earlier question about that wording is gone.

## 11. Ideas 001

The revision is `marketing/content/drafts/ideas-001-intelligence-without-generation.mdx`. The owner's draft stays unchanged beside it. About 1,950 words, 9 minutes.

### 11.1 What changed and why

| # | Change | Why |
| --- | --- | --- |
| 1 | The opening shows the Preview, verbatim from a run, before anything applies. The request is the README's wording. | GridCue never applies without a Preview (C-PREVIEW). The draft's wording ("Show me … in a single position … put the largest concentrations first") gets two questions with the Mock Provider. The README's wording previews in one step. Run on 2026-12-10, 0.3.0, Mock Provider, wealth data. |
| 2 | "The software simply understood" is gone. So are "Absolutely." and "Not necessarily." | VOICE.md's anti-slop pass: drama fragments, and an overclaim |
| 3 | "The industry is beginning to recognize" became the named sources | Unsourced appeal to a crowd |
| 4 | The SLM paper: "researchers at NVIDIA argue …", quoted, called a position paper. Georgia Tech is dropped. | The source table says "argues". The Georgia Tech affiliation wasn't verified. |
| 5 | GLiNER is quoted. "Competitive with substantially larger models" and "introduced in 2023" are gone. | Quote the source directly. The 2023 date wasn't checked. |
| 6 | TypeSafe: "System One models" is TypeSafe's term; "unstructured state in", "typed probabilistic decisions out"; developers define the possible outputs; "calibrated probabilities" is TypeSafe's description. Jev is never called an LLM. | The source table's two corrections, and TypeSafe's own wording |
| 7 | "It is a fundamentally different interaction" is gone | Overclaim |
| 8 | Horvitz is quoted, and Amershi et al.'s G9 and G10 are named | Accurate to the sources |
| 9 | The data boundary uses C-ROWS's wording: no rows; the request, exposed columns and values, and a summary of the view | "Does not require sending the underlying dataset" was true but incomplete |
| 10 | A new paragraph shows the uncertainty point with a real run: changing only the last clause gets one question back, quoted verbatim | Shows C-ASK at work without claiming it catches everything. The Mock's limits are stated in the note at the end. |
| 11 | The agent section says what exists (public plan validation, a plan marked as coming from an API) and what doesn't (the path to the same Preview, apply and undo) | `CLAIMS.md`, "Not built". An architectural opportunity, not a feature. |
| 12 | The three figure briefs became the figures in 6.3, placed where the text needs them | |
| 13 | "Intelligence as infrastructure" is shorter and doesn't restate the introduction. The owner's last line is kept. | Anti-slop: a conclusion that repeats the opening |
| 14 | A Sources section, and a note on how the opening was run | EDITORIAL_STANDARDS.md |
| 15 | No eval figures | Round 1, Q12. A number wouldn't add to this argument. |
| 16 | The title, subtitle and thesis are unchanged. Tags: `agentic-ux`, `model-architecture`, `hci`. | |

### 11.2 To verify before it's promoted

- Author first names in the Sources section (Peter Belcak, Urchade Zaratiana, Saleema Amershi, Erik Schluntz and Barry Zhang), against each paper's page.
- Eric Horvitz at Microsoft Research in 1999.
- Every quote, character for character, against its source.

## 12. Surfaces

| Surface | Applies? |
| --- | --- |
| Package entry points | No. Nothing in `packages/` changes. |
| Both UIs | No. The registry isn't touched. `<PreviewLines>` is a static record, not the registry's Preview panel. |
| Frameworks and tables | No |
| The Site | Yes: new pages, `seo.ts` and the root's `og:image`, the navigation, one home page sentence |
| Agent skill | No pages it links to move. `pnpm check:skills` runs anyway. |
| Failure paths | The scripts' refusals, the Blog's empty state, the 404 for an unknown slug or tag |
| Marketing files | `EDITORIAL_STANDARDS.md` (tags move to `schema.ts`), `VISUAL_IDENTITY.md` (figure type, sizes, `assets:render` moves into phase 2), `publishing-workflow.md` (the scripts exist), `source-registry.md` (the Inter fonts) |

No ADR. Nothing here is hard to reverse, and none of AGENTS.md's ADR triggers applies.

## 13. Testing and acceptance

**Unit tests (Vitest):** the schema, with one failing case per rule; reading time; each `content:check` rule on fixture drafts; `content:promote` refusing an unapproved draft; feed XML against a fixture article; the `var()` replacement in the render script.

**Build:** `pnpm build:site` with Ideas 001 in place. `postbuild.mjs` finds every link and every card.

**Browser, with Playwright, light and dark, at 360, 768 and 1280 px:** the Ideas list, the essay, a tag page, the empty Blog, and the 404 for `/ideas/nope`. Check:

- the narrow figure shows below 720 px and the wide one above;
- the caption follows its figure;
- chips are keyboard reachable with a visible focus ring;
- clicking a chip opens the tag, and clicking elsewhere in an entry opens the article;
- the meta tags appear in the built HTML, checked with `curl`;
- the card renders in a card validator. Those are outside services, so the owner runs that one, or I do it with their approval.

**PR:** before and after screenshots of `/blog`, `/ideas` and the essay, light and dark, as AGENTS.md requires.

**Order of work, for the plan:**

1. A throwaway HTML prototype of the essay page with the three figures, for the owner.
2. The schema, the collections, the routes and the components, with Ideas 001 as content.
3. Metadata, feeds, cards and the build checks.
4. The three content scripts and `assets:render`.
5. The home page sentence.

Splitting this into PRs is for the plan. Step 5 is a separate concern and gets its own PR.

**Accepted when:** the success list in section 1 holds, `pnpm check` passes, and the owner has approved the essay's text and its figures.

## 14. Risks, and what would change the design

| Risk | What would change it |
| --- | --- |
| Fumadocs' `defineCollections` can't compute reading time or feed data at build without async loading | Count words in `content:check`'s parser and write them to a generated JSON the routes import |
| Satori can't lay out the card as specified | Hand-set title lines in a template SVG, with an `og_title_lines` front matter field |
| A container query on the figure misbehaves in an older Safari | Switch on a media query at 768 px instead |
| Readers never use the feeds | Keep them. They cost almost nothing, and agents read them too. |
| Ideas 001's figures don't read clearly at 360 px after the prototype | Redraw the narrow versions with fewer elements before writing Site code |
