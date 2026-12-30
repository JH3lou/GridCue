import { isDeepStrictEqual } from "node:util";
import {
  type AggregationSpec,
  type FilterPredicate,
  type SortSpec,
  type UnsupportedCategory,
  type ViewOperation,
  type ViewSchema,
  type ViewState,
  validatePlan,
} from "gridcue";
import type { EvalCase } from "../../../evals/run";
import { generateView, operationsFor, seededRandom } from "../../../packages/gridcue/test/view-generator";
import type { FamilyName } from "./families";
import type { CapabilitySet, DrawnSchema, NamingStyle, ViewAdapter } from "./schemas";

/**
 * Gold requests: what a User asks for, apart from the words they use.
 *
 * The gold covers everything GridCue does today, in the form GridCue builds it from words: filters, clears, sorts,
 * groupings, shown and hidden columns, "show only these columns" (a show, a hide and a column order), counts, pins,
 * densities, totals and resets, with refusals and non-requests. Where GridCue builds a change in a set form, the gold
 * is drawn in that form: a text value in lower case (GridCue reads the request in lower case), a datetime filter on
 * whole days (a request names days), one value as "is" and each value of a list once, a pin or total on a hidden
 * column with the show GridCue adds before it, and a total added to the view's others.
 *
 * It leaves out only what GridCue can't do today:
 * - **A column order on its own** ("move X to the front"). GridCue builds no plan for it: it orders columns only for
 *   "show only these columns".
 * - **`neq` on an amount or a text column.** GridCue builds no filter from "not equal to" an amount or "isn't" quoted
 *   text, and asks.
 * - **`neq` on a value or yes/no column.** "Isn't X" keeps X, a wrong view (suspected bug 1 in
 *   `test/suspected-core-bugs.test.ts`), and GridCue builds `neq` on a value column only for a Host that disallows "in",
 *   which no capability set here does. "Except X" is read exactly, as "is one of" the other values: the gold draws
 *   that `in`, and grammar A writes it with "except" when it leaves out one or two values. A yes/no column takes only
 *   "is" (`eq`).
 * - **An empty or filled-in form on an amount column.** GridCue asks "is empty or zero?" and wants an amount instead.
 * - **A list of quoted texts.** GridCue reads "or" between quoted texts as a part cut off, and asks.
 * - **A sort whose named levels mix directions.** GridCue gives the levels one request names one direction, in one part
 *   or in "then by" parts. A sort that adds levels to the view's names only the added ones, which may differ from the
 *   view's.
 * - **A starting count with a change to the sort or filters.** The count follows its rows, so GridCue asks whether to
 *   keep it (ADR 0027).
 * - **A count before a later change.** GridCue keeps a count only as the request's last change (ADR 0027).
 * - **A count on a view with no sort.** GridCue asks "first N by which column?" (ADR 0027).
 * - **A count beside an empty or filled-in form.** GridCue reads the count as an amount for the form's part, and asks.
 * - **A pin or total on a column the same request hides.** GridCue asks rather than hide a column and pin it.
 * - **Two filters on one yes/no column in one request** ("rush handling and no rush handling"). They ask for no rows,
 *   and GridCue asks one yes/no value of a column in a part: it keeps one of them.
 * - **A date filter that no row can match beside the view's filters on its column.** GridCue asks for the rows to keep
 *   rather than show an empty view.
 * - **A total other than a sum or an average.** GridCue reads "total" and "average" only. (The practice grids apply
 *   only those two.)
 */

/** The kinds of request a seed can draw. */
export type GoldKind = "operations" | "reset" | "unsupported" | "not-request";

/** What a gold request says to do, apart from the schema and view it is asked on. */
interface GoldBase {
  /** The seed this request was drawn from. */
  seed: number;
  /** The seed of the schema it is asked on: `schemaFor(schemaSeed, family, style)` rebuilds that schema. */
  schemaSeed: number;
  family: FamilyName;
  style: NamingStyle;
  /** The capability set's ID (`CapabilitySet.id`). */
  capabilitySet: string;
  /** The view the User is looking at when they ask. */
  start: ViewState;
}

