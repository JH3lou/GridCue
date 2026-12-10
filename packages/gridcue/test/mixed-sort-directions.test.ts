import { describe, expect, it } from "vitest";
import type { GridAdapter } from "../src/core/adapter";
import { createGridCue } from "../src/core/controller";
import { normalize } from "../src/core/normalize";
import { createQueryAdapter } from "../src/core/query-adapter";
import { createRowsAdapter } from "../src/core/rows-adapter";
import { defineSchema } from "../src/core/schema";
import { createJevProvider, type JevClient } from "../src/server/jev";

// One part that sorts by two columns in two directions ("sort by weight descending and pickup date ascending") keeps
// each column's own direction, or asks. It never sorts every level the same way (oracle check, suspected bug 2): with
// every Jev question answered right, GridCue once sorted both columns descending.
const schema = defineSchema(
  [
    { id: "shipment_number", label: "Shipment number", kind: "string" },
    { id: "weight_kg", label: "Weight", kind: "number" },
    { id: "pickup_date", label: "Pickup date", kind: "date" },
  ],
  { rowNoun: "shipment" },
);

/** What each part asks for, by its index: the right answer to every question Jev is sent about it. */
type Gold = { families: string[]; columns: string[] };
const ROLES = ["sort", "group", "columns.show", "columns.hide"];
const FAMILY_WORDS: Record<string, string> = { sort: "sort the rows", group: "group the rows by a column" };

/** A `JevClient` that answers every question right from `gold`, as the oracle check does. */
const oracle = (gold: Record<number, Gold>): JevClient => ({
  async systemOne(req) {
    const ids = (req.state as { columns: Array<{ id: string }> }).columns.map((c) => c.id);
    const yes = (v: boolean) => ({ noul: v ? 0.99 : 0.01 });
    const choose = (id: string) => ({ choice: id, probabilities: { [id]: 0.99 } });
    const answer = (key: string, question: unknown): unknown => {
      const [, part = "", type = "", a, b] = /^c(\d+)_([a-z]+)(\d+)?(?:_(\d+))?$/.exec(key) ?? [];
      const g = gold[Number(part)] ?? { families: [], columns: [] };
      const text = JSON.stringify(question);
      const col = ids[Number(a)] ?? "";
      if (type === "f") return yes(g.families.some((f) => text.includes(`ask to ${FAMILY_WORDS[f]}?`)));
      if (type === "col") return yes(g.columns.includes(col));
      if (type === "role") return yes(g.columns.includes(col) && g.families.includes(ROLES[Number(b)] ?? ""));
      if (type === "outer") return yes(g.columns.indexOf(col) >= 0 && g.columns.indexOf(col) < g.columns.indexOf(ids[Number(b)] ?? ""));
      if (type === "kind") return choose(g.families[0] ?? "none");
      if (type === "dir" || type === "val" || type === "bool" || type === "lit") return choose("none");
      return yes(false);
    };
    return { answers: Object.fromEntries(Object.entries(req.questions).map(([k, q]) => [k, answer(k, q)])) };
  },
});

const sortsFor = async (adapter: GridAdapter, utterance: string, gold: Record<number, Gold>) => {
  const cue = createGridCue({ adapter, provider: createJevProvider({ client: oracle(gold) }) });
  const plan = await cue.propose(utterance);
  if (cue.getState().status !== "ready") return { status: cue.getState().status, plan };
  await cue.apply();
  return { status: "applied", sorts: adapter.getState().state.sorts };
};

const adapters = (): Array<[string, () => GridAdapter]> => [
  ["Rows Adapter", () => createRowsAdapter({ schema })],
  ["Query Adapter", () => createQueryAdapter({ schema })],
];

describe("one part that sorts two columns in two directions", () => {
  it("reads each level as its own part, with its own direction", () => {
    const parts = normalize("sort by weight descending and pickup date ascending").clauses;
    expect(parts.map(({ text, direction, continues }) => ({ text, direction, continues }))).toEqual([
      { text: "sort by weight descending", direction: "desc", continues: undefined },
      { text: "sort by pickup date ascending", direction: "asc", continues: "sort" },
    ]);
    expect(normalize("sort by weight descending, pickup date ascending").clauses.map((c) => c.direction)).toEqual(["desc", "asc"]);
    expect(normalize("order by descending weight, and ascending pickup date").clauses.map((c) => c.direction)).toEqual(["desc", "asc"]);
  });

  it("leaves a part with one direction as it was", () => {
    // "And" with no direction after it, or a direction only at the end: one part, as before.
    expect(normalize("sort by weight descending and pickup date").clauses).toHaveLength(1);
    expect(normalize("sort by weight and pickup date ascending").clauses).toHaveLength(1);
    // Not a sort: "and" joins values or conditions, never levels.
    expect(normalize("show heaviest first and lightest last").clauses).toHaveLength(1);
  });

  for (const [name, make] of adapters()) {
    it(`sorts weight descending, then pickup date ascending (${name})`, async () => {
      const got = await sortsFor(make(), "sort by weight descending and pickup date ascending", {
        0: { families: ["sort"], columns: ["weight_kg"] },
        1: { families: ["sort"], columns: ["pickup_date"] },
      });
      expect(got.sorts).toEqual([
        { columnId: "weight_kg", direction: "desc" },
        { columnId: "pickup_date", direction: "asc" },
      ]);
    });
  }

  it("asks, rather than sort both one way, when it can't tell which direction goes with which column", async () => {
    const got = await sortsFor(createRowsAdapter({ schema }), "sort by weight descending with pickup date ascending", {
      0: { families: ["sort"], columns: ["weight_kg", "pickup_date"] },
    });
    expect(got.status).toBe("needs_clarification");
    expect(got.plan?.operations).toEqual([]);
    expect(got.plan?.clarifications.map((q) => q.id)).toEqual(["c0.sort.direction"]);
  });
});
