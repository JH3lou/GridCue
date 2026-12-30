# Brand and editorial system: grilling log

This log covers the owner's mandate of 2026-12-01: a brand and editorial operating system for GridCue. It includes the marketing workspace, a verbal and visual identity, a technical illustration system, the GridCue Concepts publication at `/concepts`, an engineering publication, social and demo standards, a claims registry, and agent instructions. It follows `.claude/skills/gridcue-planning`: grill, then a design pass recorded as a Before/After table, then a spec, then a plan. No Site code is written before the owner approves both the spec and the plan.

## Already decided (not re-asked)

| Decision | Source |
| --- | --- |
| `marketing/` lives in this repo, "at least for now". | Owner, 2026-12-01 |
| The mandate's 19 sections, the three expressions (Product, Concepts, Engineering), the four messaging levels, and the anti-slop rules. | Owner's mandate, 2026-12-01 |
| Concepts 001 is "Intelligence Without Generation", subtitled "Building agentic user experiences beyond large language models", at `/concepts/intelligence-without-generation`, by "GridCue", category Perspectives. | Owner's mandate |
| No public posting, account creation, or unattended automation without the owner's explicit approval. | Owner's mandate §15 and §18 |
| Preserve the existing identity: no rebrand and no logo redesign without a stated reason. | Owner's mandate §1 and §6 |
| Effects stay on the Site and never enter the package or the registry. | ADR 0003 |
| The Site stays static on Workers Static Assets, built with React Router and Fumadocs. | ADRs 0002, 0016 |
| Claims stay honest. There are no adopters or pilots on record. 0.3.0 features had no live Jev run. The live runs on record are September 2026 (ADR 0015) and PR #21. The private Host-testing codebase is never named. | Owner, 2026-12-01 |

## Facts gathered (2026-12-01)

**The existing identity** (verified in the repo)
- **Logo.** The mark is a hexagonal "G" in ink `#20252C` with one cell in orange `#F25619`. The **wordmark is lowercase "gridcue"** (`apps/site/public/logo.svg`, `og.png`), while the name in prose is "GridCue". The first draft of `marketing/BRAND.md` got this wrong and is corrected in phase 1.
- **Assets that exist:** `logo.svg`, `logo-dark.svg`, `favicon.svg`, `favicon.ico`, `apple-touch-icon.png`, and one `og.png` (1200×630). The OG image is on a light ground with faint grid lines. The headline is in ink with the second line in orange, over pills reading "Preview · Apply · Undo · Open source · MIT". **Missing:** monochrome variants, a standalone icon file, a social avatar, banners, and per-page OG images.
- **Type:** Inter only, loaded from Google Fonts (`root.tsx`). Code uses the system mono stack.
- **Colour:** the shadcn neutral theme in OKLCH, light and dark. Orange appears only in the logo and the OG image, not in the Site UI.
- **Motion tokens** are exact in `apps/site/app/app.css`.

**The Site** (verified)
- Routes: `/`, `/demo`, `/changelog`, `/blog`, `/docs/*`, `llms.txt`, `llms-full.txt`, and per-page `llms.mdx`. `/blog` is a placeholder reserved for "Why we don't let the model write the filter".
- **`/docs/concepts/` already exists.** It is the docs section with pipeline, requests, views, and providers-and-confidence pages. A `/concepts` publication would share its name.
- Content is Fumadocs MDX (`defineDocs` over `content/docs`). Prerendering globs `content/docs/**/*.mdx`. `postbuild.mjs` writes the sitemap from every prerendered page, plus `robots.txt`, and fails the build on any broken internal link.
- **`robots.txt` sends `Content-Signal: ai-train=no, search=yes, ai-input=no`.** `ai-input=no` asks AI answer engines not to use the Site as input, which works against the mandate's "intelligible to machine readers" while `llms.txt` invites them in.
- There is **one site-wide OG image**. Nothing sets canonical URLs, article metadata, or an RSS feed.
- Analytics: optional Cloudflare Web Analytics (page views, no cookies).
- `check:skills` fails on a skill link to a docs page that no longer exists.

