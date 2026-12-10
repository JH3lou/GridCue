import type { FilterPredicate, ResolutionRequest, ViewOperation } from "gridcue";
import { createJevProvider, type JevClient, type JevProviderOptions } from "gridcue/server";
import type { GoldRequest, UnsupportedGold } from "./gold";
import type { GoldSpan, Rendered, TextRange } from "./grammar";
import { runGold } from "./runner";
import type { DrawnSchema } from "./schemas";

/**
 * The labeller (spec 5.2, plan task 1.8). It captures the questions `createJevProvider` (fan-out) sends for a rendered
 * gold request, and answers each one from the gold. No model is called.
 *
 * The rule for every label: it is the answer that, given every other correct answer, makes GridCue's compiler build
 * the gold plan. Where the question has a plain answer the compiler doesn't read ("does this part refer to column 3?"
 * for a part the compiler reads by code), the label is that plain answer. A question whose gold can't be settled is
 * left unlabelled, with a reason, and never guessed.
 */

/** The question types, by their ID pattern in `jev.ts`. */
export const QUESTION_TYPES = ["f", "col", "val", "is", "bool", "role", "kind", "adds", "reading", "outer", "lit", "dir"] as const;
export type QuestionType = (typeof QUESTION_TYPES)[number];

/** Each type's ID pattern, and whether it is a yes/no (`noul`) or a pick among options (`choice`). */
const PATTERNS: ReadonlyArray<{ type: QuestionType; re: RegExp; form: "noul" | "choice" }> = [
  { type: "f", re: /^c(\d+)_f(\d+)$/, form: "noul" },
  { type: "col", re: /^c(\d+)_col(\d+)$/, form: "noul" },
  { type: "val", re: /^c(\d+)_val(\d+)$/, form: "choice" },
  { type: "is", re: /^c(\d+)_is(\d+)_(\d+)$/, form: "noul" },
  { type: "bool", re: /^c(\d+)_bool(\d+)$/, form: "choice" },
  { type: "role", re: /^c(\d+)_role(\d+)_(\d+)$/, form: "noul" },
  { type: "kind", re: /^c(\d+)_kind$/, form: "choice" },
  { type: "adds", re: /^c(\d+)_adds$/, form: "noul" },
  { type: "reading", re: /^c(\d+)_reading(\d+)$/, form: "choice" },
  { type: "outer", re: /^c(\d+)_outer(\d+)_(\d+)$/, form: "noul" },
  { type: "lit", re: /^c(\d+)_lit(\d+)$/, form: "choice" },
  { type: "dir", re: /^c(\d+)_dir$/, form: "choice" },
];

/** A question ID read into its parts. `a` and `b` are the numbers after the type, when it has them. */
export interface QuestionId {
  type: QuestionType;
  form: "noul" | "choice";
  clause: number;
  a?: number;
  b?: number;
}

/** Reads a question ID. An ID no pattern knows throws: a change in `jev.ts` stops the labeller instead of mislabelling. */
export const parseQuestionId = (id: string): QuestionId => {
  for (const { type, re, form } of PATTERNS) {
    const m = re.exec(id);
    if (!m) continue;
    const [, clause, a, b] = m;
    return {
      type,
      form,
      clause: Number(clause),
      ...(a !== undefined ? { a: Number(a) } : {}),
      ...(b !== undefined ? { b: Number(b) } : {}),
    };
  }
  throw new Error(`Unknown question ID "${id}". jev.ts may have changed: teach the labeller this pattern before labelling.`);
};

/**
 * The column families a role question binds, in the order `jev.ts` numbers them (`ROLE_TEXT`), with the words its
 * question uses for each, so a reordering there is caught rather than mislabelled.
 */
const ROLE_FAMILIES: ReadonlyArray<{ family: string; words: string }> = [
  { family: "sort", words: "ask to sort the rows by the grid column" },
  { family: "group", words: "ask to group the rows by the grid column" },
  { family: "columns.show", words: "ask to show the grid column" },
  { family: "columns.hide", words: "ask to hide the grid column" },
];

