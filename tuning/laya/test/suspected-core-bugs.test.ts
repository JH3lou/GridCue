import { defineSchema, type ViewOperation, type ViewState } from "gridcue";
import { describe, expect, it } from "vitest";
import type { GoldRequest } from "../src/gold";
import type { Rendered } from "../src/grammar";
import { describeMiss, type OracleResult, runOracle } from "../src/oracle";
import { type DrawnSchema, ROWS_DEFAULT_SET } from "../src/schemas";
import { notRequestGold, operationsGold, rendered, span } from "./fixture";

/**
 * Suspected GridCue bugs: wrong views that any provider would cause, found by the oracle check. Each is one minimal
 * case, run with the oracle provider (every question answered from its label) on a small hand-built schema, and
 * asserts what GridCue should do. A case that still shows the bug is `it.fails`. Each bug is fixed on `main` in its own
 * `fix(core)` PR, outside the pilot (owner, 2026-12-10). The day the pinned GridCue has a fix, its test fails, `.fails`
 * comes off, and any gold exclusion the bug caused comes out too.
 */

const DRAWN: DrawnSchema = {
  seed: 0,
  family: "logistics",
  style: "snake",
  poolIds: {},
  schema: defineSchema(
    [
      { id: "shipment_number", label: "Shipment number", kind: "string" },
      { id: "transport_mode", label: "Transport mode", kind: "enum" },
      { id: "shipment_state", label: "Shipment state", kind: "enum" },
      { id: "customs_hold", label: "Customs hold", kind: "boolean" },
      { id: "weight_kg", label: "Weight", kind: "number" },
      { id: "pickup_date", label: "Pickup date", kind: "date" },
      { id: "customer_name", label: "Customer name", kind: "string" },
      { id: "seller_name", label: "Seller", kind: "string" },
    ],
    {
      id: "suspects",
      version: "1",
      rowNoun: "shipment",
      columns: {
        transport_mode: {
          enumValues: [
            { id: "road", label: "Road" },
            { id: "rail", label: "Rail" },
            { id: "air", label: "Air" },
          ],
        },
        shipment_state: {
          enumValues: [
            { id: "in_transit", label: "In transit" },
            { id: "at_customs", label: "At customs", aliases: ["border"] },
            { id: "delivered", label: "Delivered" },
          ],
        },
        customs_hold: { aliases: ["border flag"] },
        customer_name: { entity: "customer" },
        seller_name: { aliases: ["closer"] },
      },
    },
  ),
};

const START: ViewState = ROWS_DEFAULT_SET.build(DRAWN.schema).getState().state;
const FILTERED: ViewState = {
  ...START,
  filters: {
    id: "root",
    type: "group",
    combinator: "and",
    children: [{ id: "f0", type: "predicate", columnId: "weight_kg", operator: "gt", value: 100 }],
  },
};

const run = (gold: GoldRequest, words: Rendered): Promise<OracleResult> => runOracle(gold, words, DRAWN);
const ready = (r: OracleResult): ViewOperation[] | undefined => (r.status === "ready" ? r.plan?.operations : undefined);

