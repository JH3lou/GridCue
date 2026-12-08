import { isDeepStrictEqual } from "node:util";
import { type UnsupportedCategory, type ViewOperation, type ViewState, validatePlan } from "gridcue";
import type { EvalCase } from "../../../evals/run";
import { generateView, operationsFor, seededRandom } from "../../../packages/gridcue/test/view-generator";
import type { FamilyName } from "./families";
import type { CapabilitySet, DrawnSchema, NamingStyle, ViewAdapter } from "./schemas";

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

/** The `expect` of the `EvalCase` that carries this gold, so `judge` judges it as it judges any set. */
export const expectFor = (gold: GoldRequest): EvalCase["expect"] => {
  switch (gold.kind) {
    case "operations":
    case "reset":
      return { status: "ready", operations: gold.operations };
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

/**
 * Operations that undo part of `start`: clears of what it holds, in the forms a request has. `sort.clear` and
 * `group.clear` are `sort.set` and `group.set` with nothing in them.
 */
const clearsOf = (start: ViewState): ViewOperation[] => {
  const out: ViewOperation[] = [];
  if (start.filters) out.push({ type: "filter.clear" });
  if (start.sorts.length > 0) out.push({ type: "sort.set", sorts: [] });
  if (start.groupBy.length > 0) out.push({ type: "group.set", columnIds: [] });
  if (start.limit !== undefined) out.push({ type: "limit.set", count: null });
  const hidden = start.columnOrder.filter((id) => !start.visibleColumnIds.includes(id));
  if (hidden.length > 0) out.push({ type: "columns.show", columnIds: hidden });
  return out;
};

/** Two operations a request would not hold together: one type twice, or a filter cleared and added. */
const clash = (a: ViewOperation, b: ViewOperation): boolean => {
  if (a.type === "filter.add" && b.type === "filter.add") return false;
  if (a.type === "columns.pin" && b.type === "columns.pin") return a.position === b.position;
  const filterPair = (a.type === "filter.clear" && b.type === "filter.add") || (a.type === "filter.add" && b.type === "filter.clear");
  return a.type === b.type || filterPair;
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
  options: { kind?: GoldKind } = {},
): GoldRequest | undefined => {
  const { schema } = drawn;
  const base = { seed, schemaSeed: drawn.seed, family: drawn.family, style: drawn.style, capabilitySet: set.id };
  const draw = seededRandom(mix(seed, 9999));
  const roll = draw();
  const kind: GoldKind = options.kind ?? (roll < 0.8 ? "operations" : roll < 0.84 ? "reset" : roll < 0.93 ? "unsupported" : "not-request");
  const capabilities = set.build(schema).getCapabilities();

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

    // Operations from a second generated view, without its leading reset, and clears of what `start` holds.
    const target = generateView(targetSeed, schema, { capabilities });
    const candidates = [...operationsFor(target, schema).slice(1), ...clearsOf(start)];
    const wanted = 1 + below(3);
    const chosen: ViewOperation[] = [];
    const order = candidates.map((_, i) => i);
    for (let i = order.length - 1; i > 0; i--) {
      const j = below(i + 1);
      [order[i], order[j]] = [order[j] as number, order[i] as number];
    }
    for (const op of order.map((i) => candidates[i] as ViewOperation)) {
      if (chosen.length >= wanted) break;
      if (!chosen.some((other) => clash(op, other))) chosen.push(op);
    }
    // Keep the order a User would say them in: the candidates' own order.
    const operations = candidates.filter((op) => chosen.includes(op));
    if (operations.length === 0) continue;
    const all = resultOf(operations);
    if (!all || isDeepStrictEqual(all, start)) continue;
    // Every operation must matter: leaving any one out must give a different view.
    const matters = operations.every((_, i) => {
      const without = resultOf(operations.filter((_op, j) => j !== i));
      return without === undefined || !isDeepStrictEqual(without, all);
    });
    if (!matters) continue;
    return { ...base, kind: "operations", status: "ready", operations, start };
  }
  return undefined;
};
