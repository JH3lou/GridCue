import { describe, expect, it } from "vitest";
import { FAMILIES } from "../src/families";
import { CAPABILITY_SETS, HELD_OUT_ONLY_SET, NAMING_STYLES, PRACTICE_SETS, schemaFor } from "../src/schemas";

const FAMILY_NAMES = Object.keys(FAMILIES) as Array<keyof typeof FAMILIES>;

describe("schemaFor", () => {
  it("draws a valid schema for 1,000 seeds, across every family and naming style", () => {
    const sizes = new Set<number>();
    for (let seed = 0; seed < 1000; seed++) {
      const family = FAMILY_NAMES[seed % FAMILY_NAMES.length] as keyof typeof FAMILIES;
      const style = NAMING_STYLES[Math.floor(seed / FAMILY_NAMES.length) % NAMING_STYLES.length] as (typeof NAMING_STYLES)[number];
      const drawn = schemaFor(seed, family, style);
      const { columns } = drawn.schema;
      const cap = Math.min(60, FAMILIES[family].pool.length);
      expect(columns.length).toBeGreaterThanOrEqual(3);
      expect(columns.length).toBeLessThanOrEqual(cap);
      expect(new Set(columns.map((c) => c.id)).size).toBe(columns.length);
      expect(new Set(columns.map((c) => c.label.toLowerCase())).size).toBe(columns.length);
      // Enough ordinary columns to ask about, and a restricted column never carries a capability.
      expect(columns.filter((c) => c.sensitivity !== "restricted").length).toBeGreaterThanOrEqual(3);
      for (const c of columns.filter((c) => c.sensitivity === "restricted")) expect(c.capabilities).toEqual([]);
      expect(drawn.schema.rowNoun).toBe(FAMILIES[family].rowNoun);
      sizes.add(columns.length);
    }
    // The draw spans small and large schemas.
    expect(Math.min(...sizes)).toBe(3);
    expect(Math.max(...sizes)).toBeGreaterThanOrEqual(30);
  });

  it("is deterministic from the seed and differs across seeds", () => {
    const a = JSON.stringify(schemaFor(7, "crm", "snake"));
    expect(JSON.stringify(schemaFor(7, "crm", "snake"))).toBe(a);
    expect(JSON.stringify(schemaFor(8, "crm", "snake"))).not.toBe(a);
  });

  it("names IDs and labels by style", () => {
    const ids = (style: (typeof NAMING_STYLES)[number]) => schemaFor(11, "logistics", style).schema.columns.map((c) => c.id);
    expect(ids("snake").every((id) => /^[a-z][a-z0-9_]*$/.test(id))).toBe(true);
    expect(ids("camel").every((id) => /^[a-z][a-zA-Z0-9]*$/.test(id))).toBe(true);
    expect(ids("camel").some((id) => /[A-Z]/.test(id))).toBe(true);
    const abbreviated = schemaFor(11, "logistics", "abbreviated").schema.columns;
    const full = schemaFor(11, "logistics", "snake").schema.columns;
    expect(abbreviated.map((c) => c.label)).not.toEqual(full.map((c) => c.label));
    expect(abbreviated.reduce((n, c) => n + c.label.length, 0)).toBeLessThan(full.reduce((n, c) => n + c.label.length, 0));
    // Jargon keeps the full label as an alias.
    const jargon = schemaFor(11, "logistics", "jargon").schema.columns;
    const original = schemaFor(11, "logistics", "snake").schema.columns;
    for (const [i, c] of jargon.entries()) {
      expect(c.label).not.toBe(original[i]?.label);
      expect(c.aliases).toContain(original[i]?.label);
    }
  });

  it("carries enum values, value groups, entities and restricted columns into the schema", () => {
    const { schema } = schemaFor(3, "crm", "snake");
    const all = Array.from({ length: 40 }, (_, seed) => schemaFor(seed, "crm", "snake").schema.columns).flat();
    expect(all.some((c) => c.kind === "enum" && (c.enumValues?.length ?? 0) > 0)).toBe(true);
    expect(all.some((c) => (c.valueGroups?.length ?? 0) > 0)).toBe(true);
    expect(all.some((c) => c.entity !== undefined)).toBe(true);
    expect(all.some((c) => c.sensitivity === "restricted")).toBe(true);
    expect(schema.id).toContain("crm");
  });
});

describe("capability sets", () => {
  const schema = schemaFor(1, "hr", "snake").schema;

  it("practice: the Rows Adapter's default, a Query Adapter without grouping and with one sort, and the Rows Adapter drawing pins, density and totals", () => {
    expect(PRACTICE_SETS.map((s) => s.id)).toEqual(["rows-default", "query-no-group", "rows-renders"]);
    const [rows, query, renders] = PRACTICE_SETS.map((s) => s.build(schema).getCapabilities());
    expect(rows?.operations).toContain("group.set");
    for (const op of ["columns.pin", "density.set", "aggregation.set"]) {
      expect(rows?.operations).not.toContain(op);
      expect(renders?.operations).toContain(op);
    }
    expect(query?.operations).not.toContain("group.set");
    expect(query?.operations).toContain("sort.set");
    expect(query?.maxSorts).toBe(1);
  });

  it("puts every practice set, and the held-out-only one, in the sets the held-out split uses", () => {
    expect(CAPABILITY_SETS.map((s) => s.id)).toEqual([...PRACTICE_SETS.map((s) => s.id), HELD_OUT_ONLY_SET.id]);
  });

  it("held out only: a Query Adapter with grouping and two sorts", () => {
    const caps = HELD_OUT_ONLY_SET.build(schema).getCapabilities();
    expect(HELD_OUT_ONLY_SET.id).toBe("query-group-2-sorts");
    expect(caps.operations).toContain("group.set");
    expect(caps.maxSorts).toBe(2);
    expect(PRACTICE_SETS.map((s) => s.id)).not.toContain(HELD_OUT_ONLY_SET.id);
    expect(CAPABILITY_SETS.map((s) => s.id)).toContain(HELD_OUT_ONLY_SET.id);
  });

  it("builds a fresh adapter each time", () => {
    const set = PRACTICE_SETS[0];
    expect(set?.build(schema)).not.toBe(set?.build(schema));
  });
});