/** Why a question has no label. */
export const NULL_REASONS = [
  /** The part's words could not be found in the Utterance. */
  "clause-unaligned",
  /** Gold words for one operation run across two of GridCue's parts, so neither part's gold is whole. */
  "span-split",
  /** The part holds no gold words at all. */
  "clause-without-gold",
  /** A conditional question ("if it sorts …") about a part that doesn't, which the compiler never reads. */
  "premise-false",
  /** The part holds changes of more than one kind, so "which kind does it mainly ask for" has no single answer. */
  "several-kinds",
  /** The part names several values of the column, and the question picks one. */
  "several-values",
  /** The gold answer is not among the question's options. */
  "option-missing",
  /** A literal GridCue read that no gold words account for. */
  "literal-unmatched",
  /** A row or entity noun that no gold words account for. */
  "noun-unrecorded",
  /** A row or entity noun said more than once in the part, with different meanings. */
  "noun-ambiguous",
  /** No answer to the question lets the compiler build the gold (for example a sort that both adds and replaces). */
  "unreachable",
  /**
   * "Show only a and b": the words ask to keep only those columns, which shows some and hides the rest, so "does it ask
   * to show columns?" and "does it ask to hide columns?" have no true answer apart from that family's.
   */
  "only-overlap",
  /**
   * No option is true: a part that asks for a pin, a total, a density or a count is none of the kinds of change the
   * question offers, and "no change to the view" is false.
   */
  "no-option",
] as const;
export type NullReason = (typeof NULL_REASONS)[number];

/**
 * Questions with no true answer, which stay unlabelled and outside the 10% unlabelled bar; their raw shares are still
 * reported (spec 5.2 and 9, owner's decision of 2026-12-10).
 */
export const OUTSIDE_THE_BAR: readonly NullReason[] = ["premise-false", "no-option"];

/** A label: a Noul's side, a Choice's option ID, or null with a reason. */
export type Label = boolean | string | null;

export interface LabelledQuestion {
  id: string;
  type: QuestionType;
  form: "noul" | "choice";
  /** The part the question is about (`clauses[i].index`). */
  clause: number;
  /** The question's words, exactly as sent. */
  text: string;
  /** A Choice's option IDs, in the order sent. */
  options?: string[];
  label: Label;
  reason?: NullReason;
}

/** One gold request with every question GridCue sends for it, labelled. Plain JSON, for the Python harness. */
export interface LabelledCase {
  id: string;
  gold: GoldRequest;
  utterance: string;
  /** The `state` `jev.ts` sends, exactly. Null when no questions were sent. */
  state: unknown;
  /**
   * GridCue's parts, each with the gold operations its words ask for (indices into the gold's operations), or null
   * with the reason the part has no gold.
   */
  parts: Array<{ clause: number; text: string; operations: number[] | null; reason?: NullReason }>;
  questions: LabelledQuestion[];
  /** Why no questions were sent, when none were: GridCue answered without the provider, or the request is too big. */
  unsent?: "no-request" | "too-many-questions";
}

/** What `jev.ts` sends one `systemOne` call. */
interface Sent {
  model?: string;
  state: unknown;
  questions: Record<string, { type: string; instructions?: unknown; criteria?: Record<string, unknown> }>;
}

/** Captures what `createJevProvider` sends, then throws, so no model is ever called. */
const recordingClient = (into: Sent[]): JevClient => ({
  systemOne(request) {
    into.push(structuredClone(request) as Sent);
    throw new Error("Recorded; no model is called.");
  },
});

/**
 * The questions to ask: the pilot's provider is `createJevProvider` with its default fan-out strategy (spec 5.3), and
 * that is what the labeller captures. Tests turn on the opt-in `values` signal to cover its `is` questions.
 */
export type LabelOptions = Pick<JevProviderOptions, "signals">;

