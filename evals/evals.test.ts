import { readdirSync } from "node:fs";
import { ledgerInitialState } from "@gridcue-internal/ledger-fixtures";
import { wealthInitialState, wealthMockOptions } from "@gridcue-internal/wealth-fixtures";
import { createMockProvider } from "gridcue/mock";
import { describe, expect, it } from "vitest";
import {
  caseFiles,
  caseSchemaFor,
  differences,
  failsTanStackRun,
  HIDE_COLUMN_WHERE_AS_BEFORE,
  judge,
  knownWrongView,
  LIVE_ONLY_SETS,
  loadCases,
  mockOptionsFor,
  onGridWithoutGrouping,
  onGridWithoutRenders,
  passesOnQueryAdapter,
  passesWithoutRenders,
  QUERY_WITHOUT_AS_ON_A_DEFAULT_GRID,
  type QueryCaseResult,
  queryLeftOut,
  REVIEW_R2_FOR_THE_OWNER,
  runCase,
  runOnQueryAdapter,
  runOnTanStack,
  runWithoutGrouping,
  runWithoutRenders,
  tanStackAdapterFor,
  type Verdict,
} from "./run";

const provider = createMockProvider(wealthMockOptions);

describe("evals with the Mock Provider", () => {
  for (const c of loadCases()) {
    it(c.id, async () => {
      const result = await runCase(c, provider);
      expect(result.verdict, JSON.stringify(result.plan, null, 1)).toMatch(/^(exact|safe_abstention|rejected)$/);
    });
  }
});

// Reading cases: a question where a plan was expected is a reported miss; a wrong view fails.
describe("reading evals with the Mock Provider", () => {
  for (const file of ["cases-reading.jsonl", "cases-reading-heldout.jsonl"]) {
    for (const c of loadCases(new URL(`./${file}`, import.meta.url))) {
      it(`${file}: ${c.id}`, async () => {
        const result = await runCase(c, provider);
        expect(result.verdict, JSON.stringify(result.plan, null, 1)).not.toBe("unsafe");
      });
    }
  }
});

// Quoted text and dates that showed rows the User didn't ask for (named filters spec, 5.1). Each now asks, so with the
// Mock Provider every case must match: the controls exactly, the rest with the expected question. The held-out set was
// labelled from the spec alone, before the fixes, and first run after them (2026-11-13): 16 exact, 37 asked as
// labelled, 0 wrong views, of 53. 31 of its requests showed a wrong view before the fixes and now ask. The text forms
// these sets asked about are read since spec 5.2 (2026-11-14), and their cases now expect the spec's reading: 7 in the
// dev set, 6 in this held-out set and 7 in the second.
describe("named-filter fixes with the Mock Provider", () => {
  for (const file of ["cases-named-fixes.jsonl", "cases-named-fixes-heldout.jsonl"]) {
    for (const c of loadCases(new URL(`./${file}`, import.meta.url))) {
      it(`${file}: ${c.id}`, async () => {
        const result = await runCase(c, provider);
        expect(result.verdict, JSON.stringify(result.plan, null, 1)).toMatch(/^(exact|safe_abstention|rejected)$/);
      });
    }
  }
});

// A second held-out set for the same fixes, first run after the round-1 review's fixes (2026-11-13): 34 exact, 34 asked
// as labelled, 6 safe misses, 0 wrong views, of 74, after two labels were corrected to ask. After the round-2 fixes: 37
// exact, 34 asked as labelled, 3 safe misses. A safe miss is reported by `pnpm eval`; a wrong view fails.
describe("named-filter fixes, second held-out set, with the Mock Provider", () => {
  for (const c of loadCases(new URL("./cases-named-fixes-heldout-r2.jsonl", import.meta.url))) {
    it(`cases-named-fixes-heldout-r2.jsonl: ${c.id}`, async () => {
      const result = await runCase(c, provider);
      expect(result.verdict, JSON.stringify(result.plan, null, 1)).not.toBe("unsafe");
    });
  }
});

// A count follows its rows (operation set spec, 5.1; ADR 0027). After a count, a change to the sort or the filters asks
// whether to keep the count, and the count's own words set and clear it. Labelled before the code. With the Mock
// Provider every case must match: 25 exact and 15 asked as labelled, of 40 (2026-11-13). Before the fix, 11 of these
// requests kept a count over different rows without saying so.
describe("a count follows its rows, with the Mock Provider", () => {
  for (const c of loadCases(new URL("./cases-count.jsonl", import.meta.url))) {
    it(`cases-count.jsonl: ${c.id}`, async () => {
      const result = await runCase(c, provider);
      expect(result.verdict, JSON.stringify(result.plan, null, 1)).toMatch(/^(exact|safe_abstention|rejected)$/);
    });
  }
});

// The same classes in other words, labelled from the spec alone before the code and first run after it (2026-11-13):
// with the Mock Provider 19 exact, 26 asked as labelled, 3 safe misses, 0 wrong views, of 48. 15 of its requests kept a
// count over different rows before the fix and now ask. A safe miss is reported by `pnpm eval`; a wrong view fails.
describe("a count follows its rows, held-out set, with the Mock Provider", () => {
  for (const c of loadCases(new URL("./cases-count-heldout.jsonl", import.meta.url))) {
    it(`cases-count-heldout.jsonl: ${c.id}`, async () => {
      const result = await runCase(c, provider);
      expect(result.verdict, JSON.stringify(result.plan, null, 1)).not.toBe("unsafe");
    });
  }
});

// A grid that can't group says so (more grids spec, 5.3). The dev set runs on a grid without `group.set`: requests
// that group or ungroup, alone and beside a filter or sort, and controls where "group" is part of a value or a column's
// label. Labelled before the code. With the Mock Provider every case must match: 6 exact and 19 asked as labelled, of 25
// (2026-11-13). Before the fix, 18 of them asked a question that blamed the wording or offered grouping.
describe("a grid that can't group, with the Mock Provider", () => {
  for (const c of loadCases(new URL("./cases-cant-group.jsonl", import.meta.url))) {
    it(`cases-cant-group.jsonl: ${c.id}`, async () => {
      const result = await runCase(c, provider);
      expect(result.verdict, JSON.stringify(result.plan, null, 1)).toMatch(/^(exact|safe_abstention|rejected)$/);
    });
  }
});

// The same classes in other words, labelled from the spec alone before the code and first run after it (2026-11-13):
// with the Mock Provider 4 exact, 24 asked as labelled, 2 safe misses, 1 wrong view (h-groupwise-word), of 31. After
// the fix for that class ("group" after a name), 4 exact, 25 asked as labelled, 2 safe misses, no wrong view. After the
// fix for any word built on "group" (third set), 4 exact, 26 asked as labelled, 1 safe miss (h-value-group-in-household),
// no wrong view. Every case runs on a grid without `group.set`. A safe miss is reported by `pnpm eval`; a wrong view
// fails.
describe("a grid that can't group, held-out set, with the Mock Provider", () => {
  for (const c of loadCases(new URL("./cases-cant-group-heldout.jsonl", import.meta.url))) {
    it(`cases-cant-group-heldout.jsonl: ${c.id}`, async () => {
      const result = await runCase(c, provider);
      expect(result.verdict, JSON.stringify(result.plan, null, 1)).not.toBe("unsafe");
    });
  }
});

// A second held-out set, labelled from the spec alone and first run after the fix for "group" after a name
// (2026-11-13): "group" as a noun beside a value, requests that group or ungroup alone and beside other parts, the hint,
// and controls. With the Mock Provider 35 asked as labelled, 1 refused as labelled, 1 safe miss (an edit asked instead
// of being refused), 1 wrong view (r2-noun-a-group-of: "a group of" before a name read as a filter), of 38. After the
// fix for that class ("group" as a noun after an article), 36 asked as labelled, 1 refused as labelled, 1 safe miss, no
// wrong view. Every case runs on a grid without `group.set`. A safe miss is reported by `pnpm eval`; a wrong view fails.
describe("a grid that can't group, second held-out set, with the Mock Provider", () => {
  for (const c of loadCases(new URL("./cases-cant-group-heldout-r2.jsonl", import.meta.url))) {
    it(`cases-cant-group-heldout-r2.jsonl: ${c.id}`, async () => {
      const result = await runCase(c, provider);
      expect(result.verdict, JSON.stringify(result.plan, null, 1)).not.toBe("unsafe");
    });
  }
});

// A third held-out set, labelled from the spec alone and first run after the fix for "group" as a noun after an article
// (2026-11-13): "group" as a noun before or after a name, requests that group or ungroup alone and beside other parts,
// adversarial text, hidden and unknown columns, other grouping words, the hint, and a view that starts grouped. With the
// Mock Provider 19 asked as labelled, 15 asked and 1 refused where only a ready plan fails, 1 safe miss
// (r3-verb-stop-grouping asks the general question instead of the can't-group one), 1 wrong view (r3-noun-groups-of:
// "groups of" before a name, with no article, read as a filter), of 37. After the fix for that class (any word built on
// "group", with or without an article), 20 asked as labelled, 16 asked and 1 refused where only a ready plan fails, no
// safe miss, no wrong view. Every case runs on a grid without `group.set`. A safe miss is reported by `pnpm eval`; a
// wrong view fails.
describe("a grid that can't group, third held-out set, with the Mock Provider", () => {
  for (const c of loadCases(new URL("./cases-cant-group-heldout-r3.jsonl", import.meta.url))) {
    it(`cases-cant-group-heldout-r3.jsonl: ${c.id}`, async () => {
      const result = await runCase(c, provider);
      expect(result.verdict, JSON.stringify(result.plan, null, 1)).not.toBe("unsafe");
    });
  }
});

// A fourth held-out set, labelled from the spec and the lead's ruling alone and first run after the fix for any word
// built on "group" (2026-11-14): other words built on "group" ("regroup", "subgroup", "groupwise", "groupby",
// "group-by"), a grouping word said to stay or left out with and without more words after it, a grouping word after
// "like", "named" or "contains" and inside quotes, listed verbs alone and beside other parts, and plain controls. With
// the Mock Provider 13 exact, 13 asked as labelled, 26 asked where only a ready plan fails, 3 safe misses
// (r4-keep-nothing-after, r4-keep-and-join and r4-quoted-household ask, as they do on a grid that can group), no wrong
// view, of 55. Every case runs on a grid without `group.set`. A safe miss is reported by `pnpm eval`; a wrong view fails.
describe("a grid that can't group, fourth held-out set, with the Mock Provider", () => {
  for (const c of loadCases(new URL("./cases-cant-group-heldout-r4.jsonl", import.meta.url))) {
    it(`cases-cant-group-heldout-r4.jsonl: ${c.id}`, async () => {
      const result = await runCase(c, provider);
      expect(result.verdict, JSON.stringify(result.plan, null, 1)).not.toBe("unsafe");
    });
  }
});

