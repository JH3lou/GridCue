# A provider can say a part asks for no change

**Status:** accepted (2026-12-30).

"Just border was a topic at lunch!" filtered the rows to At customs, on a schema where "border" is an alias of that value. The part names a value and asks for nothing. The Jev provider's change-type question offers "No change to the view, or it is unclear", but the provider turned that answer into no `kind` at all, so the compiler never learned it. With no family to act on, the compiler took the only-reading rule of ADR 0014, "the part names a value, so it filters", and the aside became a filter. The owner ruled that it must change nothing (2026-12-30).

What is decided:

- **`ClauseResolution.kind.id` can be `"none"`**: the part asks for no change to the view, or what it asks is unclear. It is the same optional field, with the same `confidence`, a probability. Any provider can send it. The Jev provider passes on its change-type Choice's `none` with that choice's probability. The `none` of its value, boolean, direction, literal and reading Choices still means no pick.
- **`kind.id` is checked.** It must be one of GridCue's families (`VIEW_FAMILIES` and `UNSUPPORTED_FAMILIES`), or `"none"`. Any other ID is `PROVIDER_MALFORMED` in the Controller, the Server Handler and the remote provider, as an unknown choice already is.
- **A confident `"none"` stops the only-reading rule.** At or above 0.6, the change-type threshold of ADR 0014, a part that names a value and nothing else is not read as a filter. It takes the path of any part with no change to make: "I'm not sure what to change for …", with nothing applied. In a request of several parts, the other parts read as before, and the aside asks.
- **Nothing else changes.** A `"none"` never removes a family the provider accepted, never drops a code-read filter, House Term or count, and never makes a plan ready. Below 0.6 the part reads as before.

The threshold is the change-type Choice's own, not the Host's `ready` band. The two mistakes cost different things. A `"none"` wrongly trusted turns "show border shipments" into a question. A `"none"` wrongly ignored applies a filter nobody asked for. The second rule in `AGENTS.md` takes the question.

Rejected:

- **A new field**, such as a `noChange` probability. `kind` already is the provider's answer to "which kind of change?", and "none" is one of its answers.
- **A wider placed-words rule** that would refuse a part whose other words GridCue can't place. It would also refuse real requests in words code doesn't know, on every provider, and it would need its own evidence.
- **Skipping the aside silently** so the other parts apply. A named value would then be read and left unused, which ADR 0019 asks about. The aside asks instead.

The Mock Provider is unchanged. It reads words by rule and can't tell an aside from a request, so with it "just border was a topic at lunch" still filters. A Host that needs asides handled uses a model provider.

This is an additive meaning within protocol 0.1, as ADR 0013's and ADR 0014's fields were. The check on `kind.id` is new validation: a custom provider that sent another ID now gets `PROVIDER_MALFORMED`.

The evidence so far is scripted: unit tests with a mocked Jev transport, and `cases-value-asides.jsonl`, whose 15 cases on the wealth and ledger fixtures were labelled before the fix (7 exact and 8 wrong views before it; 7 exact and 8 asked as labelled after). `pnpm eval:live` was not run for this change. Revisit when it shows Jev answering `"none"` at or above 0.6 for real requests that name a value: that would turn them into questions.
