import type { ColumnDescriptor, FilterPredicate, SortSpec, ViewOperation, ViewState } from "gridcue";
import type { GoldSpan } from "../grammar";
import { amountText, dayOf, dayRangeText, quotable, rangeText } from "./literals";
import { Buf, type Env, Phrase } from "./phrase";

/** Words for one piece of the utterance: its text, and the spans (local to it) of the gold operations it asks for. */
export interface Unit {
  text: string;
  spans: GoldSpan[];
}

type Filter = Extract<ViewOperation, { type: "filter.add" }>;
type Sort = Extract<ViewOperation, { type: "sort.set" }>;
type Group = Extract<ViewOperation, { type: "group.set" }>;

const NUMERIC = new Set(["number", "currency", "percent"]);
const TIMED = new Set(["date", "datetime"]);

const NUMBER_COMPARE: Record<string, readonly string[]> = {
  gt: ["over", "above", "greater than", "more than", "higher than", "exceeding", ">"],
  gte: ["at least", "at or above", "greater than or equal to", "no less than", "not less than", ">="],
  lt: ["under", "below", "less than", "lower than", "smaller than", "<"],
  lte: ["at most", "at or below", "less than or equal to", "no more than", "up to", "<="],
  eq: ["exactly", "equal to", "equals", "="],
  neq: ["not equal to", "other than", "anything but", "not exactly"],
};
const DAY_COMPARE: Record<string, readonly string[]> = {
  gt: ["after"],
  gte: ["on or after", "since"],
  lt: ["before"],
  lte: ["on or before", "up to"],
  eq: ["on"],
};
/** Comparison words that read without "is" in front: symbols, and verbs. */
const BARE_COMPARE = new Set([">", ">=", "<", "<=", "=", "equals", "since"]);

/** The verbs a request to narrow the rows starts with. */
const filterVerb = (env: Env): string =>
  env.dice.weighted([
    ["show", 40],
    ["show me", 8],
    ["only", 14],
    ["keep", 10],
    ["list", 8],
    ["display", 5],
    ["filter to", 7],
    ["find", 4],
    ["give me", 4],
  ] as const);

/** Whether `kind`'s condition reads after "with": "with weight over 500". The rest need "where". */
const readsAfterWith = (col: ColumnDescriptor, pred: FilterPredicate): boolean => {
  if (pred.operator === "isEmpty" || pred.operator === "isNotEmpty") return true;
  if (col.kind === "boolean") return true;
  if (col.kind === "enum") return false;
  if (col.kind === "string") return pred.operator === "contains" || pred.operator === "startsWith";
  return pred.operator !== "in";
};

/**
 * The values of a list as the words will name them: a Value Group that the list covers whole is one name, and the rest
 * are named one by one. Mostly. A list of one stays one value.
 */
const valueChunks = (env: Env, columnId: string, ids: readonly string[]): string[][] => {
  const column = env.names.column(columnId);
  const covered = new Set<string>();
  const chunks: string[][] = [];
  if (ids.length > 1 && env.dice.chance(0.75)) {
    const groups = [...(column.valueGroups ?? [])].filter((g) => g.values.length > 1).sort((a, b) => b.values.length - a.values.length);
    for (const g of groups) {
      if (g.values.every((v) => ids.includes(v) && !covered.has(v)) && env.names.groupNames(columnId, g.values)) {
        chunks.push([...g.values]);
        for (const v of g.values) covered.add(v);
      }
    }
  }
  for (const id of ids) if (!covered.has(id)) chunks.push([id]);
  return chunks;
};

/** Whether every chunk has a name of its own, so the words need no column beside them. */
const chunksAreClean = (env: Env, columnId: string, chunks: readonly string[][]): boolean =>
  chunks.every((c) => {
    const book = c.length > 1 ? env.names.groupNames(columnId, c) : env.names.valueNames(columnId, c[0] as string);
    return !!book && book.clean > 0;
  });