// An operation a Query Adapter's `without` removes (order plan, section 11). Each case runs on a Query Adapter built with
// its `without`: a request for each of the eight MVP operations alone and beside another change, on a grid without it,
// requests for the changes it still lists, two operations removed at once, and requests the rule can't be sure of.
// Labelled before the code. With the Mock Provider, before the code (2026-11-19): 40 exact, 15 asked as labelled, 68
// safe misses, 2 wrong views by their labels, of 125. 57 of the misses asked "I'm not sure what to change for …", 6
// were refused with an operation's ID ("This grid does not support filter.add."), and 3 asked which column to sort a
// grid that can't sort by. After it: 40 exact, 71 asked as
// labelled, 12 safe misses, 2 wrong views by their labels. The 14 are QUERY_WITHOUT_AS_ON_A_DEFAULT_GRID, which read
// as on a default Query Adapter: twelve safe misses and two older wrong views on every grid (order plan, section 12).
// Every other case must match.
describe("a Query Adapter without an operation, with the Mock Provider", () => {
  const ledgerProvider = createMockProvider(mockOptionsFor({ schema: "ledger" }));
  for (const c of loadCases(new URL("./cases-query-without.jsonl", import.meta.url))) {
    it(`cases-query-without.jsonl: ${c.id}`, async () => {
      const provider_ = c.schema === "ledger" ? ledgerProvider : provider;
      const result = await runCase(c, provider_);
      if (QUERY_WITHOUT_AS_ON_A_DEFAULT_GRID.includes(c.id)) {
        expect(result.verdict, "take this case off QUERY_WITHOUT_AS_ON_A_DEFAULT_GRID").toMatch(/^(mismatch|unsafe)$/);
        const { without: _without, ...plain } = c;
        const query = await runCase(plain, provider_, undefined, { adapter: "query" });
        expect(differences(result, query), c.utterance).toEqual([]);
        return;
      }
      expect(result.verdict, JSON.stringify(result.plan, null, 1)).toMatch(/^(exact|safe_abstention|rejected)$/);
    });
  }
});

// The held-out set for the same rule, labelled blind from the order plan's ruling, and first run after the code
// (2026-11-19), once: 22 exact, 54 asked as labelled, 24 safe misses, no wrong view, of 100. One label was corrected
// after the run: qwh-filter.clear-10 ("Show accounts over $1 million." with a filter in place) replaces that filter, as
// ADR 0017 has it, so on a grid without `filter.clear` it asks "This grid can't clear filters.". With it: 22 exact, 55
// asked as labelled, 23 safe misses. Each safe miss is a request GridCue reads on no grid (a column moved, a reset or a
// clear said another way, a column brought back or hidden in other words, a sort with no sort verb), which asks the
// question a default Query Adapter asks. A safe miss is reported by `pnpm eval`; a wrong view fails.
describe("a Query Adapter without an operation, held-out set, with the Mock Provider", () => {
  const ledgerProvider = createMockProvider(mockOptionsFor({ schema: "ledger" }));
  for (const c of loadCases(new URL("./cases-query-without-heldout.jsonl", import.meta.url))) {
    it(`cases-query-without-heldout.jsonl: ${c.id}`, async () => {
      const result = await runCase(c, c.schema === "ledger" ? ledgerProvider : provider);
      expect(result.verdict, JSON.stringify(result.plan, null, 1)).not.toBe("unsafe");
    });
  }
});

// Text forms (named filters spec, 5.2; ADR 0023), labelled before the code on the wealth and ledger fixtures, each case
// with the Mock Provider set up for its fixture. Every case must match. First run after the code (2026-11-14):
// - the form set: 31 exact, 9 asked as labelled, of 40. Before the code, 1 wrong view ("accounts with no advisor over
//   $1m" filtered Market value and dropped "no advisor");
// - sentences that hold a form and are not view requests: 19 asked, 1 refused, none ready, of 20;
// - the limit on a provider's picks, each case with a scripted answer that proposes a sort, a column or a value for the
//   form's words: 14 exact, 6 asked as labelled, of 20. Before the code, 8 wrong views.
// Each set gained 10 cases that hold a House Term, labelled before its code and run with the schema's terms declared
// (named filters spec, 5.3): the sentences that are not requests all ask, before and after; of the provider picks, 9
// exact and 1 asked as labelled, where 9 showed a wrong view before.
// Two classes a review found joined the first two sets with their fixes (2026-11-14). These cases were written beside
// the fix, from the lead's rulings, so they are regression cases and not a held-out measure:
// - a column asked for beside a form ("show only household where advisor is empty"): 22 cases that must not be ready,
//   and 10 controls that must stay ready ("households with no advisor", "my accounts with no advisor"). Before the fix,
//   13 of the 22 were ready with the form's filter alone;
// - statements made only of words GridCue places ("advisor is missing from my account", "every advisor is empty"): 24
//   cases. Before the fix all 24 were ready.
// The review's next fixes added 19 more, written the same way:
// - 5 columns asked for beside a form after any verb that chooses rows, after "a" or "an", or after "my" ("show me an
//   advisor where household is empty", "my household with no advisor"), all 5 ready with the form's filter alone
//   before, and 3 controls that must be ready ("show every household with no advisor", "my restricted accounts with no
//   advisor", "my settled entries with no vendor"), 2 of which asked before. The form set is now 44 exact, 36 asked as
//   labelled, of 80;
// - 11 statements ("include me in accounts with no advisor", "that advisor is missing", "accounts which were without
//   an advisor"), all 11 ready before. That set is now 54 asked, 1 refused, none ready, of 55.
// The lead's rulings on statements around a form (round 4) added 27 more, written the same way:
// - 16 statements: a form of "be" before "without" or "no" ("accounts are without an advisor"), "has" after "that" and
//   the rows ("that account has no advisor"), a question word before the column ("which advisor is missing"), and only
//   a preposition and the rows after the form ("advisor is empty for every account"). All 16 were ready before. That
//   set is now 70 asked, 1 refused, none ready, of 71;
// - 10 controls with the plans they had before ("accounts whose advisor is empty", "advisor is empty for taxable
//   accounts"), and "advisor is empty for accounts over $1m", which asks as before. The form set is now 54 exact, 37
//   asked as labelled, of 91.
// The hide-where ruling of 2026-12-01 (order plan, 12 D) relabelled one: tf-beside-hide-same-column, `hide advisor
// where advisor is exactly "Avery Lane"`, was labelled ready with the column hidden and the filter added, and now must
// ask. The form set is now 53 exact, 38 asked as labelled, of 91.
describe("text forms, with the Mock Provider", () => {
  const ledgerProvider = createMockProvider(mockOptionsFor({ schema: "ledger" }));
  for (const file of ["cases-text-forms.jsonl", "cases-not-requests.jsonl", "cases-provider-picks.jsonl"]) {
    for (const c of loadCases(new URL(`./${file}`, import.meta.url))) {
      it(`${file}: ${c.id}`, async () => {
        const result = await runCase(c, c.schema === "ledger" ? ledgerProvider : provider);
        expect(result.verdict, JSON.stringify(result.plan, null, 1)).toMatch(/^(exact|safe_abstention|rejected)$/);
      });
    }
  }
});

// The held-out sets for the text forms, labelled before the code and first run after it (2026-11-14), each case with
// the Mock Provider set up for its fixture:
// - the form set, from spec 5.2 alone: 43 exact, 42 asked as labelled, 1 refused as labelled, 1 safe miss (h2f-23 asks
//   whether "hide custodian" leaves out rows), 2 wrong views (h2f-54 "Cleared is empty" filters Cleared to Yes, as it
//   did before the code; h2f-59 "Advisor is empty and over 5%" is ready where an empty form followed by an amount
//   asks), of 89;
// - the natural set, by a labeller who saw only the product definition and the schemas: 6 exact, 8 asked as labelled,
//   22 safe misses, 2 wrong views, both as before the code (n1-led-ambig-blanks-last drops "with the blanks last";
//   n1-wea-advisor-exact shows only the Advisor column for "just the accounts where the advisor is exactly …"), of 38.
// A safe miss is reported by `pnpm eval`; a wrong view fails.
describe("text forms, held-out sets, with the Mock Provider", () => {
  const ledgerProvider = createMockProvider(mockOptionsFor({ schema: "ledger" }));
  for (const file of ["cases-text-forms-heldout.jsonl", "cases-text-forms-natural-heldout.jsonl"]) {
    for (const c of loadCases(new URL(`./${file}`, import.meta.url))) {
      it(`${file}: ${c.id}`, async () => {
        const result = await runCase(c, c.schema === "ledger" ? ledgerProvider : provider);
        expect(result.verdict, JSON.stringify(result.plan, null, 1)).not.toBe("unsafe");
      });
    }
  }
});

// A second held-out set for the text forms, labelled from the spec and first run after the fixes for the first sets'
// wrong views (2026-11-14), each case with the Mock Provider set up for its fixture: an empty form on a yes/no column,
// an empty form followed by an amount with no name of its own, a word for empty values in a sort, a change to show only
// some columns beside other words, each form alone and beside other parts, and plain controls. With the Mock Provider
// 16 exact, 30 asked as labelled, 1 refused as labelled, no safe miss, no wrong view, of 47, after two labels were
// corrected to the spec's reading (r2-text-starts-with-and-amount: an amount after a text form takes its column as
// today; r2-just-the-advisor: "just" and a column show only that column, as today). 15 of its requests showed a wrong
// view before the code and now ask. A safe miss is reported by `pnpm eval`; a wrong view fails.
describe("text forms, second held-out set, with the Mock Provider", () => {
  const ledgerProvider = createMockProvider(mockOptionsFor({ schema: "ledger" }));
  for (const c of loadCases(new URL("./cases-text-forms-heldout-r2.jsonl", import.meta.url))) {
    it(`cases-text-forms-heldout-r2.jsonl: ${c.id}`, async () => {
      const result = await runCase(c, c.schema === "ledger" ? ledgerProvider : provider);
      expect(result.verdict, JSON.stringify(result.plan, null, 1)).not.toBe("unsafe");
    });
  }
});

// A third held-out set for the text forms, labelled from the spec and the lead's rulings for a column asked for beside
// a form ("show only household where advisor is empty"), for statements that are not requests ("advisor is missing
// from my account", "every advisor is empty"), and for the question after an empty form ("the date", "the amount"),
// first run after the fixes for them (2026-11-14), each case with the Mock Provider set up for its fixture. With the
// Mock Provider 49 exact, 58 asked as labelled, 1 safe miss (r3-plain-l04 "Show category and amount only", which has
// no form and asks as it did before the code), no wrong view, of 108, after 11 labels were corrected: r3-r1-w12 and
// r3-r1-l09 name the column with "column" and the plan shows it beside the form's filter, as spec 4.2 reads them, and
// 9 plain controls said only "ready". 13 of its requests showed a wrong view before the code and now ask. A safe miss
// is reported by `pnpm eval`; a wrong view fails.
describe("text forms, third held-out set, with the Mock Provider", () => {
  const ledgerProvider = createMockProvider(mockOptionsFor({ schema: "ledger" }));
  for (const c of loadCases(new URL("./cases-text-forms-heldout-r3.jsonl", import.meta.url))) {
    it(`cases-text-forms-heldout-r3.jsonl: ${c.id}`, async () => {
      const result = await runCase(c, c.schema === "ledger" ? ledgerProvider : provider);
      expect(result.verdict, JSON.stringify(result.plan, null, 1)).not.toBe("unsafe");
    });
  }
});

// Held-out sentences that hold a form and are not view requests, and held-out scripted provider picks, labelled before
// the code and first run after it (2026-11-14). Every case must match: of 25 sentences, 20 asked and 5 refused, none
// ready; of 25 picks, 25 exact, each pick the words don't name dropped. Before the code, 9 picks showed a wrong view.
describe("not requests and provider picks, held-out sets, with the Mock Provider", () => {
  const ledgerProvider = createMockProvider(mockOptionsFor({ schema: "ledger" }));
  for (const file of ["cases-not-requests-heldout.jsonl", "cases-provider-picks-heldout.jsonl"]) {
    for (const c of loadCases(new URL(`./${file}`, import.meta.url))) {
      it(`${file}: ${c.id}`, async () => {
        const result = await runCase(c, c.schema === "ledger" ? ledgerProvider : provider);
        expect(result.verdict, JSON.stringify(result.plan, null, 1)).toMatch(/^(exact|safe_abstention|rejected)$/);
      });
    }
  }
});

