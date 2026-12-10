import { describe, expect, it } from "vitest";
import type { GridAdapter } from "../src/core/adapter";
import { createGridCue } from "../src/core/controller";
import { createQueryAdapter } from "../src/core/query-adapter";
import { createRowsAdapter } from "../src/core/rows-adapter";
import { defineSchema } from "../src/core/schema";
import { createJevProvider, type JevClient } from "../src/server/jev";

// Levels keep the order their words are said in, whoever found each column (oracle check, suspected bug 3). In "group
// the shipments by customer followed by closer", "closer" is a Mention (Seller's alias) and "customer" is Customer
// name's entity word, which no Mention reads, so the provider picks it. GridCue once put every Mention-named column
// first, so it grouped by Seller, then Customer name: the reverse of what was said.
const schema = defineSchema(
  [
    { id: "shipment_number", label: "Shipment number", kind: "string" },
    { id: "weight_kg", label: "Weight", kind: "number" },
    { id: "customer_name", label: "Customer name", kind: "string" },
    { id: "seller_name", label: "Seller", kind: "string" },
  ],
  {
    rowNoun: "shipment",
    columns: { customer_name: { entity: "customer" }, seller_name: { aliases: ["closer"] } },
  },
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
      // A row or entity noun said for the column means the column.
      if (type === "reading") return choose("column");
      if (type === "dir" || type === "val" || type === "bool" || type === "lit") return choose("none");
      return yes(false);
    };
    return { answers: Object.fromEntries(Object.entries(req.questions).map(([k, q]) => [k, answer(k, q)])) };
  },
});

const run = async (adapter: GridAdapter, utterance: string, gold: Record<number, Gold>) => {
  const cue = createGridCue({ adapter, provider: createJevProvider({ client: oracle(gold) }) });
  const plan = await cue.propose(utterance);
  const status = cue.getState().status;
  if (status === "ready") await cue.apply();
  return { status, plan, state: adapter.getState().state };
};

const adapters = (): Array<[string, () => GridAdapter]> => [
  ["Rows Adapter", () => createRowsAdapter({ schema })],
  ["Query Adapter", () => createQueryAdapter({ schema })],
];

describe("levels named by a Mention and by the provider", () => {
  for (const [name, make] of adapters()) {
    it(`group by the entity word first when it is said first (${name})`, async () => {
      const got = await run(make(), "group the shipments by customer followed by closer", {
        0: { families: ["group"], columns: ["customer_name", "seller_name"] },
      });
      expect(got.status).toBe("ready");
      expect(got.state.groupBy).toEqual(["customer_name", "seller_name"]);
    });

    it(`group by the Mention first when it is said first (${name})`, async () => {
      const got = await run(make(), "group the shipments by closer followed by customer", {
        0: { families: ["group"], columns: ["seller_name", "customer_name"] },
      });
      expect(got.status).toBe("ready");
      expect(got.state.groupBy).toEqual(["seller_name", "customer_name"]);
    });

    it(`sort levels keep the order said too (${name})`, async () => {
      const got = await run(make(), "sort by customer and weight", {
        0: { families: ["sort"], columns: ["customer_name", "weight_kg"] },
      });
      expect(got.status).toBe("ready");
      expect(got.state.sorts.map((s) => s.columnId)).toEqual(["customer_name", "weight_kg"]);
    });
  }
});