**Product facts the essay leans on** (verified in `packages/gridcue/src`)
- The controller takes text only: `propose(text)`. Nothing lets an agent submit a View Plan and get the same Preview, apply and undo.
- `validatePlan` is a public export, and a plan's `source.channel` already allows `"api"`. So "an agent proposes the same typed View Plan and the application validates it with the same rules" is **partly built**: validation exists, the controller path doesn't. The essay must call it an architectural opportunity.
- The wealth fixture has a concentration column, so the essay's opening request is a real request.
- GridCue never applies without a Preview. The draft essay's opening ("A second later, the application rearranges itself") skips it.

**External sources for Concepts 001** (checked 2026-12-01 against primary pages unless marked)

| Source | Verdict and wording to use |
| --- | --- |
| Belcak et al. (NVIDIA Research), "Small Language Models are the Future of Agentic AI", arXiv:2506.02153, June 2025 | Accurate. The paper "lay[s] out the position" that SLMs suit agentic work, where models "perform a small number of specialized tasks repetitively and with little variation". Say "argues", not "shows". The Georgia Tech affiliation is in the owner's draft and was not rechecked. |
| Almeida, "Introducing System One Models & Jev", TypeSafe AI blog, Sep 15, 2026 | Mostly accurate. "System One models" is TypeSafe's term. **Fix two words:** TypeSafe defines the *outputs* in advance ("unstructured state in, typed probabilistic decisions out"), rather than saying "typed questions". It also says "calibrated probabilities", not "probability distributions". The speed and cost multipliers are vendor-reported, measured by TypeSafe with its own caveats. Don't repeat them. |
| Zaratiana et al., "GLiNER", NAACL 2024, aclanthology.org/2024.naacl-long.300 | Accurate. It does "parallel entity extraction, an advantage over the slow sequential token generation of LLMs". "Competitive with larger models" understates the paper's own zero-shot claim, which is fine. |
| Schluntz and Zhang, "Building effective agents", Anthropic, Dec 19, 2024 | Accurate: "classification can be handled accurately, either by an LLM or a more traditional classification model/algorithm." |
| Horvitz, "Principles of Mixed-Initiative User Interfaces", CHI 1999 | Accurate: "an elegant coupling of automated services with direct manipulation." Page numbers are *unverified*. |
| Amershi et al., "Guidelines for Human-AI Interaction", CHI 2019 | Accurate. It has 18 guidelines, including G9 "Support efficient correction" and G10 "Scope services when in doubt". |

- **"Intelligence Without Generation" is free to use.** No paper, talk, product or slogan uses it, and TypeSafe's blog and docs don't use the phrase or "non-generative". Their framing is close ("Jev gives up string generation"), so the essay should credit TypeSafe for the System One idea and claim only the title. The title echoes Rodney Brooks's "Intelligence Without Representation" (1991), which is a fitting allusion. That echo comes from background knowledge and was not checked this session.
- **TypeSafe never calls Jev an LLM.** It calls it "a frontier model" and "the first System One model". The essay should do the same.

## Round 1

1. **How do we split the work?** The mandate is at least five concerns, and AGENTS.md wants one concern per PR.
   **Recommended:** four phases, each its own spec or PR, in this order:
   - **(P1) Marketing workspace.** Docs only, no Site code: the `marketing/` files, the claims registry, agent instructions, the backlog, and an AGENTS.md update. It needs no product spec, but the owner reviews it.
   - **(P2) Site publications.** `/concepts` and the engineering publication, the article template, RSS, canonical URLs, per-article OG images, the figure system, and Concepts 001. Spec, then plan.
   - **(P3) Social and logo assets.** Avatar, banners, monochrome and icon variants, social templates.
   - **(P4) Demo infrastructure.** Repeatable screenshots and clips from the demo.

2. **`/concepts` collides with the docs' "Concepts" section** (`/docs/concepts/*`).
   **Recommended:** keep `/concepts` for the publication. Relabel the docs section "How it works" in the sidebar but keep its URLs, so no link breaks and `check:skills` stays green. The alternative is to move the docs URLs and add redirects.

3. **Where does Engineering live?**
   **Recommended:** keep the existing `/blog` route, titled "Engineering" on the page and in the nav. It is already in the Site spec and the sitemap, and it's what developers expect to find.

