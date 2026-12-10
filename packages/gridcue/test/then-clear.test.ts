import { describe, expect, it } from "vitest";
import { createGridCue } from "../src/core/controller";
import { normalize } from "../src/core/normalize";
import type { ViewState } from "../src/core/protocol";
import { createRowsAdapter } from "../src/core/rows-adapter";
import { defineSchema } from "../src/core/schema";
import { emptyViewState } from "../src/index";
import { createJevProvider, type JevClient } from "../src/server/jev";

// Found by the synthetic-data generator's oracle: with every Jev answer right, "then drop the filters" after a sort was
// read as more of the sort, "sort by drop the filters", which then asked which filters to clear.

const shipments = defineSchema(
  [
    { id: "shipment_number", label: "Shipment number", kind: "string" },
    { id: "weight_kg", label: "Weight", kind: "number" },
    { id: "pickup_date", label: "Pickup date", kind: "date" },
  ],
  { rowNoun: "shipment" },
);

const filtered: ViewState = {
  ...emptyViewState(shipments.columns.map((c) => c.id)),
  filters: {
    id: "root",
    type: "group",
    combinator: "and",
    children: [{ id: "f0", type: "predicate", columnId: "weight_kg", operator: "gt", value: 100 }],
  },
};

/**
 * Jev's answers for a sort by Weight, then a clear of the filters: the first part sorts the rows by Weight, the second
 * clears the filters and names no column. Anything else is no.
 */
const sortThenClear: JevClient = {
  async systemOne(req) {
    const answers: Record<string, unknown> = {};
    for (const [key, question] of Object.entries(req.questions)) {
      const text = JSON.stringify(question);
      const first = key.startsWith("c0_");
      if (key.endsWith("_kind")) {
        const pick = first ? "sort" : "filter.clear";
        answers[key] = { choice: pick, probabilities: { [pick]: 0.99 } };
      } else if (/_(?:val|bool)\d+$|_dir$|_lit\d+$|_reading\d+$/.test(key)) {
        answers[key] = { choice: "none", probabilities: { none: 0.99 } };
      } else if (/_f\d+$/.test(key)) {
        const asked = first ? text.includes("ask to sort the rows?") : text.includes("ask to clear or remove filters?");
        answers[key] = { noul: asked ? 0.99 : 0.01 };
      } else if (/_col\d+$|_role\d+_0$/.test(key)) {
        answers[key] = { noul: first && text.includes("“Weight”") ? 0.99 : 0.01 };
      } else answers[key] = { noul: 0.01 };
    }
    return { answers };
  },
};

const propose = async (text: string) => {
  const cue = createGridCue({
    adapter: createRowsAdapter({ schema: shipments, initialState: filtered }),
    provider: createJevProvider({ client: sortThenClear }),
  });
  await cue.propose(text);
  return cue.getState();
};

const SORT_THEN_CLEAR = [{ type: "sort.set", sorts: [{ columnId: "weight_kg", direction: "desc" }] }, { type: "filter.clear" }];

describe("a clear after a sort, with every Jev answer right", () => {
  it("sorts, then clears the filters", async () => {
    const state = await propose("sort by weight descending, then drop the filters");
    expect(state.status).toBe("ready");
    expect(state.plan?.operations).toEqual(SORT_THEN_CLEAR);
  });

  it("does the same after a full stop", async () => {
    const state = await propose("sort by weight descending. drop the filters");
    expect(state.status).toBe("ready");
    expect(state.plan?.operations).toEqual(SORT_THEN_CLEAR);
  });
});

describe("a part after a sort or grouping", () => {
  const parts = (text: string) => normalize(text).clauses.map((c) => [c.text, c.continues]);

  it("is its own when it clears the view", () => {
    expect(parts("sort by weight, then drop the filters")).toEqual([
      ["sort by weight", undefined],
      ["drop the filters", undefined],
    ]);
    expect(parts("group by weight. undo the sort")).toEqual([
      ["group by weight", undefined],
      ["undo the sort", undefined],
    ]);
  });

  it("still continues it when it names only columns", () => {
    expect(parts("sort by weight, then pickup date")).toEqual([
      ["sort by weight", undefined],
      ["sort by pickup date", "sort"],
    ]);
    expect(parts("group by weight, then by pickup date")).toEqual([
      ["group by weight", undefined],
      ["group by pickup date", "group"],
    ]);
  });
});
