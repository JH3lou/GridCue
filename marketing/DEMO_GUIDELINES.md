# Demo guidelines

Each demo shows one idea. Choose it first, then the shortest sequence that shows it.

## Rules

- **Synthetic data only:** the wealth or ledger fixture. Check the frame for names, tabs, notifications, paths and keys.
- **Show the real product.** Don't cut out the Preview, speed up a response without saying so, or mock up a result.
- **Label it on screen or in the caption:** provider, version and "synthetic data". A Mock Provider demo says nothing about model accuracy.
- **Mark anything unreleased** as experimental, in the frame.
- **Run the exact request first** in the setup you'll record. Wording that looks obvious often gets a question.

## Recording

- 15 to 20 seconds for social, up to 90 seconds for a walkthrough.
- 1920×1080 or 1080×1080, with browser zoom set so grid text is readable on a phone.
- Hold on the Preview for about two seconds.
- Move the cursor only to act. Don't add zooms, click effects or music.
- Use short captions, so it works with the sound off.
- Record in light. Add dark when the piece needs it.
- Name files `YYYY-MM-DD-<idea>-<light|dark>.<ext>`, in `assets/demos/` or `assets/screenshots/`. Keep large video out of git: commit the still and link to the clip.

## Requests checked

Run on 2026-12-03 from this repo at 0.3.0, with the wealth schema, the Rows Adapter and the Mock Provider using `wealthMockOptions`. The Site's demo uses the same options with TanStack Table and Local Values, so run them again there before recording.

| Request | Result |
| --- | --- |
| Show taxable accounts with more than 10% in one position, group by advisor, and sort the largest concentration first. | **Ready.** Two filters, a group and a sort. The best flagship request. |
| Sell anything over 10% | **Refused**, with the reason. |
| Show the big accounts | **Asks** for a value. |
| Taxable accounts over $1M, grouped by advisor, biggest first | **Asks** which column to sort by. |
| Taxable accounts over 10% in one position, grouped by advisor, biggest first | **Asks** which column to sort by. Don't use it as a one-step demo. |
| Show me taxable accounts with more than 10% in a single position, group them by advisor, and put the largest concentrations first. | Not run word for word. Without "me", it **asks** two questions. This is the essay's opening request, so reword the essay or run it with Jev. |

## Ideas to show

1. One request builds a compound view.
2. The Preview, then apply, then undo.
3. An unclear request gets a question.
4. A request to sell is refused.
5. A typed request and a manual filter work on the same view.
6. What is sent to the provider, using `describeProviderPayload`.
7. Adding GridCue to an existing TanStack Table app.