/**
 * Writes a filter's condition ("weight over 500", "state is rail") into the phrase. Returns false when it can't be
 * written so that GridCue reads the literal back.
 */
const writeCondition = (p: Phrase, pred: FilterPredicate, mode: "with" | "where"): boolean => {
  const { dice, names } = p.env;
  const col = names.column(pred.columnId);
  const where = mode === "where";
  const op = pred.operator;

  if (op === "isEmpty" || op === "isNotEmpty") {
    if (!where) {
      if (op === "isEmpty") {
        const form = dice.pick(["no", "no", "an empty", "a blank", "a missing"] as const);
        p.say(`${form} `);
        p.column(col.id);
      } else if (dice.chance(0.6)) {
        p.say("a ");
        p.column(col.id);
      } else {
        p.column(col.id);
        p.say(" filled in");
      }
      return true;
    }
    p.column(col.id);
    p.say(` is ${dice.pick(op === "isEmpty" ? ["empty", "blank", "missing", "not set"] : ["not empty", "not blank", "filled in", "set"])}`);
    return true;
  }

  if (col.kind === "boolean") {
    const yes = pred.value === true;
    if (!where) {
      if (!yes) p.say("no ");
      p.column(col.id);
      return true;
    }
    p.column(col.id);
    p.say(` is ${dice.pick(yes ? ["true", "yes"] : ["false", "no"])}`);
    return true;
  }

  if (NUMERIC.has(col.kind) || TIMED.has(col.kind)) {
    const timed = TIMED.has(col.kind);
    if (op === "between") {
      const range = pred.value as { min: number | string; max: number | string };
      const made = timed
        ? dayRangeText(String(range.min), String(range.max), dice.below(4))
        : rangeText(col.kind, Number(range.min), Number(range.max), dice.below(5));
      if (!made) return false;
      p.column(col.id);
      p.say(where ? " is " : " ");
      const at = made.text.indexOf(made.a);
      const bAt = made.text.indexOf(made.b, at + made.a.length);
      p.say(made.text.slice(0, at));
      p.literal(made.a, timed ? dayOf(String(range.min)) : Number(range.min), "min");
      p.say(made.text.slice(at + made.a.length, bAt));
      p.literal(made.b, timed ? dayOf(String(range.max)) : Number(range.max), "max");
      p.say(made.text.slice(bAt + made.b.length));
      return true;
    }
    const table = timed ? DAY_COMPARE : NUMBER_COMPARE;
    const words = table[op];
    if (!words || pred.value === undefined) return false;
    const written = timed ? dayOf(String(pred.value)) : amountText(col.kind, Number(pred.value), dice.below(8));
    if (written === undefined) return false;
    const gold = timed ? written : Number(pred.value);
    // "500 or more", "2026-03-01 or later": a trailing comparison, for the two that have one.
    if ((op === "gte" || op === "lte") && dice.chance(0.15)) {
      p.column(col.id);
      p.say(where ? " is " : " of ");
      p.literal(written, gold, "value");
      p.say(timed ? (op === "gte" ? " or later" : " or earlier") : op === "gte" ? " or more" : " or less");
      return true;
    }
    const word = dice.pick(words);
    p.column(col.id);
    p.say(where && !BARE_COMPARE.has(word) ? ` is ${word} ` : ` ${word} `);
    p.literal(written, gold, "value");
    return true;
  }

  if (col.kind === "string") {
    const texts = (Array.isArray(pred.value) ? pred.value : [pred.value]).map((v) => String(v));
    if (texts.length === 0 || !texts.every(quotable)) return false;
    const quoted = (text: string) => () => p.literal(`"${text}"`, text, "value");
    if (op === "contains") {
      p.column(col.id);
      p.say(where ? dice.pick([" contains ", " includes "]) : dice.pick([" containing ", " with "]));
      quoted(texts[0] as string)();
    } else if (op === "startsWith") {
      p.column(col.id);
      p.say(where ? dice.pick([" starts with ", " begins with "]) : dice.pick([" starting with ", " beginning with "]));
      quoted(texts[0] as string)();
    } else if (op === "eq") {
      p.column(col.id);
      p.say(dice.pick([" is exactly ", " equals ", " is exactly ", " = "]));
      quoted(texts[0] as string)();
    } else if (op === "neq") {
      p.column(col.id);
      p.say(dice.pick([" is not ", " isn't ", " is not exactly "]));
      quoted(texts[0] as string)();
    } else if (op === "in") {
      p.column(col.id);
      p.say(dice.pick([" is one of ", " is either ", " is "]));
      p.list(texts.map(quoted), "or");
    } else return false;
    return true;
  }

  // Enum columns, with a value, several values or a Value Group.
  const ids = (Array.isArray(pred.value) ? pred.value : [pred.value]).map((v) => String(v));
  const unique = [...new Set(ids)];
  const writeValues = () => {
    const chunks = valueChunks(p.env, col.id, unique);
    p.list(
      chunks.map((c) => () => p.value(col.id, c)),
      dice.chance(0.8) ? "or" : "and",
    );
  };
  if (op === "eq") {
    p.column(col.id);
    p.say(dice.pick([" is ", " is ", " equals ", " is exactly "]));
    p.value(col.id, unique);
    return true;
  }
  if (op === "neq") {
    p.column(col.id);
    p.say(dice.pick([" is not ", " isn't ", " is anything but "]));
    p.value(col.id, unique);
    return true;
  }
  if (op === "in") {
    p.column(col.id);
    p.say(dice.pick([" is ", " is either ", " is one of ", " is "]));
    writeValues();
    return true;
  }
  return false;
};

