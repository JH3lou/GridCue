import type { ColumnDescriptor, FilterPredicate, SortSpec, ViewOperation, ViewState } from "gridcue";
import type { GoldSpan } from "../grammar";
import { amountText, dayOf, dayRangeText, quotable, rangeText } from "./literals";
import { nameKey } from "./names";
import { Buf, type Env, Phrase } from "./phrase";

/** Words for one piece of the utterance: its text, and the spans (local to it) of the gold operations it asks for. */
export interface Unit {
  text: string;
  spans: GoldSpan[];
  /** A form GridCue reads only as a whole part: no lead-in before it, and no "please" after it. */
  whole?: boolean;
  /** No "please" or question mark after it: "reset to default please" asks which part of the view to clear. */
  plainEnding?: boolean;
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
};
const DAY_COMPARE: Record<string, readonly string[]> = {
  gt: ["after"],
  gte: ["on or after", "since"],
  lt: ["before"],
  lte: ["on or before", "up to"],
  eq: ["on"],
};
/** Comparison words that read without "is" in front: symbols, and verbs. */
const BARE_COMPARE = new Set([">", ">=", "<", "<=", "=", "equals", "since", "on"]);

/** The verbs a request to narrow the rows starts with. */
const filterVerb = (env: Env): string =>
  env.dice.weighted([
    ["show", 40],
    ["show me", 8],
    ["only", 14],
    ["keep", 10],
    ["list", 8],
    ["display", 5],
    ["find", 4],
    ["give me", 4],
  ] as const);