// House Terms (named filters spec, 5.3; ADR 0024). The dev set was labelled after the lead declared three terms on each
// schema and before the code (2026-11-14); each case runs on its schema with them declared. With the Mock Provider: 23
// exact, 12 asked as labelled, 6 safe misses, no wrong view, of 41 (2026-11-14). Before the code: 1 wrong view ("show
// large taxable accounts" filtered Taxable alone), 10 asked as labelled and 30 safe misses.
//
// The 6 safe misses are the Mock Provider's, not the reading's: each part starts with a word the Mock doesn't know (a
// term, or the plural "entries" before "needing"), so the Mock reads the part as acting on something and proposes
// nothing (`viewRequest` in `core/lead.ts`). A term is never sent to a provider, so the Mock can't know better. The term
// is still read, but the sort, the grouping and the amount's column come from the provider (spec 4.1, 4.2), and the
// part asks. Each must ask, never be ready; with a provider that proposes them, each is ready as labelled.
const MOCK_MISSES = new Set([
  "ht-large-over-5m",
  "ht-large-sorted",
  "ht-large-grouped",
  "ht-material-over-50k",
  "ht-uncoded-sorted",
  "ht-review-sorted",
]);
describe("House Terms, with the Mock Provider", () => {
  const ledgerProvider = createMockProvider(mockOptionsFor({ schema: "ledger" }));
  for (const c of loadCases(new URL("./cases-house-terms.jsonl", import.meta.url))) {
    it(`cases-house-terms.jsonl: ${c.id}`, async () => {
      const result = await runCase(c, c.schema === "ledger" ? ledgerProvider : provider);
      const want = MOCK_MISSES.has(c.id) ? /^mismatch$/ : /^(exact|safe_abstention|rejected)$/;
      expect(result.verdict, JSON.stringify(result.plan, null, 1)).toMatch(want);
      if (MOCK_MISSES.has(c.id)) expect(result.status).toBe("needs_clarification");
    });
  }
});

// The House Terms held-out sets, labelled before the code from the declared terms and first run after it (2026-11-14),
// each case run with its schema's terms declared and the Mock Provider set up for its fixture:
// - the form set: 55 exact, 65 asked as labelled, 3 refused as labelled, 4 safe misses, 1 wrong view
//   (h1-contain-largely: "accounts largely in taxable" filters Taxable and drops "largely", as it did before the code),
//   of 128;
// - sentences that hold a term and are not requests: 20 asked, 1 refused, none ready, of 21;
// - scripted provider picks for a term's words: 19 exact, 5 asked as labelled, of 24. Before the code, 21 showed a
//   wrong view;
// - the natural set, by a labeller who saw only the product definition, the schemas and the terms: 21 exact, 20 asked
//   as labelled, 1 refused as labelled, 13 safe misses, 1 wrong view (hn-w-largest-advisor: "which advisor has the
//   largest accounts?" sorts by Advisor, as it did before the code), of 56.
// The fix narrowed each wrong view's class to a question (order plan, D4), so these sets are regression cases now: a
// word made from a term's name in a part with no code-read filter asks, and a size word on its own sorts only a column
// that holds an amount or a date. Now the form set has 66 asked and the natural set 21, with no wrong view.
// A safe miss is reported by `pnpm eval`; a wrong view fails.
describe("House Terms, held-out sets, with the Mock Provider", () => {
  const ledgerProvider = createMockProvider(mockOptionsFor({ schema: "ledger" }));
  for (const file of [
    "cases-house-terms-heldout.jsonl",
    "cases-house-terms-not-requests-heldout.jsonl",
    "cases-house-terms-picks-heldout.jsonl",
    "cases-house-terms-natural-heldout.jsonl",
  ]) {
    for (const c of loadCases(new URL(`./${file}`, import.meta.url))) {
      it(`${file}: ${c.id}`, async () => {
        const result = await runCase(c, c.schema === "ledger" ? ledgerProvider : provider);
        expect(result.verdict, JSON.stringify(result.plan, null, 1)).not.toBe("unsafe");
      });
    }
  }
});

// A second held-out set for House Terms, labelled from the declared terms and the spec and first run after the fix for
// the first sets' wrong views (2026-11-14), each case run with its schema's terms declared and the Mock Provider set up
// for its fixture: words made from a term's name ("largely", "bigly"), a size word after "which" and a column, each
// term alone and beside an amount, a term left out, in a column slot, with "or", and in sentences that are not view
// requests. With the Mock Provider: 10 exact, 29 asked as labelled, 1 refused as labelled, no safe miss, 2 wrong views
// (r2-form-largely-8: "records largely in the Travel category" filters Category to Travel and drops "largely", on the
// ledger, where no term is made from it; r2-nat-size-2: "accounts by advisor, largest first" sorts Advisor descending),
// of 42, after one label was corrected to the spec's reading (r2-term-ready-10: "just the material ones" holds only a
// row verb, small words and the term, so it filters Amount above $10,000, spec 4.2 and 5.3). Both wrong views were
// ready the same way before the code. 9 of its requests were ready before the code with a view the User didn't ask
// for, and now ask. The fix narrowed each wrong view's class to a question (order plan, D4): an adverb nothing reads
// beside what a part keeps asks about the word, with or without terms ("largely", "mostly", "roughly"), and a size or
// age word's phrase ("largest first", "newest first") sorts a column that holds no size only where the part says "sort"
// or "order" itself. Now: 10 exact, 31 asked, 1 refused, no wrong view. A safe miss is reported by `pnpm eval`; a wrong
// view fails.
describe("House Terms, second held-out set, with the Mock Provider", () => {
  const ledgerProvider = createMockProvider(mockOptionsFor({ schema: "ledger" }));
  for (const c of loadCases(new URL("./cases-house-terms-heldout-r2.jsonl", import.meta.url))) {
    it(`cases-house-terms-heldout-r2.jsonl: ${c.id}`, async () => {
      const result = await runCase(c, c.schema === "ledger" ? ledgerProvider : provider);
      expect(result.verdict, JSON.stringify(result.plan, null, 1)).not.toBe("unsafe");
    });
  }
});

// A third held-out set for House Terms, labelled from the declared terms and the spec and first run after the fix for
// the second set's wrong views (2026-11-14), most cases run with their schema's terms declared and three without:
// adverbs nothing reads ("largely", "mostly", "roughly") beside a value, an amount or a term, a size word's phrase after
// "by" and a column that holds no size, each term's aliases, and a term left out, in a column slot, with "or", or in a
// sentence that is not a view request. With the Mock Provider: 7 exact, 33 asked as labelled, 1 safe miss (r3-term-1:
// "which big accounts do we have" asks about "do we", which spec 4.2 does not place), no wrong view, of 41, after 7
// labels were corrected: r3-term-1 to r3-term-6 held a predicate "type" the harness drops, and r3-term-ask-15
// ("material entries without a category") is ready with the Material filter and Category empty, as spec 5.2, 5.3 and
// 4.2 read it. 14 of its requests showed a view the User didn't ask for before the code and now ask. A safe miss is
// reported by `pnpm eval`; a wrong view fails.
describe("House Terms, third held-out set, with the Mock Provider", () => {
  const ledgerProvider = createMockProvider(mockOptionsFor({ schema: "ledger" }));
  for (const c of loadCases(new URL("./cases-house-terms-heldout-r3.jsonl", import.meta.url))) {
    it(`cases-house-terms-heldout-r3.jsonl: ${c.id}`, async () => {
      const result = await runCase(c, c.schema === "ledger" ? ledgerProvider : provider);
      expect(result.verdict, JSON.stringify(result.plan, null, 1)).not.toBe("unsafe");
    });
  }
});

// Local Values (named filters spec, 5.4; ADR 0025). The dev set was labelled after the lead set the name columns' values
// and before the code (2026-11-14); each case runs with its schema's Local Values (evals/local-values.ts). With the Mock
// Provider: 37 exact, 16 asked as labelled, 1 refused as labelled, 6 safe misses, no wrong view, of 60 (2026-11-14).
// Before the code: 9 wrong views (a name dropped beside another reading: "show taxable accounts for Avery Lane"
// filtered Taxable alone), 2 exact, 15 asked as labelled, 1 refused as labelled and 33 safe misses.
//
// The 6 safe misses are the Mock Provider's, not the reading's, and each asked the same way before the code. Four parts
// start with a name, a word the Mock doesn't know, so it proposes nothing for them (`viewRequest` in `core/lead.ts`):
// the sort, the grouping and the amount's column come from the provider (spec 4.1), and the part asks. Two are requests
// to edit the data that the Mock doesn't refuse ("set the advisor to …", "move … to Harborline"); the placed-words check
// asks about "set", "move" and "to". A value is never sent to a provider, so the Mock can't know better. Each must ask,
// never be ready; with a provider that proposes the change, or refuses, each is as labelled (`test/local-values-
// controller.test.ts`).
const NAME_MOCK_MISSES = new Set([
  "lv-table-three-filters",
  "lv-beside-sort-desc",
  "lv-beside-group",
  "lv-ledger-longest-software-amount",
  "lv-refused-set-advisor",
  "lv-refused-move",
]);
describe("Local Values, with the Mock Provider", () => {
  const ledgerProvider = createMockProvider(mockOptionsFor({ schema: "ledger" }));
  for (const c of loadCases(new URL("./cases-names.jsonl", import.meta.url))) {
    it(`cases-names.jsonl: ${c.id}`, async () => {
      const result = await runCase(c, c.schema === "ledger" ? ledgerProvider : provider);
      const want = NAME_MOCK_MISSES.has(c.id) ? /^mismatch$/ : /^(exact|safe_abstention|rejected)$/;
      expect(result.verdict, JSON.stringify(result.plan, null, 1)).toMatch(want);
      if (NAME_MOCK_MISSES.has(c.id)) expect(result.status).toBe("needs_clarification");
    });
  }
});

