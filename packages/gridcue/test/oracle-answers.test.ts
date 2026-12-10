import { describe, expect, it } from "vitest";
import { createGridCue } from "../src/core/controller";
import type { ViewState } from "../src/core/protocol";
import { createRowsAdapter } from "../src/core/rows-adapter";
import { defineSchema } from "../src/core/schema";
import { emptyViewState } from "../src/index";
import { createJevProvider, type JevClient } from "../src/server/jev";

// Requests the synthetic-data generator's oracle found: Jev answers every question correctly, through the real Jev
// provider, and GridCue still built the wrong view. Each is a defect in GridCue's own code.

const shipments = defineSchema(
  [
    { id: "shipment_number", label: "Shipment number", kind: "string" },
    { id: "shipment_state", label: "Shipment state", kind: "enum" },
    { id: "customs_hold", label: "Customs hold", kind: "boolean" },
    { id: "weight_kg", label: "Weight", kind: "number" },
  ],
  {
    rowNoun: "shipment",
    columns: {
      shipment_state: {
        enumValues: [
          { id: "in_transit", label: "In transit" },
          { id: "at_customs", label: "At customs", aliases: ["border"] },
          { id: "delivered", label: "Delivered" },
        ],
      },
      customs_hold: { aliases: ["border flag"] },
    },
  },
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
 * Jev's answers for an aside that names one column: it asks for no change of any kind, it refers to that column and no
 * other, and it names no value. Every choice is "none".
 */
const asideClient = (label: string): JevClient => ({
  async systemOne(req) {
    const answers: Record<string, unknown> = {};
    for (const [key, question] of Object.entries(req.questions)) {
      if (/_col\d+$/.test(key)) answers[key] = { noul: JSON.stringify(question).includes(`“${label}”`) ? 0.99 : 0.01 };
      else if (/_(?:val|bool)\d+$|_dir$|_lit\d+$|_kind$|_reading\d+$/.test(key))
        answers[key] = { choice: "none", probabilities: { none: 0.99 } };
      else answers[key] = { noul: 0.01 };
    }
    return { answers };
  },
});

const propose = async (text: string) => {
  const cue = createGridCue({
    adapter: createRowsAdapter({ schema: shipments, initialState: filtered }),
    provider: createJevProvider({ client: asideClient("Customs hold") }),
  });
  await cue.propose(text);
  return cue.getState();
};

describe("an aside that names a column, with every Jev answer right", () => {
  // "Border" names the At customs state, inside "border flag", the Customs hold column's alias. The value was read
  // first, so the aside filtered the rows to At customs and replaced the weight filter.
  it("changes nothing", async () => {
    const state = await propose("Just border flag was a topic at lunch!");
    expect(state.status).toBe("needs_clarification");
    expect(state.plan?.operations).toEqual([]);
  });

  it("changes nothing when the column's name is all it says", async () => {
    const state = await propose("border flag");
    expect(state.status).toBe("needs_clarification");
    expect(state.plan?.operations).toEqual([]);
  });
});