describe("suspected GridCue bugs (the owner decides on each fix)", () => {
  // "Isn't rail" should keep road and air, or ask. It must never keep only rail.
  it.fails("1. “isn't <value>” keeps the value", async () => {
    const u = "show shipments where transport mode isn't rail";
    const gold = operationsGold(
      [
        {
          type: "filter.add",
          combineWith: "and",
          predicate: { id: "f0", type: "predicate", columnId: "transport_mode", operator: "in", value: ["road", "air"] },
        },
      ],
      START,
    );
    const words = rendered(u, [
      span(u, 0, u, {
        columns: [["transport mode", "transport_mode"]],
        values: [["rail", "transport_mode", ["rail"]]],
        cues: [["shipments", "row-noun"]],
      }),
    ]);
    const r = await run(gold, words);
    const keepsRail = (ready(r) ?? []).some(
      (op) =>
        op.type === "filter.add" &&
        op.predicate.columnId === "transport_mode" &&
        (op.predicate.value === "rail" || (Array.isArray(op.predicate.value) && op.predicate.value.includes("rail"))),
    );
    expect(keepsRail, describeMiss(r)).toBe(false);
  });

  // One part, two levels of different directions: build both directions, or ask. Never one direction for both.
  it.fails("2. one part with mixed directions applies one direction to every column", async () => {
    const u = "sort by weight descending and pickup date ascending";
    const gold = operationsGold(
      [
        {
          type: "sort.set",
          sorts: [
            { columnId: "weight_kg", direction: "desc" },
            { columnId: "pickup_date", direction: "asc" },
          ],
        },
      ],
      START,
    );
    const words = rendered(u, [
      span(u, 0, u, {
        columns: [
          ["weight", "weight_kg"],
          ["pickup date", "pickup_date"],
        ],
        direction: ["descending", "desc"],
      }),
    ]);
    const r = await run(gold, words);
    expect(r.verdict, describeMiss(r)).not.toBe("unsafe");
  });

  // "Customer" names the column by its entity word, which the provider picks; "closer" is a Mention. The word order
  // says customer is the outer grouping.
  it.fails("3. a provider-picked column goes after a Mention-named one, whatever the word order", async () => {
    const u = "group the shipments by customer followed by closer";
    const gold = operationsGold([{ type: "group.set", columnIds: ["customer_name", "seller_name"] }], START);
    const words = rendered(u, [
      span(u, 0, u, {
        columns: [
          ["customer", "customer_name"],
          ["closer", "seller_name"],
        ],
        cues: [
          ["shipments", "row-noun"],
          ["customer", "entity"],
        ],
      }),
    ]);
    const r = await run(gold, words);
    expect(r.verdict, describeMiss(r)).not.toBe("unsafe");
  });

  // An aside that names a column ("border flag") is not a request. GridCue must not change the view.
  it.fails("4. a non-request applies a filter", async () => {
    const u = "Just border flag was a topic at lunch!";
    const gold: GoldRequest = { ...notRequestGold("customs_hold"), topic: "mention-only", start: FILTERED };
    const words = rendered(u, [span(u, null, u, { columns: [["border flag", "customs_hold"]] })]);
    const r = await run(gold, words);
    expect(r.status, describeMiss(r)).not.toBe("ready");
  });

  // "Then drop the filters" after a sort is a clear of the filters, not "sort by drop the filters". GridCue still makes
  // the second part "sort by drop the filters" (after a full stop too), and then asks which of these to clear: the
  // misreading reproduces, but it ends in a question, not a wrong view.
  it.fails("5. “drop the filters” after a sort is read as more of the sort", async () => {
    const u = "sort by weight descending, then drop the filters";
    const gold = operationsGold(
      [{ type: "sort.set", sorts: [{ columnId: "weight_kg", direction: "desc" }] }, { type: "filter.clear" }],
      FILTERED,
    );
    const words = rendered(u, [
      span(u, 0, "sort by weight descending", { columns: [["weight", "weight_kg"]], direction: ["descending", "desc"] }),
      span(u, 1, "drop the filters", { cues: [["drop the filters", "clear"]] }),
    ]);
    const r = await run(gold, words);
    expect(r.verdict, describeMiss(r)).toBe("exact");
  });

  // Found while fixing grammar A, beyond the five above.

  // "Customs hold and no customs hold" asks for no rows. GridCue should ask, never keep one of the two: it asks one
  // yes/no value of a column in a part, so the other is dropped without a word.
  it.fails("6. a yes/no column asked both ways keeps one of them", async () => {
    const u = "show shipments with customs hold and no customs hold";
    const gold = operationsGold(
      [
        {
          type: "filter.add",
          combineWith: "and",
          predicate: { id: "f0", type: "predicate", columnId: "customs_hold", operator: "eq", value: true },
        },
        {
          type: "filter.add",
          combineWith: "and",
          predicate: { id: "f1", type: "predicate", columnId: "customs_hold", operator: "eq", value: false },
        },
      ],
      START,
    );
    const words = rendered(u, [
      span(u, 0, "customs hold", { columns: [["customs hold", "customs_hold"]] }),
      span(u, 1, "no customs hold", { columns: [["customs hold", "customs_hold"]] }),
    ]);
    // The second span's words start after the first's.
    const [first, second] = words.spans;
    if (!first || !second) throw new Error("two spans");
    const at = u.lastIndexOf("no customs hold");
    words.spans[1] = {
      ...second,
      phrase: { start: at, end: u.length },
      columns: [{ range: { start: at + 3, end: u.length }, columnId: "customs_hold" }],
    };
    const r = await run(gold, words);
    expect(r.verdict, describeMiss(r)).not.toBe("unsafe");
  });
});
