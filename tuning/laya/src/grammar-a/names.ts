import type { ColumnDescriptor, ViewSchema } from "gridcue";

/** Words as GridCue compares names: lower case, letters and digits, one space between. */
export const nameKey = (text: string): string => (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).join(" ");

/** "shipment" to "shipments", "category" to "categories", "box" to "boxes". */
export const plural = (noun: string): string => {
  if (/[^aeiou]y$/.test(noun)) return `${noun.slice(0, -1)}ies`;
  if (/(?:s|x|z|ch|sh)$/.test(noun)) return `${noun}es`;
  return `${noun}s`;
};

/** What a schema calls each column, value and group, and which of those names point at one thing only. */
export interface NameBook {
  schema: ViewSchema;
  column(id: string): ColumnDescriptor;
  /** The column's label and aliases, names that point only at it first. */
  columnNames(id: string): { names: string[]; clean: number };
  /** A value's label and aliases, names that point only at it first. */
  valueNames(columnId: string, valueId: string): { names: string[]; clean: number };
  /** The names of the Value Group whose values are exactly `valueIds`, if the column has one. */
  groupNames(columnId: string, valueIds: readonly string[]): { names: string[]; clean: number } | undefined;
  /** The row noun in the plural, or undefined when the schema has none. */
  rowNouns: string | undefined;
}

const BOOKS = new WeakMap<ViewSchema, NameBook>();

/** Names that only one owner has come first, so `clean` of them are safe to write. */
const ordered = (names: string[], owners: Map<string, Set<string>>): { names: string[]; clean: number } => {
  const seen = new Set<string>();
  const unique = names.filter((n) => {
    const key = nameKey(n);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const clean = unique.filter((n) => owners.get(nameKey(n))?.size === 1);
  const rest = unique.filter((n) => owners.get(nameKey(n))?.size !== 1);
  return { names: [...clean, ...rest], clean: clean.length };
};

export const nameBookOf = (schema: ViewSchema): NameBook => {
  const known = BOOKS.get(schema);
  if (known) return known;
  const owners = new Map<string, Set<string>>();
  const own = (name: string, owner: string) => {
    const key = nameKey(name);
    owners.set(key, (owners.get(key) ?? new Set()).add(owner));
  };
  for (const c of schema.columns) {
    for (const n of [c.label, ...(c.aliases ?? [])]) own(n, `col:${c.id}`);
    for (const v of c.enumValues ?? []) for (const n of [v.label, ...(v.aliases ?? [])]) own(n, `val:${c.id}:${v.id}`);
    for (const g of c.valueGroups ?? []) for (const n of [g.label, ...(g.aliases ?? [])]) own(n, `grp:${c.id}:${g.label}`);
    if (c.entity) own(c.entity, `entity:${c.entity}`);
  }
  if (schema.rowNoun) own(schema.rowNoun, "row-noun");
  const columns = new Map(schema.columns.map((c) => [c.id, c]));
  const book: NameBook = {
    schema,
    column: (id) => {
      const c = columns.get(id);
      if (!c) throw new Error(`No column ${id}`);
      return c;
    },
    columnNames: (id) => {
      const c = book.column(id);
      return ordered([c.label, ...(c.aliases ?? [])], owners);
    },
    valueNames: (columnId, valueId) => {
      const v = book.column(columnId).enumValues?.find((e) => e.id === valueId);
      return ordered(v ? [v.label, ...(v.aliases ?? [])] : [valueId], owners);
    },
    groupNames: (columnId, valueIds) => {
      const wanted = [...new Set(valueIds)].sort().join("|");
      const g = book.column(columnId).valueGroups?.find((x) => [...new Set(x.values)].sort().join("|") === wanted);
      // Only the label: GridCue reads a Value Group by its label, never by an alias.
      return g ? ordered([g.label], owners) : undefined;
    },
    rowNouns: schema.rowNoun ? plural(schema.rowNoun) : undefined,
  };
  BOOKS.set(schema, book);
  return book;
};