const enumValueIds = (pred: FilterPredicate): string[] => [
  ...new Set((Array.isArray(pred.value) ? pred.value : [pred.value]).map((v) => String(v))),
];

/** One filter, written as its own unit. */
const filterUnit = (env: Env, op: Filter, index: number): Unit | undefined => {
  const { dice, names } = env;
  const pred = op.predicate;
  const col = names.column(pred.columnId);
  const p = new Phrase(env, index);
  const verb = filterVerb(env);
  let chunks: string[][] = [];
  const clean = () => chunksAreClean(env, col.id, chunks);
  const writeIds = (joiner: "and" | "or" = "or") =>
    p.list(
      chunks.map((c) => () => p.value(col.id, c)),
      joiner,
    );

  p.begin();
  if (col.kind === "enum" && (pred.operator === "eq" || pred.operator === "in" || pred.operator === "neq")) {
    const ids = enumValueIds(pred);
    chunks = valueChunks(env, col.id, ids);
    const frame = dice.weighted([
      ["valueFirst", pred.operator === "neq" ? 0 : 36],
      ["where", 30],
      ["that", pred.operator === "in" ? 0 : 8],
      ["except", pred.operator === "neq" ? 40 : 0],
      ["exclude", pred.operator === "neq" ? 18 : 0],
    ] as const);
    if (frame === "valueFirst" && clean()) {
      p.say(`${verb} `);
      writeIds();
      p.say(" ");
      p.rowsOrGeneric();
    } else if (frame === "that" && clean()) {
      p.say(`${verb} `);
      p.rowsOrGeneric();
      p.say(" that are ");
      writeIds();
    } else if (frame === "except" && clean()) {
      p.say(`${verb} `);
      p.rowsOrGeneric();
      p.say(` ${dice.pick(["except", "other than", "but not", "excluding"])} `);
      writeIds();
    } else if (frame === "exclude" && clean()) {
      p.say(dice.pick(["exclude", "hide", "remove"]));
      p.say(" the ");
      writeIds("and");
      p.say(" ");
      p.rowsOrGeneric();
    } else {
      p.say(`${verb} `);
      p.rowsOrGeneric();
      p.say(" where ");
      if (!writeCondition(p, pred, "where")) return undefined;
    }
  } else {
    const mode = readsAfterWith(col, pred) && dice.chance(0.6) ? "with" : "where";
    const shape = dice.weighted([
      ["noun", 70],
      ["bare", 18],
      ["filterTo", 12],
    ] as const);
    if (shape === "bare" && mode === "with") {
      p.say(`${verb} `);
      if (!writeCondition(p, pred, "with")) return undefined;
    } else if (shape === "filterTo") {
      p.say("filter to ");
      p.rowsOrGeneric();
      p.say(mode === "with" ? " with " : " where ");
      if (!writeCondition(p, pred, mode)) return undefined;
    } else {
      p.say(`${verb} `);
      p.rowsOrGeneric();
      p.say(mode === "with" ? " with " : " where ");
      if (!writeCondition(p, pred, mode)) return undefined;
    }
  }
  p.end();
  return { text: p.text, spans: [p.span()] };
};