/** The request and the questions GridCue sends for a rendered gold request. */
export const captureQuestions = async (
  gold: GoldRequest,
  rendered: Rendered,
  drawn: DrawnSchema,
  options: LabelOptions = {},
): Promise<{ request: ResolutionRequest | null; sent: Sent | undefined }> => {
  const sent: Sent[] = [];
  const run = await runGold(gold, rendered, drawn, createJevProvider({ ...options, client: recordingClient(sent) }));
  return { request: run.request, sent: sent[0] };
};

// ---------------------------------------------------------------------------------------------------------------------
// Matching GridCue's parts to the gold spans, by text position.

/**
 * Where each character of `cleaned` sits in `raw`. `cleaned` is the Utterance as GridCue reads it: lower case, quotes
 * straightened, each run of whitespace one space, trimmed. Undefined when `cleaned` is not that (GridCue rewrote
 * a word, such as a spoken "comma").
 */
export const cleanedOffsets = (raw: string, cleaned: string): number[] | undefined => {
  const lower = raw.replace(/[“”]/g, '"').replace(/[‘’]/g, "'").toLowerCase();
  if (lower.length !== raw.length) return undefined;
  const at: number[] = [];
  let j = 0;
  while (j < lower.length && /\s/.test(lower[j] as string)) j++;
  for (let i = 0; i < cleaned.length; i++) {
    const c = cleaned[i] as string;
    if (c === " ") {
      if (!/\s/.test(lower[j] ?? "")) return undefined;
      at.push(j);
      while (j < lower.length && /\s/.test(lower[j] as string)) j++;
    } else {
      if (lower[j] !== c) return undefined;
      at.push(j);
      j++;
    }
  }
  return at;
};

/** A part placed in the Utterance: its range there, and where each of its own characters sits. */
export interface PlacedClause {
  index: number;
  range: TextRange;
  /** The Utterance offset of each character of the part's text; undefined for words GridCue added ("sort by"). */
  offsets: Array<number | undefined>;
}

/**
 * Places each of GridCue's parts in the raw Utterance. A part is a piece of the cleaned Utterance, in order, except that
 * a part that continues a sort or grouping ("then by stage") carries the verb of the part before it ("sort by stage"):
 * the carried words are found nowhere and map to nothing. A part that can't be found is left out.
 */
export const placeClauses = (raw: string, request: Pick<ResolutionRequest, "utterance" | "clauses">): Map<number, PlacedClause> => {
  const placed = new Map<number, PlacedClause>();
  const map = cleanedOffsets(raw, request.utterance);
  if (!map) return placed;
  let cursor = 0;
  for (const clause of request.clauses) {
    const tries: Array<{ skip: number }> = [{ skip: 0 }];
    if (clause.continues) {
      const verb = /^\S+ /.exec(clause.text)?.[0].length ?? 0;
      const verbBy = /^\S+ by /.exec(clause.text)?.[0].length ?? 0;
      if (verb > 0) tries.push({ skip: verb });
      if (verbBy > 0) tries.push({ skip: verbBy });
    }
    for (const { skip } of tries) {
      const found = request.utterance.indexOf(clause.text.slice(skip), cursor);
      if (found < 0 || clause.text.length === skip) continue;
      const offsets = [...clause.text].map((_, k) => (k < skip ? undefined : map[found + k - skip]));
      const own = offsets.filter((o): o is number => o !== undefined);
      placed.set(clause.index, { index: clause.index, range: { start: own[0] as number, end: (own.at(-1) as number) + 1 }, offsets });
      cursor = found + clause.text.length - skip;
      break;
    }
  }
  return placed;
};

const inside = (inner: TextRange, outer: TextRange) => inner.start >= outer.start && inner.end <= outer.end;
const overlaps = (a: TextRange, b: TextRange) => a.start < b.end && a.end > b.start;
const covers = (r: TextRange, at: number) => at >= r.start && at < r.end;

