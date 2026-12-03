---
channel: X, Bluesky, LinkedIn
status: draft
owner_approved: no
assets: assets/demos/ (to record)
claims: [C-OSS, C-VIEW, C-PREVIEW, C-UNDO, C-CLOSED, C-ASK, C-ROWS, C-GRIDS, C-KEYLESS]
---

# Launch post

## Owner's seed, as given

> LLMs shouldn’t need direct access to application state to control an interface.
>
> Interpret intent probabilistically. Validate and execute it deterministically.
>
> That’s the architecture behind GridCue.
>
> gridcue.dev
>
> What if every data grid had a natural-language interface without needing to send its underlying dataset to an LLM?
>
> We’ve been building an open-source approach to exactly that.
>
> [Attach short GridCue demo]
>
> Intelligence Without Generation
> Building agentic user experiences beyond large language models.

## X and Bluesky

> A model shouldn't need your rows, or control of your app, to help someone use it.
>
> Interpret intent probabilistically. Validate and execute it deterministically.
>
> That's GridCue: describe the view you want, check the preview, then apply or undo. Open source.
>
> gridcue.dev
>
> [demo clip]

## LinkedIn

> A model shouldn't need your rows, or control of your application, to help someone use it.
>
> Interpret intent probabilistically. Validate and execute it deterministically. That's the architecture behind GridCue.
>
> Take a request like "Show taxable accounts with more than 10% in one position, group by advisor, and sort the largest concentration first."
>
> The model never writes the filter. It picks among choices the app declared. Code builds the change, checks it against the app's columns, and shows a preview. Nothing applies until the User approves it, and it can be undone. When a request is ambiguous, GridCue is built to ask.
>
> GridCue sends the provider the request, the columns and values the app exposes, and a summary of the current view. It never sends rows.
>
> It's open source under MIT, works with TanStack Table and AG Grid Community, and has a keyless mode to try first.
>
> gridcue.dev
>
> [demo clip]

## Changes from the seed

1. **"Application state" became rows and control.** A summary of the current view is sent to the provider, so the original line would overclaim (C-ROWS).
2. **"Every data grid" is gone from the drafts.** It is fine as a question, but easy to read as a promise (C-GRIDS).
3. **"Intelligence Without Generation" moves to its own post,** when Ideas 001 is live and there is something to link to. The phrase isn't TypeSafe's (checked 2026-12-01).
4. **No accuracy figure.**

## Demo clip

Follow `DEMO_GUIDELINES.md`. 15 to 20 seconds, light, wealth data, labelled "Mock Provider · 0.3.0 · synthetic data".

1. Type "Show taxable accounts with more than 10% in one position, group by advisor, and sort the largest concentration first."
2. Hold on the Preview for two seconds.
3. Apply, then undo.
4. If there is time: "Sell anything over 10%", and the refusal.

The AG Grid adapter doesn't group, so record this on TanStack Table.
