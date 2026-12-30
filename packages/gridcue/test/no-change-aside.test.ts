import { describe, expect, it } from "vitest";
import { createGridCue } from "../src/core/controller";
import type { ViewState } from "../src/core/protocol";
import { ClauseResolution, type IntentProvider } from "../src/core/resolution";
import { createRowsAdapter } from "../src/core/rows-adapter";
import { defineSchema } from "../src/core/schema";
import { emptyViewState } from "../src/index";
import { createJevProvider, type JevClient } from "../src/server/jev";

// An aside that names only a value and asks for nothing: Jev says "no change to the view", and the part changes nothing
// (ADR 0041). Before, `jev.ts` dropped that answer, and the part took the only-reading filter path from the value.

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
 * Jev's answers, with every family, column and value answered no, so only the change-type answer decides. `kind` gives
 * that answer for each part's text. A part that sorts by weight is answered yes for the sort and for Weight.
 */
const client = (kind: (text: string) => { choice: string; p: number }): JevClient => ({
  async systemOne(req) {
    const state = req.state as { clauses: Array<{ text: string }> };
    const answers: Record<string, unknown> = {};
    for (const [key, question] of Object.entries(req.questions)) {
      const text = state.clauses[Number(key.match(/^c(\d+)_/)?.[1])]?.text ?? "";
      const asks = JSON.stringify(question);
      const sorts = text.includes("sort by weight");
      if (key.endsWith("_kind")) {
        const { choice, p } = kind(text);
        answers[key] = { choice, probabilities: { [choice]: p } };
      } else if (key.endsWith("_dir")) {
        answers[key] = sorts ? { choice: "asc", probabilities: { asc: 0.9 } } : { choice: "none", probabilities: { none: 0.99 } };
      } else if (/_(?:val|bool)\d+$|_lit\d+$|_reading\d+$/.test(key)) {
        answers[key] = { choice: "none", probabilities: { none: 0.99 } };
      } else if (sorts && (asks.includes("ask to sort the rows?") || asks.includes("“Weight”"))) {
        answers[key] = { noul: 0.95 };
      } else answers[key] = { noul: 0.01 };
    }
    return { answers };
  },
});

const propose = async (text: string, jev: JevClient) => {
  const cue = createGridCue({
    adapter: createRowsAdapter({ schema: shipments, initialState: filtered }),
    provider: createJevProvider({ client: jev }),
  });
  await cue.propose(text);
  return cue.getState();
};

const atCustoms = expect.objectContaining({
  type: "filter.add",
  predicate: expect.objectContaining({ columnId: "shipment_state", operator: "eq", value: "at_customs" }),
});

describe("an aside that names only a value", () => {
  it("changes nothing when Jev says it asks for no change", async () => {
    const state = await propose(
      "Just border was a topic at lunch!",
      client(() => ({ choice: "none", p: 0.95 })),
    );
    expect(state.status).toBe("needs_clarification");
    expect(state.plan?.operations).toEqual([]);
    expect(state.plan?.clarifications[0]?.prompt).toMatch(/^I'm not sure what to change for/);
  });

  it("changes nothing for any provider that says so", async () => {
    const provider: IntentProvider = {
      resolve: async (request) => ({
        clauses: request.clauses.map((c) => ({
          clauseIndex: c.index,
          families: [],
          columns: [],
          values: [],
          unmatchedTerms: [],
          kind: { id: "none", confidence: 0.9 },
        })),
      }),
    };
    const cue = createGridCue({ adapter: createRowsAdapter({ schema: shipments, initialState: filtered }), provider });
    await cue.propose("Just border was a topic at lunch!");
    expect(cue.getState().status).toBe("needs_clarification");
    expect(cue.getState().plan?.operations).toEqual([]);
  });

  it("still filters a request that names the value", async () => {
    for (const text of ["show border shipments", "only at customs"]) {
      const state = await propose(
        text,
        client(() => ({ choice: "filter", p: 0.9 })),
      );
      expect(state.status, text).toBe("ready");
      expect(state.plan?.operations, text).toContainEqual(atCustoms);
    }
  });

  it("still filters when the no-change answer is not confident", async () => {
    const state = await propose(
      "show border shipments",
      client(() => ({ choice: "none", p: 0.4 })),
    );
    expect(state.status).toBe("ready");
    expect(state.plan?.operations).toContainEqual(atCustoms);
  });

  it("asks about the aside and keeps the other part's change when they are two parts", async () => {
    const state = await propose(
      "border was a topic at lunch, and sort by weight",
      client((text) => (text.includes("lunch") ? { choice: "none", p: 0.95 } : { choice: "sort", p: 0.95 })),
    );
    expect(state.status).toBe("needs_clarification");
    expect(state.plan?.operations).not.toContainEqual(atCustoms);
    // The sort part read as a sort; only the aside asks, as any part that asks for no change does.
    expect(state.plan?.evidence).toContainEqual(expect.objectContaining({ key: "c1.family", selectedId: "sort" }));
    expect(state.plan?.evidence).toContainEqual(expect.objectContaining({ key: "c0.kind", selectedId: "none" }));
    expect(state.plan?.clarifications.map((q) => q.prompt)).toEqual([expect.stringMatching(/^I'm not sure what to change for “border/)]);
  });
});

describe("the change-type answer", () => {
  const clause = { clauseIndex: 0, families: [], columns: [], values: [], unmatchedTerms: [] };
  it("takes a family or none", () => {
    expect(ClauseResolution.safeParse({ ...clause, kind: { id: "none", confidence: 0.9 } }).success).toBe(true);
    expect(ClauseResolution.safeParse({ ...clause, kind: { id: "sort", confidence: 0.9 } }).success).toBe(true);
  });
  it("rejects anything else, so an unknown kind fails closed", () => {
    expect(ClauseResolution.safeParse({ ...clause, kind: { id: "nothing", confidence: 0.9 } }).success).toBe(false);
  });
});