/** What gold says one of GridCue's parts asks for. */
type ClauseGold =
  | {
      ok: true;
      /** The gold operations whose words lie in the part. */
      ops: ViewOperation[];
      /** Their spans, in the same order, with only the words that lie in the part. */
      spans: GoldSpan[];
      /** The same spans whole, words in other parts included. */
      whole: GoldSpan[];
      /**
       * Set when the part holds a sort or grouping whose words run on into the parts after it ("sort by stage, then by
       * owner"): "first" for the part with its verb, "later" for each part that continues it.
       */
      continued?: "first" | "later";
      /** Set for unsupported gold and non-requests: what the words ask for instead of a view change. */
      refusal?: UnsupportedGold["category"] | "not-request";
    }
  | { ok: false; reason: NullReason };

const operationsOf = (gold: GoldRequest): ViewOperation[] =>
  gold.kind === "operations" || gold.kind === "reset" ? (gold.operations as ViewOperation[]) : [];

/** The words of a span that lie in `range`. */
const spanWithin = (span: GoldSpan, range: TextRange): GoldSpan => {
  const { direction, cues, ...rest } = span;
  const kept = (cues ?? []).filter((m) => inside(m.range, range));
  return {
    ...rest,
    phrase: { start: Math.max(span.phrase.start, range.start), end: Math.min(span.phrase.end, range.end) },
    columns: span.columns.filter((m) => inside(m.range, range)),
    values: span.values.filter((m) => inside(m.range, range)),
    literals: span.literals.filter((m) => inside(m.range, range)),
    ...(direction && inside(direction.range, range) ? { direction } : {}),
    ...(kept.length > 0 ? { cues: kept } : {}),
  };
};

/**
 * Matches each part to the gold spans its range holds. A span cut between two parts makes both of them unlabelled,
 * unless GridCue reads the later parts as continuing a sort or grouping ("then by owner" takes the verb of the part
 * before it): the compiler joins those back into one sort or grouping, so each part is labelled from the span's words in
 * it.
 */
const goldOfClauses = (gold: GoldRequest, rendered: Rendered, request: ResolutionRequest) => {
  const placed = placeClauses(rendered.utterance, request);
  const ops = operationsOf(gold);
  const out = new Map<number, ClauseGold>();
  // The spans whose words run over several parts that continue them, with those parts in order.
  const continued = new Map<GoldSpan, number[]>();
  for (const span of rendered.spans) {
    const parts = request.clauses.filter((c) => {
      const where = placed.get(c.index);
      return where && overlaps(span.phrase, where.range);
    });
    const op = span.operationIndex === null ? undefined : ops[span.operationIndex];
    const levels = op?.type === "sort.set" ? "sort" : op?.type === "group.set" ? "group" : undefined;
    const first = parts[0] && placed.get(parts[0].index);
    if (
      parts.length > 1 &&
      levels &&
      first &&
      covers(first.range, span.phrase.start) &&
      parts.slice(1).every((c) => c.continues === levels)
    ) {
      continued.set(
        span,
        parts.map((c) => c.index),
      );
    }
  }
  for (const clause of request.clauses) {
    const where = placed.get(clause.index);
    if (!where) {
      out.set(clause.index, { ok: false, reason: "clause-unaligned" });
      continue;
    }
    const touching = rendered.spans.filter((s) => overlaps(s.phrase, where.range));
    if (touching.some((s) => !inside(s.phrase, where.range) && !continued.has(s))) {
      out.set(clause.index, { ok: false, reason: "span-split" });
      continue;
    }
    if (touching.length === 0) {
      out.set(clause.index, { ok: false, reason: "clause-without-gold" });
      continue;
    }
    const runOn = touching.map((s) => continued.get(s)).find((parts) => parts !== undefined);
    const refusal = gold.kind === "unsupported" ? gold.category : gold.kind === "not-request" ? "not-request" : undefined;
    out.set(clause.index, {
      ok: true,
      ops: touching.flatMap((s) => (s.operationIndex === null ? [] : [ops[s.operationIndex] as ViewOperation])),
      spans: touching.map((s) => spanWithin(s, where.range)),
      whole: touching,
      ...(runOn ? { continued: runOn[0] === clause.index ? ("first" as const) : ("later" as const) } : {}),
      ...(refusal ? { refusal } : {}),
    });
  }
  return { placed, clauses: out };
};