/** Two or three filters in one clause: "show shipments with weight over 500 and freight cost under $2k". */
export const fusedFilters = (env: Env, ops: Array<{ op: Filter; index: number }>): Unit | undefined => {
  const buf = new Buf();
  const cols = ops.map(({ op }) => env.names.column(op.predicate.columnId));
  if (!ops.every(({ op }, i) => readsAfterWith(cols[i] as ColumnDescriptor, op.predicate))) return undefined;
  buf.text += `${filterVerb(env)} ${env.proper ? (env.names.rowNouns ?? "rows") : (env.names.rowNouns ?? "rows").toLowerCase()} with `;
  const phrases = ops.map(({ index }) => new Phrase(env, index, buf));
  const spans: GoldSpan[] = [];
  for (let i = 0; i < ops.length; i++) {
    const p = phrases[i] as Phrase;
    if (i > 0) buf.text += env.dice.pick([" and ", " and ", ", "]);
    p.begin();
    if (!writeCondition(p, (ops[i] as { op: Filter }).op.predicate, "with")) return undefined;
    p.end();
    spans.push(p.span());
  }
  return { text: buf.text, spans };
};

/** What a sort direction is called for a kind of column. */
const directionWords = (col: ColumnDescriptor, dir: "asc" | "desc", env: Env): string => {
  const { dice } = env;
  if (NUMERIC.has(col.kind)) {
    return dir === "desc"
      ? dice.pick([
          "descending",
          "largest first",
          "highest first",
          "biggest first",
          "high to low",
          "from high to low",
          "largest to smallest",
        ])
      : dice.pick(["ascending", "smallest first", "lowest first", "low to high", "from low to high", "smallest to largest"]);
  }
  if (TIMED.has(col.kind)) {
    return dir === "desc"
      ? dice.pick(["newest first", "latest first", "most recent first", "descending", "newest to oldest"])
      : dice.pick(["oldest first", "earliest first", "ascending", "oldest to newest"]);
  }
  if (col.kind === "boolean") return dir === "desc" ? "descending" : "ascending";
  return dir === "desc"
    ? dice.pick(["Z to A", "descending", "Z to A", "Z to A"])
    : dice.pick(["A to Z", "alphabetically", "ascending", "A to Z"]);
};

const sameSort = (a: SortSpec, b: SortSpec) => a.columnId === b.columnId && a.direction === b.direction;
const extension = <T>(current: readonly T[], next: readonly T[], same: (a: T, b: T) => boolean): boolean =>
  current.length > 0 && next.length > current.length && current.every((c, i) => same(c, next[i] as T));

const ALSO = ["also", "also", "additionally", "now also"] as const;