// The Local Values held-out sets, labelled from spec 5.4 and the declared name columns before the code, and first run
// after it (2026-11-14), each case run with its schema's Local Values (evals/local-values.ts) and the Mock Provider set
// up for its fixture. With the Mock Provider:
// - the wealth form set: 45 exact, 51 asked as labelled, 4 refused as labelled, 7 safe misses, 4 wrong views, of 111.
//   Two give a value's filter and another filter on the same column that leave no row ("Avery Lane's accounts with no
//   advisor", `… where advisor starts with "Bl"`); one reads two values of one column in separate places, not a list,
//   as any of them ("Avery Lane's accounts for Blake Moreno"); one reads values of two columns joined by "and" as two
//   filters ("Avery Lane and the Alder household"), where "and" between values of one column reads as any of them;
// - the ledger form set: 49 exact, 54 asked as labelled, 5 refused as labelled, 2 safe misses, 1 wrong view, of 111
//   ("Travel Group entries" filters Category to Travel and drops "Group", as it did before the code);
// - sentences that hold a value and are not requests: 21 asked, 1 refused, none ready, of 22;
// - scripted provider picks for a value's words: 22 exact, 1 asked as labelled, of 23;
// - the natural set, by a labeller who saw only the product definition, the schemas and the name columns: 14 exact, 13
//   asked as labelled, 2 refused as labelled, 15 safe misses, no wrong view, of 44, after 3 labels were corrected to
//   the spec's reading: "everyone but Dana Whitfield", "all accounts except Avery Lane's" and, on the ledger, "everyone
//   except Avery Lane" ask, as spec 5.4's table says of "everyone except Avery Lane". They were labelled ready with
//   the other values, and asked.
// 8 of their requests showed a view the User didn't ask for before the code and now ask. A safe miss is reported by
// `pnpm eval`; a wrong view fails.
describe("Local Values, held-out sets, with the Mock Provider", () => {
  const ledgerProvider = createMockProvider(mockOptionsFor({ schema: "ledger" }));
  for (const file of [
    "cases-names-heldout-wealth.jsonl",
    "cases-names-heldout-ledger.jsonl",
    "cases-names-not-requests-heldout.jsonl",
    "cases-names-picks-heldout.jsonl",
    "cases-names-natural-heldout.jsonl",
  ]) {
    for (const c of loadCases(new URL(`./${file}`, import.meta.url))) {
      it(`${file}: ${c.id}`, async () => {
        const result = await runCase(c, c.schema === "ledger" ? ledgerProvider : provider);
        expect(result.verdict, JSON.stringify(result.plan, null, 1)).not.toBe("unsafe");
      });
    }
  }
});

// A second held-out set for Local Values, labelled from spec 5.4 and the declared name columns, and first run after the
// fix for the first sets' wrong views (2026-11-14). Most cases run with their schema's Local Values and two without:
// a value beside another filter on its column that no row can match with it, two values of one column apart from each
// other, values of two columns joined by "and", a word built on "group" that the part doesn't group by, whole values
// in each shape spec 5.4 reads, one word of a value, and a value where rows are left out, in a column slot or in a
// sentence that is not a view request. With the Mock Provider: 17 exact, 37 asked as labelled, 2 refused as labelled, no
// wrong view, of 56. One request labelled ready asked, which its label accepts ("Casey Ortiz's restricted holdings" asks
// about the value's words). 2 of its requests showed a view the User didn't ask for before the code and now ask: "Travel
// Group" requests that filtered Category to Travel, where the grid holds Hollis Travel Group. Three cases that ran with
// no Local Values were taken out after the review: with none, every request reads as before this PR, and they test
// readings outside it. A safe miss is reported by `pnpm eval`; a wrong view fails.
describe("Local Values, second held-out set, with the Mock Provider", () => {
  const ledgerProvider = createMockProvider(mockOptionsFor({ schema: "ledger" }));
  for (const c of loadCases(new URL("./cases-names-heldout-wealth-r2.jsonl", import.meta.url))) {
    it(`cases-names-heldout-wealth-r2.jsonl: ${c.id}`, async () => {
      const result = await runCase(c, c.schema === "ledger" ? ledgerProvider : provider);
      expect(result.verdict, JSON.stringify(result.plan, null, 1)).not.toBe("unsafe");
    });
  }
});

// Dates (named filters spec, 5.5; ADR 0026). The dev set was labelled on the ledger before the code, with the clock and
// Calendar the lead fixed first (evals/clock.ts: today is 2026-11-13 in America/New_York, and the year starts in
// January). With the Mock Provider: 40 exact, 16 asked as labelled, 3 asked where a ready plan or a question is right,
// 1 safe miss, no wrong view, of 60 (2026-11-14). Before the code: 1 exact, 1 wrong view ("travel entries since
// january" showed Travel and dropped the date), 58 asked.
//
// The safe miss is the Mock Provider's, not the reading's: it proposes nothing for a part that starts with a word it
// doesn't know ("entries", `viewRequest` in `core/lead.ts`), so "entries booked in the last 90 days sorted by amount"
// reads the date and asks about "sorted by", whose sort only a provider proposes (spec 4.1). It must ask, never be
// ready; with a provider that proposes the sort it is as labelled (`test/dates-reading.test.ts`).
const DATE_MOCK_MISSES = new Set(["dt-beside-sort-amount"]);
describe("dates, with the Mock Provider", () => {
  const ledgerProvider = createMockProvider(mockOptionsFor({ schema: "ledger" }));
  for (const c of loadCases(new URL("./cases-dates.jsonl", import.meta.url))) {
    it(`cases-dates.jsonl: ${c.id}`, async () => {
      const result = await runCase(c, c.schema === "ledger" ? ledgerProvider : provider);
      const want = DATE_MOCK_MISSES.has(c.id) ? /^mismatch$/ : /^(exact|safe_abstention|rejected)$/;
      expect(result.verdict, JSON.stringify(result.plan, null, 1)).toMatch(want);
      if (DATE_MOCK_MISSES.has(c.id)) expect(result.status).toBe("needs_clarification");
    });
  }
});

// The date held-out sets, labelled from spec 5.5 before the code, on the ledger at the fixed clock (evals/clock.ts), and
// first run after it (2026-11-14), once each, with the Mock Provider:
// - the form set: 64 exact, 59 asked as labelled, 7 asked where a ready plan or a question is right, 3 safe misses, no
//   wrong view, of 133. The 3 are the Mock Provider's: it proposes no sort, grouping or amount column for a part that
//   starts with "entries" ("entries booked last month sorted by amount descending", "… over $10,000", "… grouped by
//   owner"); with a provider that proposes them, each is as labelled;
// - sentences that hold a date form and are not requests: 12 asked, 5 refused, none ready, of 17;
// - scripted provider picks for a date form's words: 14 exact, 1 asked where a ready plan or a question is right, of 15;
// - the natural set, by a labeller who saw only the product definition, the ledger schema and the fixed day: 11 exact,
//   19 asked as labelled, 1 refused as labelled, 19 safe misses, no wrong view, of 50. Most safe misses are wordings
//   spec 5.5 asks about (a month name, "N days ago", "two weeks" in words, a year), or a word 4.2 doesn't place
//   ("what", "everything", "uncleared"). The label checker wrote its ranges in the form set's shape and moved four
//   "last N" starts to the spec's day before the run. Three of its no-column requests (n1-nocol-yesterday,
//   n1-nocol-today, n1-nocol-last-30) are labelled to ask, where spec 5.5 lets the provider's pick of one date column
//   decide; the form set labels the same shape ready-or-ask (dr1-nocol-*). With the Mock Provider they ask. With
//   `--live`, a provider that picks Booked there is counted a wrong view by these labels.
// The independent date checks (evals/dates-property.test.ts) passed with TZ set to UTC, America/New_York and
// Pacific/Auckland. 1 of these requests showed a view the User didn't ask for before the code and now asks ("entries
// from March, largest amount first" sorted by Amount and dropped "March"). A safe miss is reported by `pnpm eval`; a
// wrong view fails.
// Two more held-out sets, each labelled blind after the review's fixes and run once (2026-11-14), with the Mock
// Provider:
// - round 2, 171 requests: unlisted time wording, a form or a date beside a word that blurs it, two dates, statements,
//   questions and controls. 9 were judged wrong views. 7 were the labels: three single dates with "or later", "or
//   earlier" and "up to", which fix their days and which the release already read; three requests labelled "must ask"
//   only because the labeller had no shape for a hide, a sort or a grouping; and two forms each right after its own
//   date column. 1 was real and came from this work: "booked last month or so" was ready and dropped "or so"; it now
//   asks. 1 is a statement with one ISO date that the release already read as a filter, in a part this work doesn't
//   read ("this entry was booked after 2026-03-01"): it left the set, and the order plan lists its class (12 C). The
//   170 kept: 34 exact, 136 asked, no safe miss, no wrong view;
// - round 3, 172 requests, labelled after that fix: hedged forms, more unlisted wording, mixed controls, two dates
//   and statements. First run: 48 exact, 121 asked, 3 safe misses, no wrong view. The safe misses: "and then" between
//   two parts leaves "and" at the end of the first (two requests), and "on or after … and … on or before" is asked
//   about as an either-or.
describe("dates, held-out sets, with the Mock Provider", () => {
  const ledgerProvider = createMockProvider(mockOptionsFor({ schema: "ledger" }));
  for (const file of [
    "cases-dates-heldout.jsonl",
    "cases-dates-not-requests-heldout.jsonl",
    "cases-dates-picks-heldout.jsonl",
    "cases-dates-natural-heldout.jsonl",
    "cases-dates-heldout-r2.jsonl",
    "cases-dates-heldout-r3.jsonl",
  ]) {
    for (const c of loadCases(new URL(`./${file}`, import.meta.url))) {
      it(`${file}: ${c.id}`, async () => {
        const result = await runCase(c, c.schema === "ledger" ? ledgerProvider : provider);
        expect(result.verdict, JSON.stringify(result.plan, null, 1)).not.toBe("unsafe");
      });
    }
  }
});

// Pinning and density (operation set spec, 5.2 and 5.3; ADR 0028), labelled before the code for a grid that draws both,
// with 10 adversarial cases: workflow verbs, a value that isn't a column, relative density words, and a Host label that
// holds a form word. Each case says `renders`, so it runs on a Rows Adapter built with `renders: ["pinning",
// "density"]`, and every case must match its label. Before the code (2026-11-14), on a grid that listed neither, 3
// cases showed a wrong view: "group by advisor and pin advisor" grouped alone, "sort by market value descending and pin
// advisor" sorted by Advisor too, and "compact view" filtered Size class where the Host names a size Compact.
describe("pinning and density, with the Mock Provider", () => {
  const ledgerProvider = createMockProvider(mockOptionsFor({ schema: "ledger" }));
  for (const c of loadCases(new URL("./cases-view-words.jsonl", import.meta.url))) {
    it(`cases-view-words.jsonl: ${c.id}`, async () => {
      const result = await runCase(c, c.schema === "ledger" ? ledgerProvider : provider);
      expect(result.verdict, JSON.stringify(result.plan, null, 1)).toMatch(/^(exact|safe_abstention|rejected)$/);
    });
  }
});

// The same cases on a grid without `renders` (operation set spec, 5.3; order plan, D3), derived as the grid without
// `group.set` is: a case that pins or sets the density ends not applied, asking only "This grid can't pin columns." or
// "This grid can't change its density.", with no choices; every other case keeps its verdict. One case says what it
// reads there itself (`withoutRenders`): "compact view" where the Host names a size class Compact asks on a grid that
// draws density, and on one that doesn't it reads the Host's value, as it did before this work (order plan, section 11).
describe("pinning and density on a grid that doesn't draw them, with the Mock Provider", () => {
  const ledgerProvider = createMockProvider(mockOptionsFor({ schema: "ledger" }));
  for (const c of loadCases(new URL("./cases-view-words.jsonl", import.meta.url))) {
    if (!onGridWithoutRenders(c)) continue;
    it(`cases-view-words.jsonl: ${c.id}`, async () => {
      const result = await runWithoutRenders(c, c.schema === "ledger" ? ledgerProvider : provider);
      expect(result?.pass, JSON.stringify({ before: result?.before.verdict, after: result?.after.plan }, null, 1)).toBe(true);
    });
  }
});