// ---------------------------------------------------------------------------------------------------------------------
// The gold, read as the compiler reads it.

/**
 * The family each operation is asked for by, as `compile.ts` builds them: a clear of the sort or grouping is
 * `sort.set` or `group.set` with nothing in it. A count, pin, density, total or column order has no family: code reads
 * those words itself (view words), or the compiler can't make it alone (a column order).
 */
export const familyOf = (op: ViewOperation): string | undefined => {
  switch (op.type) {
    case "filter.add":
      return "filter";
    case "filter.clear":
      return "filter.clear";
    case "sort.set":
      return op.sorts.length > 0 ? "sort" : "sort.clear";
    case "group.set":
      return op.columnIds.length > 0 ? "group" : "group.clear";
    case "columns.show":
      return "columns.show";
    case "columns.hide":
      return "columns.hide";
    case "view.reset":
      return "view.reset";
    default:
      return undefined;
  }
};

/**
 * The families a part's gold operations are asked for by. A column order comes only with the show and hide GridCue
 * builds with it for "show only a and b" (`columns.only`), so the three are that one family.
 */
export const familiesOf = (ops: readonly ViewOperation[]): Set<string> => {
  const only = ops.some((op) => op.type === "columns.order");
  const out = new Set<string>();
  for (const op of ops) {
    const family = familyOf(op);
    if (only && (op.type === "columns.show" || op.type === "columns.hide" || op.type === "columns.order")) out.add("columns.only");
    else if (family !== undefined) out.add(family);
  }
  return out;
};

/**
 * The operations a part's words ask for. A pin or total of a hidden column carries the show GridCue adds before it,
 * but the words ("pin X") don't ask to show anything, and Jev's state says nothing of which columns are hidden: the
 * same words on a visible column carry no show. Such an implicit show is left out.
 */
export const askedOps = (ops: readonly ViewOperation[]): ViewOperation[] => {
  const kept = new Set(
    ops.flatMap((op) =>
      op.type === "columns.pin" ? op.columnIds : op.type === "aggregation.set" ? op.aggregations.map((a) => a.columnId) : [],
    ),
  );
  return ops.filter((op) => !(op.type === "columns.show" && op.columnIds.length > 0 && op.columnIds.every((id) => kept.has(id))));
};

/** The columns an operation sorts, groups, shows or hides, by role family. */
const roleColumns = (op: ViewOperation, family: string): string[] => {
  if (family === "sort" && op.type === "sort.set") return op.sorts.map((s) => s.columnId);
  if (family === "group" && op.type === "group.set") return op.columnIds;
  if (family === "columns.show" && op.type === "columns.show") return op.columnIds;
  if (family === "columns.hide" && op.type === "columns.hide") return op.columnIds;
  return [];
};

/** The levels of a sort or grouping, in order: the first is the primary sort or the outer grouping. */
const levelsOf = (op: ViewOperation): string[] | undefined =>
  op.type === "sort.set" && op.sorts.length > 0
    ? op.sorts.map((s) => s.columnId)
    : op.type === "group.set" && op.columnIds.length > 0
      ? op.columnIds
      : undefined;

const filtersOn = (ops: readonly ViewOperation[], columnId: string): FilterPredicate[] =>
  ops.flatMap((op) => (op.type === "filter.add" && op.predicate.columnId === columnId ? [op.predicate] : []));

const valuesOf = (p: FilterPredicate): string[] => (Array.isArray(p.value) ? p.value : [p.value]).map((v) => String(v));

// ---------------------------------------------------------------------------------------------------------------------
// Labels.

interface Context {
  gold: GoldRequest;
  request: ResolutionRequest;
  placed: Map<number, PlacedClause>;
  clauses: Map<number, ClauseGold>;
}

