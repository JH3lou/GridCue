import type { ColumnKind, EnumValue } from "gridcue";

export type FamilyName = "crm" | "logistics" | "hr" | "retail" | "energy";

/** A category over a column's enum values, as `defineSchema` takes it. */
export interface PoolValueGroup {
  label: string;
  aliases?: string[];
  values: string[];
}

/** One synthetic column a schema can draw. Everything about it is invented. */
export interface PoolColumn {
  /** The snake_case ID. Naming styles derive other IDs from it. */
  id: string;
  /** The full label. */
  label: string;
  kind: ColumnKind;
  /** Other names for it. The first is the jargon label the jargon style uses in place of the label. */
  aliases: string[];
  description: string;
  enumValues?: EnumValue[];
  valueGroups?: PoolValueGroup[];
  /** The other record this column names, one of the family's `entities`. */
  entity?: string;
  /** True: the schema declares it restricted, so GridCue never acts on it. */
  restricted?: boolean;
}

/** A hand-written pool of columns from one domain. */
export interface Family {
  name: FamilyName;
  /** True: only the sealed-split code paths may draw from it. */
  heldOut: boolean;
  /** What one row is. */
  rowNoun: string;
  /** The other records its columns name. */
  entities: string[];
  pool: PoolColumn[];
}

const snake = (text: string): string =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");

/** An enum value: its ID is the label in snake_case. */
export const val = (label: string, ...aliases: string[]): EnumValue => ({
  id: snake(label),
  label,
  ...(aliases.length > 0 ? { aliases } : {}),
});

/** A value group over values named by label. */
export const group = (label: string, values: string[], ...aliases: string[]): PoolValueGroup => ({
  label,
  ...(aliases.length > 0 ? { aliases } : {}),
  values: values.map(snake),
});

/** A column in one line. */
export const col = (
  id: string,
  label: string,
  kind: ColumnKind,
  aliases: string[],
  description: string,
  extra: Pick<PoolColumn, "enumValues" | "valueGroups" | "entity" | "restricted"> = {},
): PoolColumn => ({ id, label, kind, aliases, description, ...extra });
