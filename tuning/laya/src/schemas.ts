import {
  type ColumnInput,
  type ColumnOverride,
  createQueryAdapter,
  createRowsAdapter,
  defineSchema,
  type QueryAdapter,
  type RowsAdapter,
  type ViewSchema,
} from "gridcue";
import { seededRandom } from "../../../packages/gridcue/test/view-generator";
import { FAMILIES, type FamilyName, type PoolColumn } from "./families";

/** How a schema's IDs and labels are written. */
export const NAMING_STYLES = ["snake", "camel", "abbreviated", "jargon"] as const;
export type NamingStyle = (typeof NAMING_STYLES)[number];

/** A schema drawn from a family. */
export interface DrawnSchema {
  seed: number;
  family: FamilyName;
  style: NamingStyle;
  schema: ViewSchema;
  /** Each column's pool ID, by the ID it has in this schema. */
  poolIds: Record<string, string>;
}

const VOWELS = /[aeiou]/g;

/** "renewal" becomes "rnwl", "date" stays "date". */
const abbreviateWord = (word: string): string => {
  if (word.length <= 4) return word;
  const squeezed = word.charAt(0) + word.slice(1).replace(VOWELS, "");
  return squeezed.length >= 3 ? squeezed.slice(0, 5) : word.slice(0, 4);
};

const words = (text: string): string[] => text.toLowerCase().match(/[a-z0-9]+/g) ?? [];

const camel = (id: string): string => id.replace(/_([a-z0-9])/g, (_match, letter: string) => letter.toUpperCase());

const sentence = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** A column as the style names it. `taken` holds the IDs and labels already used, so a clash gets a number. */
const named = (column: PoolColumn, style: NamingStyle, taken: Set<string>): { id: string; label: string; aliases: string[] } => {
  const base = (() => {
    switch (style) {
      case "camel":
        return { id: camel(column.id), label: column.label, aliases: column.aliases };
      case "abbreviated": {
        const short = words(column.label).map(abbreviateWord);
        return { id: short.join("_"), label: sentence(short.join(" ")), aliases: column.aliases };
      }
      case "jargon": {
        const [jargon = column.label, ...rest] = column.aliases;
        return { id: column.id, label: jargon, aliases: [column.label, ...rest] };
      }
      default:
        return { id: column.id, label: column.label, aliases: column.aliases };
    }
  })();
  let id = base.id;
  let label = base.label;
  for (let n = 2; taken.has(id) || taken.has(label.toLowerCase()); n++) {
    id = `${base.id}${style === "camel" ? "" : "_"}${n}`;
    label = `${base.label} ${n}`;
  }
  taken.add(id);
  taken.add(label.toLowerCase());
  return { id, label, aliases: base.aliases };
};

/**
 * A schema from `family`, drawn from `seed`: 3 to 60 columns (at most the pool's size), in one naming style. Some drawn
 * columns are restricted, and at least three are not. The same seed, family and style give the same schema.
 */
export const schemaFor = (seed: number, family: FamilyName, style: NamingStyle): DrawnSchema => {
  const source = FAMILIES[family];
  const random = seededRandom(seed);
  const below = (n: number) => Math.floor(random() * n);
  const shuffled = <T>(items: readonly T[]): T[] => {
    const out = [...items];
    for (let i = out.length - 1; i > 0; i--) {
      const j = below(i + 1);
      [out[i], out[j]] = [out[j] as T, out[i] as T];
    }
    return out;
  };
  const cap = Math.min(60, source.pool.length);
  const count = 3 + below(cap - 2);
  const restricted = shuffled(source.pool.filter((c) => c.restricted));
  const open = shuffled(source.pool.filter((c) => !c.restricted));
  // A third at most are restricted, so three ordinary columns always remain.
  const keepRestricted = below(Math.min(restricted.length, Math.floor(count / 3), count - 3) + 1);
  const drawn = shuffled([...restricted.slice(0, keepRestricted), ...open.slice(0, count - keepRestricted)]);

  const taken = new Set<string>();
  const inputs: ColumnInput[] = [];
  const overrides: Record<string, ColumnOverride> = {};
  const poolIds: Record<string, string> = {};
  const restrictedIds: string[] = [];
  for (const column of drawn) {
    const { id, label, aliases } = named(column, style, taken);
    inputs.push({ id, label, kind: column.kind });
    poolIds[id] = column.id;
    if (column.restricted) restrictedIds.push(id);
    overrides[id] = {
      description: column.description,
      aliases,
      ...(column.enumValues ? { enumValues: column.enumValues } : {}),
      ...(column.valueGroups ? { valueGroups: column.valueGroups } : {}),
      ...(column.entity ? { entity: column.entity } : {}),
    };
  }
  const schema = defineSchema(inputs, {
    id: `${family}-${style}-${seed}`,
    version: "1",
    rowNoun: source.rowNoun,
    columns: overrides,
    restricted: restrictedIds,
  });
  return { seed, family, style, schema, poolIds };
};

/** A grid adapter a schema's starting view can be written to. */
export type ViewAdapter = RowsAdapter | QueryAdapter;

/** What the grid can do. Each set builds a fresh adapter on a schema. */
export interface CapabilitySet {
  id: string;
  /** True: only the held-out split uses it. */
  heldOutOnly: boolean;
  build(schema: ViewSchema): ViewAdapter;
}

/** The Rows Adapter's default. */
export const ROWS_DEFAULT_SET: CapabilitySet = {
  id: "rows-default",
  heldOutOnly: false,
  build: (schema) => createRowsAdapter({ schema }),
};

/** A Query Adapter whose Data Query can't group, and sorts by one column. */
export const QUERY_NO_GROUP_SET: CapabilitySet = {
  id: "query-no-group",
  heldOutOnly: false,
  build: (schema) => createQueryAdapter({ schema, without: ["group.set"], maxSorts: 1 }),
};

/** The Rows Adapter on a table that draws pins, density and totals, so the grid lists their operations too. */
export const ROWS_RENDERS_SET: CapabilitySet = {
  id: "rows-renders",
  heldOutOnly: false,
  build: (schema) => createRowsAdapter({ schema, renders: ["pinning", "density", "totals"] }),
};

/** A Query Adapter that groups and sorts by two columns: a combination never used in practice. */
export const HELD_OUT_ONLY_SET: CapabilitySet = {
  id: "query-group-2-sorts",
  heldOutOnly: true,
  build: (schema) => createQueryAdapter({ schema, maxSorts: 2 }),
};

/** The sets practice, dev and reserved splits use. */
export const PRACTICE_SETS: readonly CapabilitySet[] = [ROWS_DEFAULT_SET, QUERY_NO_GROUP_SET, ROWS_RENDERS_SET];

/** Every set. The held-out split uses these (spec 5.2: both practice sets, plus the one never used in practice). */
export const CAPABILITY_SETS: readonly CapabilitySet[] = [...PRACTICE_SETS, HELD_OUT_ONLY_SET];
