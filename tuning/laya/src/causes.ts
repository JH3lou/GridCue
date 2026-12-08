import { isDeepStrictEqual } from "node:util";
import {
  applyOperations,
  type FilterPredicate,
  matchMentions,
  normalize,
  type ViewOperation,
  type ViewPlan,
  type ViewState,
} from "gridcue";
import type { GoldRequest } from "./gold";
import type { Rendered } from "./grammar";
import { type LabelledCase, placeClauses } from "./labeller";
import type { DrawnSchema } from "./schemas";

/**
 * Why a case the oracle ran missed its gold. A miss is never put down to the labels without being read: every class but
 * `label-wrong` names something in the words, the gold or the compiler that no answers could get past.
 */
export const CAUSES = [
  /**
   * The plan shows the gold's view, and `judge` still calls it a different one: it compares the order of operations
   * whenever a clear is among them, and the order of a list of columns. Not a wrong view.
   */
  "same-view",
  /** GridCue's parts don't line up with the gold words, so some questions have no label. */
  "clause-misaligned",
  /** No answers can give the gold: the words or the gold ask for a view GridCue builds another way, or asks about. */
  "gold-unreachable",
  /** The compiler can't make the gold plan from any answers. */
  "compiler-limit",
  /** Nothing above explains it: the labels may be wrong. Every one is read by hand. */
  "label-wrong",
] as const;
export type Cause = (typeof CAUSES)[number];

/** What a cause test reads about a miss. */
export interface MissFacts {
  gold: GoldRequest;
  labelled: LabelledCase;
  drawn: DrawnSchema;
  /** The plan GridCue made with the oracle's answers, and its status. */
  plan: ViewPlan | null;
  status: string;
  /** Words the core Mentions read as one name inside gold words for another (`nameClash`). */
  clash: string | undefined;
}

/** What the tests read, worked out once. */
interface Facts extends MissFacts {
  ops: ViewOperation[];
  /** The plan's operations, when it is ready. */
  got: ViewOperation[] | undefined;
  /** The plan's first question, when it asks. */
  prompt: string;
}

const ALIGNMENT = new Set(["clause-unaligned", "span-split", "clause-without-gold"]);
const SIZED_KINDS = new Set(["number", "currency", "percent", "date", "datetime"]);
const SIZE_WORDS = /\b(?:largest|smallest|biggest|highest|lowest|newest|oldest|latest|earliest|recent|top)\b/;

const valuesOf = (p: { value?: unknown }): unknown[] => (Array.isArray(p.value) ? p.value : [p.value]);
const filtersOf = (ops: readonly ViewOperation[]): FilterPredicate[] =>
  ops.flatMap((op) => (op.type === "filter.add" ? [op.predicate] : []));
const kindOf = (f: Facts, columnId: string) => f.drawn.schema.columns.find((c) => c.id === columnId)?.kind;

/**
 * A view compared on meaning: generated filter IDs dropped, and the filters and each list of values in one order, since
 * filters are ANDed and a list is a set. With `oneValueLists`, "is one of [x]" is written "is x".
 */
const meaning = (view: ViewState, oneValueLists: boolean): unknown => {
  const plain = JSON.parse(JSON.stringify(view, (key, value) => (key === "id" || key === "revision" ? undefined : value)));
  const children: Array<Record<string, unknown>> | undefined = plain.filters?.children;
  for (const p of children ?? []) {
    if (Array.isArray(p.value)) p.value = [...(p.value as unknown[])].sort();
    if (oneValueLists && p.operator === "in" && Array.isArray(p.value) && p.value.length === 1) {
      p.operator = "eq";
      p.value = p.value[0];
    }
  }
  children?.sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
  return plain;
};

/** Whether two lists of operations, applied to `start`, give the same view. */
const sameView = (start: ViewState, a: readonly ViewOperation[], b: readonly ViewOperation[], oneValueLists = false): boolean => {
  try {
    const after = (ops: readonly ViewOperation[]) => meaning(applyOperations(start, [...ops], start), oneValueLists);
    return isDeepStrictEqual(after(a), after(b));
  } catch {
    return false;
  }
};

/** The plan's operations without one `filter.clear` the gold doesn't hold, when the view started with filters. */
const withoutReplacement = (f: Facts): ViewOperation[] | undefined => {
  if (!f.got || !f.gold.start.filters || f.ops.some((op) => op.type === "filter.clear")) return undefined;
  const at = f.got.findIndex((op) => op.type === "filter.clear");
  return at < 0 ? undefined : f.got.filter((_, i) => i !== at);
};