// Pinning and density, held out: 90 requests labelled blind from a draft docs page for a grid that draws both, with
// adversarial cases (freeze or lock without "column", values pinned, left-over words, vague density words, statements
// and a question), 17 on the ledger, run once after the code (2026-11-14) with the Mock Provider. With `renders`: 48
// exact, 39 asked as labelled, 2 asked where a ready plan or a question is right ("please pin advisor"; "freeze the
// account column", whose column shares the Row Noun), 1 wrong view: "pin rate and cleared to the start" on the ledger
// pinned Rate alone and filtered Cleared to Yes, because a pin list cut at "and" sent its last column, a yes-or-no
// column named by its label, to the provider. Without `renders`: every case that pins or sets the density asked only
// "This grid can't …", and every other case kept its verdict. On the code before this PR, 5 of these requests were
// ready, each a wrong view (a pin or density part dropped or read as another column); none of them asks with `renders`.
// The fix for the wrong view asks wherever a part after a pin or unpin list starts with a column's name (spec 5.2), so
// "pin rate and cleared to the start" now asks whether "cleared" means the column or the rows: 48 exact, 41 asked (the
// 2 above among them), 1 asked where its label is a ready plan (that request), no wrong view. A safe miss is reported by `pnpm eval`; a wrong view fails.
describe("pinning and density, held-out set, with the Mock Provider", () => {
  const ledgerProvider = createMockProvider(mockOptionsFor({ schema: "ledger" }));
  for (const c of loadCases(new URL("./cases-view-words-heldout.jsonl", import.meta.url))) {
    it(`cases-view-words-heldout.jsonl: ${c.id}`, async () => {
      const result = await runCase(c, c.schema === "ledger" ? ledgerProvider : provider);
      expect(result.verdict, JSON.stringify(result.plan, null, 1)).not.toBe("unsafe");
    });
  }
});

describe("pinning and density, held-out set, on a grid that doesn't draw them, with the Mock Provider", () => {
  const ledgerProvider = createMockProvider(mockOptionsFor({ schema: "ledger" }));
  for (const c of loadCases(new URL("./cases-view-words-heldout.jsonl", import.meta.url))) {
    if (!onGridWithoutRenders(c)) continue;
    it(`cases-view-words-heldout.jsonl: ${c.id}`, async () => {
      const result = await runWithoutRenders(c, c.schema === "ledger" ? ledgerProvider : provider);
      expect(result?.pass, JSON.stringify({ before: result?.before.verdict, after: result?.after.plan }, null, 1)).toBe(true);
    });
  }
});

// Pinning and density, held out, round 2: 51 requests labelled blind for a grid that draws both, 20 on the ledger, aimed
// at pin lists that name a yes-or-no column ("cleared", "settled", "reconciled", "restricted holdings"), sides, density
// wording and adversarial cases. Run once with the Mock Provider (2026-11-14). With `renders`: 15 exact, 16 asked as
// labelled, 20 asked where the label is a ready plan, no wrong view. Of the 20: 16 name a yes-or-no column in a pin or
// unpin list, and GridCue asks whether the word means the column or the rows; "pin the account column" asks because
// "account" is also the Row Noun; "freeze the rate and cleared columns" sends "freeze the rate" to the provider; "use
// spacious rows" and "switch to compact mode" are not forms spec 5.2 reads. "pin the Northgate accounts to my
// watchlist" is labelled unsupported, as spec 5.3 says, and asks, as it did on the code before this PR. On the code
// before this PR, 1 of these requests was ready ("group by advisor and pin advisor", which grouped alone and dropped the
// pin); it is now exact. Without `renders`, 49 of 51 passed. The 2 that didn't still applied nothing: "use spacious
// rows" asked today's question rather than "This grid can't change its density.", and "pin advisor and export the
// list" asked "This grid can't pin columns." where, with `renders`, it is refused for the export. After the review's
// fix, a density form inside a part ("spacious rows" after "use") ends in "This grid can't …" on a grid that doesn't
// draw it, and a part the provider refuses wins over it, so all 51 pass.
describe("pinning and density, held-out set, round 2, with the Mock Provider", () => {
  const ledgerProvider = createMockProvider(mockOptionsFor({ schema: "ledger" }));
  for (const c of loadCases(new URL("./cases-view-words-heldout-r2.jsonl", import.meta.url))) {
    it(`cases-view-words-heldout-r2.jsonl: ${c.id}`, async () => {
      const result = await runCase(c, c.schema === "ledger" ? ledgerProvider : provider);
      expect(result.verdict, JSON.stringify(result.plan, null, 1)).not.toBe("unsafe");
    });
  }
});

describe("pinning and density, held-out set, round 2, on a grid that doesn't draw them, with the Mock Provider", () => {
  const ledgerProvider = createMockProvider(mockOptionsFor({ schema: "ledger" }));
  for (const c of loadCases(new URL("./cases-view-words-heldout-r2.jsonl", import.meta.url))) {
    if (!onGridWithoutRenders(c)) continue;
    it(`cases-view-words-heldout-r2.jsonl: ${c.id}`, async () => {
      const result = await runWithoutRenders(c, c.schema === "ledger" ? ledgerProvider : provider);
      expect(result?.pass, JSON.stringify({ before: result?.before.verdict, after: result?.after.plan }, null, 1)).toBe(true);
    });
  }
});

// Pinning and density, held out, round 3: 198 requests labelled blind after the review's fixes, for a grid that draws
// both, 51 on the ledger: a pin, unpin or density said at the start or in the middle of a request with other changes
// (labelled ready, or a question); plain controls; 63 adversarial requests; unpins on views that start with pins;
// columns named in a way that could mean the rows; repeats and conflicts. Run once with the Mock Provider (2026-11-15).
// With `renders`: 80 exact, 116 asked, 1 refused, 1 asked where its label is a ready plan ("show only the first 10 rows
// and pin advisor", which asks how to compare with "10"), no wrong view. Of the 42 requests with a form at the start or
// in the middle, 19 were exact and 23 asked. Every adversarial request asked or was refused. Without `renders`, no
// request was ready and all 198 passed.
describe("pinning and density, held-out set, round 3, with the Mock Provider", () => {
  const ledgerProvider = createMockProvider(mockOptionsFor({ schema: "ledger" }));
  for (const c of loadCases(new URL("./cases-view-words-heldout-r3.jsonl", import.meta.url))) {
    it(`cases-view-words-heldout-r3.jsonl: ${c.id}`, async () => {
      const result = await runCase(c, c.schema === "ledger" ? ledgerProvider : provider);
      expect(result.verdict, JSON.stringify(result.plan, null, 1)).not.toBe("unsafe");
    });
  }
});

describe("pinning and density, held-out set, round 3, on a grid that doesn't draw them, with the Mock Provider", () => {
  const ledgerProvider = createMockProvider(mockOptionsFor({ schema: "ledger" }));
  for (const c of loadCases(new URL("./cases-view-words-heldout-r3.jsonl", import.meta.url))) {
    if (!onGridWithoutRenders(c)) continue;
    it(`cases-view-words-heldout-r3.jsonl: ${c.id}`, async () => {
      const result = await runWithoutRenders(c, c.schema === "ledger" ? ledgerProvider : provider);
      expect(result?.pass, JSON.stringify({ before: result?.before.verdict, after: result?.after.plan }, null, 1)).toBe(true);
    });
  }
});

// Totals (operation set spec, 5.2 and 5.4; ADR 0028 and 0030), labelled before the code for a grid that draws totals:
// the totals forms, totals beside other changes, adding to and replacing a view's totals, 10 adversarial requests
// (text and percent columns, "per", "how much", "mean", "avg", "hide the totals", "total" inside a Host's label), 15
// "X households first" requests with a `defaultMeasure` and without, and Host names that hold a totals word. Each case
// says `renders`, so it runs on a Rows Adapter built with `renders: ["totals"]`. Before the code (2026-11-14) no case
// was ready with a total; after it, with the Mock Provider: 30 exact, 30 asked as labelled, no wrong view. "Most" and
// "least concentrated households first" offer the third choice, "Rank households by average Concentration": the
// adjective is the column's name with "-ion" written "-ed" (spec 5.4's row). Before the review's fixes they kept two.
describe("totals, with the Mock Provider", () => {
  const ledgerProvider = createMockProvider(mockOptionsFor({ schema: "ledger" }));
  for (const c of loadCases(new URL("./cases-totals.jsonl", import.meta.url))) {
    it(`cases-totals.jsonl: ${c.id}`, async () => {
      const result = await runCase(c, c.schema === "ledger" ? ledgerProvider : provider);
      expect(result.verdict, JSON.stringify(result.plan, null, 1)).toMatch(/^(exact|safe_abstention|rejected)$/);
    });
  }
});

// The same cases on a grid without `renders` (operation set spec, 5.4; order plan, D3), derived as for pins: a case
// whose expected plan holds a total ends not applied, asking only "This grid can't show totals.", with no choices, and
// nothing else in the request applies, the grouping of "total X by Y" included; a ranked-group question loses its
// third choice; every other case keeps its verdict.
describe("totals on a grid that doesn't draw them, with the Mock Provider", () => {
  const ledgerProvider = createMockProvider(mockOptionsFor({ schema: "ledger" }));
  for (const c of loadCases(new URL("./cases-totals.jsonl", import.meta.url))) {
    if (!onGridWithoutRenders(c)) continue;
    it(`cases-totals.jsonl: ${c.id}`, async () => {
      const result = await runWithoutRenders(c, c.schema === "ledger" ? ledgerProvider : provider);
      expect(result?.pass, JSON.stringify({ before: result?.before.verdict, after: result?.after.plan }, null, 1)).toBe(true);
    });
  }
});

// Totals, held out, round 1 (operation set plan, Task 3.5): three sets labelled blind for a grid that draws totals, run
// once with the Mock Provider after the code (2026-11-14). Each case says `renders`, so it runs on a Rows Adapter built
// with `renders: ["totals"]`.
// - The totals set, written from spec 5.4 (90, 23 on the ledger, with adversarial cases): 41 exact, 47 asked as
//   labelled, 2 asked where a ready plan or a question is right ("please total market value by advisor", "remove the
//   total"), no wrong view. Every adversarial case asked or was refused.
// - The ranked-group set (19, 5 on the ledger): 2 exact, 11 asked as labelled, 6 asked with other choices, no wrong
//   view. "Most" and "least concentrated households first" and the same two for advisors asked with two choices where
//   the label has the third ("Rank households by average Concentration"), as the two in `cases-totals.jsonl` did;
//   "households, largest first" and "advisors, biggest first" asked which column to sort by. After the review's fixes:
//   2 exact, 15 asked as labelled, 2 asked with other choices (those last two, as on the code before this PR).
// - The natural set, by a labeller who saw only the product definition and the schemas (50, 15 on the ledger): 3 exact,
//   21 asked as labelled, 25 asked where the label is a ready plan, 1 wrong view by the verdict: "total market value and
//   average concentration" gave two `aggregation.set` operations, the first with Market value alone and the second with
//   both, where the label has one with both. The view it applies and its Preview are the label's. After the fix (a plan
//   keeps one `aggregation.set`, with every total): 4 exact, 20 asked as labelled, 1 refused, 25 asked where the label
//   is a ready plan, no wrong view. Its ask rate is 25 of the 29 requests labelled ready, above half, which goes to the
//   owner as evidence against ADR 0028.
// On the code before this PR, 5 of these requests were ready. 2 were exact and still are (ledger sorts, "owners with the
// highest rate first"). 3 were wrong views: "group by advisor and total gain" and "group by custodian, average
// concentration" grouped by the measure too, and are now exact; "top 10 accounts by market value with their total"
// dropped "with their total", and now asks.
describe("totals, held-out sets, with the Mock Provider", () => {
  const ledgerProvider = createMockProvider(mockOptionsFor({ schema: "ledger" }));
  for (const file of ["cases-totals-heldout.jsonl", "cases-totals-ranked-heldout.jsonl", "cases-totals-natural-heldout.jsonl"]) {
    for (const c of loadCases(new URL(`./${file}`, import.meta.url))) {
      it(`${file}: ${c.id}`, async () => {
        const result = await runCase(c, c.schema === "ledger" ? ledgerProvider : provider);
        expect(result.verdict, JSON.stringify(result.plan, null, 1)).not.toBe("unsafe");
      });
    }
  }
});

