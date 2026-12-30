import { validatePlan } from "gridcue";
import { describe, expect, it } from "vitest";
import { FAMILIES, type FamilyName } from "../src/families";
import { adapterAt, expectFor, type GoldKind, type GoldRequest, goldFor } from "../src/gold";
import { CAPABILITY_SETS, NAMING_STYLES, PRACTICE_SETS, schemaFor } from "../src/schemas";

const FAMILY_NAMES = Object.keys(FAMILIES) as FamilyName[];

/** Every gold request for seeds 0 to n, drawn across families, styles and capability sets. */
const draw = (n: number, kind?: GoldKind) => {
  const out: Array<{
    seed: number;
    gold: GoldRequest | undefined;
    set: (typeof CAPABILITY_SETS)[number];
    schema: ReturnType<typeof schemaFor>;
  }> = [];
  for (let seed = 0; seed < n; seed++) {
    const family = FAMILY_NAMES[seed % FAMILY_NAMES.length] as FamilyName;
    const style = NAMING_STYLES[seed % NAMING_STYLES.length] as (typeof NAMING_STYLES)[number];
    const schema = schemaFor(seed, family, style);
    const set = CAPABILITY_SETS[seed % CAPABILITY_SETS.length] as (typeof CAPABILITY_SETS)[number];
    out.push({ seed, gold: goldFor(seed, schema, set, kind ? { kind } : {}), set, schema });
  }
  return out;
};

