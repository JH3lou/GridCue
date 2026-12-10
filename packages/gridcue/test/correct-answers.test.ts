import { describe, expect, it } from "vitest";
import { createGridCue } from "../src/core/controller";
import type { ViewOperation } from "../src/core/protocol";
import { createRowsAdapter } from "../src/core/rows-adapter";
import { defineSchema } from "../src/core/schema";
import { createJevProvider, type JevClient } from "../src/server/jev";

// Wrong views that no provider answer causes: every Jev question here is answered correctly, as an oracle would, and
// GridCue must still build the right view or ask. Found by a synthetic-data generator's oracle check.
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
    },
  },
);

/** What each part asks for, as the right answers to Jev's questions. Anything not named is answered "no" or "none". */
interface Truth {
  /** Family texts the part asks for, as Jev's questions word them. */
  families: string[];
  /** Column labels the part refers to. */
  columns: string[];
  kind?: string;
}

const SURE = 0.99;
const FAMILY = { filter: "narrow the rows to those matching a condition" };

/** A Jev client that answers every question correctly from `truth`, one entry per part. */
const correctClient = (truth: readonly Truth[]): JevClient => ({
  async systemOne({ questions }) {
    const answers: Record<string, unknown> = {};
    for (const [key, q] of Object.entries(questions)) {
      const text = JSON.stringify(q);
      const part = truth[Number(/^c(\d+)_/.exec(key)?.[1])] ?? { families: [], columns: [] };
      if (/_f\d+$/.test(key)) answers[key] = { noul: part.families.some((f) => text.includes(f)) ? SURE : 1 - SURE };
      else if (/_col\d+$/.test(key)) answers[key] = { noul: part.columns.some((c) => text.includes(`“${c}”`)) ? SURE : 1 - SURE };
      else if (/_kind$/.test(key) && part.kind) answers[key] = { choice: part.kind, probabilities: { [part.kind]: SURE } };
      else if (/_(?:val\d+|bool\d+|dir|lit\d+|kind|reading\d+)$/.test(key))
        answers[key] = { choice: "none", probabilities: { none: SURE } };
      else answers[key] = { noul: 1 - SURE };
    }
    return { answers };
  },
});

const propose = async (utterance: string, truth: readonly Truth[]) => {
  const adapter = createRowsAdapter({ schema });
  const cue = createGridCue({ adapter, provider: createJevProvider({ client: correctClient(truth) }) });
  await cue.propose(utterance);
  return cue.getState();
};

const filterValues = (ops: readonly ViewOperation[] | undefined, columnId: string): unknown[] =>
  (ops ?? []).flatMap((op) =>
    op.type === "filter.add" && op.predicate.type === "predicate" && op.predicate.columnId === columnId
      ? [{ operator: op.predicate.operator, value: op.predicate.value }]
      : [],
  );

describe("with every Jev question answered correctly", () => {
  it.each([
    "show shipments where transport mode isn't rail",
    "shipments whose transport mode isn't rail",
    "show shipments that aren't rail",
  ])("“%s” never keeps rail", async (utterance) => {
    const state = await propose(utterance, [{ families: [FAMILY.filter], columns: ["Transport mode"], kind: "filter" }]);
    const kept = filterValues(state.plan?.operations, "transport_mode");
    if (state.status === "ready") expect(kept).toEqual([{ operator: "in", value: ["road", "air"] }]);
    else expect(state.status).toBe("needs_clarification");
    expect(JSON.stringify(kept)).not.toContain("rail");
  });

  it("“isn't rail or air” keeps road alone", async () => {
    const state = await propose("shipments where transport mode isn't rail or air", [
      { families: [FAMILY.filter], columns: ["Transport mode"], kind: "filter" },
    ]);
    expect(filterValues(state.plan?.operations, "transport_mode")).toEqual([{ operator: "eq", value: "road" }]);
  });

  it.each([
    "transport mode != rail",
    "transport mode ≠ rail",
    "transport mode doesn't equal rail",
    "transport mode not equal to rail",
    "transport mode excludes rail",
    "shipments not by rail",
    "shipments that don't go by rail",
    "shipments where rail isn't the transport mode",
  ])("“%s” asks rather than keep rail", async (utterance) => {
    const state = await propose(utterance, [{ families: [FAMILY.filter], columns: ["Transport mode"], kind: "filter" }]);
    expect(state.status).toBe("needs_clarification");
    expect(state.plan?.clarifications[0]?.prompt).toBe(
      "GridCue can't tell whether that keeps those rows or leaves them out. Say which rows to show.",
    );
  });

  it("still keeps a named value with no “not” beside it", async () => {
    const state = await propose("shipments where transport mode is rail", [
      { families: [FAMILY.filter], columns: ["Transport mode"], kind: "filter" },
    ]);
    expect(filterValues(state.plan?.operations, "transport_mode")).toEqual([{ operator: "eq", value: "rail" }]);
  });
});
