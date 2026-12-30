# Publishing workflow

| Stage | Where | Moves on when |
| --- | --- | --- |
| Idea | `content/ideas/backlog.md` | It has a one-sentence argument and a reader |
| Draft | `content/drafts/<slug>.md` | The checklist in `EDITORIAL_STANDARDS.md` passes |
| Review | The same file, in a PR if the owner asks for one | The owner sets `owner_approved: yes` |
| Scheduled | `content/scheduled/`, for social text. Articles move to the Site. | The owner approves the post and its date |
| Published | Articles: `apps/site/content/`. Social: `content/published/`, with URLs and the date. | |

The Site holds the only copy of a published article. `content/published/` holds the channel versions and links, never a second copy.

Phase 2 adds `pnpm content:new`, `content:check` and `content:promote` for these moves. Until then, move the files by hand.

## Where ideas come from

New releases, merged PRs, ADRs, eval results, bugs with an interesting cause, outside research, and questions people ask. An agent may add to the backlog from any of these. It may not publish.

## After publishing

1. Record the URL and date.
2. Adapt it for the channels where it helps, one draft for each, for approval.
3. Answer substantive replies. Fix errors in the article, with a dated note.
4. When a release changes a claim, search the Site for that claim's ID and update the pieces that use it.