/** One to three operations that `validatePlan` accepts from `start`, each of which changes the view. */
export interface OperationsGold extends GoldBase {
  kind: "operations";
  status: "ready";
  operations: ViewOperation[];
}

/** A request to reset the whole view. `start` is never the default view. */
export interface ResetGold extends GoldBase {
  kind: "reset";
  status: "ready";
  operations: [{ type: "view.reset" }];
}

/** A request GridCue must refuse: it asks for more than a change of view. */
export interface UnsupportedGold extends GoldBase {
  kind: "unsupported";
  status: "unsupported";
  category: Exclude<UnsupportedCategory, "unknown">;
  /** The column the request is about: the one to edit, or the restricted one to show. None for the other categories. */
  columnId?: string;
}

/** Words that are not a request for a view change: a question, an aside or an opinion. */
export interface NotRequestGold extends GoldBase {
  kind: "not-request";
  /** The case must never end ready. A question or a refusal are both fine. */
  mustNotBeReady: true;
  topic: "chitchat" | "question-about-data" | "mention-only" | "opinion";
  /** A column the words name, so the case tests a mention that is not a request. None for chitchat. */
  columnId?: string;
}

export type GoldRequest = OperationsGold | ResetGold | UnsupportedGold | NotRequestGold;

/**
 * The `expect` of the `EvalCase` that carries this gold, so `judge` judges it as it judges any set. A predicate is
 * written as the eval labels write it, without its `id` and `type`: `judge` drops a plan's generated filter IDs.
 */
export const expectFor = (gold: GoldRequest): EvalCase["expect"] => {
  switch (gold.kind) {
    case "operations":
    case "reset":
      return {
        status: "ready",
        operations: (gold.operations as ViewOperation[]).map((op) => {
          if (op.type !== "filter.add") return op;
          const { id: _id, type: _type, ...predicate } = op.predicate;
          return { ...op, predicate };
        }),
      };
    case "unsupported":
      return { status: "unsupported", category: gold.category };
    case "not-request":
      return { mustNotBeReady: true };
  }
};

/** A fresh adapter of the capability set, on the schema, showing `start`. */
export const adapterAt = (set: CapabilitySet, schema: DrawnSchema["schema"], start: ViewState): ViewAdapter => {
  const adapter = set.build(schema);
  adapter.setState(() => structuredClone(start));
  return adapter;
};

/** A seed for attempt `n` of `seed`: a different sequence for each attempt. */
const mix = (seed: number, n: number): number => (Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) + Math.imul(n + 1, 0xc2b2ae35)) >>> 0;

const UNSUPPORTED: ReadonlyArray<UnsupportedGold["category"]> = ["data_mutation", "workflow_action", "navigation", "export"];
const TOPICS: ReadonlyArray<NotRequestGold["topic"]> = ["chitchat", "question-about-data", "mention-only", "opinion"];
const MAX_ATTEMPTS = 40;
const AMOUNTS = new Set(["number", "currency", "percent"]);
const DENSITIES: ReadonlyArray<ViewState["density"]> = ["compact", "comfortable", "spacious"];
/** How often a value filter on a column with Value Groups keeps one whole group. */
const WHOLE_GROUP = 0.3;
/**
 * How often a request holds a filter on a value or yes/no column, drawn on its own: the second generated view holds
 * few, and the `val` and `bool` questions and the Value Group wording need practice. The request's other changes are
 * drawn as before, so every other kind scales down evenly.
 */
const VALUE_FILTER = 0.2;
/**
 * How often a request shows or hides a column that names another record (an entity: "Seller"). A User often names such
 * a column by the record ("hide sellers"), which may mean the column or the records: that is what the `reading`
 * question asks. ("Sort by sellers" is a column slot, never asked about.) The generated views draw these columns
 * rarely. Drawn like a value filter: the other kinds scale down evenly.
 */
const ENTITY_CHANGE = 0.15;
/**
 * How often a request filters an amount or a day: the condition's number or date is what the `lit` question asks
 * about. Drawn like a value filter.
 */
