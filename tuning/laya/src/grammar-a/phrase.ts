import type { Scalar } from "gridcue";
import type { ColumnMention, CueMention, DirectionMention, GoldSpan, LiteralMention, TextRange, ValueMention } from "../grammar";
import { type NameBook, nameKey, plural } from "./names";

/** The words GridCue starts a new instruction at, as it matches them (a verb, with "ed" allowed). */
export const SPLIT_VERB =
  /^(?:show|only|keep|hide|group|ungroup|sort|order|filter|clear|reset|remove|display|list|include|exclude|place|sell|buy|trade|submit|export|download|email|send|delete|edit|update|open|go|navigate|make|put|approve)(?:ed)?\b/i;
export const startsLikeVerb = (text: string): boolean => SPLIT_VERB.test(text);

/** The choices a rendering draws, all from one seeded sequence. */
export interface Dice {
  rand: () => number;
  below(n: number): number;
  chance(p: number): boolean;
  pick<T>(items: readonly T[]): T;
  /** One of `items` by weight. */
  weighted<T>(items: ReadonlyArray<readonly [T, number]>): T;
}

export const diceOf = (rand: () => number): Dice => {
  const below = (n: number) => Math.floor(rand() * n);
  return {
    rand,
    below,
    chance: (p) => rand() < p,
    pick: <T>(items: readonly T[]): T => items[below(items.length)] as T,
    weighted: <T>(items: ReadonlyArray<readonly [T, number]>): T => {
      const total = items.reduce((sum, [, w]) => sum + w, 0);
      let at = rand() * total;
      for (const [item, w] of items) {
        at -= w;
        if (at < 0) return item;
      }
      return (items.at(-1) as readonly [T, number])[0];
    },
  };
};

/** What every phrase of one utterance shares. */
export interface Env {
  dice: Dice;
  names: NameBook;
  /** True: names keep the case the schema gives them. False: lower case, as most Users type. */
  proper: boolean;
  /**
   * True: the view has filters and the request neither clears nor resets them, so a new filter must say to keep them
   * ("also"), or GridCue replaces them (ADR 0017).
   */
  keepsFilters?: boolean;
}

/**
 * The words for one piece of a request, written into its own text so the whole can be joined later. Offsets are
 * local to `text`; the caller shifts them when it places the text in the utterance.
 */
export class Buf {
  text = "";
}

export class Phrase {
  private from = -1;
  private to = -1;
  readonly columns: ColumnMention[] = [];
  readonly values: ValueMention[] = [];
  readonly literals: LiteralMention[] = [];
  readonly cues: CueMention[] = [];
  direction: DirectionMention | undefined;

  constructor(
    readonly env: Env,
    readonly operationIndex: number | null,
    /** The text it writes into. Phrases of one unit (a fused "top 5 by …") share one. */
    readonly buf: Buf = new Buf(),
  ) {}

  get text(): string {
    return this.buf.text;
  }

  /** Writes words that are not a mention. */
  say(words: string): this {
    this.buf.text += words;
    return this;
  }

  private mark(words: string): TextRange {
    const start = this.buf.text.length;
    this.buf.text += words;
    return { start, end: this.buf.text.length };
  }

  /** Where the phrase starts and ends. Call `begin` before its first word and `end` after its last. */
  begin(): this {
    this.from = this.buf.text.length;
    return this;
  }

  end(): this {
    this.to = this.buf.text.length;
    return this;
  }

  /** After a joining comma or "and", a name that starts like a verb would split the request there: "the" keeps it a name. */
  private afterJoin(name: string): string {
    const before = this.buf.text;
    return /(?:, |, and | and | or )$/.test(before) && startsLikeVerb(name) ? `the ${name}` : name;
  }

  private cased(name: string): string {
    return this.env.proper ? name : name.toLowerCase();
  }

  /** One of the names in `{names, clean}`: mostly a name that points at one thing. */
  private choose(book: { names: string[]; clean: number }, labelBias = 0.55): string {
    const { dice } = this.env;
    // A name that begins with "where" or "only" would start a new Clause in the middle of a line.
    // So would a verb GridCue splits at inside a name ("trade show", "where sold"), so those are left for last.
    // And a "no" or "not" inside a name ("tracking no") reads as a negation or an empty form.
    const fine = book.names.filter(
      (n) =>
        !/^(?:where|only)\b/i.test(n) &&
        !/\b(?:no|not|without|none)\b/i.test(n) &&
        !n
          .split(/\s+/)
          .slice(1)
          .some((w) => SPLIT_VERB.test(w) || /^(?:where|then)$/i.test(w)),
    );
    const usable = fine.length > 0 ? fine : book.names;
    const clean = usable.filter((n) => book.names.indexOf(n) < book.clean);
    const pool = clean.length > 0 && dice.chance(0.93) ? clean : usable;
    // The first name is the label (or the jargon label); aliases share the rest.
    const name = pool.length === 1 || dice.chance(labelBias) ? (pool[0] as string) : dice.pick(pool.slice(1));
    return this.cased(name);
  }