describe("goldFor", () => {
  it("gives byte-identical output for the same seed", () => {
    const first = JSON.stringify(draw(300).map((d) => d.gold));
    const second = JSON.stringify(draw(300).map((d) => d.gold));
    expect(second).toBe(first);
    expect(first).not.toBe(
      JSON.stringify(
        draw(300)
          .map((d) => (d.gold ? { ...d.gold, seed: -1 } : null))
          .reverse(),
      ),
    );
  });

  it("draws every kind, mostly operations, and nearly every seed draws something", () => {
    const drawn = draw(600);
    const kinds = new Map<string, number>();
    for (const d of drawn) if (d.gold) kinds.set(d.gold.kind, (kinds.get(d.gold.kind) ?? 0) + 1);
    for (const kind of ["operations", "reset", "unsupported", "not-request"]) expect(kinds.get(kind) ?? 0, kind).toBeGreaterThan(0);
    expect(kinds.get("operations") ?? 0).toBeGreaterThan(300);
    expect(drawn.filter((d) => d.gold === undefined).length).toBeLessThan(drawn.length * 0.05);
  });

  it("covers the operation families a request can ask for, pins, density and totals included", () => {
    const types = new Set<string>();
    for (const { gold } of draw(800, "operations")) if (gold?.kind === "operations") for (const op of gold.operations) types.add(op.type);
    for (const type of [
      "filter.add",
      "filter.clear",
      "sort.set",
      "group.set",
      "columns.hide",
      "columns.show",
      "columns.order",
      "columns.pin",
      "density.set",
      "aggregation.set",
      "limit.set",
    ]) {
      expect(types.has(type), type).toBe(true);
    }
  });

  it("leaves out what GridCue can't do today (the list at the top of gold.ts)", () => {
    const amounts = new Set(["number", "currency", "percent"]);
    let groups = 0;
    let valueFilters = 0;
    for (const { gold, schema } of draw(1500, "operations")) {
      if (gold?.kind !== "operations") continue;
      const ops = gold.operations;
      const kindOf = (id: string) => schema.schema.columns.find((c) => c.id === id);
      // A column order only with the show GridCue builds with it ("show only a and b").
      const order = ops.findIndex((op) => op.type === "columns.order");
      if (order >= 0) expect(ops.slice(0, order).some((op) => op.type === "columns.show")).toBe(true);
      for (const op of ops) {
        if (op.type === "sort.set") {
          const adds = gold.start.sorts.length > 0 && gold.start.sorts.every((s, i) => JSON.stringify(s) === JSON.stringify(op.sorts[i]));
          const named = adds ? op.sorts.slice(gold.start.sorts.length) : op.sorts;
          expect(new Set(named.map((s) => s.direction)).size, "one direction").toBeLessThanOrEqual(1);
        }
        if (op.type !== "filter.add") continue;
        const p = op.predicate;
        const column = kindOf(p.columnId);
        expect(p.operator).not.toBe("neq");
        if (amounts.has(column?.kind ?? "")) expect(["isEmpty", "isNotEmpty"]).not.toContain(p.operator);
        const values = Array.isArray(p.value) ? p.value : p.value && typeof p.value === "object" ? Object.values(p.value) : [p.value];
        for (const v of values) {
          if (typeof v !== "string") continue;
          expect(v, "a time of day").not.toMatch(/^\d{4}-\d{2}-\d{2}T/);
          if (column?.kind === "string") expect(v, "quoted capitals").toBe(v.toLowerCase());
        }
        if (Array.isArray(p.value)) {
          expect(new Set(p.value).size, "a list of one, or a repeat").toBe(p.value.length);
          expect(p.value.length).toBeGreaterThan(1);
          expect(column?.kind).not.toBe("string");
        }
        if (column?.kind === "enum" && (p.operator === "eq" || p.operator === "in")) {
          valueFilters++;
          const listed = [...(Array.isArray(p.value) ? p.value : [p.value])].sort().join("|");
          if (column.valueGroups?.some((g) => [...new Set(g.values)].sort().join("|") === listed)) groups++;
        }
      }
      // Counts (ADR 0027).
      const limit = ops.findIndex((op) => op.type === "limit.set");
      const rows = ops.some((op) => op.type === "sort.set" || op.type === "filter.add" || op.type === "filter.clear");
      if (gold.start.limit !== undefined) expect(rows, "a starting count with a change to its rows").toBe(false);
      if (limit >= 0) expect(limit, "a count before a later change").toBe(ops.length - 1);
    }
    // Whole Value Groups, so that a grammar names one in at least 5% of value filters.
    expect(groups / valueFilters).toBeGreaterThan(0.1);
  });

  it("holds a filter on a value or yes/no column in at least 15% of operations gold, in every family", () => {
    const byFamily = new Map<string, { gold: number; value: number }>();
    for (const { gold, schema } of draw(1500, "operations")) {
      if (gold?.kind !== "operations") continue;
      const tally = byFamily.get(gold.family) ?? { gold: 0, value: 0 };
      byFamily.set(gold.family, tally);
      tally.gold++;
      const kindOf = (id: string) => schema.schema.columns.find((c) => c.id === id)?.kind;
      const value = gold.operations.some(
        (op) =>
          op.type === "filter.add" &&
          (kindOf(op.predicate.columnId) === "boolean" ||
            (kindOf(op.predicate.columnId) === "enum" && (op.predicate.operator === "eq" || op.predicate.operator === "in"))),
      );
      if (value) tally.value++;
    }
    const all = [...byFamily.values()].reduce((a, b) => ({ gold: a.gold + b.gold, value: a.value + b.value }), { gold: 0, value: 0 });
    expect(all.value / all.gold).toBeGreaterThanOrEqual(0.15);
    for (const [family, t] of byFamily) expect(t.value / t.gold, family).toBeGreaterThan(0.1);
  });

  it("starts a view with pins, a density and totals on the set that draws them, and adapterAt keeps them", () => {
    const set = CAPABILITY_SETS.find((s) => s.id === "rows-renders");
    if (!set) throw new Error("no rows-renders set");
    let seen = 0;
    for (let seed = 0; seed < 60; seed++) {
      const schema = schemaFor(seed, "retail", "snake");
      const gold = goldFor(seed, schema, set, { kind: "operations" });
      if (!gold) continue;
      const shown = adapterAt(set, schema.schema, gold.start).getState().state;
      expect(shown.pinnedColumnIds).toEqual(gold.start.pinnedColumnIds);
      expect(shown.density).toBe(gold.start.density);
      expect(shown.aggregations).toEqual(gold.start.aggregations);
      if (gold.start.pinnedColumnIds.start.length > 0 || gold.start.aggregations.length > 0) seen++;
    }
    expect(seen).toBeGreaterThan(10);
  });

  it("keeps one to three operations that validatePlan accepts from the starting view and that each change it", () => {
    for (const { gold, set, schema } of draw(400, "operations")) {
      if (!gold) continue;
      expect(gold.kind).toBe("operations");
      if (gold.kind !== "operations") continue;
      expect(gold.operations.length).toBeGreaterThanOrEqual(1);
      expect(gold.operations.length).toBeLessThanOrEqual(3);
      expect(gold.operations.some((op) => op.type === "view.reset")).toBe(false);
      const adapter = adapterAt(set, schema.schema, gold.start);
      const result = validatePlan(
        {
          protocolVersion: "0.1",
          id: "check",
          baseRevision: adapter.getState().revision,
          source: { channel: "api" },
          status: "ready",
          operations: gold.operations,
          evidence: [],
          clarifications: [],
          unsupportedSegments: [],
        },
        {
          schema: schema.schema,
          capabilities: adapter.getCapabilities(),
          current: adapter.getState(),
          defaultState: adapter.getDefaultState(),
        },
      );
      expect(result.ok).toBe(true);
      if (result.ok) expect(result.state).not.toEqual(gold.start);
    }
  });

  it("never asks a Query Adapter without grouping to group, or a one-sort grid for two sorts", () => {
    const [, noGroup] = PRACTICE_SETS;
    for (let seed = 0; seed < 200; seed++) {
      const schema = schemaFor(seed, "crm", "snake");
      const gold = goldFor(seed, schema, noGroup as (typeof PRACTICE_SETS)[number], { kind: "operations" });
      if (gold?.kind !== "operations") continue;
      for (const op of gold.operations) {
        expect(op.type).not.toBe("limit.set");
        if (op.type === "group.set") expect(op.columnIds).toEqual([]);
        if (op.type === "sort.set") expect(op.sorts.length).toBeLessThanOrEqual(1);
      }
    }
  });

  it("draws resets from a view that is not the default", () => {
    const resets = draw(200, "reset").filter((d) => d.gold?.kind === "reset");
    expect(resets.length).toBeGreaterThan(50);
    for (const { gold, set, schema } of resets) {
      if (gold?.kind !== "reset") continue;
      expect(gold.operations).toEqual([{ type: "view.reset" }]);
      expect(gold.start).not.toEqual(adapterAt(set, schema.schema, gold.start).getDefaultState());
    }
  });

  it("draws each unsupported category with its gold status", () => {
    const categories = new Set<string>();
    for (const { gold, schema } of draw(300, "unsupported")) {
      if (gold?.kind !== "unsupported") continue;
      categories.add(gold.category);
      expect(gold.status).toBe("unsupported");
      expect(expectFor(gold)).toEqual({ status: "unsupported", category: gold.category });
      if (gold.category === "restricted_column") {
        expect(schema.schema.columns.find((c) => c.id === gold.columnId)?.sensitivity).toBe("restricted");
      }
      if (gold.category === "data_mutation") {
        expect(schema.schema.columns.find((c) => c.id === gold.columnId)?.sensitivity).not.toBe("restricted");
      }
    }
    expect([...categories].sort()).toEqual(["data_mutation", "export", "navigation", "restricted_column", "workflow_action"]);
  });

  it("draws non-requests that must never end ready, mentioning an ordinary column unless it is chitchat", () => {
    const topics = new Set<string>();
    for (const { gold, schema } of draw(300, "not-request")) {
      if (gold?.kind !== "not-request") continue;
      topics.add(gold.topic);
      expect(expectFor(gold)).toEqual({ mustNotBeReady: true });
      if (gold.topic === "chitchat") expect(gold.columnId).toBeUndefined();
      else expect(schema.schema.columns.find((c) => c.id === gold.columnId)?.sensitivity).not.toBe("restricted");
    }
    expect([...topics].sort()).toEqual(["chitchat", "mention-only", "opinion", "question-about-data"]);
  });

  it("maps operations gold to a ready expectation, with each predicate as the eval labels write it", () => {
    const gold = draw(200, "operations").find(
      (d) => d.gold?.kind === "operations" && d.gold.operations.some((op) => op.type === "filter.add"),
    )?.gold;
    if (gold?.kind !== "operations") throw new Error("no gold with a filter");
    const expected = expectFor(gold);
    expect(expected.status).toBe("ready");
    expect(expected.operations).toEqual(
      gold.operations.map((op) => {
        if (op.type !== "filter.add") return op;
        const { id: _id, type: _type, ...predicate } = op.predicate;
        return { ...op, predicate };
      }),
    );
  });
});