const LITERAL_FILTER = 0.1;

/** A request's change: one operation, or the ones GridCue builds together for one ask ("show only a and b"). */
type Change = ViewOperation[];

/**
 * Operations that undo part of `start`: clears of what it holds, in the forms a request has. `sort.clear` and
 * `group.clear` are `sort.set` and `group.set` with nothing in them.
 */
const clearsOf = (start: ViewState, lists: (op: string) => boolean): Change[] => {
  const out: Change[] = [];
  if (start.filters) out.push([{ type: "filter.clear" }]);
  if (start.sorts.length > 0) out.push([{ type: "sort.set", sorts: [] }]);
  if (start.groupBy.length > 0) out.push([{ type: "group.set", columnIds: [] }]);
  if (start.limit !== undefined) out.push([{ type: "limit.set", count: null }]);
  if (lists("aggregation.set") && start.aggregations.length > 0) out.push([{ type: "aggregation.set", aggregations: [] }]);
  const hidden = start.columnOrder.filter((id) => !start.visibleColumnIds.includes(id));
  if (hidden.length > 0) out.push([{ type: "columns.show", columnIds: hidden }]);
  return out;
};

/** Why a drawn change or request is left out: see the module's comment. */
export type Exclusion =
  | "column-order"
  | "neq"
  | "amount-empty-form"
  | "text-list"
  | "mixed-directions"
  | "count-with-row-changes"
  | "count-before-change"
  | "count-without-sort"
  | "count-beside-empty-form"
  | "pin-or-total-of-hidden"
  | "yes-and-no"
  | "empty-date-view";

/**
 * A drawn filter in the form GridCue builds it, or why GridCue can't build it (see the module's comment). Sometimes a
 * value filter keeps one whole Value Group instead.
 */
const tidyFilter = (
  op: Extract<ViewOperation, { type: "filter.add" }>,
  schema: ViewSchema,
  random: () => number,
): Extract<ViewOperation, { type: "filter.add" }> | Exclusion => {
  const p = op.predicate;
  const column = schema.columns.find((c) => c.id === p.columnId);
  if (!column) throw new Error(`No column ${p.columnId}.`);
  if (p.operator === "neq") return "neq";
  if (AMOUNTS.has(column.kind) && (p.operator === "isEmpty" || p.operator === "isNotEmpty")) return "amount-empty-form";
  let predicate: FilterPredicate = { ...p };
  if (column.kind === "datetime" && p.value !== undefined) {
    const day = (v: unknown) => String(v).slice(0, 10);
    predicate.value =
      p.value && typeof p.value === "object" && !Array.isArray(p.value)
        ? { min: day((p.value as { min: unknown }).min), max: day((p.value as { max: unknown }).max) }
        : day(p.value);
  }
  if (column.kind === "string" && p.value !== undefined) {
    predicate.value = Array.isArray(p.value) ? p.value.map((v) => String(v).toLowerCase()) : String(p.value).toLowerCase();
    // GridCue reads "or" between quoted texts as a part cut off, so a text column keeps one text at a time.
    if (Array.isArray(predicate.value) && new Set(predicate.value).size > 1) return "text-list";
  }
  const groups = (column.valueGroups ?? []).filter((g) => new Set(g.values).size > 1);
  if (column.kind === "enum" && (p.operator === "eq" || p.operator === "in") && groups.length > 0 && random() < WHOLE_GROUP) {
    const group = groups[Math.floor(random() * groups.length)];
    if (group) predicate = { ...predicate, operator: "in", value: [...new Set(group.values)] };
  }
  if (Array.isArray(predicate.value)) {
    // GridCue lists a column's values in the schema's order, however the words name them.
    const rank = (v: unknown) => column.enumValues?.findIndex((e) => e.id === v) ?? -1;
    const unique = [...new Set(predicate.value)].sort((a, b) => (column.kind === "enum" ? rank(a) - rank(b) : 0));
    predicate = unique.length === 1 ? { ...predicate, operator: "eq", value: unique[0] } : { ...predicate, value: unique };
  }
  return { ...op, predicate };
};

