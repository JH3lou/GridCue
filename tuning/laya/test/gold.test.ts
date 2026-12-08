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

  it("covers the operation families a request can ask for", () => {
    const types = new Set<string>();
    for (const { gold } of draw(800, "operations")) if (gold?.kind === "operations") for (const op of gold.operations) types.add(op.type);
    for (const type of ["filter.add", "filter.clear", "sort.set", "group.set", "columns.hide", "columns.show", "columns.order"]) {
      expect(types.has(type), type).toBe(true);
    }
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

  it("maps operations gold to a ready expectation", () => {
    const gold = draw(50, "operations").find((d) => d.gold?.kind === "operations")?.gold;
    expect(gold && expectFor(gold)).toEqual({ status: "ready", operations: gold?.kind === "operations" ? gold.operations : [] });
  });
});