type Labelled = { label: Label; reason?: NullReason };
const yes = (v: boolean): Labelled => ({ label: v });
const pick = (id: string, options: readonly string[]): Labelled =>
  options.includes(id) ? { label: id } : { label: null, reason: "option-missing" };
const none = (reason: NullReason): Labelled => ({ label: null, reason });

/** The Utterance offset of a part-local offset, or undefined for words GridCue added. */
const rawAt = (ctx: Context, clause: number, at: number): number | undefined => ctx.placed.get(clause)?.offsets[at];

/** The label of one question, from the gold of its part. */
const labelOne = (ctx: Context, q: QuestionId, text: string, options: string[]): Labelled => {
  const cg = ctx.clauses.get(q.clause);
  if (!cg) throw new Error(`A question names part ${q.clause}, which the request doesn't have.`);
  if (!cg.ok) return none(cg.reason);
  const { columns, families } = ctx.request.candidates;
  const clause = ctx.request.clauses.find((c) => c.index === q.clause);
  if (!clause) throw new Error(`No part ${q.clause}.`);
  const columnAt = (i: number | undefined) => {
    const c = columns[i ?? -1];
    if (!c) throw new Error(`A question names column ${String(i)}, which the candidates don't have.`);
    return c;
  };
  const named = new Set(cg.spans.flatMap((s) => s.columns.map((m) => m.columnId)));
  const asked = askedOps(cg.ops);
  const kinds = familiesOf(asked);
  const refusalFamily = cg.refusal && cg.refusal !== "not-request" ? `unsupported.${cg.refusal}` : undefined;

  switch (q.type) {
    case "f": {
      const family = families[q.a ?? -1];
      if (family === undefined) throw new Error(`A family question names family ${String(q.a)}, which the candidates don't have.`);
      // Unsupported gold: its own family is yes and every other is no. A non-request: every family is no.
      if (cg.refusal) return yes(family === refusalFamily);
      if (kinds.has("columns.only") && (family === "columns.show" || family === "columns.hide")) return none("only-overlap");
      return yes(kinds.has(family));
    }
    case "col":
      // Words that name the column by its label or an alias. A value of the column is not its name.
      return yes(named.has(columnAt(q.a).id));
    case "val": {
      const c = columnAt(q.a);
      const ids = [...new Set(cg.spans.flatMap((s) => s.values.filter((v) => v.columnId === c.id).flatMap((v) => v.valueIds)))];
      if (ids.length === 0) return pick("none", options);
      if (ids.length > 1) return none("several-values");
      return pick(ids[0] as string, options);
    }
    case "is": {
      const c = columnAt(q.a);
      const value = c.enumValues?.[q.b ?? -1];
      if (!value) throw new Error(`A value question names value ${String(q.b)} of ${c.id}, which it doesn't have.`);
      // Rows whose column is the value: a filter that keeps it ("is", "is one of"), never one that leaves it out.
      const keeps = filtersOn(cg.ops, c.id).some((p) => (p.operator === "eq" || p.operator === "in") && valuesOf(p).includes(value.id));
      return yes(keeps);
    }
    case "bool": {
      const c = columnAt(q.a);
      const preds = filtersOn(cg.ops, c.id);
      const eq = preds.find((p) => p.operator === "eq" && typeof p.value === "boolean");
      if (eq) return pick(String(eq.value), options);
      // "Is not true" has no answer among true, false and neither that keeps the rows without a value.
      if (preds.some((p) => p.operator === "neq")) return none("unreachable");
      return pick("none", options);
    }
    case "role": {
      const c = columnAt(q.a);
      const role = ROLE_FAMILIES[q.b ?? -1];
      if (!role || !text.includes(role.words)) {
        throw new Error(`Role question ${String(q.b)} doesn't read "${role?.words ?? "?"}". jev.ts may have reordered its roles.`);
      }
      // Asked to sort, group, show or hide this column: its own words in the part, and gold that does it.
      return yes(named.has(c.id) && asked.some((op) => roleColumns(op, role.family).includes(c.id)));
    }
    case "kind": {
      if (refusalFamily) return pick(refusalFamily, options);
      if (cg.refusal === "not-request") return pick("none", options);
      if (kinds.size > 1) return none("several-kinds");
      // A count, pin, density or total is none of the families, and "no change to the view" is false: no option is true.
      const [only] = kinds;
      if (only === undefined) return asked.length > 0 ? none("no-option") : pick("none", options);
      return pick(only, options);
    }
    case "adds": {
      const levelled = cg.ops.filter((op) => levelsOf(op) !== undefined);
      if (levelled.length === 0) return none("premise-false");
      if (levelled.length > 1) return none("several-kinds");
      // A part that continues a sort or grouping ("then by owner") joins the one before it whatever this answer says;
      // only the part with the verb decides, from every part's words.
      if (cg.continued === "later") return none("span-split");
      const op = levelled[0] as ViewOperation;
      const levels = levelsOf(op) as string[];
      const current = op.type === "sort.set" ? ctx.gold.start.sorts.map((s) => s.columnId) : ctx.gold.start.groupBy;
      const namedAll = new Set(cg.whole.flatMap((s) => s.columns.map((m) => m.columnId)));
      const said = levels.filter((id) => namedAll.has(id));
      // The compiler sorts or groups by the columns the part names, after the view's own when it adds a level.
      if (said.length === levels.length) return yes(false);
      const extends_ = current.length > 0 && current.every((id, i) => levels[i] === id);
      if (extends_ && levels.every((id) => current.includes(id) || said.includes(id))) return yes(true);
      return none("unreachable");
    }
    case "outer": {
      const a = columnAt(q.a).id;
      const b = columnAt(q.b).id;
      // Is `a` the outer grouping or primary sort with `b` inside it: both levels of one sort or grouping, `a` first.
      const levels = cg.ops.map(levelsOf).find((l) => l?.includes(a) && l.includes(b));
      return yes(!!levels && levels.indexOf(a) < levels.indexOf(b));
    }
    case "lit": {
      const lit = clause.literals[q.a ?? -1];
      if (!lit) throw new Error(`A literal question names literal ${String(q.a)} of part ${q.clause}, which it doesn't have.`);
      const at = rawAt(ctx, q.clause, lit.at);
      if (at === undefined) return none("literal-unmatched");
      for (const span of cg.spans) {
        const mention = span.literals.find((l) => covers(l.range, at));
        if (mention) {
          if (mention.role === "count") return pick("none", options);
          const op = span.operationIndex === null ? undefined : operationsOf(ctx.gold)[span.operationIndex];
          if (op?.type !== "filter.add") return none("literal-unmatched");
          return pick(op.predicate.columnId, options);
        }
        // A number inside a column's or a value's name is the name's, and applies to no column.
        if ([...span.columns, ...span.values].some((m) => covers(m.range, at))) return pick("none", options);
      }
      return none("literal-unmatched");
    }
    case "reading": {
      const c = columnAt(q.a);
      const noun = /what does “(.+)” refer to\?$/.exec(text)?.[1];
      if (!noun) throw new Error(`Reading question "${text}" names no noun.`);
      const readings = new Set<string>();
      const place = ctx.placed.get(q.clause);
      const word = /[\p{L}\p{N}]/u;
      for (let k = clause.text.indexOf(noun); k >= 0; k = clause.text.indexOf(noun, k + 1)) {
        // The noun as a word of its own: "sellers" in "resellers" is not it.
        if (word.test(clause.text[k - 1] ?? "") || word.test(clause.text[k + noun.length] ?? "")) continue;
        const at = place?.offsets[k];
        if (at === undefined) continue;
        for (const span of cg.spans) {
          if (span.columns.some((m) => m.columnId === c.id && covers(m.range, at))) readings.add("column");
          else if ((span.cues ?? []).some((m) => m.kind === "row-noun" && covers(m.range, at))) readings.add("rows");
          else if ((span.cues ?? []).some((m) => m.kind === "entity" && covers(m.range, at))) readings.add("records");
        }
      }
      if (readings.size === 0) return none("noun-unrecorded");
      if (readings.size > 1) return none("noun-ambiguous");
      return pick([...readings][0] as string, options);
    }
    case "dir": {
      // Asked only when GridCue read no direction itself. A part that doesn't sort gives none, and so does a sort said
      // with no direction word: the compiler then sorts ascending.
      const sorts = cg.ops.flatMap((op) => (op.type === "sort.set" ? op.sorts : []));
      if (sorts.length === 0) return pick("none", options);
      const word = cg.spans.find((s) => s.direction)?.direction;
      if (word) return pick(word.direction, options);
      // No direction word: right only when the columns the part sorts by go smallest first.
      const said = sorts.filter((s) => named.has(s.columnId));
      return said.every((s) => s.direction === "asc") ? pick("none", options) : none("unreachable");
    }
  }
};