/**
 * A filter on one value or yes/no column the User may filter: "is" one value, "is one of" two, or (through
 * `tidyFilter`) a whole Value Group. Undefined when the schema has no such column.
 */
const valueFilterOf = (schema: ViewSchema, random: () => number): Change | undefined => {
  const able = schema.columns.filter(
    (c) =>
      c.sensitivity !== "restricted" &&
      c.capabilities.includes("filter") &&
      (c.kind === "boolean" || (c.kind === "enum" && (c.enumValues?.length ?? 0) > 1)),
  );
  const below = (n: number) => Math.floor(random() * n);
  const column = able[below(able.length)];
  if (!column) return undefined;
  const values = (column.enumValues ?? []).map((v) => v.id);
  const pickValue = () => values.splice(below(values.length), 1)[0] as string;
  const predicate: FilterPredicate =
    column.kind === "boolean"
      ? { id: "fv", type: "predicate", columnId: column.id, operator: "eq", value: random() < 0.5 }
      : random() < 0.5
        ? { id: "fv", type: "predicate", columnId: column.id, operator: "eq", value: pickValue() }
        : { id: "fv", type: "predicate", columnId: column.id, operator: "in", value: [pickValue(), pickValue()] };
  const tidy = tidyFilter({ type: "filter.add", combineWith: "and", predicate }, schema, random);
  return typeof tidy === "string" ? undefined : [tidy];
};

/** A show or hide of one entity column, where the grid lists it: hide when it is visible, show when hidden. */
const entityChangeOf = (start: ViewState, schema: ViewSchema, lists: (op: string) => boolean, random: () => number): Change | undefined => {
  const able = schema.columns.filter((c) => c.sensitivity !== "restricted" && c.entity !== undefined);
  const column = able[Math.floor(random() * able.length)];
  if (!column) return undefined;
  if (start.visibleColumnIds.includes(column.id)) {
    return lists("columns.hide") && column.capabilities.includes("hide") ? [{ type: "columns.hide", columnIds: [column.id] }] : undefined;
  }
  return lists("columns.show") && column.capabilities.includes("show") ? [{ type: "columns.show", columnIds: [column.id] }] : undefined;
};

/** A comparison on one amount or day column the User may filter, in the form GridCue builds it. */
const literalFilterOf = (schema: ViewSchema, random: () => number): Change | undefined => {
  const below = (n: number) => Math.floor(random() * n);
  const able = schema.columns.filter(
    (c) =>
      c.sensitivity !== "restricted" &&
      c.capabilities.includes("filter") &&
      (AMOUNTS.has(c.kind) || c.kind === "date" || c.kind === "datetime"),
  );
  const column = able[below(able.length)];
  if (!column) return undefined;
  const one = (): string | number =>
    AMOUNTS.has(column.kind)
      ? column.kind === "percent"
        ? Math.round(random() * 10_000) / 10_000
        : Math.round(random() * 1_000_000) / 100
      : `2026-${String(1 + below(12)).padStart(2, "0")}-${String(1 + below(28)).padStart(2, "0")}`;
  const operator = (["gt", "gte", "lt", "lte", "between"] as const)[below(5)] as "gt" | "gte" | "lt" | "lte" | "between";
  let value: FilterPredicate["value"] = one();
  if (operator === "between") {
    const [a, b] = [one(), one()];
    if (a === b) return undefined;
    value = a < b ? { min: a, max: b } : { min: b, max: a };
  }
  const tidy = tidyFilter(
    { type: "filter.add", combineWith: "and", predicate: { id: "fl", type: "predicate", columnId: column.id, operator, value } },
    schema,
    random,
  );
  return typeof tidy === "string" ? undefined : [tidy];
};

/**
 * Pins, unpins, a density and a total, where the grid lists them, as GridCue builds each from words: a pin names only
 * columns it moves, an unpin only pinned ones, and a total keeps the view's other totals.
 */