const sortUnit = (env: Env, op: Sort, index: number, start: ViewState): Unit => {
  const { dice, names } = env;
  const p = new Phrase(env, index);
  p.begin();
  if (op.sorts.length === 0) {
    const form = dice.weighted([
      ["clear the sort", 25],
      ["clear the sorting", 15],
      ["remove the sorting", 15],
      ["remove the sort", 10],
      ["remove all sorting", 10],
      ["drop the sort", 5],
      ["unsort", 8],
      ["clear sorting", 12],
    ] as const);
    p.cue(form, "clear");
    p.end();
    return { text: p.text, spans: [p.span()] };
  }
  const adding = extension(start.sorts, op.sorts, sameSort);
  const written = adding && dice.chance(0.85) ? op.sorts.slice(start.sorts.length) : op.sorts;
  const addedOnly = written.length < op.sorts.length;
  const item = (s: SortSpec, withDirection: boolean) => () => {
    const col = names.column(s.columnId);
    p.column(s.columnId);
    if (withDirection) {
      p.say(dice.chance(0.3) ? ", " : " ");
      p.directionWord(directionWords(col, s.direction, env), s.direction);
    }
  };
  const explicit = (s: SortSpec) => s.direction === "desc" || dice.chance(0.85);
  const items = (): void => {
    const uniform = written.length > 1 && written.every((s) => s.direction === (written[0] as SortSpec).direction);
    if (uniform && dice.chance(0.4)) {
      p.columnList(written.map((s) => s.columnId));
      p.say(" ");
      p.directionWord(
        directionWords(names.column((written[0] as SortSpec).columnId), (written[0] as SortSpec).direction, env),
        (written[0] as SortSpec).direction,
      );
      return;
    }
    if (written.length === 2 && !addedOnly && dice.chance(0.25)) {
      // The inner level first, with wording that may put it inside the outer: "sort by weight within carrier".
      const [outer, inner] = written as [SortSpec, SortSpec];
      item(inner, explicit(inner))();
      p.say(" ");
      p.cue(dice.pick(["within", "inside", "in each", "for each", "per"]), "reversal");
      p.say(" ");
      item(outer, explicit(outer))();
      return;
    }
    if (written.length > 1 && dice.chance(0.06)) {
      written.forEach((s, i) => {
        if (i > 0) p.say(", then by ");
        item(s, explicit(s))();
      });
      return;
    }
    p.list(written.map((s) => item(s, explicit(s))));
  };
  const verb = dice.pick(["sort", "sort", "sort", "order", "rank"]);
  const nounFrame = dice.chance(0.3);
  if (adding) {
    const form = dice.weighted([
      ["also", addedOnly ? 40 : 15],
      ["aswell", addedOnly ? 30 : 15],
      ["add", addedOnly ? 20 : 0],
      ["plain", addedOnly ? 0 : 50],
    ] as const);
    if (form === "also") {
      p.cue(dice.pick(ALSO), "adds");
      p.say(` ${verb} by `);
      items();
    } else if (form === "aswell") {
      p.say(`${verb} by `);
      items();
      p.say(" ");
      p.cue(dice.pick(["as well", "too"]), "adds");
    } else if (form === "add") {
      p.cue("add", "adds");
      p.say(" ");
      items();
      p.say(" as ");
      p.cue(dice.pick(["another", "a second"]), "adds");
      p.say(" sort");
    } else {
      p.say(`${verb} by `);
      items();
    }
  } else {
    const replacing = start.sorts.length > 0 && dice.chance(0.15);
    if (nounFrame && verb !== "order") {
      p.say(`${verb} `);
      p.rowsOrGeneric();
      p.say(" by ");
    } else p.say(`${verb} by `);
    items();
    if (replacing) {
      p.say(" ");
      p.cue("instead", "adds");
    }
  }
  p.end();
  return { text: p.text, spans: [p.span()] };
};

