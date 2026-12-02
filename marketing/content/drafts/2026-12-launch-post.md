---
channel: X, LinkedIn, Bluesky
status: draft
owner_approved: no
assets: assets/demos/ (to record)
claims: open source; rows not sent by default; model never writes the plan
---

# Launch post: first draft

## Owner's seed (as given)

> LLMs shouldn't need direct access to application state to control an interface.
>
> Interpret intent probabilistically. Validate and execute it deterministically.
>
> That's the architecture behind GridCue.
>
> gridcue.dev
>
> What if every data grid had a natural-language interface without needing to send its underlying dataset to an LLM?
>
> We've been building an open-source approach to exactly that.
>
> [Attach short GridCue demo]
>
> Intelligence Without Generation
> Building agentic user experiences beyond large language models.

## Draft A: X / Bluesky (short)

> LLMs shouldn't need direct access to your app's data to control its interface.
>
> Interpret intent probabilistically. Validate and execute it deterministically.
>
> That's GridCue: ask a data grid in plain language, preview the view change, apply or undo. Your rows stay in your app. MIT.
>
> gridcue.dev
>
> [demo clip]

## Draft B: LinkedIn (longer)

> LLMs shouldn't need direct access to application data to control an interface.
>
> Interpret intent probabilistically. Validate and execute it deterministically.
>
> That's the architecture behind GridCue.
>
> What if every data grid could take a plain-language request, like "taxable accounts over 10% in one position, grouped by advisor, biggest first", without sending its underlying rows to a model?
>
> In GridCue, the model never writes the filter. It picks among closed, typed choices your app declared. Deterministic code builds the change, checks it against your columns and rules, and shows a preview. Nothing applies until you approve it, and every change undoes. When a request is ambiguous, GridCue asks instead of guessing.
>
> It's open source (MIT), works with TanStack Table and AG Grid Community, and runs with no API key for a first try.
>
> gridcue.dev
>
> [demo clip]
>
> Intelligence without generation: building agentic user experiences beyond large language models.

## Notes on the seed copy

Changes from the seed, and why. The owner decides each one.

1. **"application state" → "application data" / "your app's data".** GridCue does send the current View State and approved column metadata to the Intent Provider. What it doesn't send by default is the rows. "Application state" would be an inaccurate claim (BRAND.md, "Not allowed").
2. **"every data grid".** Fine as a "what if". Don't turn it into "works with every data grid": today it's TanStack Table, AG Grid Community 34–36, in-memory rows, and rows from the Host's server.
3. **"We've been building".** Fine as the project voice, but GridCue has one maintainer and no adopters. Don't let replies imply a company or customers.
4. **"Intelligence Without Generation" / "beyond large language models".** Check whether this is TypeSafe's phrasing before using it as a headline: it could read as their endorsement. Also, the Mock Provider and Local Resolver use no model at all, which supports "beyond LLMs"; Jev itself is TypeSafe's model, so don't characterise it beyond what TypeSafe publishes.
5. **No accuracy number in the launch post.** If one is added, use only the September 2026 figure with its full scope (176 labelled live requests, synthetic wealth schema, jev-1.13.0, 0 wrong views) and don't imply it covers 0.3.0.
6. **gridcue.dev lags 0.3.0.** Redeploy before posting, or record the demo from a feature the live Site already has.

## Demo clip brief

15–20 s, light theme, wealth dataset, provider labelled on screen.

1. Type: "taxable accounts over $1M, grouped by advisor, biggest first".
2. Preview appears; pause on it for 2 s.
3. Apply. The grid changes.
4. Undo.
5. Optional: "Sell anything over 10%" → GridCue declines (Unsupported Segment).

Save as `marketing/assets/demos/YYYY-MM-DD-launch-light.mp4`.