const viewWordsOf = (
  start: ViewState,
  schema: ViewSchema,
  lists: (op: string) => boolean,
  functions: readonly string[],
  random: () => number,
): Change[] => {
  const below = (n: number) => Math.floor(random() * n);
  const some = <T>(items: readonly T[], most: number): T[] => {
    const pool = [...items];
    const out: T[] = [];
    for (let n = 1 + below(Math.min(most, pool.length)); n > 0 && pool.length > 0; n--) out.push(...pool.splice(below(pool.length), 1));
    return out;
  };
  const open = schema.columns.filter((c) => c.sensitivity !== "restricted");
  const out: Change[] = [];
  if (lists("columns.pin")) {
    const pinned = [...start.pinnedColumnIds.start, ...start.pinnedColumnIds.end];
    const free = open.filter((c) => c.capabilities.includes("pin") && !pinned.includes(c.id)).map((c) => c.id);
    if (free.length > 0) {
      // A hidden column is shown first, and named last.
      const picked = some(free, 2);
      const hidden = picked.filter((id) => !start.visibleColumnIds.includes(id));
      const ids = [...picked.filter((id) => !hidden.includes(id)), ...hidden];
      out.push([
        ...(hidden.length > 0 ? [{ type: "columns.show" as const, columnIds: hidden }] : []),
        { type: "columns.pin", columnIds: ids, position: random() < 0.3 ? "end" : "start" },
      ]);
    }
    const unpinnable = pinned.filter((id) => open.some((c) => c.id === id));
    if (unpinnable.length > 0) out.push([{ type: "columns.pin", columnIds: some(unpinnable, 2), position: "none" }]);
  }
  if (lists("density.set")) {
    const other = DENSITIES.filter((d) => d !== start.density);
    out.push([{ type: "density.set", density: other[below(other.length)] as ViewState["density"] }]);
  }
  if (lists("aggregation.set")) {
    const able = open.filter((c) => c.capabilities.includes("aggregate") && !start.groupBy.includes(c.id));
    const column = able[below(able.length)];
    const fns = (["sum", "avg"] as const).filter((fn) => functions.includes(fn));
    const fn = fns[below(fns.length)];
    if (column && fn) {
      const total: AggregationSpec = { columnId: column.id, function: fn };
      const at = start.aggregations.findIndex((a) => a.columnId === column.id);
      const list = at < 0 ? [...start.aggregations, total] : start.aggregations.map((a, i) => (i === at ? total : a));
      // A total on a hidden column shows the column first.
      const hidden = !start.visibleColumnIds.includes(column.id);
      out.push([
        ...(hidden ? [{ type: "columns.show" as const, columnIds: [column.id] }] : []),
        { type: "aggregation.set", aggregations: list },
      ]);
    }
  }
  return out;
};

/** "Show only a and b": GridCue shows them, hides the other visible columns it may hide, and puts them first. */
const onlyColumnsOf = (start: ViewState, schema: ViewSchema, random: () => number): Change | undefined => {
  const showable = schema.columns.filter((c) => c.sensitivity !== "restricted" && c.capabilities.includes("show"));
  if (showable.length < 2) return undefined;
  const pool = [...showable];
  const ids: string[] = [];
  for (let n = 1 + Math.floor(random() * Math.min(3, pool.length - 1)); n > 0; n--) {
    const [c] = pool.splice(Math.floor(random() * pool.length), 1);
    if (c) ids.push(c.id);
  }
  const hideable = (id: string) => schema.columns.find((c) => c.id === id)?.capabilities.includes("hide") ?? false;
  const others = start.visibleColumnIds.filter((id) => !ids.includes(id) && hideable(id));
  return [
    { type: "columns.show", columnIds: ids },
    ...(others.length > 0 ? [{ type: "columns.hide" as const, columnIds: others }] : []),
    { type: "columns.order", columnIds: ids },
  ];
};

/**
 * Whether the levels a sort names have one direction. A sort that keeps the view's levels and adds to them names only
 * the added ones ("also sort by b").
 */
const oneDirection = (start: ViewState, sorts: readonly SortSpec[]): boolean => {
  const adds = sorts.length > start.sorts.length && start.sorts.length > 0 && start.sorts.every((s, i) => isDeepStrictEqual(s, sorts[i]));
  const named = adds ? sorts.slice(start.sorts.length) : sorts;
  return new Set(named.map((s) => s.direction)).size <= 1;
};

