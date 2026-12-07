import { describe, expect, it } from "vitest";
import { MVP_OPERATIONS } from "../src/core/adapter";
import { createGridCue } from "../src/core/controller";
import { droppedLimit } from "../src/core/preview";
import type { ClauseResolution, IntentProvider } from "../src/core/resolution";
import { createRowsAdapter } from "../src/core/rows-adapter";
import { defineSchema } from "../src/core/schema";

// A count ("top 10", "largest 5") ranks the rows, so its part is a sort whatever the provider made of it. In a live run
// on a real Host, Jev gave "show the top 10 accounts" and "top 3 by aum" no change it was sure of: the part asked
// "I'm not sure what to change for …" with no choices, or "Did you want to sort the rows?", where the Mock Provider sorts
// (ADR 0018). Labelled before the fix (2026-12-07).
const schema = defineSchema(
  [
    { id: "name", label: "Account name" },
    { id: "household", label: "Household" },
    { id: "value", label: "Market value", kind: "currency" as const },
  ],
  { rowNoun: "account", defaultMeasure: "value", columns: { value: { aliases: ["aum"] }, household: { entity: "household" } } },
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
const hi = (id: string) => ({ id, confidence: 0.95 });
const mid = (id: string) => ({ id, confidence: 0.7 });
const low = (id: string) => ({ id, confidence: 0.2 });

const withoutLimit = () => {
  const rows = createRowsAdapter({ schema });
  return { ...rows, getCapabilities: () => ({ ...rows.getCapabilities(), operations: [...MVP_OPERATIONS] }) };
};
const propose = async (text: string, parts: Part[], adapter = createRowsAdapter({ schema })) => {
  const cue = createGridCue({ adapter, provider: scripted(parts) });
  await cue.propose(text);
  return cue.getState();
};

describe("a count the provider gives no change", () => {
  it("sorts by the named column and counts", async () => {
    const s = await propose("top 3 by aum", [{ families: [low("sort"), low("filter")], columns: [hi("value")] }]);
    expect(s.status).toBe("ready");
    expect(s.plan?.operations).toEqual([
      { type: "sort.set", sorts: [{ columnId: "value", direction: "desc" }] },
      { type: "limit.set", count: 3 },
    ]);
  });

  it("sorts by the Host's main value column when no column is named", async () => {
    const s = await propose("show the top 10 accounts", [{ families: [low("columns.show")] }]);
    expect(s.status).toBe("ready");
    expect(s.plan?.operations).toEqual([
      { type: "sort.set", sorts: [{ columnId: "value", direction: "desc" }] },
      { type: "limit.set", count: 10 },
    ]);
  });

  it("doesn't ask whether to sort when the provider is unsure of the sort", async () => {
    const s = await propose("top 3 by aum", [{ families: [mid("sort")], columns: [hi("value")] }]);
    expect(s.status).toBe("ready");
    expect(s.plan?.clarifications).toEqual([]);
  });

  it("keeps the grouping before it and sorts, and says the count was not applied, where the grid can't count", async () => {
    const s = await propose(
      "group by household, then top 3 by aum",
      [
        { families: [hi("group")], columns: [hi("household")] },
        { families: [low("sort")], columns: [hi("value")] },
      ],
      withoutLimit(),
    );
    expect(s.status).toBe("ready");
    expect(s.plan?.operations).toEqual([
      { type: "group.set", columnIds: ["household"] },
      { type: "sort.set", sorts: [{ columnId: "value", direction: "desc" }] },
    ]);
    expect(s.plan && droppedLimit(s.plan)).toBe(3);
  });

  it("still refuses an action that is no view change", async () => {
    const s = await propose("email the top 10 accounts", [{ families: [hi("unsupported.workflow_action")] }]);
    expect(s.status).toBe("unsupported");
  });

  it("leaves a part with no count as it was: a direction alone is still asked about", async () => {
    const s = await propose("largest first", [{ families: [low("sort")] }]);
    expect(s.plan?.clarifications[0]?.prompt).toMatch(/^I'm not sure what to change for “largest first”\./);
  });
});