  /**
   * The column's name, recorded as a mention. `plain`: a label or an alias as the schema writes it, other than the entity
   * word where it has another, and never a plural: the pin and totals forms read only those, and in a list of columns
   * GridCue puts a column it reads by its entity word after the others, whatever the word order.
   */
  column(columnId: string, bias?: number, plain = false, entityChance = 0.35): string {
    const column = this.env.names.column(columnId);
    const book = this.env.names.columnNames(columnId);
    // Plain: a name that is not the entity word, where the column has one.
    const notEntity = book.names.filter((n) => column.entity === undefined || nameKey(n) !== nameKey(column.entity));
    let name = this.choose(
      plain && notEntity.length > 0 && notEntity.length < book.names.length
        ? { names: notEntity, clean: notEntity.filter((n) => book.names.indexOf(n) < book.clean).length }
        : book,
      bias,
    );
    // A name that is the column's entity word ("carrier") is also an entity wording; sometimes it is said in the plural.
    let isEntity = column.entity !== undefined && nameKey(name) === nameKey(column.entity);
    // Or the entity word itself, as a User says "customers" for a column called "Customer name".
    if (!plain && column.entity !== undefined && !isEntity && this.env.dice.chance(entityChance)) {
      name = this.cased(column.entity);
      isEntity = true;
    }
    if (!plain && isEntity && this.env.dice.chance(0.8)) name = plural(name);
    const written = this.afterJoin(name);
    const range = this.mark(written);
    const mention = { start: range.end - name.length, end: range.end };
    this.columns.push({ range: mention, columnId });
    if (isEntity) this.cues.push({ range: { ...mention }, kind: "entity" });
    return name;
  }

  /** A list of columns: "a, b and c". Two or more are named plainly (see `column`). */
  columnList(columnIds: readonly string[], joiner: "and" | "or" = "and", plain = columnIds.length > 1): void {
    this.list(
      columnIds.map((id) => () => this.column(id, undefined, plain)),
      joiner,
    );
  }

  /** Items joined as a list, with the joining style drawn once. */
  list(items: ReadonlyArray<() => void>, joiner: "and" | "or" = "and"): void {
    const oxford = this.env.dice.chance(0.25);
    items.forEach((write, i) => {
      if (i > 0) this.buf.text += i === items.length - 1 ? (oxford && items.length > 2 ? `, ${joiner} ` : ` ${joiner} `) : ", ";
      write();
    });
  }

  /** The words for values of one enum column: one value, or the Value Group when `valueIds` are all of one. */
  value(columnId: string, valueIds: readonly string[], asGroup = false): void {
    const { names } = this.env;
    const group = valueIds.length > 1 || asGroup ? names.groupNames(columnId, valueIds) : undefined;
    const book = group ?? names.valueNames(columnId, valueIds[0] as string);
    const name = this.choose(book, 0.6);
    const range = this.mark(this.afterJoin(name));
    this.values.push({ range: { start: range.end - name.length, end: range.end }, columnId, valueIds: [...valueIds] });
  }

  /** A literal as written. */
  literal(words: string, value: Scalar, role: LiteralMention["role"]): void {
    this.literals.push({ range: this.mark(words), value, role });
  }

  /** A sort's direction word. The first one written is the one recorded. */
  directionWord(words: string, direction: "asc" | "desc"): void {
    const range = this.mark(words);
    this.direction ??= { range, direction };
  }

  /** Words that carry a cue. */
  cue(words: string, kind: CueMention["kind"]): void {
    this.cues.push({ range: this.mark(words), kind });
  }

  /** The row noun in the plural, as a cue. Returns false when the schema has none. */
  rowNouns(): boolean {
    const { rowNouns } = this.env.names;
    if (!rowNouns) return false;
    this.cue(this.cased(rowNouns), "row-noun");
    return true;
  }

  /** The row noun in the plural, or a generic one; the generic one is not a cue. */
  rowsOrGeneric(): void {
    if (!this.rowNouns()) this.say(this.env.dice.pick(["rows", "records"]));
  }

  /** What the phrase holds, with its text and ranges local to it. */
  span(): GoldSpan {
    if (this.from < 0 || this.to < 0) throw new Error("A phrase needs begin and end");
    return {
      operationIndex: this.operationIndex,
      phrase: { start: this.from, end: this.to },
      columns: this.columns,
      values: this.values,
      literals: this.literals,
      ...(this.direction ? { direction: this.direction } : {}),
      ...(this.cues.length > 0 ? { cues: this.cues } : {}),
    };
  }
}

const shiftRange = (r: TextRange, by: number): TextRange => ({ start: r.start + by, end: r.end + by });

/** The same span `by` characters further along. */
export const shiftSpan = (span: GoldSpan, by: number): GoldSpan => ({
  ...span,
  phrase: shiftRange(span.phrase, by),
  columns: span.columns.map((m) => ({ ...m, range: shiftRange(m.range, by) })),
  values: span.values.map((m) => ({ ...m, range: shiftRange(m.range, by) })),
  literals: span.literals.map((m) => ({ ...m, range: shiftRange(m.range, by) })),
  ...(span.direction ? { direction: { ...span.direction, range: shiftRange(span.direction.range, by) } } : {}),
  ...(span.cues ? { cues: span.cues.map((m) => ({ ...m, range: shiftRange(m.range, by) })) } : {}),
});