/** Labels every question GridCue sends for a rendered gold request. */
export const labelCase = async (
  gold: GoldRequest,
  rendered: Rendered,
  drawn: DrawnSchema,
  options: LabelOptions = {},
): Promise<LabelledCase> => {
  const { request, sent } = await captureQuestions(gold, rendered, drawn, options);
  const id = `${gold.family}-${gold.style}-${gold.capabilitySet}-${gold.seed}`;
  const base = { id, gold, utterance: rendered.utterance };
  if (!request) return { ...base, state: null, parts: [], questions: [], unsent: "no-request" };
  const { placed, clauses } = goldOfClauses(gold, rendered, request);
  const parts = request.clauses.map((c) => {
    const cg = clauses.get(c.index);
    return cg?.ok
      ? { clause: c.index, text: c.text, operations: cg.spans.flatMap((s) => (s.operationIndex === null ? [] : [s.operationIndex])) }
      : { clause: c.index, text: c.text, operations: null, reason: cg?.reason ?? "clause-unaligned" };
  });
  if (!sent) return { ...base, state: null, parts, questions: [], unsent: "too-many-questions" };
  const ctx: Context = { gold, request, placed, clauses };
  const questions = Object.entries(sent.questions).map(([qid, question]): LabelledQuestion => {
    const q = parseQuestionId(qid);
    if (question.type !== q.form) throw new Error(`Question ${qid} is a ${question.type}, but its pattern is a ${q.form}.`);
    const text = typeof question.instructions === "string" ? question.instructions : JSON.stringify(question.instructions);
    const options = q.form === "choice" ? Object.keys(question.criteria ?? {}) : undefined;
    const { label, reason } = labelOne(ctx, q, text, options ?? []);
    return {
      id: qid,
      type: q.type,
      form: q.form,
      clause: q.clause,
      text,
      ...(options ? { options } : {}),
      label,
      ...(reason ? { reason } : {}),
    };
  });
  return { ...base, state: sent.state, parts, questions };
};

/** Per question type: how many were asked, how many are unlabelled, and why. */
export interface UnlabelledTally {
  asked: number;
  unlabelled: number;
  reasons: Partial<Record<NullReason, number>>;
}

export const tallyUnlabelled = (cases: readonly LabelledCase[]): Record<QuestionType, UnlabelledTally> => {
  const out = Object.fromEntries(QUESTION_TYPES.map((t) => [t, { asked: 0, unlabelled: 0, reasons: {} }])) as Record<
    QuestionType,
    UnlabelledTally
  >;
  for (const c of cases) {
    for (const q of c.questions) {
      const t = out[q.type];
      t.asked++;
      if (q.label === null) {
        t.unlabelled++;
        const reason = q.reason ?? "unreachable";
        t.reasons[reason] = (t.reasons[reason] ?? 0) + 1;
      }
    }
  }
  return out;
};