const limitUnit = (env: Env, op: Extract<ViewOperation, { type: "limit.set" }>, index: number): Unit => {
  const { dice } = env;
  const p = new Phrase(env, index);
  p.begin();
  if (op.count === null) {
    p.cue(
      dice.weighted([
        ["show every row", 40],
        ["show all rows", 15],
        ["remove the count", 15],
        ["no count", 8],
        ["show every row again", 10],
        ["remove the limit", 12],
      ] as const),
      "clear",
    );
  } else {
    const n = op.count;
    const shown = n >= 1000 && dice.chance(0.5) ? n.toLocaleString("en-US") : String(n);
    const form = dice.weighted([
      ["show only the first N rows", 45],
      ["only the first N rows", 20],
      ["show the first N rows", 12],
      ["limit it to N rows", 8],
      ["just the first N", 6],
      ["only N rows", 9],
    ] as const);
    const at = form.indexOf("N");
    p.say(form.slice(0, at));
    p.literal(shown, n, "count");
    p.say(form.slice(at + 1));
  }
  p.end();
  return { text: p.text, spans: [p.span()] };
};

/** "Top 5 shipments by freight cost": a sort of one column and the count that follows it, in one clause. */
export const topN = (
  env: Env,
  sortOp: Sort,
  sortIndex: number,
  limitOp: Extract<ViewOperation, { type: "limit.set" }>,
  limitIndex: number,
): Unit | undefined => {
  const sorts = sortOp.sorts;
  const count = limitOp.count;
  if (sorts.length !== 1 || count === null || count >= 1000) return undefined;
  const s = sorts[0] as SortSpec;
  const col = env.names.column(s.columnId);
  if (!NUMERIC.has(col.kind) && !TIMED.has(col.kind)) return undefined;
  const buf = new Buf();
  const limit = new Phrase(env, limitIndex, buf);
  const sort = new Phrase(env, sortIndex, buf);
  // The ranking word carries the direction, and the count follows it.
  const word = s.direction === "desc" ? env.dice.pick(["top", "top", "largest", "biggest"]) : "smallest";
  buf.text += `${env.dice.pick(["show the ", "show ", "list the ", ""])}`;
  limit.begin();
  limit.directionWord(word, s.direction);
  limit.say(" ");
  limit.literal(String(count), count, "count");
  limit.end();
  buf.text += " ";
  sort.begin();
  if (sort.rowNouns()) sort.say(" ");
  sort.say("by ");
  sort.column(s.columnId);
  sort.end();
  return { text: buf.text, spans: [sort.span(), limit.span()] };
};

const groupUnit = (env: Env, op: Group, index: number, start: ViewState): Unit => {
  const { dice } = env;
  const p = new Phrase(env, index);
  p.begin();
  const ids = op.columnIds;
  if (ids.length === 0) {
    p.cue(
      dice.weighted([
        ["ungroup", 25],
        ["clear the grouping", 25],
        ["remove the grouping", 20],
        ["remove grouping", 8],
        ["ungroup the rows", 10],
        ["clear grouping", 12],
      ] as const),
      "clear",
    );
    p.end();
    return { text: p.text, spans: [p.span()] };
  }
  const adding = extension(start.groupBy, ids, (a, b) => a === b);
  const written = adding && dice.chance(0.85) ? ids.slice(start.groupBy.length) : ids;
  const addedOnly = written.length < ids.length;
  const verb = dice.weighted([
    ["group", 85],
    ["bucket", 5],
    ["cluster", 5],
    ["break out", 5],
  ] as const);
  const lead = (): void => {
    if (dice.chance(0.3)) {
      p.say(`${verb} `);
      p.say("the ");
      p.rowsOrGeneric();
      p.say(" by ");
    } else p.say(`${verb} by `);
  };
  const levels = (): void => {
    if (written.length === 2 && !addedOnly) {
      const [outer, inner] = written as [string, string];
      if (dice.chance(0.5)) {
        p.column(inner);
        p.say(" ");
        p.cue(dice.pick(["within", "inside", "in each", "for each", "per", "nested in", "under"]), "reversal");
        p.say(" ");
        p.column(outer);
      } else {
        p.column(outer);
        p.say(dice.pick([" and ", ", ", " followed by ", ", and "]));
        p.column(inner);
      }
      return;
    }
    p.columnList(written);
  };
  if (adding) {
    const form = dice.weighted([
      ["also", addedOnly ? 45 : 15],
      ["aswell", addedOnly ? 30 : 15],
      ["add", addedOnly ? 25 : 0],
      ["plain", addedOnly ? 0 : 50],
    ] as const);
    if (form === "also") {
      p.cue(dice.pick(ALSO), "adds");
      p.say(" ");
      lead();
      levels();
    } else if (form === "aswell") {
      lead();
      levels();
      p.say(" ");
      p.cue(dice.pick(["as well", "too"]), "adds");
    } else if (form === "add") {
      p.cue("add", "adds");
      p.say(" ");
      levels();
      p.say(" as ");
      p.cue(dice.pick(["another", "a second"]), "adds");
      p.say(dice.pick([" grouping", " group level", " level of grouping"]));
    } else {
      lead();
      levels();
    }
  } else {
    lead();
    levels();
    if (start.groupBy.length > 0 && dice.chance(0.15)) {
      p.say(" ");
      p.cue("instead", "adds");
    }
  }
  p.end();
  return { text: p.text, spans: [p.span()] };
};