/** Whether `kind`'s condition reads after "with": "with weight over 500". The rest need "where". */
const readsAfterWith = (col: ColumnDescriptor, pred: FilterPredicate): boolean => {
  if (pred.operator === "isEmpty") return true;
  if (pred.operator === "isNotEmpty") return false;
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
const writeCondition = (p: Phrase, pred: FilterPredicate, mode: "with" | "where", fused = false): boolean => {
  const { dice, names } = p.env;
  const col = names.column(pred.columnId);
  const where = mode === "where";
  const op = pred.operator;

  // The empty forms GridCue reads: "no X" before the column, "X is empty" or "X is not blank" after it.
  // GridCue reads an empty form, as a text form, after the column's own name only: never its entity word.
  if (op === "isEmpty" || op === "isNotEmpty") {
    if (!where && op === "isEmpty") {
      p.say("no ");
      p.column(col.id, undefined, true);
      return true;
    }
    p.column(col.id, undefined, true);
    p.say(` ${dice.pick(op === "isEmpty" ? ["is empty", "is blank", "is missing"] : ["is not empty", "is not blank", "isn't empty"])}`);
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
    // "500 or more", "2026-03-01 or later": a trailing comparison, for the two that have one. Beside another condition
    // in its part, a comparison with "or" in it reads as either one.
    if ((op === "gte" || op === "lte") && !fused && dice.chance(0.15)) {
      p.column(col.id);
      p.say(where ? " is " : " of ");
      p.literal(written, gold, "value");
      p.say(timed ? (op === "gte" ? " or later" : " or earlier") : op === "gte" ? " or more" : " or less");
      return true;
    }
    const word = dice.pick(fused ? words.filter((w) => !/\bor\b/.test(w)) : words);
    p.column(col.id);
    p.say(where && !BARE_COMPARE.has(word) ? ` is ${word} ` : ` ${word} `);
    p.literal(written, gold, "value");
    return true;
  }

  if (col.kind === "string") {
    const texts = (Array.isArray(pred.value) ? pred.value : [pred.value]).map((v) => String(v));
    if (texts.length === 0 || !texts.every(quotable)) return false;
    const quoted = (text: string) => () => p.literal(`"${text}"`, text, "value");
    // The text forms GridCue reads: "containing" (never "with" or "is"), "starts with" and "is exactly", each after
    // the column's own name: GridCue reads a text after an entity word ("sellers") as no column's.
    if (op === "contains") {
      p.column(col.id, undefined, true);
      p.say(where ? dice.pick([" contains ", " containing "]) : " containing ");
      quoted(texts[0] as string)();
    } else if (op === "startsWith") {
      p.column(col.id, undefined, true);
      p.say(where ? dice.pick([" starts with ", " begins with "]) : dice.pick([" starting with ", " beginning with "]));
      quoted(texts[0] as string)();
    } else if (op === "eq") {
      p.column(col.id, undefined, true);
      p.say(dice.pick([" is exactly ", " equals ", " is exactly ", " = "]));
      quoted(texts[0] as string)();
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
  // No "isn't": GridCue keeps the value it names (suspected bug 1), so the gold draws no `neq`. An exclusion is written
  // with "except" in the filter's frame, for "is one of" every other value.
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
  let chunks: string[][] = [];
  const clean = () => chunksAreClean(env, col.id, chunks);
  const writeIds = (joiner: "and" | "or" = "or") =>
    p.list(
      chunks.map((c) => () => p.value(col.id, c)),
      joiner,
    );

  p.begin();
  const verb = keepWords(p);
  if (col.kind === "enum" && (pred.operator === "eq" || pred.operator === "in")) {
    const ids = enumValueIds(pred);
    chunks = valueChunks(env, col.id, ids);
    // "Every value but one or two": "shipments except air", which GridCue builds as "is one of" the others.
    const left = (col.enumValues ?? []).map((v) => v.id).filter((id) => !ids.includes(id));
    const leftClean = left.every((id) => (names.valueNames(col.id, id).clean ?? 0) > 0);
    const canExcept = pred.operator === "in" && left.length >= 1 && left.length <= 2 && leftClean;
    const frame = dice.weighted([
      ["valueFirst", 36],
      ["where", 30],
      ["that", pred.operator === "in" ? 0 : 8],
      ["except", canExcept ? 30 : 0],
    ] as const);
    if (frame === "except") {
      p.say(`${verb} `);
      p.rowsOrGeneric();
      p.say(` ${dice.pick(["except", "other than", "excluding", "but not"])} `);
      p.list(
        left.map((id) => () => p.value(col.id, [id])),
        "or",
      );
    } else if (frame === "valueFirst" && clean()) {
      p.say(`${verb} `);
      writeIds();
      p.say(" ");
      p.rowsOrGeneric();
    } else if (frame === "that" && clean()) {
      p.say(`${verb} `);
      p.rowsOrGeneric();
      p.say(" that are ");
      writeIds();
    } else {
      p.say(`${verb} `);
      p.rowsOrGeneric();
      p.say(" where ");
      if (!writeCondition(p, pred, "where")) return undefined;
    }
  } else {
    const mode = readsAfterWith(col, pred) && dice.chance(0.6) ? "with" : "where";
    // Before a text form, GridCue reads the Row Noun only in its plain plurals ("shipments", "boxes", not
    // "opportunities"), and no other word for the rows: there, the condition follows the verb.
    const noun = names.schema.rowNoun?.toLowerCase();
    const nounReads = !!noun && (env.names.rowNouns === `${noun}s` || env.names.rowNouns === `${noun}es`);
    if (col.kind === "string" && !nounReads) {
      p.say(`${verb} `);
      if (!writeCondition(p, pred, "with")) return undefined;
    } else if (mode === "with" && dice.chance(0.2)) {
      p.say(`${verb} `);
      if (!writeCondition(p, pred, "with")) return undefined;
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

/**
 * The verb a filter starts with. On a view that has filters, and with no clear or reset in the request, a new filter
 * would replace them (ADR 0017): "also" says to keep them, and is recorded as an `adds` cue.
 */
const keepWords = (p: Phrase): string => {
  const verb = filterVerb(p.env);
  if (!p.env.keepsFilters) return verb;
  p.cue("also", "adds");
  p.say(" ");
  return verb === "only" ? "keep only" : verb;
};

/** Two or three filters in one clause: "show shipments with weight over 500 and freight cost under $2k". */
export const fusedFilters = (env: Env, ops: Array<{ op: Filter; index: number }>): Unit | undefined => {
  const buf = new Buf();
  const cols = ops.map(({ op }) => env.names.column(op.predicate.columnId));
  if (!ops.every(({ op }, i) => readsAfterWith(cols[i] as ColumnDescriptor, op.predicate))) return undefined;
  // A yes/no column's name, or its "no", runs into the conditions beside it in one part ("no legal review needed and
  // yearly run rate from …"), so does an empty form ("with no dispatch deadline and …"), and a second condition on
  // one column asks which column its literal is for. Those stay parts of their own.
  if (
    cols.some((c) => c.kind === "boolean") ||
    new Set(cols.map((c) => c.id)).size < cols.length ||
    ops.some(({ op }) => op.predicate.operator === "isEmpty" || op.predicate.operator === "isNotEmpty")
  )
    return undefined;
  const phrases = ops.map(({ index }) => new Phrase(env, index, buf));
  // With an "also", the first filter's phrase starts before it, so the cue lies in its phrase.
  if (env.keepsFilters) (phrases[0] as Phrase).begin();
  const verb = keepWords(phrases[0] as Phrase);
  buf.text += `${verb} ${env.proper ? (env.names.rowNouns ?? "rows") : (env.names.rowNouns ?? "rows").toLowerCase()} with `;
  const spans: GoldSpan[] = [];
  for (let i = 0; i < ops.length; i++) {
    const p = phrases[i] as Phrase;
    if (i > 0) buf.text += " and ";
    if (i > 0 || !env.keepsFilters) p.begin();
    if (!writeCondition(p, (ops[i] as { op: Filter }).op.predicate, "with", true)) return undefined;
    p.end();
    spans.push(p.span());
  }
  return { text: buf.text, spans };
};

/** What a sort direction is called for a kind of column. */
const directionWords = (col: ColumnDescriptor, dir: "asc" | "desc", env: Env, sized = true): string => {
  const { dice } = env;
  // A size or age word sorts only a column that holds a size: beside a level that holds none, GridCue asks which column.
  if (!sized && (NUMERIC.has(col.kind) || TIMED.has(col.kind))) return dir === "desc" ? "descending" : "ascending";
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
      ? dice.pick(["newest first", "latest first", "descending", "newest to oldest"])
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
      ["clear sorting", 12],
    ] as const);
    p.cue(form, "clear");
    p.end();
    return { text: p.text, spans: [p.span()] };
  }
  const adding = extension(start.sorts, op.sorts, sameSort);
  // GridCue gives the levels a request names one direction, so a sort that adds a level of another direction names
  // only the added levels.
  const mixed = new Set(op.sorts.map((s) => s.direction)).size > 1;
  const written = adding && (mixed || dice.chance(0.85)) ? op.sorts.slice(start.sorts.length) : op.sorts;
  const addedOnly = written.length < op.sorts.length;
  const sized = written.every((s) => {
    const kind = names.column(s.columnId).kind;
    return NUMERIC.has(kind) || TIMED.has(kind);
  });
  const item = (s: SortSpec, withDirection: boolean) => () => {
    const col = names.column(s.columnId);
    p.column(s.columnId, undefined, written.length > 1);
    if (withDirection) {
      p.say(dice.chance(0.3) ? ", " : " ");
      p.directionWord(directionWords(col, s.direction, env, sized), s.direction);
    }
  };
  const explicit = (s: SortSpec) => s.direction === "desc" || dice.chance(0.85);
  let verb = "sort";
  const items = (): void => {
    const uniform = written.length > 1 && written.every((s) => s.direction === (written[0] as SortSpec).direction);
    if (uniform && dice.chance(0.4)) {
      p.columnList(written.map((s) => s.columnId));
      p.say(" ");
      p.directionWord(
        directionWords(names.column((written[0] as SortSpec).columnId), (written[0] as SortSpec).direction, env, sized),
        (written[0] as SortSpec).direction,
      );
      return;
    }
    // A part's sort has one direction, said once: GridCue places a direction word only once in a part.
    if (written.length === 2 && !addedOnly && dice.chance(0.7)) {
      // The inner level first, with wording that may put it inside the outer: "sort by weight within carrier".
      const [outer, inner] = written as [SortSpec, SortSpec];
      item(inner, explicit(inner))();
      p.say(" ");
      p.cue(dice.pick(["within", "inside", "in each", "for each", "per"]), "reversal");
      p.say(" ");
      item(outer, false)();
      return;
    }
    // "Then by" parts, only smallest first and with no direction word. A span records one direction word, so a "then
    // by" part's own word ("then by cargo Z to A") has no label, and GridCue asks for that part's direction when it
    // doesn't read the word itself. "Rank" doesn't take "then by" (GridCue continues only "sort", "order" and "group").
    if (written.length > 1 && verb !== "rank" && written.every((s) => s.direction === "asc") && dice.chance(0.06)) {
      written.forEach((s, i) => {
        if (i > 0) p.say(", then by ");
        item(s, false)();
      });
      return;
    }
    p.list(written.map((s, i) => item(s, i === 0 && explicit(s))));
  };
  verb = dice.pick(["sort", "sort", "sort", "order", "rank"]);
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

/**
 * Whether GridCue reads a count form's words on this schema: not when a name the schema declares holds the form's own
 * noun ("Stop count" beside "remove the count"), or is written whole in its words.
 */
const countFormReads = (env: Env, words: string, noun: string): boolean => {
  const said = ` ${nameKey(words)} `;
  return !env.names.schema.columns.some((c) =>
    [
      c.label,
      ...(c.aliases ?? []),
      ...(c.enumValues ?? []).flatMap((v) => [v.label, ...(v.aliases ?? [])]),
      ...(c.valueGroups ?? []).flatMap((g) => [g.label, ...(g.aliases ?? [])]),
    ].some((name) => nameKey(name).split(" ").includes(noun) || said.includes(` ${nameKey(name)} `)),
  );
};

const limitUnit = (env: Env, op: Extract<ViewOperation, { type: "limit.set" }>, index: number): Unit | undefined => {
  const { dice } = env;
  const p = new Phrase(env, index);
  p.begin();
  // The count forms GridCue reads, each a whole part: "show only the first 5 rows", and "remove the count" to clear it.
  if (op.count === null) {
    const forms = (
      [
        ["show all rows", "row"],
        ["remove the count", "count"],
      ] as const
    ).filter(([words, noun]) => countFormReads(env, words, noun));
    if (forms.length === 0) return undefined;
    p.cue(dice.pick(forms)[0], "clear");
  } else {
    const n = op.count;
    const shown = n >= 1000 && dice.chance(0.5) ? n.toLocaleString("en-US") : String(n);
    const form = dice.weighted([
      [n === 1 ? "show only the first N row" : "show only the first N rows", 65],
      [n === 1 ? "only the first N row" : "only the first N rows", 35],
    ] as const);
    if (!countFormReads(env, form.replace("N", shown), "row")) return undefined;
    const at = form.indexOf("N");
    p.say(form.slice(0, at));
    p.literal(shown, n, "count");
    p.say(form.slice(at + 1));
  }
  p.end();
  return { text: p.text, spans: [p.span()], whole: true };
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
      if (dice.chance(0.8)) {
        p.column(inner, undefined, true);
        p.say(" ");
        p.cue(dice.pick(["within", "inside", "in each", "for each", "per", "nested in", "under"]), "reversal");
        p.say(" ");
        p.column(outer, undefined, true);
      } else {
        p.column(outer, undefined, true);
        p.say(dice.pick([" and ", ", ", " followed by ", ", and "]));
        p.column(inner, undefined, true);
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
  const { dice, names } = env;
  const p = new Phrase(env, index);
  const hide = op.type === "columns.hide";
  const ids = op.columnIds;
  p.begin();
  const one = ids.length === 1;
  // One column that names another record ("Seller") is mostly named by the record, "hide sellers", which GridCue asks
  // about (the column, or the records): the `reading` question. "The seller column" would settle it, so it isn't used.
  const entity = one && names.column(ids[0] as string).entity !== undefined;
  const form = dice.weighted([
    ["verb", 50],
    ["theColumn", entity ? 0 : 25],
    ["alt", 25],
  ] as const);
  if (entity) {
    p.say(hide ? "hide " : dice.pick(["show ", "unhide ", "bring back ", "show me "]));
    p.column(ids[0] as string, undefined, false, 0.9);
  } else if (form === "theColumn") {
    p.say(hide ? dice.pick(["hide the ", "hide the ", "remove the "]) : dice.pick(["show the ", "add the ", "show the "]));
    p.columnList(ids);
    p.say(one ? " column" : " columns");
  } else if (form === "alt") {
    if (hide) {
      p.say("hide ");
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

/**
 * "Show only the a and b columns": the show, the hide of every other column and the order GridCue builds together
 * (`columns.only`), in one clause. The verb carries the order, "only" the hide, and the names the show.
 */
export const onlyUnit = (env: Env, ops: ReadonlyArray<{ op: ViewOperation; index: number }>): Unit | undefined => {
  const show = ops.find((o) => o.op.type === "columns.show");
  const hide = ops.find((o) => o.op.type === "columns.hide");
  const order = ops.find((o) => o.op.type === "columns.order");
  if (show?.op.type !== "columns.show" || !order) return undefined;
  const buf = new Buf();
  const verb = new Phrase(env, order.index, buf);
  const only = hide ? new Phrase(env, hide.index, buf) : undefined;
  const names = new Phrase(env, show.index, buf);
  verb
    .begin()
    .say(env.dice.pick(["show", "show", "keep"]))
    .end();
  buf.text += " ";
  if (only) only.begin().say("only").end();
  else buf.text += "only";
  buf.text += " ";
  names.begin().say("the ");
  names.columnList(show.op.columnIds, "and", true);
  names.say(show.op.columnIds.length === 1 ? " column" : " columns").end();
  return { text: buf.text, spans: [verb.span(), ...(only ? [only.span()] : []), names.span()] };
};

/** Whether a column's name, in a pin form, needs "column" after it: a yes/no column's name also says which rows. */
const needsColumnWord = (env: Env, ids: readonly string[]): boolean => ids.some((id) => env.names.column(id).kind === "boolean");

/**
 * A pin or unpin. With `show`, the pin's last columns are hidden, and GridCue shows them too: their names carry the
 * show, and the words before them the pin.
 */
export const pinUnit = (
  env: Env,
  op: Extract<ViewOperation, { type: "columns.pin" }>,
  index: number,
  show?: { index: number; columnIds: readonly string[] },
): Unit | undefined => {
  const { dice } = env;
  const buf = new Buf();
  const p = new Phrase(env, index, buf);
  const s = show && new Phrase(env, show.index, buf);
  const hidden = new Set(show?.columnIds ?? []);
  const ids = op.columnIds;
  // The hidden columns come last, so the pin's words and the show's don't overlap.
  if (hidden.size > 0 && !ids.slice(ids.length - hidden.size).every((id) => hidden.has(id))) return undefined;
  const named = needsColumnWord(env, ids) || dice.chance(0.25);
  const noun = ids.length === 1 ? " column" : " columns";
  const names = () => {
    ids.forEach((id, i) => {
      if (i > 0) buf.text += i === ids.length - 1 ? " and " : ", ";
      if (s && id === ids[ids.length - hidden.size]) {
        p.end();
        s.begin();
      }
      (s && hidden.has(id) ? s : p).column(id, undefined, true);
    });
    if (s) s.end();
  };
  p.begin();
  if (op.position === "none") {
    p.say(named ? "unpin the " : "unpin ");
    names();
    if (named) buf.text += noun;
  } else if (op.position === "start" && dice.chance(0.2)) {
    // "Freeze" reads only with "column" after the names.
    p.say("freeze the ");
    names();
    buf.text += noun;
  } else {
    p.say(named ? "pin the " : "pin ");
    names();
    if (named) buf.text += noun;
    if (op.position === "end") buf.text += dice.pick([" to the right", " to the right", " to the end"]);
    else if (dice.chance(0.4)) buf.text += dice.pick([" to the left", " to the left", " to the start"]);
  }
  if (!s) p.end();
  return { text: buf.text, spans: s ? [s.span(), p.span()] : [p.span()], whole: true };
};

/**
 * A total, in the words GridCue reads: "total X", "sum of X", "average X", "show the average of X". With `show`, the
 * column is hidden, and GridCue shows it too: the total's words carry the total, and the column's name the show.
 */
export const totalUnit = (
  env: Env,
  op: Extract<ViewOperation, { type: "aggregation.set" }>,
  index: number,
  start: ViewState,
  show?: number,
): Unit | undefined => {
  const { dice } = env;
  const buf = new Buf();
  const p = new Phrase(env, index, buf);
  const shown = show === undefined ? undefined : new Phrase(env, show, buf);
  p.begin();
  if (op.aggregations.length === 0) {
    p.cue(dice.pick(["remove the totals", "clear the totals"]), "clear");
  } else {
    // The words name only the new total: GridCue keeps the view's others.
    const added = op.aggregations.filter((a) => !start.aggregations.some((b) => b.columnId === a.columnId && b.function === a.function));
    const [total] = added;
    if (!total || added.length > 1) return undefined;
    const words: Record<string, readonly string[]> = {
      sum: ["total", "total", "show the total of", "sum of", "show total"],
      avg: ["average", "average", "show the average of"],
    };
    const options = words[total.function];
    if (!options) return undefined;
    if (start.aggregations.length > 0 && dice.chance(0.3)) {
      p.cue("also", "adds");
      p.say(" ");
    }
    p.say(dice.pick(options));
    if (shown) {
      p.end();
      buf.text += " ";
      shown.begin();
      shown.column(total.columnId, undefined, true);
      shown.end();
      return { text: buf.text, spans: [shown.span(), p.span()], whole: true };
    }
    p.say(" ");
    p.column(total.columnId, undefined, true);
  }
  p.end();
  return { text: p.text, spans: [p.span()], whole: true };
};

/** A density, in the words GridCue reads: "compact view", "spacious rows", "use comfortable density". */
const densityUnit = (env: Env, op: Extract<ViewOperation, { type: "density.set" }>, index: number): Unit | undefined => {
  const { dice } = env;
  const p = new Phrase(env, index);
  p.begin();
  const d = op.density;
  const forms = [`${d} view`, `${d} rows`, `${d} density`, `${d} mode`, `use ${d} density`].filter((f) => countFormReads(env, f, ""));
  if (forms.length === 0) return undefined;
  p.say(dice.pick(forms));
  p.end();
  return { text: p.text, spans: [p.span()], whole: true };
};

/** A reset. It takes a lead-in, but no "please" after it: "reset to default please" asks which part to clear. */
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
      ["restore the default view", 6],
      ["start over", 8],
      ["reset everything back to the default", 6],
      ["go back to the default view", 6],
    ] as const),
    "reset",
  );
  p.end();
  return { text: p.text, spans: [p.span()], plainEnding: true };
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
      // A column order comes only with "show only", which `unitsFor` writes as one unit.
      return undefined;
    case "columns.pin":
      return pinUnit(env, op, index);
    case "aggregation.set":
      return totalUnit(env, op, index, start);
    case "density.set":
      return densityUnit(env, op, index);
    case "limit.set":
      return limitUnit(env, op, index);
    case "view.reset":
      return resetUnit(env, index);
  }
};