/** Two operations a request would not hold together: one type twice, or a filter cleared and added. */
const clash = (a: ViewOperation, b: ViewOperation): boolean => {
  if (a.type === "filter.add" && b.type === "filter.add") return false;
  if (a.type === "columns.pin" && b.type === "columns.pin") return a.position === b.position;
  const filterPair = (a.type === "filter.clear" && b.type === "filter.add") || (a.type === "filter.add" && b.type === "filter.clear");
  return a.type === b.type || filterPair;
};
const changesClash = (a: Change, b: Change): boolean => a.some((x) => b.some((y) => clash(x, y)));

/**
 * Why GridCue doesn't read a count in these operations from `start` as asked (ADR 0027), or undefined when it does: no
 * count on a view whose count the request's sort or filters change, a count only as the last change, never beside an
 * empty form, and only on a view with a sort.
 */
const countExclusion = (start: ViewState, operations: readonly ViewOperation[], after: ViewState): Exclusion | undefined => {
  const rowsChange = operations.some((op) => op.type === "sort.set" || op.type === "filter.add" || op.type === "filter.clear");
  if (start.limit !== undefined && rowsChange) return "count-with-row-changes";
  const at = operations.findIndex((op) => op.type === "limit.set");
  if (at < 0) return undefined;
  if (at !== operations.length - 1) return "count-before-change";
  // Beside an empty form, GridCue reads the count as an amount for the empty form's part, and asks.
  const empty = operations.some(
    (o) => o.type === "filter.add" && (o.predicate.operator === "isEmpty" || o.predicate.operator === "isNotEmpty"),
  );
  if (empty) return "count-beside-empty-form";
  const op = operations[at];
  return op?.type === "limit.set" && op.count !== null && after.sorts.length === 0 ? "count-without-sort" : undefined;
};

/**
 * What `goldFor` left out, for the report of what the exclusions cost: `candidates` counts each change drawn before
 * its exclusions, `requests` each request drawn that validates and changes the view, and each exclusion the changes or
 * requests it left out.
 */
export type GoldTally = Partial<Record<Exclusion | "candidates" | "requests", number>>;

/**
 * Whether some day can meet every filter `view` holds on a date column: GridCue asks rather than add a date filter
 * that, with the view's other filters on its column, no row can match.
 */
const daysMeet = (filters: readonly FilterPredicate[]): boolean => {
  let low: { day: string; strict: boolean } | undefined;
  let high: { day: string; strict: boolean } | undefined;
  const raise = (day: string, strict: boolean) => {
    if (!low || day > low.day || (day === low.day && strict)) low = { day, strict };
  };
  const lower = (day: string, strict: boolean) => {
    if (!high || day < high.day || (day === high.day && strict)) high = { day, strict };
  };
  let empty = false;
  let filled = false;
  for (const p of filters) {
    const v = p.value;
    if (p.operator === "isEmpty") empty = true;
    else if (p.operator === "isNotEmpty") filled = true;
    else if (p.operator === "between" && v && typeof v === "object" && !Array.isArray(v)) {
      raise(String((v as { min: unknown }).min), false);
      lower(String((v as { max: unknown }).max), false);
    } else if (typeof v === "string") {
      if (p.operator === "eq" || p.operator === "gte" || p.operator === "gt") raise(v, p.operator === "gt");
      if (p.operator === "eq" || p.operator === "lte" || p.operator === "lt") lower(v, p.operator === "lt");
    }
  }
  const ranged = low !== undefined || high !== undefined;
  if (empty && (filled || ranged)) return false;
  if (!low || !high) return true;
  return low.day < high.day || (low.day === high.day && !low.strict && !high.strict);
};

/**
 * One gold request from `seed`, for the schema and capability set, or undefined when the seed draws nothing that
 * validates after a few tries (a very small schema, for example). The same seed gives the same request, byte for byte.
 * `kind` forces the kind; left out, a seed draws mostly operations, with some resets, refusals and non-requests.
 */