const columnsUnit = (env: Env, op: Extract<ViewOperation, { type: "columns.show" | "columns.hide" }>, index: number): Unit => {
  const { dice } = env;
  const p = new Phrase(env, index);
  const hide = op.type === "columns.hide";
  const ids = op.columnIds;
  p.begin();
  const one = ids.length === 1;
  const form = dice.weighted([
    ["verb", 50],
    ["theColumn", 25],
    ["alt", 25],
  ] as const);
  if (form === "theColumn") {
    p.say(hide ? dice.pick(["hide the ", "hide the ", "remove the "]) : dice.pick(["show the ", "add the ", "show the "]));
    p.columnList(ids);
    p.say(one ? " column" : " columns");
  } else if (form === "alt") {
    if (hide) {
      p.say(dice.pick(["drop ", "hide away ", "don't show "]));
      p.columnList(ids);
    } else {
      p.say(dice.pick(["unhide ", "bring back ", "show me "]));
      p.columnList(ids);
    }
  } else {
    p.say(hide ? "hide " : "show ");
    p.columnList(ids);
  }
  p.end();
  return { text: p.text, spans: [p.span()] };
};

const orderUnit = (env: Env, op: Extract<ViewOperation, { type: "columns.order" }>, index: number): Unit => {
  const { dice } = env;
  const p = new Phrase(env, index);
  p.begin();
  const form = dice.weighted([
    ["put {c} first", 30],
    ["move {c} to the front", 22],
    ["put {c} at the front", 10],
    ["move {c} to the left", 12],
    ["bring {c} to the front", 10],
    ["put {c} to the left", 8],
    ["move {c} first", 8],
  ] as const);
  const at = form.indexOf("{c}");
  p.say(form.slice(0, at));
  p.columnList(op.columnIds);
  p.say(form.slice(at + 3));
  p.end();
  return { text: p.text, spans: [p.span()] };
};

const pinUnit = (env: Env, op: Extract<ViewOperation, { type: "columns.pin" }>, index: number): Unit => {
  const { dice } = env;
  const p = new Phrase(env, index);
  p.begin();
  if (op.position === "none") {
    p.say(dice.pick(["unpin ", "unpin ", "unpin the "]));
    if (op.columnIds.length === 0) p.say("everything");
    else p.columnList(op.columnIds);
  } else if (dice.chance(0.2)) {
    p.say("freeze the ");
    p.columnList(op.columnIds);
    p.say(op.columnIds.length === 1 ? " column" : " columns");
    if (op.position === "end") p.say(" to the right");
  } else {
    p.say("pin ");
    p.columnList(op.columnIds);
    if (op.position === "end") p.say(dice.pick([" to the right", " to the right", " to the end"]));
    else if (dice.chance(0.4)) p.say(dice.pick([" to the left", " to the left", " to the start"]));
  }
  p.end();
  return { text: p.text, spans: [p.span()] };
};

