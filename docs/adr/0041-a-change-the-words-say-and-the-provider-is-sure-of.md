# A change the words say and the provider is sure of

**Status:** accepted by the owner (2026-12-30). Not yet built.

"Hide concentration where market value is over $1m" asks "I'm not sure what to change for …" about both of its parts with Jev. A person would ask about one thing at most: no column on that grid is called "concentration".

On a real Host application, three live runs on rc.2 saved Jev's whole answer. The runs agreed:

| Part | Change type ("which kind of change does the part mainly ask for?") | Best family score | Columns |
| --- | --- | --- | --- |
| "hide concentration" | hide, 0.97 to 0.98 | hide, 0.55 to 0.60 | none above 0.31 |
| "where market value is over $1m" | filter, 0.55 to 0.62 | filter, 0.56 to 0.59 | Market value, 0.93 |

Both family scores sit below `clarify` (0.65), so neither part has a change to work with. The change-type answer can't help either:
- ADR 0014 lets a change-type answer of 0.6 or more promote a family only from the middle band, from `clarify` to `ready`.
- ADR 0012 keeps the bands themselves fixed until the larger eval set backs a change.

## What is decided

Two rules, each a reading that code and the provider must agree on. The bands stay as they are.

1. **Said and sure.** A sort, grouping, show, show-only or hide is taken as the part's change, whatever its family score, when both of these hold:
   - The part's own words say that change. That is the word check that already drops changes nobody asked for: "hide" or "hidden", "sort", "order" or a direction word, "group", a column word, or "only" with one.
   - The change-type answer names it at 0.9 or more.

   This rule never applies to a filter or a clear. No word check says "filter", and clears have their own governing rule (ADR 0012).
2. **An amount by its column filters.** A part filters on a column when it names that column and an amount, with only a comparison word between them, and has no other change. "Market value is over $1m" is one. The words a filter reads between a column and its amount are already settled. This is ADR 0014's "only reading" rule for named values, extended to amounts.

Each rule records evidence (`c<n>.said`, `c<n>.amount`), so the audit trail says why a family the provider scored low was used. Nothing applies without a Preview, and the User still approves it.

With both rules, the request above asks one question, about "concentration", and keeps the market value filter. The Mock Provider gives no change-type answer, so rule 1 never fires for it. Rule 2 works the same with every provider.

## Why not something else

- **Lower `clarify`.** That moves every family for every request. ADR 0012 wants the larger eval set before that, and these scores are near the floor because Jev hedges between hide and "change the data", not because the floor is wrong.
- **Ask Jev a better family question.** That fixes one provider at a time, and it may help anyway. These rules sit in core, where every provider gets them.
- **Leave it.** Two "I'm not sure" questions for a request whose words and provider agree is the kind of question ADR 0012 was written to stop.

## Risks

0.9 was chosen after seeing 0.97, so it is not set blind. It sits well above ADR 0014's 0.6, because this rule accepts a change rather than choosing between ones already accepted.

The word check is the guard: a confident change type alone never makes a change. A provider sure of "hide" for "close the account" adds nothing, because no hide word is said.

Negation has its own rules. "Don't show …" already asks before this point. "Don't hide …" and "never sort …" need their own held-out cases.

## Evidence needed before it ships

- **A held-out set of at least 12 cases, written before the code.**
  - It includes each family's words with low family scores and a confident change type.
  - It also includes negatives: a hide word inside a name, negation, a change type that disagrees with the words, an amount with no comparison word, and an amount by a column that can't filter.
  - It is `evals/cases-said-and-sure-heldout.jsonl`, 26 cases, each with a scripted provider answer.
- **No new wrong views.** Eval totals show no new `unsafe` result and no new `mismatch`.
- **A live rerun of q1-06.** It ends with one question, about "concentration".
- **An ablation for each rule.** A rule that changes no live case is removed, as the "more than one change" question was (ADR 0014).

## Revisit when

- A new model is pinned.
- The larger eval set backs moving the bands (ADR 0012).
- A case shows either rule using a change the User didn't mean.