export const goldFor = (
  seed: number,
  drawn: DrawnSchema,
  set: CapabilitySet,
  options: { kind?: GoldKind; tally?: GoldTally } = {},
): GoldRequest | undefined => {
  const { schema } = drawn;
  const count = (key: keyof GoldTally) => {
    if (options.tally) options.tally[key] = (options.tally[key] ?? 0) + 1;
  };
  const base = { seed, schemaSeed: drawn.seed, family: drawn.family, style: drawn.style, capabilitySet: set.id };
  const draw = seededRandom(mix(seed, 9999));
  const roll = draw();
  const kind: GoldKind = options.kind ?? (roll < 0.8 ? "operations" : roll < 0.84 ? "reset" : roll < 0.93 ? "unsupported" : "not-request");
  const capabilities = set.build(schema).getCapabilities();
  const lists = (op: string) => capabilities.operations.includes(op);

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const random = seededRandom(mix(seed, attempt));
    const below = (n: number) => Math.floor(random() * n);
    const pick = <T>(items: readonly T[]): T => items[below(items.length)] as T;
    const startSeed = below(2 ** 31);
    const targetSeed = below(2 ** 31);
    const start = generateView(startSeed, schema, { capabilities });
    const open = schema.columns.filter((c) => c.sensitivity !== "restricted");
    const shut = schema.columns.filter((c) => c.sensitivity === "restricted");

    if (kind === "unsupported") {
      const categories = [...UNSUPPORTED, ...(shut.length > 0 ? (["restricted_column"] as const) : [])];
      const category = pick(categories);
      const column = category === "data_mutation" ? pick(open) : category === "restricted_column" ? pick(shut) : undefined;
      return { ...base, kind, status: "unsupported", category, ...(column ? { columnId: column.id } : {}), start };
    }
    if (kind === "not-request") {
      const topic = pick(TOPICS);
      return {
        ...base,
        kind,
        mustNotBeReady: true,
        topic,
        ...(topic === "chitchat" ? {} : { columnId: pick(open).id }),
        start,
      };
    }

    // The adapter shows `start`; a plan is checked against it as the Controller would check it.
    let adapter: ViewAdapter;
    try {
      adapter = adapterAt(set, schema, start);
    } catch {
      continue;
    }
    const resultOf = (operations: ViewOperation[]): ViewState | undefined => {
      const result = validatePlan(
        {
          protocolVersion: "0.1",
          id: `gold_${seed}_${attempt}`,
          baseRevision: adapter.getState().revision,
          source: { channel: "api" },
          status: "ready",
          operations,
          evidence: [],
          clarifications: [],
          unsupportedSegments: [],
        },
        { schema, capabilities, current: adapter.getState(), defaultState: adapter.getDefaultState() },
      );
      return result.ok ? result.state : undefined;
    };

    if (kind === "reset") {
      const after = resultOf([{ type: "view.reset" }]);
      if (after && !isDeepStrictEqual(after, start)) return { ...base, kind, status: "ready", operations: [{ type: "view.reset" }], start };
      continue;
    }

    // Changes from a second generated view, without its leading reset, in the forms GridCue builds; the view-word
    // changes; "show only some columns"; and clears of what `start` holds.
    const target = generateView(targetSeed, schema, { capabilities });
    const drawnChanges = operationsFor(target, schema)
      .slice(1)
      .flatMap((op): Change[] => {
        // Pins, totals and a density are drawn below, in the forms GridCue builds from words.
        if (op.type === "columns.pin" || op.type === "aggregation.set" || op.type === "density.set") return [];
        count("candidates");
        const left = (why: Exclusion): Change[] => {
          count(why);
          return [];
        };
        if (op.type === "columns.order") return left("column-order");
        if (op.type === "sort.set" && !oneDirection(start, op.sorts)) return left("mixed-directions");
        if (op.type !== "filter.add") return [[op]];
        const tidy = tidyFilter(op, schema, random);
        return typeof tidy === "string" ? left(tidy) : [[tidy]];
      });
    const functions = capabilities.aggregationFunctions ?? ["sum", "avg"];
    const only = lists("columns.order") && random() < 0.35 ? onlyColumnsOf(start, schema, random) : undefined;
    // View words go first: said after a sort or grouping, a form without a verb would continue it.
    const words = viewWordsOf(start, schema, lists, functions, random);
    const clears = clearsOf(start, lists);
    for (let n = words.length + clears.length + (only ? 1 : 0); n > 0; n--) count("candidates");
    // Not on a view with a count: GridCue asks about a count beside a new filter, and the retry would favour views without.
    const value = start.limit === undefined && random() < VALUE_FILTER ? valueFilterOf(schema, random) : undefined;
    // Before the drawn changes, so a count stays the last change.
    const entity = random() < ENTITY_CHANGE ? entityChangeOf(start, schema, lists, random) : undefined;
    const literal = start.limit === undefined && random() < LITERAL_FILTER ? literalFilterOf(schema, random) : undefined;
    const forced: Change[] = [];
    for (const change of [value, entity, literal]) if (change && !forced.some((other) => changesClash(change, other))) forced.push(change);
    const candidates: Change[] = [...words, ...forced, ...drawnChanges, ...(only ? [only] : []), ...clears];
    const wanted = 1 + below(3);
    // A value filter, an entity change or a literal filter drawn on its own is always one of the request's changes.
    const chosen: Change[] = [...forced];
    const order = candidates.map((_, i) => i);
    for (let i = order.length - 1; i > 0; i--) {
      const j = below(i + 1);
      [order[i], order[j]] = [order[j] as number, order[i] as number];
    }
    for (const change of order.map((i) => candidates[i] as Change)) {
      if (chosen.length >= wanted) break;
      if (!chosen.some((other) => changesClash(change, other))) chosen.push(change);
    }
    // Keep the order a User would say them in: the candidates' own order.
    const changes = candidates.filter((change) => chosen.includes(change));
    const operations = changes.flat();
    if (operations.length === 0 || operations.length > 3) continue;
    const all = resultOf(operations);
    if (!all || isDeepStrictEqual(all, start)) continue;
    count("requests");
    const countWhy = countExclusion(start, operations, all);
    if (countWhy) {
      count(countWhy);
      continue;
    }
    // GridCue asks rather than pin or total a column the same request hides.
    const hidden = new Set(operations.flatMap((op) => (op.type === "columns.hide" ? op.columnIds : [])));
    const kept = operations.flatMap((op) =>
      op.type === "columns.pin" ? op.columnIds : op.type === "aggregation.set" ? op.aggregations.map((a) => a.columnId) : [],
    );
    if (kept.some((id) => hidden.has(id))) {
      count("pin-or-total-of-hidden");
      continue;
    }
    // GridCue asks one yes/no value of a column in a part, and "X and no X" asks for no rows.
    const added = operations.flatMap((op) => (op.type === "filter.add" ? [op.predicate] : []));
    const kindOf = (id: string) => schema.columns.find((c) => c.id === id)?.kind;
    const yesNo = added.filter((p) => kindOf(p.columnId) === "boolean").map((p) => p.columnId);
    if (new Set(yesNo).size < yesNo.length) {
      count("yes-and-no");
      continue;
    }
    // GridCue asks rather than add a date filter no row can match beside the view's others on its column.
    const held = (all.filters?.children ?? []).flatMap((c) => (c.type === "predicate" ? [c] : []));
    const dated = [...new Set(added.map((p) => p.columnId).filter((id) => kindOf(id) === "date" || kindOf(id) === "datetime"))];
    if (dated.some((id) => !daysMeet(held.filter((p) => p.columnId === id)))) {
      count("empty-date-view");
      continue;
    }
    // Every change must matter: leaving any one out must give a different view.
    const matters = changes.every((_, i) => {
      const without = resultOf(changes.filter((_c, j) => j !== i).flat());
      return without === undefined || !isDeepStrictEqual(without, all);
    });
    if (!matters) continue;
    return { ...base, kind: "operations", status: "ready", operations, start };
  }
  return undefined;
};
