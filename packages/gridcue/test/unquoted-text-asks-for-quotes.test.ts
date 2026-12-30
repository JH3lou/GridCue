import { describe, expect, it } from "vitest";
import { createGridCue } from "../src/core/controller";
import type { ClauseResolution, IntentProvider } from "../src/core/resolution";
import { createRowsAdapter } from "../src/core/rows-adapter";
import { defineSchema } from "../src/core/schema";
import { createMockProvider } from "../src/mock";

// GridCue reads text to match only in quotes. Live on a real Host, "account name contains trust" asked "Include a value,
// such as an amount or a category", though the User had typed the text: the question never said to quote it
// (2026-12-10).
const schema = defineSchema(
  [
    { id: "name", label: "Account name" },
    { id: "advisor", label: "Advisor" },
    { id: "value", label: "Market value", kind: "currency" as const },
  ],
  { rowNoun: "account", defaultMeasure: "value" },
);

type Part = Partial<Omit<ClauseResolution, "clauseIndex">>;
/** A provider that answers each part as scripted, as Jev did in the live run. */
const scripted = (parts: Part[]): IntentProvider => ({
  async resolve(request) {
    return {
      clauses: request.clauses.map((c, i) => ({
        clauseIndex: c.index,
        families: [],
        columns: [],
        values: [],
        unmatchedTerms: [],
        ...parts[i],
      })),
    };
  },
});
const jev: Part = { families: [{ id: "filter", confidence: 0.92 }], columns: [{ id: "name", confidence: 0.9 }] };

const propose = async (text: string, provider: IntentProvider) => {
  const cue = createGridCue({ adapter: createRowsAdapter({ schema }), provider });
  await cue.propose(text);
  return cue.getState();
};
// The Mock Provider names no change for these, so its question opens as any unsure part's does.
const providers: [string, () => IntentProvider, string][] = [
  ["the Mock Provider", () => createMockProvider(), "I'm not sure what to change for"],
  ["a provider sure of the filter and the column", () => scripted([jev]), "What should"],
];
const requests: [string, string, string][] = [
  ["account name contains trust", "account name contains trust", 'account name contains "trust"'],
  ["account name containing smith family", "account name containing smith family", 'account name containing "smith family"'],
  ["advisor like lane.", "advisor like lane", 'advisor like "lane"'],
];

describe("text to match, typed without quotes", () => {
  describe.each(providers)("with %s", (_, provider, opening) => {
    it.each(requests)("“%s” says to put the text in quotes", async (request, part, quoted) => {
      const s = await propose(request, provider());
      expect(s.status).toBe("needs_clarification");
      const rest = opening === "What should" ? " filter on?" : ".";
      expect(s.plan?.clarifications.map((q) => q.prompt)).toEqual([
        `${opening} “${part}”${rest} To match text, put it in quotes: ${quoted}.`,
      ]);
    });

    it.each(requests)("“%s” filters on the text once the User quotes it, as the question says", async (_, __, quoted) => {
      const s = await propose(quoted, provider());
      expect(s.status).toBe("ready");
      expect(s.plan?.operations).toMatchObject([
        { type: "filter.add", predicate: { operator: "contains", value: /"(.+)"/.exec(quoted)?.[1] } },
      ]);
    });
  });

  it("asks for a value as before where no containing word comes before the words", async () => {
    const s = await propose("show the big accounts", createMockProvider());
    expect(s.plan?.clarifications.map((q) => q.prompt)).toEqual([
      "What should “show the big accounts” filter on? Include a value, such as an amount or a category.",
    ]);
  });
});