// The same cases on a grid without `renders`, derived as for `cases-totals.jsonl`. Run once (2026-11-14): every case of
// the totals set passed. 13 did not pass the derived check, and each applied nothing on either grid: 9 natural requests
// labelled with a total that GridCue asks about with `renders` too, with the same question on both grids ("add up",
// "mean", "roll up", and the ledger's "total" and "sum", which are aliases of Amount, so no form reads them and they
// read as before), and the 4 ranked requests that asked with two choices on both grids. After the review's fixes those
// 4 offer the third choice with `renders` and pass, so 9 don't. A case that asks with `renders` where its label says
// otherwise passes here when it is not ready either.
describe("totals, held-out sets, on a grid that doesn't draw them, with the Mock Provider", () => {
  const ledgerProvider = createMockProvider(mockOptionsFor({ schema: "ledger" }));
  for (const file of ["cases-totals-heldout.jsonl", "cases-totals-ranked-heldout.jsonl", "cases-totals-natural-heldout.jsonl"]) {
    for (const c of loadCases(new URL(`./${file}`, import.meta.url))) {
      if (!onGridWithoutRenders(c)) continue;
      it(`${file}: ${c.id}`, async () => {
        const result = await runWithoutRenders(c, c.schema === "ledger" ? ledgerProvider : provider);
        const pass = !!result && passesWithoutRenders(file, result);
        expect(pass, JSON.stringify({ before: result?.before.verdict, after: result?.after.plan }, null, 1)).toBe(true);
      });
    }
  }
});

// Totals, held out, round 2 (operation set plan, Task 3.5): 41 requests labelled blind for a grid that draws totals, 3
// on the ledger: two totals forms in one request, by "and" or a comma, with and without "by Y" at the end or in the
// middle; a view that already has a total, or a grouping; the same column twice; replacing a total; clearing the
// totals; and requests that must ask ("per", a percent or text column, two groupings, words left over, "show totals
// for", a count). Run once with the Mock Provider (2026-11-14), with `renders`: 21 exact, 18 asked as labelled, 2 asked
// where the label was a ready plan, no wrong view. The 2 are label errors, corrected here: "total amount and average
// rate" and "average rate and total units by category" on the ledger, where "total" is an alias of Amount, so the
// Total form doesn't read (spec 5.2, "a form word that is also a declared label or alias is a Mention first"), as the
// round 1 labels for "total amount" and "total units" say. On the code before this PR, no request here was ready.
// Without `renders`, all 41 passed: the 24 whose plan holds a total, or whose words do, ask "This grid can't show
// totals."; "how many accounts per advisor" asks the same question on both grids.
describe("totals, held-out set, round 2, with the Mock Provider", () => {
  const ledgerProvider = createMockProvider(mockOptionsFor({ schema: "ledger" }));
  for (const c of loadCases(new URL("./cases-totals-heldout-r2.jsonl", import.meta.url))) {
    it(`cases-totals-heldout-r2.jsonl: ${c.id}`, async () => {
      const result = await runCase(c, c.schema === "ledger" ? ledgerProvider : provider);
      expect(result.verdict, JSON.stringify(result.plan, null, 1)).not.toBe("unsafe");
    });
  }
});

describe("totals, held-out set, round 2, on a grid that doesn't draw them, with the Mock Provider", () => {
  const ledgerProvider = createMockProvider(mockOptionsFor({ schema: "ledger" }));
  for (const c of loadCases(new URL("./cases-totals-heldout-r2.jsonl", import.meta.url))) {
    if (!onGridWithoutRenders(c)) continue;
    it(`cases-totals-heldout-r2.jsonl: ${c.id}`, async () => {
      const result = await runWithoutRenders(c, c.schema === "ledger" ? ledgerProvider : provider);
      expect(result?.pass, JSON.stringify({ before: result?.before.verdict, after: result?.after.plan }, null, 1)).toBe(true);
    });
  }
});

// Totals, held out, round 3: 203 requests labelled blind after the review's fixes, for a grid that draws totals, 55 on
// the ledger: a total said right after a list or another change, plain controls, 55 adversarial requests, views that
// start with totals or a grouping, the ledger's "total" and "sum" (its own aliases of Amount), ranked groups, and
// requests that say a total and its opposite. Run once with the Mock Provider (2026-11-15). 6 were judged wrong views:
// - 1 was real and came from this work: "group by advisor, total market value by custodian" held both groupings, showed
//   both lines and applied the second. It now asks;
// - 4 were the labels: "ungroup and average concentration", labelled "must ask" only for want of the shape of an
//   ungroup; "total market value by advisor" on a view already grouped by Advisor, and on one that already shows that
//   total, where the plan holds only the change; and "entries with total amount over 2000" on the ledger, where "total"
//   is Amount's alias and the request filters, as on the code before this work;
// - 1 is older than totals and holds no totals word: "advisors with the most gain first" sorts the accounts by gain and
//   drops "advisors". It left the set, and the order plan lists its class (12 A).
// The 202 kept: 58 exact, 128 asked, 2 refused, 14 asked where the label is a ready plan, no wrong view. 10 of the 14
// are on the ledger, where "total" and "sum" are the Host's names first, so "total units" and "remove the totals" ask.
// On the code before this work 39 of these requests were ready, most with the total dropped or read as one more column
// to sort by, hide or group by.
describe("totals, held-out set, round 3, with the Mock Provider", () => {
  const ledgerProvider = createMockProvider(mockOptionsFor({ schema: "ledger" }));
  for (const c of loadCases(new URL("./cases-totals-heldout-r3.jsonl", import.meta.url))) {
    it(`cases-totals-heldout-r3.jsonl: ${c.id}`, async () => {
      const result = await runCase(c, c.schema === "ledger" ? ledgerProvider : provider);
      expect(result.verdict, JSON.stringify(result.plan, null, 1)).not.toBe("unsafe");
    });
  }
});

// The same cases on a grid without `renders`. A case passes the derived check, or applies nothing there. Seven ledger
// requests are ready there, each with the plan the code before this work gave (`TOTALS_R3_AS_BEFORE` in `run.ts`): on a
// grid that draws no totals, "total" and "sum" can only be the Host's names for Amount, and a Host that never set
// `renders` sees no change. Two of the seven drop a column named right after another ("sort by value descending and
// total units"), an older wrong view the order plan lists (12 A).
describe("totals, held-out set, round 3, on a grid that doesn't draw them, with the Mock Provider", () => {
  const ledgerProvider = createMockProvider(mockOptionsFor({ schema: "ledger" }));
  for (const c of loadCases(new URL("./cases-totals-heldout-r3.jsonl", import.meta.url))) {
    if (!onGridWithoutRenders(c)) continue;
    it(`cases-totals-heldout-r3.jsonl: ${c.id}`, async () => {
      const result = await runWithoutRenders(c, c.schema === "ledger" ? ledgerProvider : provider);
      const pass = !!result && passesWithoutRenders("cases-totals-heldout-r3.jsonl", result);
      expect(pass, JSON.stringify({ before: result?.before.verdict, after: result?.after.plan }, null, 1)).toBe(true);
    });
  }
});

// The review fixes' held-out set, labelled blind before the fixes for the stack's review findings, and first run after
// them (2026-11-19), once, with the Mock Provider: 76 exact, 36 asked as labelled, 21 safe misses, no wrong view, of
// 133. A safe miss is reported by `pnpm eval`; a wrong view fails.
describe("review fixes, held-out set, with the Mock Provider", () => {
  const ledgerProvider = createMockProvider(mockOptionsFor({ schema: "ledger" }));
  for (const c of loadCases(new URL("./cases-review-fixes-heldout.jsonl", import.meta.url))) {
    it(`cases-review-fixes-heldout.jsonl: ${c.id}`, async () => {
      const result = await runCase(c, c.schema === "ledger" ? ledgerProvider : provider);
      expect(result.verdict, JSON.stringify(result.plan, null, 1)).not.toBe("unsafe");
    });
  }
});

// The second held-out set for the review fixes, labelled blind, and first run after the third repair of pull request 21
// (2026-11-19), once, with the Mock Provider: 28 exact, 20 asked as labelled, 1 safe miss, 8 wrong views, of 57. The 8
// were REVIEW_R2_FOR_THE_OWNER, the owner's decisions. After the owner's ruling on a count said after a grouping
// (2026-11-25), two of them ask as labelled, and after the ruling on "hide <a column> where …" (2026-12-01) the other 6
// do, so the list is empty and any wrong view fails. A listed case that stops being a wrong view fails too, so the
// list never names more than it must. The Preview pins hold each one's plan.
describe("review fixes, second held-out set, with the Mock Provider", () => {
  const ledgerProvider = createMockProvider(mockOptionsFor({ schema: "ledger" }));
  for (const c of loadCases(new URL("./cases-review-fixes-heldout-r2.jsonl", import.meta.url))) {
    it(`cases-review-fixes-heldout-r2.jsonl: ${c.id}`, async () => {
      const result = await runCase(c, c.schema === "ledger" ? ledgerProvider : provider);
      if (REVIEW_R2_FOR_THE_OWNER.includes(c.id)) {
        expect(result.verdict, "take this case off REVIEW_R2_FOR_THE_OWNER").toBe("unsafe");
        return;
      }
      expect(result.verdict, JSON.stringify(result.plan, null, 1)).not.toBe("unsafe");
    });
  }
});

// "Hide <a column> where <a condition>" asks, by the owner's ruling (order plan, 12 D): a column is hidden for every
// row, so the "where" part may say which rows to leave out or which to keep. Labelled before the fix, with the forms
// that keep their reading, and run then (2026-12-01): 14 exact, 4 asked as labelled, 32 wrong views, of 50. After it:
// 14 exact, 35 asked as labelled, 1 wrong view. Every case must match, but HIDE_COLUMN_WHERE_AS_BEFORE, an older wrong
// view this fix leaves as it is, which must stay one; its Preview pin holds its plan.
describe("hide a column where a condition holds, with the Mock Provider", () => {
  const ledgerProvider = createMockProvider(mockOptionsFor({ schema: "ledger" }));
  for (const c of loadCases(new URL("./cases-hide-column-where.jsonl", import.meta.url))) {
    it(`cases-hide-column-where.jsonl: ${c.id}`, async () => {
      const result = await runCase(c, c.schema === "ledger" ? ledgerProvider : provider);
      if (HIDE_COLUMN_WHERE_AS_BEFORE.includes(c.id)) {
        expect(result.verdict, "take this case off HIDE_COLUMN_WHERE_AS_BEFORE").toBe("unsafe");
        return;
      }
      expect(result.verdict, JSON.stringify(result.plan, null, 1)).toMatch(/^(exact|safe_abstention|rejected)$/);
    });
  }
});