4. **How are articles stored?**
   **Recommended:** two Fumadocs MDX collections, `content/concepts/` and `content/blog/`, with a zod frontmatter schema: title, subtitle, description, date, updated, author, category, tags, status (`draft` or `published`), and `og`. Reading time is computed at build. No CMS. Drafts live in `marketing/content/drafts/` as Markdown and move into the collection when approved, so the Site holds only published text.

5. **Typography for the publication.** The Site uses Inter only.
   **Recommended:** add **one serif for Concepts article titles and body text only**. Source Serif 4 is OFL, has optical sizes, and reads well on screen. Inter stays for product, docs, UI and Engineering, and the system mono stays for code. Also **self-host both fonts** from `public/` instead of Google Fonts, so a visitor's IP doesn't go to a third party. The alternative is Inter everywhere, with a larger editorial scale.

6. **Diagram colour semantics.** The brand has one accent.
   **Recommended:** **orange marks where uncertainty lives**: the probabilistic interpretation (the provider's scores and choices). Ink marks deterministic code (compile, validate, policy, apply). A neutral grid fill marks application state. A plain outline marks the human's intent. Each also carries a non-colour cue: probabilistic parts get dashed borders, the validation boundary a double rule, and state a grid pattern. Then a reader learns the system once, and the brand colour tells the essay's argument. The alternative is orange for the human.

7. **How are diagrams built?**
   **Recommended:** hand-written SVG files that use CSS custom properties for colour, so one source works in light and dark. The Site inlines them as accessible figures with a `<title>`, a `<desc>` and a caption. The same file renders to PNG for social posts. No diagram library.

8. **Per-article OG images.**
   **Recommended:** generate them at build time with `satori` and `@resvg/resvg-js`, as Site devDependencies only, from one template in the existing OG style (light ground, grid lines, ink headline, "CONCEPTS · 001" eyebrow). The alternative is hand-exporting a PNG per article from a Figma or SVG template, with no new dependencies but a manual step for each article.

9. **robots.txt `ai-input=no`.**
   **Recommended:** change it to **`ai-input=yes`** and keep `ai-train=no`. The publication wants to be read and cited by answer engines, and `llms.txt` already invites them. This is a policy change, so it is the owner's call.

10. **Social accounts and the repo's home.** The repo is under the owner's personal GitHub, and the mandate wants promotion that doesn't need the founder's accounts.
    **Recommended:** the owner creates the project accounts (X, Bluesky, YouTube, DEV, and LinkedIn later) after checking handle availability. P3 prepares bios, avatar and banners. **Moving the repo to a `gridcue` GitHub org is a separate, later decision.** It changes the npm provenance, the skill install line and every link, so it needs its own ADR.

11. **Concepts 001: how much do I change the owner's draft?**
    **Recommended:** keep the thesis, structure and most of the prose, and fix four things:
    - **(a)** The opening must show the Preview, because GridCue never applies without one.
    - **(b)** The agent section names what exists (`validatePlan`, the `"api"` channel) and what doesn't (a controller path with Preview and undo for agent plans), and stays framed as an opportunity.
    - **(c)** An anti-slop pass on the fragments ("Not necessarily.", "Absolutely."), the "simply understood" overclaim, and repeated contrasts.
    - **(d)** Every external claim matches its source, worded as the source states it, with vendor claims labelled as TypeSafe's.

    I'll produce the revised draft with a change list for the owner's review, as part of P2's spec.

12. **Does Concepts 001 cite GridCue's eval numbers?**
    **Recommended:** **no.** The essay isn't about GridCue's accuracy, and a number invites the 0.3.0 question. Engineering is where numbers go, with their full scope.

13. **The authoritative-file rule.**
    **Recommended:**
    - `marketing/CLAIMS.md` is the one source of claims, and every other file links to it.
    - Published articles live only in `apps/site/content/`. `marketing/content/published/` holds channel adaptations and post links, not copies.
    - `CONTEXT.md` stays the glossary. `marketing/VOICE.md` maps its terms to public words but doesn't redefine them.

    I'll also merge the owner's proposed files where they would repeat each other: POSITIONING goes into BRAND, and SOCIAL_GUIDELINES into DISTRIBUTION. DEMO_GUIDELINES and VISUAL_IDENTITY stay separate.

14. **AGENTS.md changes.**
    **Recommended:**
    - Add `marketing/` to "Where code lives", with a pointer to `marketing/AGENTS.md`.
    - Add "the Concepts and Engineering publications" to the Site bullet in "Hit every surface".
    - State in "Plans and work artifacts" that `marketing/` is the exception to "work files stay outside the repo".

15. **Measurement without cookies.** "Returning readers" can't be measured with Cloudflare Web Analytics.
    **Recommended:** accept that and keep it privacy-first. Track page views per article, RSS fetches from the Worker logs if available, referrers, backlinks (checked by hand monthly), and the GitHub and npm signals. Add no new analytics.

## Owner's answers, round 1 (2026-12-01, verbatim)

| # | Answer |
| --- | --- |
| 1 | Good with four phases. |
| 2 | What if we renamed the content concepts to content ideas? |
| 3 | what do you mean where does engineering mean? |
| 4 | agreed, we can build any cms utilities we need to. |
| 5 | match to existing site |
| 6 | open to the best way to do it |
| 7 | yes |
| 8 | we can source or generate externally or create image using vectorcraft |
| 9 | agreed let ai read |
| 10 | tbd not in repo |
| 11 | the draft is early state change anything |
| 12 | if value additive |
| 13 | as long as heirarchy is clear don't care, consolidate if duplicative |
| 14 | good by me |
| 15 | maybe we explore adding cookies? And getting better analytics |

Also: "As needed create icons and images using vector craft cli."

**Settled by round 1**
- **Q1:** four phases, P1 to P4.
- **Q4:** Fumadocs MDX collections with a checked frontmatter schema, and no third-party CMS. Small content utilities are welcome (round 2, Q4).
- **Q5:** Inter only, loaded as the Site loads it today. Concepts gets an editorial layout and type scale, not a new typeface.
- **Q6:** the owner left it open, so orange marks the probabilistic part, as recommended. Each element also carries its non-colour cue.
- **Q7:** hand-written SVG figures, themed by CSS custom properties, which double as social PNGs.
- **Q9:** `robots.txt` becomes `ai-train=no, search=yes, ai-input=yes`. **Changed on 2026-12-04** by the owner's commit `d810f34`: `ai-train=yes` too, because the Site is public docs and synthetic data.
- **Q10:** social accounts and a GitHub org are decided outside the repo. P3 still makes the avatar and banner files.
- **Q11:** the draft is open to any change. The revision goes in P2's spec.
- **Q12:** eval numbers appear in Concepts only where they add to the argument, always with their full scope.
- **Q13:** files are consolidated where they repeat, with a stated order of authority.
- **Q14:** the AGENTS.md changes as proposed.

## Facts gathered for round 2

- **Social platforms need PNG or JPEG for link previews.** X, LinkedIn, Bluesky and Facebook don't render SVG `og:image`. So every social image needs a raster step, whatever tool draws it. *(Well established. Not rechecked this session.)*
- **Vector Craft isn't on this machine.** There is no `vectorcraft`, `vector-craft` or `vcraft` on the PATH. npm has no `vectorcraft`, `vector-craft` or `@vectorcraft/cli`, and a web search found no tool by that name.
- **Cloudflare Web Analytics has no custom events.** Its FAQ says requests must come from its beacon. Custom events go through Cloudflare Zaraz (`zaraz.track()`) or Workers Analytics Engine, and the second needs Worker code, which the Site doesn't have (ADR 0016). *(Search results summarising Cloudflare docs. Not opened directly.)*
- **Cookieless analytics with custom events:**
  - Plausible is cookieless by default and AGPL. It can be self-hosted (Community Edition) or used in the cloud from about $19 a month.
  - Umami is cookieless by default and MIT. It can be self-hosted or used in the cloud.
  - PostHog is broader (funnels, session replay, flags). It uses cookies by default, with a cookieless mode you have to turn on.

  None of them identifies a returning reader exactly without cookies. *(Mostly vendor pages. Licences and prices are unverified.)*
- **Cookies on visitors in the EU and UK need prior consent**, which means a consent banner, for anything that isn't strictly necessary. *(Established. Not rechecked.)* The package rule "telemetry is off by default" covers the package, not the Site. But a cookie banner on a project whose pitch is "your data stays yours" costs more trust than it earns.

## Round 2

1. **Your Q2: "rename the content concepts to content ideas".** I read this two ways:
   - **(a)** The publication is called **Ideas**, at `/ideas`, and the docs' "Concepts" section stays as it is. Nothing in the docs moves.
   - **(b)** The publication stays **Concepts** at `/concepts`, and the *docs* section is renamed "Ideas".

   **Recommended: (a).** The docs section explains GridCue's own pipeline, so "Ideas" fits it poorly. "Ideas" is a plain name for essays, and "GRIDCUE / IDEAS / 001" works as the eyebrow. The cost is giving up the name in your brief. Did you mean (a), or something else?

2. **Your Q3: what I meant by "where does Engineering live".** Your mandate (§10) leaves the URL of the product-specific publication open: `/blog`, `/engineering`, or another route. The Site already has a placeholder page at `/blog`.
   **Recommended:** use `/blog` and title it "Engineering" on the page and in the navigation. That keeps the existing route, and developers look for a blog at `/blog`.

3. **Social images (Q8).** Link previews must be PNG or JPEG, and Vector Craft isn't installed here.
   **Recommended:**
   - Keep one SVG template per format in `marketing/assets/templates/`: article card 1200×630, square post 1080×1080, X header 1500×500, avatar.
   - Render them to PNG with a small script, `pnpm assets:render`, that uses `@resvg/resvg-js` as a workspace devDependency, outside the Site build.
   - Commit the PNGs to `apps/site/public/og/`.
   - Vector Craft, once you send its install source, can draw icons and the templates' artwork. The render step stays the same.

   Can you send Vector Craft's install command or repository?

4. **Content utilities (Q4).** You offered to build what we need.
   **Recommended:** three scripts, and nothing more until they're needed:
   - `pnpm content:new <ideas|blog> <slug>` writes a draft with the frontmatter filled in.
   - `pnpm content:check` validates frontmatter, checks that claim IDs cited in a draft exist in `CLAIMS.md`, and flags the VOICE.md banned words and em-dash density. It warns on drafts and fails on Site content.
   - `pnpm content:promote <draft>` moves an approved draft into the Site collection.

   `content:check` on Site content joins `pnpm check`.

5. **Analytics (Q15).** You asked about adding cookies and better analytics.
   - **(a) Recommended: cookieless event analytics.** Plausible Cloud, or Umami Cloud or self-hosted, with custom events: a request run in the demo, a Preview applied, the npm command copied, an article read to the end, an RSS subscription click. No banner. Returning readers are estimated, not exact. Plausible Cloud costs about $19 a month; self-hosting needs a server and a database, which the Site doesn't have.
   - **(b) PostHog with cookies:** exact returning readers and funnels, but it needs a consent banner and a heavier script, and it undercuts the privacy story.
   - **(c) Stay on Cloudflare Web Analytics** and add Zaraz for events: free, but Zaraz's custom events then need a destination tool anyway.

   Whichever you pick, the Site gets a short privacy page saying what's collected. Which option, and is a monthly cost acceptable?

## Owner's answers, round 2 (2026-12-03, verbatim)

| # | Answer |
| --- | --- |
| 1 | /ideas is good |
| 2 | Blog should utilize content tags for categorization, not all posts engineering but engineering can be a tag, which can display in blog post and article list viewer as a chip or something |
| 3 | Yes svg rendered to png is okay. Vectorcraft cli should be under justinhelou/artcraft/vectorcraft/ or something similar |
| 4 | yes |
| 5 | defer analytics for now |

**Settled by round 2**
- The publication is **Ideas**, at `/ideas`. The docs' "Concepts" section doesn't change. "Concepts 001" is now Ideas 001, at `/ideas/intelligence-without-generation`. This replaces every earlier mention of `/concepts` as the publication.
- `/blog` is the **Blog**. Posts carry tags, shown as chips on the post and in the list. `engineering` is one tag.
- Social images are SVG templates rendered to PNG by a script.
- The three content scripts go into P2.
- No analytics change, and no cookies, for now.

## Facts gathered while writing P1 (2026-12-03)

- **Vector Craft found:** `vectorcraft-cli` 0.24.1 is on the owner's machine, with its source in a separate repository. It reads and writes SVG and exports PNG, and it converted `logo.svg` cleanly. It stays an optional drawing tool, because contributors and CI don't have it.
- **The Local Resolver is not in the code** (ADR 0020). P1's first drafts said it shipped. They are corrected.
- **The shipments dataset doesn't exist.** The fixtures are wealth and ledger.
- **The Site's evidence line says 186 live requests,** from commit `db3fe39`. ADR 0015's sets add up to 176. Both are September 2026.
- **PR #21's live run** found 4 wrong views on the reading cases. Three guards closed them, and the full live run was not repeated.
- **The live Site's changelog lists 0.3.0,** so the earlier note that the Site lags is out of date for the changelog.
- **The essay's opening request,** run without "me", asks two questions with the Mock Provider. The README's version of the request previews cleanly.
- **The orange is 3.43:1 on white,** so it is for large type and shapes only. `og.png` already follows that.

**For P2 to fix on the Site:** "Anything ambiguous becomes a question, never a guess" on the home page is stronger than the evidence allows.

## Where to pick up (2026-12-30)

- **Done:** rounds 1 and 2, P1 (draft PR #78), and the P2 spec. The owner approved the spec on 2026-12-30, including the four choices listed in #73. The mandate and the essay draft may stay public in the repo (owner, 2026-12-10).
- **Ideas 001:** "Not Every Agentic Experience Needs Generative AI", subtitled "Optimizing the intelligence between user intent and action". Its outline and first prose draft are in draft PR #82. Every GridCue result it quotes is a placeholder until the owner's live Jev runs.
- **Written, waiting for the owner:** the plan, `docs/superpowers/plans/2026-12-10-site-publications.md`. It holds one deviation to confirm: the Ideas navigation link is hidden until the first essay, as the Blog's is.
- **Next:** once the plan is approved, PR 0, the throwaway prototype of the essay page, its figures and the interactive example.
- **Inputs, verbatim:** the mandate is `docs/planning/brand-and-editorial-mandate.md`. The Concepts 001 draft and its notes are `marketing/content/drafts/intelligence-without-generation.md`.

## Ideas 001 editorial review (2026-12-30)

The [revised outline](../../marketing/content/drafts/ideas-001-outline.md) incorporates the owner’s reviews of [#79](https://github.com/JH3lou/GridCue/pull/79) and [#81](https://github.com/JH3lou/GridCue/pull/81). It leaves the original notes, MDX draft and publication URL intact.

| Editorial decision | Revision |
| --- | --- |
| What does the title promise? | “The Cost of a One-Word Answer” opens with the measured cost of classifying news. The proposed title is still under review. |
| What can a reader judge from the outline? | Each section gives the argument in prose. Evidence, reproduction details and the proposed interactive example appear separately. |
| When does generation help? | A classifier can handle standard phrasing. A short rewrite can clarify wording before classification. Missing business rules require a person. Open questions can lead to an AI conversation. |
| How does the intent bar use GridCue? | One user adapted the library for a larger application. The [claims register](../../marketing/CLAIMS.md) defines the limits on the example, including what stays private. |

**Facts gathered.** The sales preview now names the quarter boundary explicitly. The [source registry](../../marketing/operations/source-registry.md) documents the news study and model capabilities. The outline omits the earlier GridCue benchmarks pending updated measurements.

**Combined outline (2026-12-30).** After the owner confirmed both drafts were done, the outline was combined on one branch. Its base is #79's final revision. From #81 it adds:

- the wider set of models;
- the independent Decision Index;
- the costs of generation beyond price;
- the data boundary;
- other projects;
- the owner's fuller closing.

The sales examples were rerun independently and match. The outline was then rebuilt around four requests from one input field. The owner locked the title: "Not Every Agentic Experience Needs Generative AI", subtitled "Optimizing the intelligence between user intent and action".