/** The gold operations of the part a clarification ID (`c2.literal0.column`) is about. */
const opsOfAskedPart = (f: Facts): ViewOperation[] | undefined => {
  const index = /^c(\d+)\b/.exec(f.plan?.clarifications[0]?.id ?? "")?.[1];
  const part = f.labelled.parts.find((p) => String(p.clause) === index);
  return part?.operations?.map((i) => f.ops[i] as ViewOperation);
};

/** Operations no question family asks for: code reads their words itself, or the compiler can't make them alone. */
const NO_FAMILY = new Set(["limit.set", "columns.pin", "columns.order", "density.set", "aggregation.set"]);

/** Questions GridCue asks from the words alone, before or whatever the provider answers, and what each says. */
const WORD_QUESTIONS: ReadonlyArray<[RegExp, string]> = [
  [/is empty or zero\. Ask for an amount instead\.$/, "empty-or-zero: an empty form on an amount column"],
  [/^I'm not sure how to compare with/, "comparison: a comparison GridCue doesn't read"],
  [/^I'm not sure how to match/, "text-match: quoted text after words GridCue doesn't read as containing"],
  [/^GridCue can't filter for text that isn't there/, "text-negation: “is not” quoted text"],
  [/^I'm not sure which dates/, "date-words: a word GridCue reads as a time (“recent”)"],
  [/stops after “/, "cut-off: quoted texts joined by “or”"],
  [/^I'm not sure what the amount after/, "amount-after: a count GridCue reads as an amount for the part before"],
  [/can't tell which of these to clear/, "which-clear: a clear GridCue can't tell apart"],
  [/^GridCue can't tell whether “no” there clears something/, "no-clear: “no sorting” or “no filters”, which GridCue asks about"],
  [/^GridCue can't tell what “not” leaves out of that change/, "not-columns: “not” beside a change of columns"],
  [/^First [\d,]+ by which column\?/, "count-without-sort: a count on a view with no sort (ADR 0027)"],
  [
    /^Keep only the first (?:[\d,]+ rows|row) of the new view/,
    "count-question: the view keeps a count, and the request changes its rows (ADR 0027)",
  ],
];

/**
 * The tests for each known cause, in order. Each names a way the words or the gold ask for something no answers can
 * give, and returns what in particular, or undefined. A miss none of them explains is `label-wrong`.
 */
const TESTS: ReadonlyArray<{ cause: Cause; test: (f: Facts) => string | undefined }> = [
  {
    cause: "same-view",
    test: (f) => (f.got && sameView(f.gold.start, f.got, f.ops) ? "same-view: another order of operations or of a list" : undefined),
  },
  {
    // "Show trusts" on a view with filters replaces them (ADR 0017); gold that adds to them needs "also" or "only those".
    cause: "gold-unreachable",
    test: (f) => {
      const rest = withoutReplacement(f);
      return rest && sameView(f.gold.start, rest, f.ops, true)
        ? "filters-kept: gold adds to the view's filters, and the words don't say to keep them"
        : undefined;
    },
  },
  {
    cause: "gold-unreachable",
    test: (f) =>
      f.got && sameView(f.gold.start, f.got, f.ops, true) ? "one-value-list: gold writes one value as a list, GridCue as “is”" : undefined,
  },
  {
    cause: "clause-misaligned",
    test: (f) => {
      const part = f.labelled.parts.find((p) => p.operations === null && ALIGNMENT.has(p.reason ?? ""));
      return part ? `${part.reason}: part ${part.clause}` : undefined;
    },
  },
  { cause: "gold-unreachable", test: (f) => (f.clash ? `name-clash: ${f.clash}` : undefined) },
  {
    cause: "gold-unreachable",
    test: (f) =>
      filtersOf(f.ops).some((p) =>
        [...valuesOf(p), ...(p.value && typeof p.value === "object" && !Array.isArray(p.value) ? Object.values(p.value) : [])].some(
          (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}T/.test(v),
        ),
      )
        ? "time-of-day: a filter on a time of day; GridCue reads days"
        : undefined,
  },
  {
    cause: "gold-unreachable",
    test: (f) =>
      filtersOf(f.ops).some((p) =>
        valuesOf(p).some((v) => typeof v === "string" && v !== v.toLowerCase() && f.labelled.utterance.includes(`"${v}"`)),
      )
        ? "quoted-capitals: quoted text with capitals; GridCue reads the request in lower case"
        : undefined,
  },
  {
    cause: "gold-unreachable",
    test: (f) =>
      filtersOf(f.ops).some((p) => Array.isArray(p.value) && new Set(p.value).size < p.value.length)
        ? "duplicate-values: the gold lists one value twice"
        : undefined,
  },
  {
    cause: "compiler-limit",
    test: (f) =>
      f.ops.some((op) => op.type === "columns.order")
        ? "column-order: the compiler orders columns only when it shows only some"
        : undefined,
  },
  {
    // A part whose words hold two changes, other than the two a grammar fuses on purpose ("top 5 by cost", "with a and b").
    cause: "gold-unreachable",
    test: (f) => {
      const joined = f.labelled.parts.find((p) => {
        const ops = (p.operations ?? []).map((i) => f.ops[i] as ViewOperation);
        if (ops.length < 2) return false;
        const types = new Set(ops.map((op) => op.type));
        const topN = types.size === 2 && types.has("sort.set") && types.has("limit.set");
        return !topN && !(types.size === 1 && types.has("filter.add"));
      });
      return joined ? `one-part: part ${joined.clause} holds two changes GridCue reads as one part` : undefined;
    },
  },
  {
    cause: "compiler-limit",
    test: (f) =>
      f.ops.some((op) => op.type === "sort.set" && new Set(op.sorts.map((s) => s.direction)).size > 1)
        ? "one-direction: the compiler gives every column of a part's sort one direction"
        : undefined,
  },
  {
    cause: "compiler-limit",
    test: (f) => {
      const neq = filtersOf(f.ops).find((p) => p.operator === "neq" && kindOf(f, p.columnId) === "enum");
      if (!neq || !f.got) return undefined;
      const read = filtersOf(f.got).find((p) => p.columnId === neq.columnId);
      if (read?.operator === "in") return "exclusion-as-in: leaving a value out is read as every other value";
      if (read?.operator === "eq" && read.value === neq.value) return "isnt-read-as-is: “isn't <value>” is read as the value";
      return undefined;
    },
  },
  {
    cause: "compiler-limit",
    test: (f) => {
      if (!f.got) return undefined;
      const levels = (ops: readonly ViewOperation[], type: string) =>
        ops.flatMap((op) =>
          op.type === "sort.set" && type === "sort.set"
            ? [op.sorts.map((s) => s.columnId)]
            : op.type === "group.set" && type === "group.set"
              ? [op.columnIds]
              : [],
        );
      for (const type of ["sort.set", "group.set"]) {
        const [want] = levels(f.ops, type);
        const [had] = levels(f.got, type);
        if (want && had && !isDeepStrictEqual(want, had) && isDeepStrictEqual([...want].sort(), [...had].sort())) {
          return "level-order: a column the provider picked is put after one the Mentions named, whatever the word order";
        }
      }
      return undefined;
    },
  },
  {
    cause: "gold-unreachable",
    test: (f) => {
      const listed = filtersOf(f.ops).find((p) => p.operator === "in" && kindOf(f, p.columnId) === "string");
      const read = listed && filtersOf(f.got ?? []).find((p) => p.columnId === listed.columnId);
      return read?.operator === "contains" ? "text-list: “is” and quoted text on a text column is read as containing" : undefined;
    },
  },
  {
    cause: "gold-unreachable",
    test: (f) => {
      const hit = WORD_QUESTIONS.find(([re]) => re.test(f.prompt));
      return hit ? `unread-words: ${hit[1]}` : undefined;
    },
  },
  {
    // A size or age word ("earliest first") sorts only a column that holds a size; beside another, GridCue asks.
    cause: "gold-unreachable",
    test: (f) => {
      if (f.prompt !== "Which column should be sorted by?") return undefined;
      const sort = f.ops.find((op) => op.type === "sort.set");
      const sizeless = sort?.type === "sort.set" && sort.sorts.some((s) => !SIZED_KINDS.has(kindOf(f, s.columnId) ?? ""));
      return sizeless && SIZE_WORDS.test(f.labelled.utterance.toLowerCase())
        ? "unread-words: size-word: a size or age word on a sort with a column that holds no size"
        : undefined;
    },
  },
  {
    // "I'm not sure what to do with “…”" for words a form GridCue doesn't read leaves behind.
    cause: "gold-unreachable",
    test: (f) => {
      const words = /^I'm not sure what to do with “([^”]*)”/.exec(f.prompt)?.[1];
      if (words === undefined) return undefined;
      const asked = opsOfAskedPart(f) ?? [];
      if (/^(?:to|empty|blank|missing)$/.test(words)) return `unread-words: unplaced: “${words}” beside a form GridCue reads`;
      if (/^columns?$/.test(words)) return `unread-words: column-word: “${words}” after names in a form GridCue doesn't read`;
      if (asked.some((op) => op.type === "limit.set") || /\b(?:rows?|first \d+)\b/.test(words))
        return "unread-words: count: a count GridCue doesn't read there, or a later change undoes (ADR 0027)";
      if (filtersOf(asked).some((p) => p.operator === "isEmpty" || p.operator === "isNotEmpty"))
        return `unread-words: empty-form: “${words}” in an empty or filled-in form GridCue doesn't read`;
      return undefined;
    },
  },
  {
    // A part that asks only for changes no question family covers, in words code doesn't read.
    cause: "gold-unreachable",
    test: (f) => {
      if (!/^I'm not sure what to change for/.test(f.prompt) && !/^What should “.*” filter on\?/.test(f.prompt)) return undefined;
      const asked = opsOfAskedPart(f);
      if (asked && asked.length > 0 && asked.every((op) => NO_FAMILY.has(op.type)))
        return `unread-words: ${asked[0]?.type}: words for it GridCue doesn't read`;
      if (asked && filtersOf(asked).some((p) => p.operator === "isEmpty" || p.operator === "isNotEmpty"))
        return "unread-words: empty-form: an empty or filled-in form GridCue doesn't read";
      return undefined;
    },
  },
  {
    // "Meters having a tariff of X": "having a" before a column is GridCue's "is not empty" form, so the plan adds it.
    cause: "gold-unreachable",
    test: (f) => {
      const added = filtersOf(f.got ?? []).find(
        (p) => p.operator === "isNotEmpty" && !filtersOf(f.ops).some((g) => g.columnId === p.columnId && g.operator === "isNotEmpty"),
      );
      return added && /\b(?:having|has|have) an? \b/i.test(f.labelled.utterance)
        ? "unread-words: has-a: “having a X” read as “X is not empty” beside the value the gold asks for"
        : undefined;
    },
  },
  {
    cause: "gold-unreachable",
    test: (f) => {
      const q = f.labelled.questions.find((x) => x.label === null && x.reason === "unreachable");
      return q ? `no-answer: no answer to ${q.id} gives the gold` : undefined;
    },
  },
];

/** The cause class of a miss, and what in particular (`key: words`). */
export const classifyMiss = (facts: MissFacts): { cause: Cause; why: string } => {
  const { gold } = facts;
  const f: Facts = {
    ...facts,
    ops: gold.kind === "operations" || gold.kind === "reset" ? (gold.operations as ViewOperation[]) : [],
    got: facts.status === "ready" && facts.plan ? facts.plan.operations : undefined,
    prompt: facts.plan?.clarifications[0]?.prompt ?? "",
  };
  for (const { cause, test } of TESTS) {
    const why = test(f);
    if (why) return { cause, why };
  }
  return { cause: "label-wrong", why: "unexplained" };
};

/**
 * Words the core Mentions read as one name that the gold says are part of another: a value's name inside a column's
 * ("proposal" in the alias "proposal sent"), or a column's inside a value's. GridCue then reads both, and no answers
 * can take the inner name back. Undefined when there is none.
 */
export const nameClash = (rendered: Rendered, drawn: DrawnSchema): string | undefined => {
  const input = normalize(rendered.utterance);
  // The columns the Controller offers the Mentions: every column a User may name (`isExposed` in core).
  const exposed = drawn.schema.columns.filter((c) => c.sensitivity !== "restricted" && c.exposeToProvider !== false);
  const found = matchMentions(input.clauses, exposed, { rowNoun: drawn.schema.rowNoun });
  const placed = placeClauses(rendered.utterance, { utterance: input.text, clauses: input.clauses });
  const goldNames = rendered.spans.flatMap((s) => [
    ...s.columns.map((m) => ({ range: m.range, columnId: m.columnId, valueIds: undefined as string[] | undefined })),
    ...s.values.map((m) => ({ range: m.range, columnId: m.columnId, valueIds: m.valueIds })),
  ]);
  for (const m of found) {
    const offsets = placed.get(m.clauseIndex)?.offsets;
    const start = offsets?.[m.start];
    const end = offsets?.[m.end - 1];
    if (start === undefined || end === undefined) continue;
    for (const g of goldNames) {
      if (start < g.range.start || end + 1 > g.range.end) continue;
      const same = g.columnId === m.columnId && (m.valueId === undefined ? g.valueIds === undefined : !!g.valueIds?.includes(m.valueId));
      if (same) continue;
      const inner = m.valueId === undefined ? `column ${m.columnId}` : `value ${m.columnId}.${m.valueId}`;
      const outer = g.valueIds === undefined ? `column ${g.columnId}` : `a value of ${g.columnId}`;
      return `“${rendered.utterance.slice(start, end + 1)}” is read as ${inner}, inside the name of ${outer}`;
    }
  }
  return undefined;
};