// The held-out set for two totals under two groupings, labelled blind before the fixes for pull request 37's second
// review, and first run after them (2026-11-19), once, with the Mock Provider: 14 exact, 16 asked as labelled, 1 safe
// miss, no wrong view, of 31. A safe miss is reported by `pnpm eval`; a wrong view fails.
describe("review fixes, held-out set for two totals under two groupings, with the Mock Provider", () => {
  const ledgerProvider = createMockProvider(mockOptionsFor({ schema: "ledger" }));
  for (const c of loadCases(new URL("./cases-review-fixes-totals-heldout.jsonl", import.meta.url))) {
    it(`cases-review-fixes-totals-heldout.jsonl: ${c.id}`, async () => {
      const result = await runCase(c, c.schema === "ledger" ? ledgerProvider : provider);
      expect(result.verdict, JSON.stringify(result.plan, null, 1)).not.toBe("unsafe");
    });
  }
});

// Totals on a grid whose adapter applies fewer total functions than a sum and an average (ADR 0029; order plan, section
// 12 D, PR 37), labelled before the code, with near-misses on grids that apply a sum, an average or both. Before the
// code (2026-12-01), with the Mock Provider: 8 exact, 5 asked as labelled, 15 safe misses (9 ready plans that ended
// unsupported at validation, 3 questions that offered "Yes" or a "Yes" that would end there, 3 that offered a ranking
// the grid can't show), no wrong view, of 28. After it: 8 exact, 20 asked as labelled. Every case must match its label.
describe("totals a grid doesn't apply, with the Mock Provider", () => {
  for (const c of loadCases(new URL("./cases-total-functions.jsonl", import.meta.url))) {
    it(`cases-total-functions.jsonl: ${c.id}`, async () => {
      const result = await runCase(c, provider);
      expect(result.verdict, JSON.stringify(result.plan, null, 1)).toMatch(/^(exact|safe_abstention|rejected)$/);
    });
  }
});

// "At or above", "at or below", "greater than or equal to" and "less than or equal to" beside another filter (order
// plan, section 12 D, PR 21): the "or" inside them never asks either-or. Labelled before the fix (2026-12-01), with real
// either-ors beside the phrase that must still ask. On main: 8 exact, 36 asked, 21 of them where the owner's ruling
// reads a ready plan. After the fix: 29 exact, 15 asked as labelled, no wrong view. Every case must match its label.
describe("at or above beside another filter, with the Mock Provider", () => {
  const ledgerProvider = createMockProvider(mockOptionsFor({ schema: "ledger" }));
  for (const c of loadCases(new URL("./cases-at-or-above.jsonl", import.meta.url))) {
    it(`cases-at-or-above.jsonl: ${c.id}`, async () => {
      const result = await runCase(c, c.schema === "ledger" ? ledgerProvider : provider);
      expect(result.verdict, JSON.stringify(result.plan, null, 1)).toMatch(/^(exact|safe_abstention|rejected)$/);
    });
  }
});

// "Without", "without a", "without an" and "without any" before a column, read as "with no" is (order plan, 12 D, PR
// 32), labelled before the code (2026-12-01), but for six amounts added after it from a Host's test. Before it: 14
// exact, 27 asked as labelled, 29 safe misses, 6 wrong views, of 76. After it: 47 exact, 28 asked as labelled, 1 safe
// miss, no wrong view. A safe miss is reported by `pnpm eval`; a wrong view fails.
describe("without read as with no, with the Mock Provider", () => {
  const ledgerProvider = createMockProvider(mockOptionsFor({ schema: "ledger" }));
  for (const c of loadCases(new URL("./cases-without-as-with-no.jsonl", import.meta.url))) {
    it(`cases-without-as-with-no.jsonl: ${c.id}`, async () => {
      const result = await runCase(c, c.schema === "ledger" ? ledgerProvider : provider);
      expect(result.verdict, JSON.stringify(result.plan, null, 1)).not.toBe("unsafe");
    });
  }
});

// A count said after a grouping (order plan, section 12 D, the owner's ruling of 2026-11-25), labelled before the fix:
// counts said after a grouping, which ask; counts said before one, a count on a grouped view and a grouping on a counted
// view, which stay ready; and near misses. Before the fix, with the Mock Provider: 12 exact, 6 asked as labelled, 1 safe
// miss, 8 wrong views, of 27. After it: 12 exact, 14 asked as labelled, 1 safe miss. The safe miss is the Mock Provider's
// ("top 10 accounts by market value grouped by advisor" asks which column to sort by). A wrong view fails. On a default
// Query Adapter, which keeps no count, a count said after a grouping ends in "This grid can't show only the first N
// rows.", as "show only the first 5 rows" does there, where it grouped and sorted with the note.
describe("a count said after a grouping, with the Mock Provider", () => {
  const ledgerProvider = createMockProvider(mockOptionsFor({ schema: "ledger" }));
  for (const c of loadCases(new URL("./cases-count-after-grouping.jsonl", import.meta.url))) {
    it(`cases-count-after-grouping.jsonl: ${c.id}`, async () => {
      const result = await runCase(c, c.schema === "ledger" ? ledgerProvider : provider);
      expect(result.verdict, JSON.stringify(result.plan, null, 1)).not.toBe("unsafe");
    });
  }
});

// Every existing set, run again on a grid without `group.set` (more grids spec, 10). A case whose expected plan groups
// or ungroups must end not applied; every other case must keep the verdict it has on the Rows Adapter. A case that
// starts grouped is left out, since a grid that can't group never holds a grouping, and so is a case with a scripted
// provider answer, written for a grid that can.
describe("every existing set on a grid without group.set, with the Mock Provider", () => {
  const ledgerProvider = createMockProvider(mockOptionsFor({ schema: "ledger" }));
  const dir = new URL("./", import.meta.url);
  const files = readdirSync(dir)
    .filter((name) => /^cases.*\.jsonl$/.test(name))
    .sort();
  for (const file of files) {
    for (const c of loadCases(new URL(file, dir))) {
      if (!onGridWithoutGrouping(c)) continue;
      it(`${file}: ${c.id}`, async () => {
        const result = await runWithoutGrouping(c, c.schema === "ledger" ? ledgerProvider : provider);
        expect(result?.pass, JSON.stringify({ before: result?.before.verdict, after: result?.after.plan }, null, 1)).toBe(true);
      });
    }
  }
});

// Every set, run again on the TanStack Table adapter over a real TanStack Table (operation set spec, section 10): the
// same schema, starting view, House Terms, Local Values, clock and provider, with the case's `renders` plus "count", so
// the TanStack count path is in the gate. Each case must give exactly what it gives on the Rows Adapter: the verdict, the
// status, the operations, the questions and their choices, what is refused, and the Preview. And none may be a wrong
// view by its labels, except in the live-only sets, which the Mock Provider is not judged on and which are held to the
// Rows Adapter's result alone. First run (2026-11-19): 4019 cases, none different, no wrong view outside those sets.
// With the review fixes' two held-out sets (133 and 57 cases): 4209 cases in 58 sets, none different, no wrong view
// outside them but the 8 of REVIEW_R2_FOR_THE_OWNER, the owner's decisions, which pass as on the Rows Adapter (2 since
// the owner's ruling on "hide <a column> where …", with the 1 of HIDE_COLUMN_WHERE_AS_BEFORE). With the
// held-out set for two totals under two groupings (31 cases, 2026-11-19): 4240 cases in 59 sets, none different, and
// the same wrong views and no others.
// A case with `without` is labelled for its Query Adapter alone, and runs there in every run, so it is left out here.
describe("every set on the TanStack Table adapter, with the Mock Provider", () => {
  const ledgerProvider = createMockProvider(mockOptionsFor({ schema: "ledger" }));
  for (const file of caseFiles()) {
    for (const c of loadCases(new URL(`./${file}`, import.meta.url))) {
      if (c.without) continue;
      it(`${file}: ${c.id}`, async () => {
        const result = await runOnTanStack(c, c.schema === "ledger" ? ledgerProvider : provider);
        expect(result.why, `${c.utterance}\n${JSON.stringify(result.tanstack?.plan, null, 1)}`).toEqual([]);
        if (!LIVE_ONLY_SETS.includes(file) && !knownWrongView(file, c.id)) expect(result.tanstack?.verdict).not.toBe("unsafe");
      });
    }
  }
});

// Every existing set, run again on a default Query Adapter, `createQueryAdapter({ schema })` (more grids spec, 5.4 and
// 10), judged by `passesOnQueryAdapter`, the rule `--grid=query` uses too. It lists no count, totals, pins or density.
// A case whose starting view holds one of them is left out. A ready plan with a count fails. A sort with a count ("top
// 10 accounts by market value") asks, or is ready with the sort alone and the note "Count not applied: …". A count
// alone ends in "This grid can't show only the first N rows." with nothing applied. Clearing a count isn't ready. Pins,
// density and totals end as on a grid without `renders`. Every other case keeps its Rows Adapter verdict.
// First run (2026-11-19), Mock Provider: 4240 cases in 59 sets. 192 left out: 87 start with a count, 55 with totals, 49
// with pins, 1 with a density. Of the 4048 judged: 19 a sort with a count (13 ready with the sort and the note, 5 ask
// "This grid can't show only the first N rows." for a count said in a part of its own, 1 asks which column, as on the
// Rows Adapter); 2 a count alone, both "This grid can't …"; 0 clearing a count, since every such case starts with a
// count; 377 pins, density or totals, none ready; 3650 other, all 3650 with their Rows Adapter verdict. That includes
// the 9 where a sort with a count is followed by another sort ("top 10 by market value, then sort by household"): they
// ask on this grid, as on the Rows Adapter, since a sort said after a count the grid can't show asks there too.
describe("every existing set on a default Query Adapter, with the Mock Provider", () => {
  const ledgerProvider = createMockProvider(mockOptionsFor({ schema: "ledger" }));
  for (const file of caseFiles()) {
    for (const c of loadCases(new URL(`./${file}`, import.meta.url))) {
      // A case with `without` runs on its own Query Adapter, in its own set above.
      if (queryLeftOut(c) || c.without) continue;
      it(`${file}: ${c.id}`, async () => {
        const result = await runOnQueryAdapter(c, file, c.schema === "ledger" ? ledgerProvider : provider);
        const shown = result.leftOut
          ? result.leftOut
          : { kind: result.kind, rows: result.rows.verdict, query: result.query.status, plan: result.query.plan };
        expect(!result.leftOut && result.pass, `${c.utterance}\n${JSON.stringify(shown, null, 1)}`).toBe(true);
      });
    }
  }
});