const totalUnit = (env: Env, op: Extract<ViewOperation, { type: "aggregation.set" }>, index: number): Unit => {
  const { dice } = env;
  const p = new Phrase(env, index);
  p.begin();
  if (op.aggregations.length === 0) {
    p.cue(dice.pick(["remove the totals", "clear the totals", "no totals"]), "clear");
  } else {
    const words: Record<string, readonly string[]> = {
      sum: ["total", "show the total of", "sum of"],
      avg: ["average", "show the average of", "show the average"],
      min: ["show the minimum of", "show the lowest"],
      max: ["show the maximum of", "show the highest"],
      count: ["show the count of", "count"],
    };
    p.list(
      op.aggregations.map((a) => () => {
        p.say(`${dice.pick(words[a.function] ?? ["total"])} `);
        p.column(a.columnId);
      }),
    );
  }
  p.end();
  return { text: p.text, spans: [p.span()] };
};

const densityUnit = (env: Env, op: Extract<ViewOperation, { type: "density.set" }>, index: number): Unit => {
  const { dice } = env;
  const p = new Phrase(env, index);
  p.begin();
  const d = op.density;
  p.say(
    dice.pick([
      `${d} view`,
      `${d} rows`,
      `${d} density`,
      `use ${d} density`,
      `switch to ${d} view`,
      `show ${d} rows`,
      `make the view ${d}`,
      `make the rows ${d}`,
    ]),
  );
  p.end();
  return { text: p.text, spans: [p.span()] };
};

const resetUnit = (env: Env, index: number): Unit => {
  const { dice } = env;
  const p = new Phrase(env, index);
  p.begin();
  p.cue(
    dice.weighted([
      ["reset the view", 30],
      ["reset everything", 15],
      ["reset all", 10],
      ["reset to default", 10],
      ["reset back to normal", 5],
      ["clear everything", 10],
      ["reset the grid", 8],
      ["restore the default view", 6],
      ["go back to the default view", 6],
    ] as const),
    "reset",
  );
  p.end();
  return { text: p.text, spans: [p.span()] };
};

const filterClearUnit = (env: Env, index: number): Unit => {
  const { dice } = env;
  const p = new Phrase(env, index);
  p.begin();
  p.cue(
    dice.weighted([
      ["clear the filters", 30],
      ["clear all filters", 14],
      ["remove the filters", 18],
      ["remove all filters", 10],
      ["take off the filters", 8],
      ["drop the filters", 6],
      ["remove filtering", 6],
      ["clear filtering", 8],
    ] as const),
    "clear",
  );
  p.end();
  return { text: p.text, spans: [p.span()] };
};

/** One operation as a unit of words, or undefined when its literal can't be written so GridCue reads it back. */
export const unitFor = (env: Env, op: ViewOperation, index: number, start: ViewState): Unit | undefined => {
  switch (op.type) {
    case "filter.add":
      return filterUnit(env, op, index);
    case "filter.clear":
      return filterClearUnit(env, index);
    case "sort.set":
      return sortUnit(env, op, index, start);
    case "group.set":
      return groupUnit(env, op, index, start);
    case "columns.show":
    case "columns.hide":
      return columnsUnit(env, op, index);
    case "columns.order":
      return orderUnit(env, op, index);
    case "columns.pin":
      return pinUnit(env, op, index);
    case "aggregation.set":
      return totalUnit(env, op, index);
    case "density.set":
      return densityUnit(env, op, index);
    case "limit.set":
      return limitUnit(env, op, index);
    case "view.reset":
      return resetUnit(env, index);
  }
};
