import { ledgerSchema } from "@gridcue-internal/ledger-fixtures";
import { wealthSchema } from "@gridcue-internal/wealth-fixtures";
import type { ViewSchema } from "gridcue";
import { describe, expect, it } from "vitest";
import { FAMILIES, HELD_OUT_FAMILY, PRACTICE_FAMILIES } from "../src/families";
import type { Family } from "../src/families/types";

const lower = (text: string) => text.trim().toLowerCase();

/** Every name a schema or family uses: labels, aliases, enum values, value groups, row noun and entities. */
const namesOfSchema = (schema: ViewSchema): string[] => [
  ...(schema.rowNoun ? [schema.rowNoun] : []),
  ...schema.columns.flatMap((c) => [
    c.label,
    ...(c.aliases ?? []),
    ...(c.entity ? [c.entity] : []),
    ...(c.enumValues ?? []).flatMap((v) => [v.label, ...(v.aliases ?? [])]),
    ...(c.valueGroups ?? []).flatMap((g) => [g.label, ...(g.aliases ?? [])]),
  ]),
];

/** Entity words are left out of the within-family check: a column may be labelled with its own entity, as the fixtures do. */
const namesOfFamily = (family: Family, withEntities = false): string[] => [
  family.rowNoun,
  ...(withEntities ? family.entities : []),
  ...family.pool.flatMap((c) => [
    c.label,
    ...c.aliases,
    ...(c.enumValues ?? []).flatMap((v) => [v.label, ...(v.aliases ?? [])]),
    ...(c.valueGroups ?? []).flatMap((g) => [g.label, ...(g.aliases ?? [])]),
  ]),
];

describe("schema families", () => {
  it("has five families and only energy held out", () => {
    expect(Object.keys(FAMILIES).sort()).toEqual(["crm", "energy", "hr", "logistics", "retail"]);
    expect(PRACTICE_FAMILIES.map((f) => f.name)).toEqual(["crm", "logistics", "hr", "retail"]);
    expect(HELD_OUT_FAMILY.name).toBe("energy");
    expect(
      Object.values(FAMILIES)
        .filter((f) => f.heldOut)
        .map((f) => f.name),
    ).toEqual(["energy"]);
  });

  for (const family of Object.values(FAMILIES)) {
    describe(family.name, () => {
      it("has 30 to 60 columns with unique IDs, a row noun and at least three restricted columns", () => {
        expect(family.pool.length).toBeGreaterThanOrEqual(30);
        expect(family.pool.length).toBeLessThanOrEqual(60);
        expect(new Set(family.pool.map((c) => c.id)).size).toBe(family.pool.length);
        expect(family.rowNoun.length).toBeGreaterThan(0);
        expect(family.pool.filter((c) => c.restricted).length).toBeGreaterThanOrEqual(3);
      });

      it("covers every kind the pilot draws", () => {
        const kinds = new Set(family.pool.map((c) => c.kind));
        for (const kind of ["string", "number", "date", "boolean", "enum"] as const) expect(kinds.has(kind)).toBe(true);
      });

      it("gives every column an alias, a description and, for enums, values, and every group names real values", () => {
        for (const c of family.pool) {
          expect(c.aliases.length, c.id).toBeGreaterThan(0);
          expect(c.description.length, c.id).toBeGreaterThan(0);
          if (c.kind === "enum") expect(c.enumValues?.length ?? 0, c.id).toBeGreaterThanOrEqual(3);
          else expect(c.enumValues, c.id).toBeUndefined();
          const known = new Set((c.enumValues ?? []).map((v) => v.id));
          for (const g of c.valueGroups ?? []) for (const v of g.values) expect(known.has(v), `${c.id}: ${v}`).toBe(true);
          if (c.entity) expect(family.entities, c.id).toContain(c.entity);
        }
        expect(family.pool.some((c) => c.valueGroups?.length)).toBe(true);
      });

      it("uses each name once within the family", () => {
        const seen = new Map<string, number>();
        for (const name of namesOfFamily(family)) seen.set(lower(name), (seen.get(lower(name)) ?? 0) + 1);
        expect([...seen].filter(([, n]) => n > 1).map(([name]) => name)).toEqual([]);
      });

      it("names no column with words that are a value's name: GridCue would read the value inside the column's name", () => {
        const words = (text: string) => (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).join(" ");
        const values = family.pool.flatMap((c) => [
          ...(c.enumValues ?? []).flatMap((v) => [v.label, ...(v.aliases ?? [])]),
          ...(c.valueGroups ?? []).flatMap((g) => [g.label, ...(g.aliases ?? [])]),
        ]);
        const clashes = family.pool.flatMap((c) =>
          [c.label, ...c.aliases].flatMap((name) =>
            values
              .filter((value) => ` ${words(name)} `.includes(` ${words(value)} `))
              .map((value) => `${c.id}: “${name}” holds “${value}”`),
          ),
        );
        expect(clashes).toEqual([]);
      });

      it("names no value with another column's value name, or its plural, inside it", () => {
        const words = (text: string) => (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).join(" ");
        const names = family.pool.flatMap((c) =>
          [
            ...(c.enumValues ?? []).flatMap((v) => [v.label, ...(v.aliases ?? [])]),
            ...(c.valueGroups ?? []).flatMap((g) => [g.label, ...(g.aliases ?? [])]),
          ].map((n) => ({ name: words(n), columnId: c.id })),
        );
        const clashes = names.flatMap((a) =>
          names
            .filter((b) => a.columnId !== b.columnId && a.name !== b.name)
            .filter((b) => ` ${b.name} `.includes(` ${a.name} `) || b.name === `${a.name}s` || b.name === `${a.name}es`)
            .map((b) => `“${a.name}” (${a.columnId}) in “${b.name}” (${b.columnId})`),
        );
        expect(clashes).toEqual([]);
      });

      it("shares no label, alias, enum value, group, row noun or entity with the wealth or ledger fixtures", () => {
        const fixtures = new Set([...namesOfSchema(wealthSchema), ...namesOfSchema(ledgerSchema)].map(lower));
        expect(namesOfFamily(family, true).filter((name) => fixtures.has(lower(name)))).toEqual([]);
      });
    });
  }

  it("shares no row noun, label or alias between practice families and energy", () => {
    const practice = new Set(PRACTICE_FAMILIES.flatMap((f) => [f.rowNoun, ...f.pool.flatMap((c) => [c.label, ...c.aliases])]).map(lower));
    const held = [HELD_OUT_FAMILY.rowNoun, ...HELD_OUT_FAMILY.pool.flatMap((c) => [c.label, ...c.aliases])];
    expect(held.filter((name) => practice.has(lower(name)))).toEqual([]);
  });
});
