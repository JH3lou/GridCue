import { describe, expect, it } from "vitest";
import { createGridCue } from "../src/core/controller";
import { createRowsAdapter } from "../src/core/rows-adapter";
import { defineSchema } from "../src/core/schema";
import { createJevProvider, type JevClient } from "../src/server/jev";

// A yes/no column asked for both ways in one part keeps no row. Jev is asked one yes/no value per column per part, so
// whichever answer it gives, the other side would be dropped without a word. GridCue must ask instead. Found by a
// synthetic-data generator's oracle check, which answers every question correctly.
const schema = defineSchema(
  [
    { id: "shipment_number", label: "Shipment number", kind: "string" },
    { id: "transport_mode", label: "Transport mode", kind: "enum" },
    { id: "customs_hold", label: "Customs hold", kind: "boolean" },
    { id: "weight_kg", label: "Weight", kind: "number" },
  ],
  {
    rowNoun: "shipment",
    columns: {
      transport_mode: {
        enumValues: [
          { id: "road", label: "Road" },
          { id: "rail", label: "Rail" },
          { id: "air", label: "Air" },
        ],
      },
      customs_hold: { aliases: ["border flag"] },
    },
  },
);

const SURE = 0.99;

/**
 * A Jev client for a part that filters Customs hold: it says the part filters and names Customs hold, and answers the
 * one yes/no question about Customs hold with `hold`. Everything else is "no" or "none".
 */
const holdClient = (hold: "true" | "false" | "none"): JevClient => ({
  async systemOne({ questions }) {
    const answers: Record<string, unknown> = {};
    for (const [key, q] of Object.entries(questions)) {
      const text = JSON.stringify(q);
      if (/_f\d+$/.test(key)) answers[key] = { noul: text.includes("narrow the rows to those matching a condition") ? SURE : 1 - SURE };
      else if (/_col\d+$/.test(key)) answers[key] = { noul: text.includes("“Customs hold”") ? SURE : 1 - SURE };
      else if (/_bool\d+$/.test(key) && text.includes("“Customs hold”")) answers[key] = { choice: hold, probabilities: { [hold]: SURE } };
      else if (/_kind$/.test(key)) answers[key] = { choice: "filter", probabilities: { filter: SURE } };
      else if (/_(?:val\d+|bool\d+|dir|lit\d+|reading\d+)$/.test(key)) answers[key] = { choice: "none", probabilities: { none: SURE } };
      else answers[key] = { noul: 1 - SURE };
    }
    return { answers };
  },
});

const propose = async (utterance: string, hold: "true" | "false" | "none") => {
  const adapter = createRowsAdapter({ schema });
  const cue = createGridCue({ adapter, provider: createJevProvider({ client: holdClient(hold) }) });
  await cue.propose(utterance);
  return cue.getState();
};

const BOTH = "That part asks for both “Customs hold: Yes” and “Customs hold: No”. Say which one to show.";

describe("a yes/no column asked for both ways in one part", () => {
  for (const hold of ["true", "false", "none"] as const) {
    it.each([
      "show shipments with customs hold and no customs hold",
      "shipments with no customs hold and customs hold",
      "customs hold and not customs hold",
      "shipments with customs hold and without border flag",
      "non-customs hold and customs hold shipments",
    ])(`“%s” asks, whatever Jev answers (${hold})`, async (utterance) => {
      const state = await propose(utterance, hold);
      expect(state.status).toBe("needs_clarification");
      expect(state.plan?.operations ?? []).toEqual([]);
      expect(state.plan?.clarifications[0]?.prompt).toBe(BOTH);
    });
  }

  it("still reads one side alone", async () => {
    for (const [utterance, hold, value] of [
      ["shipments with customs hold", "true", true],
      ["shipments with no customs hold", "false", false],
      ["shipments without customs hold", "false", false],
    ] as const) {
      const state = await propose(utterance, hold);
      expect(state.status, utterance).toBe("ready");
      expect(state.plan?.operations, utterance).toMatchObject([
        { type: "filter.add", predicate: { columnId: "customs_hold", operator: "eq", value } },
      ]);
    }
  });

  it("still reads the same side named twice", async () => {
    const state = await propose("customs hold shipments with customs hold", "true");
    expect(state.plan?.clarifications.map((c) => c.prompt) ?? []).not.toContain(BOTH);
  });
});
