# Editorial standards

## Two publications

**Ideas** (`/ideas`) is about the design and architecture of intelligent software. It isn't a product blog. The test for every piece:

> Would an experienced engineer, designer, researcher or technical founder find this worth reading even if they never use GridCue?

If not, improve the argument or publish it elsewhere. GridCue appears only when it is the clearest example, and an essay may not mention it at all. There are no install prompts, banners or sales endings.

**Blog** (`/blog`) is about GridCue itself: engineering decisions, tutorials, releases, experiments, benchmarks and project news. Posts are sorted by tag. Engineering is one tag, not the name of the blog.

## Tags

Tags come from a fixed list, and `content:check` (phase 2) will reject others. The Site shows them as chips on the article and in the article list. Use one to three for each piece.

| Blog | Ideas |
| --- | --- |
| `engineering`, `release`, `tutorial`, `integration`, `experiment`, `benchmark`, `project` | `interfaces`, `agentic-ux`, `model-architecture`, `semantic-decisions`, `hci`, `application-architecture`, `practical-ai` |

Add a tag only when at least two pieces need it.

## Front matter

`title`, `subtitle`, `description`, `date`, `updated`, `author`, `tags`, `status`, `og`, `claims`. The author is "GridCue" unless a person signs the piece. Phase 2 fixes the schema.

## Research

Favour primary sources: papers, technical documentation, first-party engineering writing, reproducible experiments, older HCI and computer science work. Read the source itself, not a summary of it, and record it in `operations/source-registry.md`.

Make the kind of statement clear in the prose:

| Kind | How it reads |
| --- | --- |
| Established finding | "The paper found…", with a link and the conditions |
| Vendor-reported | "TypeSafe reports…" |
| Observed by us | "In our run on…", with the date and scope |
| Opinion | "We think…" |
| Hypothesis | "It may be that…", and what would test it |

A position paper argues. It doesn't prove. Quote briefly and link to the original.

## Checklist before review

**Facts**
- [ ] Every product claim is in CLAIMS.md, with its limits, and its ID is in the front matter.
- [ ] Every outside claim has been checked against its source, with names, dates and affiliations right.
- [ ] Anything not built is called planned, or left out.
- [ ] Every request shown as a working example was run, and the provider and version are stated.

**Argument**
- [ ] The main point fits in one sentence.
- [ ] The strongest objection is answered fairly.
- [ ] An Ideas piece passes the test above.

**Writing**
- [ ] The anti-slop pass in VOICE.md is done.
- [ ] Headings make sense on their own.

**Presentation**
- [ ] Figures follow VISUAL_IDENTITY.md and work in light, dark and at 360 px.
- [ ] Images have alt text, or a title and description.
- [ ] Links work on the live Site.
- [ ] Nothing exposes real data, keys or private implementation details. Any example of the Host’s intent bar follows [C-BAR](CLAIMS.md).