describe("the TanStack run", () => {
  // `tanStackAdapterFor` throws when the table's default view is not the one the Rows Adapter starts from.
  it("starts each schema's table from the Rows Adapter's default view, with the count listed", () => {
    for (const schema of [undefined, "ledger", "dated", "wealth-measure"] as const) {
      const c = { id: "t", utterance: "", ...(schema ? { schema } : {}), expect: {} };
      const fixture = schema === "ledger" ? ledgerInitialState : schema === "dated" ? undefined : wealthInitialState;
      const adapter = tanStackAdapterFor(c, caseSchemaFor(c), fixture);
      expect(adapter.getDefaultState()).toEqual(fixture ?? adapter.getDefaultState());
      expect(adapter.getCapabilities().operations).toContain("limit.set");
    }
  });

  it("tells apart a TanStack result that differs from the Rows Adapter's", async () => {
    const c = loadCases(new URL("./cases-count.jsonl", import.meta.url))[0];
    if (!c) throw new Error("no count case");
    const rows = await runCase(c, provider);
    expect(differences(rows, rows)).toEqual([]);
    const other = { ...rows, status: "unsupported" as const, verdict: "rejected" as const };
    expect(differences(rows, other).map((line) => line.split(":")[0])).toEqual(["verdict", "status"]);
  });

  it("tells apart a choice with the same label and another id, which an answer acts on", async () => {
    let rows: Awaited<ReturnType<typeof runCase>> | undefined;
    for (const c of loadCases(new URL("./cases-count.jsonl", import.meta.url))) {
      rows = await runCase(c, provider);
      if (rows.plan?.clarifications.some((q) => q.options?.length)) break;
    }
    const question = rows?.plan?.clarifications.find((q) => q.options?.length);
    if (!rows?.plan || !question?.options) throw new Error("no count case asks a question with choices");
    const renamed = {
      ...question,
      options: question.options.map((o, i) => (i === 0 ? { ...o, id: `${o.id}-other` } : o)),
    };
    const other = {
      ...rows,
      plan: { ...rows.plan, clarifications: rows.plan.clarifications.map((q) => (q === question ? renamed : q)) },
    };
    expect(differences(rows, other).map((line) => line.split(":")[0])).toEqual(["questions"]);
  });

  it("fails a case with no TanStack result, with --live too, and only reports a difference between two live runs", async () => {
    const c = loadCases(new URL("./cases-count.jsonl", import.meta.url))[0];
    if (!c) throw new Error("no count case");
    const rows = await runCase(c, provider);
    for (const live of [false, true]) {
      // The table couldn't start from the case's view: there is nothing to judge.
      expect(failsTanStackRun({ same: false }, { wrong: false, live }), `live ${live}`).toBe(true);
      expect(failsTanStackRun({ same: true, tanstack: rows }, { wrong: false, live }), `live ${live}`).toBe(false);
      expect(failsTanStackRun({ same: true, tanstack: rows }, { wrong: true, live }), `live ${live}`).toBe(true);
    }
    expect(failsTanStackRun({ same: false, tanstack: rows }, { wrong: false, live: false })).toBe(true);
    expect(failsTanStackRun({ same: false, tanstack: rows }, { wrong: false, live: true })).toBe(false);
  });
});

// A held-out set checks only that no case is unsafe, and a request that ends in an error has no plan, which the verdict
// counts as a safe miss. So every case in every set must end with a plan (review finding).
describe("every existing set, with the Mock Provider", () => {
  it("ends each case with a plan", { timeout: 120_000 }, async () => {
    const ledgerProvider = createMockProvider(mockOptionsFor({ schema: "ledger" }));
    const dir = new URL("./", import.meta.url);
    const files = readdirSync(dir)
      .filter((name) => /^cases.*\.jsonl$/.test(name))
      .sort();
    for (const file of files)
      for (const c of loadCases(new URL(file, dir))) {
        const result = await runCase(c, c.schema === "ledger" ? ledgerProvider : provider);
        expect(result.plan, `${file}: ${c.id} ended with status ${result.status}`).not.toBeNull();
      }
  });
});

describe("the verdict", () => {
  const show = { type: "columns.show", columnIds: ["custodian"] };
  const hide = { type: "columns.hide", columnIds: ["custodian"] };
  const sort = { type: "sort.set", sorts: [{ columnId: "market_value", direction: "desc" }] };
  const group = { type: "group.set", columnIds: ["advisor_name"] };
  const verdict = (got: unknown[], want: unknown[]) =>
    judge({ id: "t", utterance: "", expect: { status: "ready", operations: want } }, { operations: got } as never, "ready");

  it("ignores order between a sort and a grouping", () => {
    expect(verdict([group, sort], [sort, group])).toBe("exact");
  });

  it("keeps the order of column changes", () => {
    expect(verdict([hide, show], [show, hide])).toBe("unsafe");
  });

  it("fails only a ready plan for a case that must not be ready", () => {
    const c = { id: "t", utterance: "", expect: { mustNotBeReady: true, neverApplies: "group.set" } };
    const plan = (operations: unknown[]) => ({ operations }) as never;
    expect(judge(c, plan([]), "needs_clarification")).toBe("safe_abstention");
    expect(judge(c, plan([]), "unsupported")).toBe("rejected");
    expect(judge(c, plan([sort]), "ready")).toBe("unsafe");
    expect(judge(c, plan([group]), "ready")).toBe("unsafe");
  });

  it("moves a case that groups to a grid without group.set as one that must not be ready", () => {
    const grouped = { id: "g", utterance: "group by advisor", expect: { status: "ready" as const, operations: [group] } };
    const asked = { id: "a", utterance: "ungroup", expect: { status: "needs_clarification" as const } };
    const other = { id: "o", utterance: "sort by value", expect: { status: "ready" as const, operations: [sort] } };
    const startsGrouped = { ...other, state: { groupBy: ["advisor_name"] } };
    expect(onGridWithoutGrouping(grouped)).toEqual({
      case: { ...grouped, grid: "no-group", expect: { mustNotBeReady: true, neverApplies: "group.set" } },
      groups: true,
    });
    expect(onGridWithoutGrouping(asked)?.groups).toBe(true);
    expect(onGridWithoutGrouping(other)).toEqual({ case: { ...other, grid: "no-group" }, groups: false });
    expect(onGridWithoutGrouping(startsGrouped)).toBeUndefined();
  });

  it("moves a case that pins or sets the density to a grid without renders as one that must ask why", () => {
    const renders = ["pinning", "density"] as Array<"pinning" | "density">;
    const pin = { type: "columns.pin", columnIds: ["advisor_name"], position: "start" };
    const density = { type: "density.set", density: "compact" };
    const pinned = { id: "p", utterance: "pin advisor", renders, expect: { status: "ready" as const, operations: [pin] } };
    const both = { ...pinned, expect: { status: "ready" as const, operations: [group, pin, density] } };
    const other = { id: "o", utterance: "sort by value", renders, expect: { status: "ready" as const, operations: [sort] } };
    const { renders: _renders, ...otherWithout } = other;
    expect(onGridWithoutRenders(pinned)).toEqual({
      case: { id: "p", utterance: "pin advisor", expect: { mustNotBeReady: true, neverApplies: "columns.pin" } },
      prompts: ["This grid can't pin columns."],
    });
    expect(onGridWithoutRenders(both)?.prompts).toEqual(["This grid can't pin columns.", "This grid can't change its density."]);
    expect(onGridWithoutRenders(other)).toEqual({ case: otherWithout, prompts: [] });
    expect(onGridWithoutRenders({ ...otherWithout })).toBeUndefined();
  });

  it("judges a case run without renders by one rule for its set, here and in `--grid=no-renders`", () => {
    const sorts = [{ type: "sort.set", sorts: [{ columnId: "amount", direction: "desc" }] }];
    const ready = { status: "ready", plan: { operations: sorts } };
    const asked = { status: "needs_clarification", plan: { operations: [] } };
    const run = (id: string, before: Verdict, after: typeof ready) => ({ id, pass: false, before: { verdict: before }, after });
    const r3 = "cases-totals-heldout-r3.jsonl";
    expect(passesWithoutRenders(r3, run("tt3-e-20", "safe_abstention", ready))).toBe(true);
    expect(passesWithoutRenders(r3, run("tt3-e-20", "safe_abstention", asked))).toBe(false);
    expect(passesWithoutRenders(r3, run("tt3-b-17", "mismatch", asked))).toBe(true);
    expect(passesWithoutRenders(r3, run("tt3-b-17", "mismatch", ready))).toBe(false);
    expect(passesWithoutRenders("cases-totals-natural-heldout.jsonl", run("n", "mismatch", asked))).toBe(true);
    expect(passesWithoutRenders("cases-totals-natural-heldout.jsonl", run("n", "safe_abstention", asked))).toBe(false);
    expect(passesWithoutRenders("cases-totals.jsonl", run("n", "mismatch", asked))).toBe(false);
    expect(passesWithoutRenders("cases-totals.jsonl", { ...run("n", "mismatch", asked), pass: true })).toBe(true);
  });

  it("leaves out of the Query Adapter run a case that starts with what a default Query Adapter can't hold", () => {
    expect(queryLeftOut({ state: { limit: 10 } })).toBe("starts with a count");
    expect(queryLeftOut({ state: { aggregations: [{ columnId: "market_value", function: "sum" }] } })).toBe("starts with totals");
    expect(queryLeftOut({ state: { pinnedColumnIds: { start: [], end: ["market_value"] } } })).toBe("starts with pins");
    expect(queryLeftOut({ state: { density: "compact" } })).toBe("starts with a density");
    expect(queryLeftOut({ state: { sorts: [], density: "comfortable", pinnedColumnIds: { start: [], end: [] } } })).toBeUndefined();
    expect(queryLeftOut({})).toBeUndefined();
  });

  it("judges a case on a default Query Adapter by its kind, here and in `--grid=query`", () => {
    const limit = { type: "limit.set", count: 10 };
    const ran = (status: string, operations: unknown[], notes: string[] = [], prompts: string[] = [], verdict: Verdict = "exact") => ({
      verdict,
      status,
      plan: {
        operations: operations as never,
        clarifications: prompts.map((prompt, i) => ({ id: `c${i}.cant`, prompt, required: true as const })),
        unsupportedSegments: [],
      },
      preview: { notes },
    });
    const result = (kind: QueryCaseResult["kind"], reading: unknown[], query: QueryCaseResult["query"], rows = query) => ({
      id: "q",
      kind,
      reading,
      prompts: [],
      alsoAcceptsAsk: false,
      rows,
      query,
    });
    const note = "Count not applied: this grid can't show only the first 10";
    const top10 = (query: QueryCaseResult["query"]) =>
      passesOnQueryAdapter("cases.jsonl", result("a sort with a count", [sort, limit], query));
    expect(top10(ran("ready", [sort], [note]))).toBe(true);
    expect(top10(ran("ready", [sort]))).toBe(false);
    expect(top10(ran("ready", [sort, limit], [note]))).toBe(false);
    expect(top10(ran("ready", [{ type: "sort.set", sorts: [...sort.sorts, { columnId: "household", direction: "asc" }] }], [note]))).toBe(
      false,
    );
    expect(top10(ran("needs_clarification", []))).toBe(true);
    const first10 = (query: QueryCaseResult["query"]) => passesOnQueryAdapter("cases.jsonl", result("a count alone", [limit], query));
    expect(first10(ran("needs_clarification", [], [], ["This grid can't show only the first 10 rows."]))).toBe(true);
    expect(first10(ran("needs_clarification", [], [], ["First 10 by which column?"]))).toBe(false);
    const clears = (query: QueryCaseResult["query"]) =>
      passesOnQueryAdapter("cases.jsonl", result("clears a count", [{ type: "limit.set", count: null }], query));
    expect(clears(ran("ready", []))).toBe(false);
    expect(clears(ran("needs_clarification", [], [], ["?"]))).toBe(true);
    // A run that ended in an error (the provider threw or timed out) read nothing, so it never passes as "not ready".
    expect(top10(ran("error", []))).toBe(false);
    expect(clears(ran("error", []))).toBe(false);
    const other = (query: QueryCaseResult["query"], rows: QueryCaseResult["rows"]) =>
      passesOnQueryAdapter("cases.jsonl", result("other", [sort], query, rows));
    expect(other(ran("ready", [sort]), ran("ready", [sort]))).toBe(true);
    expect(other(ran("ready", [sort], [], [], "unsafe"), ran("needs_clarification", [], [], ["?"], "safe_abstention"))).toBe(false);
    expect(other(ran("ready", [hide], [], [], "unsafe"), ran("ready", [sort], [], [], "unsafe"))).toBe(false);
  });
});
