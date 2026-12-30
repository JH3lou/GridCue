import type { Scalar } from "gridcue";
import type { GoldRequest } from "./gold";
import type { DrawnSchema } from "./schemas";

/**
 * The contract between a grammar and the rest of the tuning pilot. A grammar turns gold into an Utterance and says
 * which characters carry which piece of gold, so the labeller can match GridCue's own Clauses to gold by text position.
 * Grammar A and grammar B implement the same `Grammar`, so the generator can switch between them.
 */

/** A range of the utterance: UTF-16 offsets as `String.prototype.slice` takes them. `start` is in, `end` is out. */
export interface TextRange {
  start: number;
  end: number;
}

/** Words that name a column, by its label, an alias, or its ID. */
export interface ColumnMention {
  range: TextRange;
  /** The column's ID in the drawn schema. */
  columnId: string;
}

/** Words that name one or more values of an enum column: a value, an alias of it, or a Value Group. */
export interface ValueMention {
  range: TextRange;
  columnId: string;
  /** The values the words mean: one for a value, several for a Value Group. */
  valueIds: string[];
}

/** A number, date, count or other literal, as the User wrote it. */
export interface LiteralMention {
  range: TextRange;
  /** The gold value it stands for, such as 250000, "2026-03-01", true, or a count. */
  value: Scalar;
  /** What the literal is for. `min` and `max` are the two ends of a `between`. */
  role: "value" | "min" | "max" | "count";
}

/** The word that gives a sort its direction: "highest", "descending", "A to Z", "smallest first". */
export interface DirectionMention {
  range: TextRange;
  direction: "asc" | "desc";
}

/**
 * Words that carry something else a question asks about. All optional: a grammar records the cues it writes.
 * - `adds`: wording that adds to the view ("also", "as well") or replaces it ("instead", "only").
 * - `reversal`: wording that flips an order or a comparison ("lowest first, not highest").
 * - `row-noun`: the Row Noun, such as "opportunities".
 * - `entity`: an entity word, such as "customers".
 * - `clear`: wording that clears or removes ("no more filters", "ungroup").
 * - `reset`: wording that resets the view.
 */
export interface CueMention {
  range: TextRange;
  kind: "adds" | "reversal" | "row-noun" | "entity" | "clear" | "reset";
}

/**
 * The words for one piece of a request. Every range inside it lies within `phrase`.
 *
 * For gold that holds operations (`kind` "operations" or "reset"), a rendering has one span for each operation, in
 * order, with `operationIndex` set to its index in `gold.operations`. For unsupported gold and non-requests it holds
 * at most one span, with `operationIndex` null: `phrase` covers the words that refuse or ramble, and `columns`
 * records the column they name, if gold has one.
 */
export interface GoldSpan {
  /** The index of the gold operation these words ask for, or null for unsupported gold and non-requests. */
  operationIndex: number | null;
  /** The whole phrase for the operation. Phrases of different operations never overlap. */
  phrase: TextRange;
  /** The column names in the phrase, in the order written. */
  columns: ColumnMention[];
  /** The value names in the phrase. */
  values: ValueMention[];
  /** The literals in the phrase. */
  literals: LiteralMention[];
  /** The direction word of a sort, if it has one. */
  direction?: DirectionMention;
  /** Other cues in the phrase. */
  cues?: CueMention[];
}

/** An Utterance and where each piece of gold sits in it. */
export interface Rendered {
  utterance: string;
  spans: GoldSpan[];
}

/** A source of phrasings. */
export interface Grammar {
  /** "a" or "b". Recorded with every generated case. */
  name: string;
  /**
   * Renders `gold` as an Utterance on the drawn schema, drawing every choice from `rand` (a seeded sequence in [0, 1),
   * never `Math.random`), so the same gold and the same sequence give the same rendering. Returns undefined when it
   * has no way to phrase this gold; the generator then skips it. A grammar must never return an Utterance whose spans
   * don't cover the gold.
   */
  render(gold: GoldRequest, drawn: DrawnSchema, rand: () => number): Rendered | undefined;
}
