import type { ColumnDescriptor, EnumValue } from "gridcue";
import type { DrawnSchema } from "../schemas";
import type { R } from "./random";

/** Words as GridCue compares names: lower case, letters and digits only, one space between. */
export const nameKey = (text: string): string => (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).join(" ");

export const pluralize = (noun: string): string => {
  if (/[^aeiou]y$/i.test(noun)) return `${noun.slice(0, -1)}ies`;
  if (/(?:s|x|z|ch|sh)$/i.test(noun)) return `${noun}es`;
  return `${noun}s`;
};

/**
 * The names of a drawn schema that GridCue matches without doubt. GridCue drops a name that two columns share (or two
 * values), and reads a column name that is also a value name as the value, so grammar B writes only names that point at
 * one thing. A name with a digit in it ("Smart v2") reads as a number too, so it is the last choice.
 */
export interface Namer {
  columnName(column: ColumnDescriptor, r: R): string | undefined;
  valueName(column: ColumnDescriptor, value: EnumValue, r: R): string | undefined;
  groupName(column: ColumnDescriptor, group: NonNullable<ColumnDescriptor["valueGroups"]>[number], r: R): string | undefined;
}

const owners = (entries: Array<{ owner: string; names: string[] }>): Map<string, Set<string>> => {
  const map = new Map<string, Set<string>>();
  for (const { owner, names } of entries)
    for (const name of names) {
      const key = nameKey(name);
      if (key) map.set(key, (map.get(key) ?? new Set()).add(owner));
    }
  return map;
};

const choose = (names: string[], r: R): string | undefined => {
  const plain = names.filter((n) => !/\d/.test(n));
  const from = plain.length > 0 ? plain : names;
  return from.length === 0 ? undefined : r.pick(from);
};

const cache = new WeakMap<DrawnSchema, Namer>();

export const namerFor = (drawn: DrawnSchema): Namer => {
  const known = cache.get(drawn);
  if (known) return known;
  const { columns, rowNoun } = drawn.schema;
  const columnOwners = owners(columns.map((c) => ({ owner: c.id, names: [c.label, ...(c.aliases ?? [])] })));
  const valueOwners = owners(
    columns.flatMap((c) => [
      ...(c.enumValues ?? []).map((v) => ({ owner: `${c.id}\u0000${v.id}`, names: [v.label, ...(v.aliases ?? [])] })),
      ...(c.valueGroups ?? []).map((g) => ({ owner: `${c.id}\u0000group\u0000${g.label}`, names: [g.label, ...(g.aliases ?? [])] })),
    ]),
  );
  const nouns = new Set([rowNoun, rowNoun ? pluralize(rowNoun) : undefined].filter((n): n is string => !!n).map(nameKey));
  const clean = (names: string[], owns: Map<string, Set<string>>, other: Map<string, Set<string>>) =>
    names.filter((n) => {
      const key = nameKey(n);
      return key !== "" && owns.get(key)?.size === 1 && !other.has(key) && !nouns.has(key) && n.length <= 40;
    });
  const namer: Namer = {
    columnName: (c, r) => choose(clean([c.label, ...(c.aliases ?? [])], columnOwners, valueOwners), r),
    valueName: (_c, v, r) => choose(clean([v.label, ...(v.aliases ?? [])], valueOwners, columnOwners), r),
    groupName: (_c, g, r) => choose(clean([g.label, ...(g.aliases ?? [])], valueOwners, columnOwners), r),
  };
  cache.set(drawn, namer);
  return namer;
};
