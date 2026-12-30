# Ideas and the Blog on the Site: design spec

Status: approved by the owner on 2026-12-30, including the four choices in its PR (#73). Answers are in `docs/planning/brand-and-editorial-grill.md`, rounds 1 and 2, and in the reviews of #79, #81 and #82.

**Date:** 2026-12-10
**Scope:** phase 2 of the brand and editorial mandate (`docs/planning/brand-and-editorial-mandate.md`): the two publications, their figures and images, feeds and metadata, the content scripts, two Site copy fixes, a sales fixture, and Ideas 001 with its interactive example.
**Plan:** written after this spec is approved, at `docs/superpowers/plans/2026-12-10-site-publications.md`.

## 1. Purpose

The Site has docs, a demo and a changelog. It has nowhere to publish an argument, and its `/blog` is a placeholder that promises a post. The mandate asks for two publications:

- **Ideas** (`/ideas`): essays about how intelligent software should be built, worth reading without using GridCue.
- **Blog** (`/blog`): posts about GridCue itself, sorted by tags. `engineering` is one tag.

A reader who follows a link to an essay should land on a page that reads well on a phone, says who wrote it and when, shows figures that work in light and dark, and doesn't interrupt them. Someone who shares the link should get a card for that essay, not the Site's generic one. An agent writing the next piece should have one command to start it, one to check it, and one to move it to the Site once the owner approves it.

Success means:

- Ideas 001, "Not Every Agentic Experience Needs Generative AI", is live at `/ideas/not-every-agentic-experience-needs-generative-ai`, with its three figures, its interactive example and its own card;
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
| Ideas 001 is "Not Every Agentic Experience Needs Generative AI", subtitled "Optimizing the intelligence between user intent and action". Its slug follows the title. | Owner, 2026-12-30 (PR #82) |
| Public writing never mentions the Mock Provider. Every GridCue result an essay quotes comes from a live provider run, with the provider and version stated. | Owner, 2026-12-30; `CLAIMS.md` |
| One user's intent bar may be shown, made generic, as an example of GridCue inside a larger application (C-BAR). | Owner's review of #81, 2026-12-30 |
| No analytics change and no cookies. | Round 2, Q5 |
| Nothing is posted outside the Site, and nothing is published without the owner's approval. | Mandate §15, §18 |

## 3. Scope

### In

1. Two content collections, one schema, and a fixed tag list.
2. Pages: the Ideas list, an essay, the Blog list, a post, and a page per tag in use. Ideas and Blog in the navigation.
3. Four MDX components for essays: `<Figure>`, `<Request>`, `<PreviewLines>` and `<IntentBarDemo>`.
4. Ideas 001's three figures and its interactive example (6.3, 6.5).
5. Article metadata on top of PR #57's `seo.ts`: each article's own card as `og:image`, article tags and JSON-LD.
6. RSS feeds for Ideas and the Blog. Both publications listed in `llms.txt`.
7. A card per article, rendered to PNG by `pnpm assets:render` and committed.
8. `pnpm content:new`, `content:check` and `content:promote`. `content:check` joins `pnpm check`.
9. One home page sentence that claims more than the evidence (section 10).
10. Ideas 001, published once the owner approves its text and the live Jev runs replace its placeholders (section 11).
11. A synthetic sales fixture, `fixtures/sales/`, next to the wealth and ledger fixtures, so a reader can rerun every request the essay quotes.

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

Computed at build from the article's words at 230 a minute, rounded up, at least 1. Code blocks, JSX attributes and the Sources section count. Front matter doesn't. Ideas 001's first draft comes to 12 minutes.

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
| `four-requests` | The four requests from the essay's table entering one input field. A decision box marked as probabilistic (orange dashed) chooses among a view, an investigation, a calculation, a conversation and "not sure". Each leads to its destination: deterministic code and the grid (grid fill), a generative model reading the deal notes (orange dashed), code computing with stated assumptions (solid ink), and a person. "Not sure" loops back to the person as a choice. | "Four requests enter one input field. A decision with a known set of answers sends each to the part of the application built for it." |
| `defining-slipped` | Two deals with their old and new close dates: one moves a week inside the quarter, the other moves a day across the quarter boundary. The app's definition of Forecast change (solid ink) marks only the second as "Slipped into next quarter". The request's two conditions then cross the validation boundary (double rule) into the preview lines, which match the essay's preview exactly. | "Two deals move their close dates. The application's definition of Forecast change decides which one slipped, and the preview follows from that definition." |
| `explicit-assumptions` | The forecast question at the top. Below it, the readings of "half" as choices: by count or by value, which half, full or discounted value, which quarter. The person's chosen reading is marked, and code (solid ink) produces the number. Each assumption is printed beside the result. Any value shown is labelled as fictional. | "The forecast question, with each assumption the person chose shown beside the number it produced." |

They are drawn by hand, or in Vector Craft and then cleaned by hand. If the interactive example (6.5) shows the routing clearly enough, `four-requests` can be dropped. That is decided after the prototype. The plan's first step is a throwaway HTML page with the three figures and the interactive example, for the owner to look at in light and dark before any Site code (section 13).

### 6.4 `<Request>` and `<PreviewLines>`

- **`<Request>`** shows a typed request the way the command bar would: a 13 px "Request" label above a box with the text in the mono stack.
- **`<PreviewLines lines note />`** shows a Preview as GridCue writes it: a 13 px "Preview" label, the lines in order, and the note.

Neither has buttons. They are records of a run, not controls that look clickable and do nothing. Any request an essay shows as working must come from a live provider run, with the provider, version and date stated in the essay (as `EDITORIAL_STANDARDS.md` requires). `content:check` can't verify that, so it stays on the review checklist.

### 6.5 `<IntentBarDemo>`

A small interactive example of one input field that sends each request to a different experience, for Ideas 001's routing section. It is a simplified, representative interface, not the user's real bar and not GridCue's `<GridCueBar />`.

- **Requests.** Six example chips:
  - the essay's four requests;
  - "Show me the big deals";
  - one phrase the router isn't sure about.

  The reader can also type. Typed text is matched by simple keyword rules written for the demo, and anything they don't match gets the "not sure" response.
- **Responses.** Each response shows the experience the request went to, in a panel below the input:
  - a static preview (the essay's preview lines);
  - a short investigation with the two fictional notes cited;
  - a calculation with its assumptions;
  - a draft message to Maya, marked as not sent;
  - a question asking for an amount;
  - for the unclear phrase, a choice between the two likeliest experiences.
- **Honesty.** It is scripted. It runs no model, makes no network request, and holds only fictional deals. A label inside the frame says so in plain words. It shows no confidence numbers, because a simulation has none to show.
- **Code.** A Site component with no new dependency. It lives with the essay components, not in the registry or the package. Like other effects, it never enters a package (ADR 0003).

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
| Routing explained only in prose | `<IntentBarDemo>`, a scripted example the reader can try | The owner asked for an interactive view of one input field with several destinations |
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

Reading pages don't animate. The only transitions are colour and underline changes at 150 ms, the chips' press, and the interactive example's response panel (7.6). Nothing staggers in, nothing moves on scroll, and figures are still. The theme switch already suppresses transitions for a frame (`root.tsx`).

### 7.5 Experience first

- **The first screen of an essay is the essay:** title, subtitle, who wrote it and when, and how long it takes. No banner, modal, cookie notice, or newsletter prompt. The opening request is on the first screen on a 1280 px laptop.
- **Fewer, finished pieces.** Cut from this phase: per-article Markdown endpoints, search in the publications, pagination, related posts and a table of contents. Each can come back when a reader needs it.
- **The next writer is a user too.** The three scripts and their error messages are how agents and the owner will meet this system. Every failure names the file, the field and the fix.
- **Prototype first.** The figures and the essay layout are shown to the owner as a throwaway HTML page before Site code is written.

### 7.6 `<IntentBarDemo>` values

| Element | Values |
| --- | --- |
| Frame | `--card` background, `--shadow-raised`, 14 px radius, 16 px padding, full text-column width (680 px), 48 px above and below |
| Label | "Simulation: scripted, no model runs and nothing is sent." 13 px, `--muted-foreground`, 12 px above the input |
| Input | 44 px tall, 1 px `--input` border, 10 px radius, 12 px by 14 px padding, 16 px Inter; Enter submits; visible focus ring as the Site's inputs |
| Example chips | below the input, 12 px gap, 8 px between chips, wrapping on narrow screens; 14 px weight 500, 32 px tall, 12 px side padding, full radius, 1 px `--border`; `.press` on press; the selected chip uses the current-chip style from 7.3 |
| Response panel | 16 px below the chips, `min-height: 200px` so the frame doesn't jump between responses; a 13 px `--muted-foreground` line naming the experience ("A filtered view", "An investigation", "A calculation", "A conversation", "A question", "Which did you mean?"), then the response at 16 px, `line-height: 1.6` |
| Choice buttons, for "not sure" | as the example chips, inside the panel |
| Motion | a new response fades in with `opacity` 0 to 1 and `translate` 0 4px to 0 over 180 ms on `--ease-out`; the old one leaves with `opacity` only over `--duration-exit` (150 ms). With reduced motion, only the opacity changes. |
| Accessibility | chips and choices are buttons; the response panel is `aria-live="polite"`; the label is the frame's accessible description; every state is reachable by keyboard alone |
| Narrow screens | at 360 px the chips wrap to as many rows as they need, and the panel's text wraps inside the 16 px padding |

The input sits 16 px inside the frame, so the concentric-radius rule doesn't apply. Both radii come from the Site's tokens (10 px and 14 px).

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

**Not Every Agentic Experience Needs Generative AI**, subtitled *Optimizing the intelligence between user intent and action*, at `/ideas/not-every-agentic-experience-needs-generative-ai`.

- **Draft:** `marketing/content/drafts/ideas-001-not-every-agentic-experience-needs-generative-ai.mdx`, about 2,700 words.
- **Outline and review history:** PR #82, which combined two candidate outlines (#79 and #81) after the owner's reviews.
- **Earlier drafts:** the owner's draft and the first revision stay in `marketing/content/drafts/` as history. They aren't published.

### 11.1 What the essay argues

A person should be able to make four kinds of request from one input field without choosing a tool first:

- a filtered view;
- an investigation grounded in evidence;
- a calculation with explicit assumptions;
- a conversation with a colleague.

Software can offer that by treating "which kind of request is this?" as a decision with known answers, and handing each request to the part built for it:

- deterministic code;
- classification and extraction;
- a generative model;
- a person.

The economics of decision and extraction models explain why this is practical. Each published figure is stated within the setting it was measured in.

### 11.2 Before it's promoted

- **Live Jev runs replace every `PLACEHOLDER (Jev run)` in the draft.** That covers the opening preview, the "rep by rep" response, the "big deals" question, and GridCue's answers to the three requests that aren't view changes. The runs use the sales fixture (scope item 11), and the essay states the provider, version and date. Where Jev behaves differently, the text changes to match. Each live run needs the owner's go.
- **The owner's GridCue measurements replace `[latency]` and the measurements paragraph.**
- **Every source is checked against its primary page.** The sources are:
  - the AG News preprint;
  - Artificial Analysis's Decision Index;
  - Thinking Machines;
  - the classifier and GPT-3.5 study;
  - the TypeSafe, Laya and Clef pages;
  - Home Assistant.
- **The essay names no Mock Provider, no pilot result and no PR.** The intent bar appears only as C-BAR allows.

## 12. Surfaces

| Surface | Applies? |
| --- | --- |
| Package entry points | No. Nothing in `packages/` changes. |
| Both UIs | No. The registry isn't touched. `<PreviewLines>` is a static record, not the registry's Preview panel, and `<IntentBarDemo>` is a scripted Site component, not `<GridCueBar />`. |
| Fixtures | Yes: a new synthetic sales fixture, `fixtures/sales/`, with synthetic rows only |
| Frameworks and tables | No |
| The Site | Yes: new pages, `seo.ts` and the root's `og:image`, the navigation, one home page sentence |
| Agent skill | No pages it links to move. `pnpm check:skills` runs anyway. |
| Failure paths | The scripts' refusals, the Blog's empty state, the 404 for an unknown slug or tag |
| Marketing files | `EDITORIAL_STANDARDS.md` (tags move to `schema.ts`), `VISUAL_IDENTITY.md` (figure type, sizes, `assets:render` moves into phase 2), `publishing-workflow.md` (the scripts exist), `source-registry.md` (the Inter fonts) |

No ADR. Nothing here is hard to reverse, and none of AGENTS.md's ADR triggers applies.

## 13. Testing and acceptance

**Unit tests (Vitest):**

- the schema, with one failing case per rule;
- reading time;
- each `content:check` rule on fixture drafts;
- `content:promote` refusing an unapproved draft;
- feed XML against a fixture article;
- the `var()` replacement in the render script;
- the interactive example's keyword rules, including that unmatched text gets "not sure".

**Build:** `pnpm build:site` with Ideas 001 in place. `postbuild.mjs` finds every link and every card.

**Browser, with Playwright, light and dark, at 360, 768 and 1280 px:** the Ideas list, the essay, a tag page, the empty Blog, and the 404 for `/ideas/nope`. Check:

- the narrow figure shows below 720 px and the wide one above;
- the interactive example works by keyboard alone, announces each response, keeps its height between responses, and drops the movement under reduced motion;
- the caption follows its figure;
- chips are keyboard reachable with a visible focus ring;
- clicking a chip opens the tag, and clicking elsewhere in an entry opens the article;
- the meta tags appear in the built HTML, checked with `curl`;
- the card renders in a card validator. Those are outside services, so the owner runs that one, or I do it with their approval.

**PR:** before and after screenshots of `/blog`, `/ideas` and the essay, light and dark, as AGENTS.md requires.

**Order of work, for the plan:**

1. A throwaway HTML prototype of the essay page with the three figures and the interactive example, for the owner.
2. The schema, the collections, the routes and the components, with Ideas 001 as content and the sales fixture.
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
| Readers take the interactive example for a real product feature | Strengthen the label, or drop the typing and keep only the chips |
| Jev's live runs don't reproduce the placeholders | The essay's text follows the runs. The runs are not repeated until they agree. |
