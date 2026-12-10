import { type DateForm, type DayRange, datesOf, isDay, readDateForm } from "./dates";
import { GridCueError } from "./errors";
import type { Calendar } from "./protocol";

export type Comparator = "eq" | "gt" | "gte" | "lt" | "lte" | "between";
/** `unreadable` marks a number whose format is ambiguous, such as "1.000.000". GridCue asks rather than guesses. */
export type LiteralKind = "number" | "currency" | "percent" | "date" | "text" | "unreadable";

export interface Literal {
  kind: LiteralKind;
  value: number | string;
  /** Upper bound for `between`. */
  upper?: number | string;
  comparator?: Comparator;
  /** Character offset of the literal within its clause. */
  at: number;
  /**
   * Quoted text only: how the words right before it say to match it. "startsWith" after "starts with", "starting
   * with", "begins with" or "beginning with"; "exact" after "is exactly", "exactly", "=", "equals" or "equal to"
   * (named filters spec, 5.2). Core reads it; it is never sent to an Intent Provider.
   */
  match?: TextMatchKind;
  /**
   * A date read from a relative date form only (named filters spec, 5.5): the form's words as written, such as "last 90
   * days" or "ytd", when `normalize` is given today. The literal holds the form's fixed days, and the Preview names the
   * words in brackets after them. Core reads it; it is never sent to an Intent Provider.
   */
  words?: string;
}

/** How quoted text is matched when the words before it say so. Without one, quoted text is "containing". */
export type TextMatchKind = "startsWith" | "exact";

/**
 * The words that ask for a match other than "containing", right before quoted text. Each is the whole phrase: a word
 * before it that changes it ("not starting with", "doesn't equal") leaves the text with no match. Exported for the
 * code-read filters (`core/code-read.ts`), which read a text form only when exactly these words join it to its column.
 */
export const TEXT_MATCH_WORDS: ReadonlyArray<readonly [TextMatchKind, string]> = [
  ["startsWith", String.raw`(?<![\p{L}\p{N}'])(?:starts|starting|begins|beginning) with`],
  // "=" alone: "==", "!=", "<=" and ">=" are other comparisons.
  ["exact", String.raw`(?:(?<![\p{L}\p{N}'])(?:is exactly|exactly|equals|equal to)|(?<![<>=!/~])=)`],
];
/** A negation right before the match words reverses them: "not starting with", "isn't exactly". They are left unread. */
const NEGATED_MATCH = /(?:\b(?:not|never|no)|n't)\s*$/;
/** The match words at the end of the text before quoted text, compiled once: reading must stay fast. */
const MATCH_AT_END: ReadonlyArray<readonly [TextMatchKind, RegExp]> = TEXT_MATCH_WORDS.map(
  ([kind, words]) => [kind, new RegExp(String.raw`${words}\s*$`, "u")] as const,
);
/** `text` is the clause with its quoted text blanked (`unquoted`), made once for the whole clause. */
const matchBefore = (text: string, at: number): TextMatchKind | undefined => {
  const before = text.slice(Math.max(0, at - 32), at);
  for (const [kind, words] of MATCH_AT_END) {
    const m = words.exec(before);
    if (m) return NEGATED_MATCH.test(before.slice(0, m.index)) ? undefined : kind;
  }
  return undefined;
};

export interface Clause {
  index: number;
  text: string;
  literals: Literal[];
  direction?: "asc" | "desc";
  /**
   * Set when a verb-less part ("then advisor", "then by advisor") took the sort or group verb of the part before
   * it. The compiler uses it to read a value there ("then Northgate") as a filter, not a level.
   */
  continues?: "sort" | "group";
  /** How many rows a ranking asks for: "top 10", "largest 5" (ADR 0018). That number is not a literal. */
  limit?: number;
  /**
   * Set on what a clear or reset says to keep: "accounts over $1m" in "clear filters except accounts over $1m". The
   * compiler keeps it only when the current view already has it.
   */
  keeps?: true;
}

export interface NormalizedInput {
  text: string;
  clauses: Clause[];
}

/** Words that start a new instruction. A comma or "and" before one of these splits the request. */
const CLAUSE_VERBS = [
  "show",
  "only",
  "keep",
  "hide",
  "group",
  "ungroup",
  "sort",
  "order",
  "filter",
  "clear",
  "reset",
  "remove",
  "display",
  "list",
  "include",
  "exclude",
  "place",
  "sell",
  "buy",
  "trade",
  "submit",
  "export",
  "download",
  "email",
  "send",
  "delete",
  "edit",
  "update",
  "open",
  "go",
  "navigate",
  "make",
  "put",
  "approve",
];
const QUOTED = /"([^"]+)"/g;
/**
 * Blanks quoted spans, keeping offsets, so words inside a quoted value never read as an instruction, a size or a count.
 * With `mark`, a single character, each span starts with it, so the words on either side of the span don't touch.
 */
export const unquoted = (text: string, mark = " "): string => text.replace(QUOTED, (s) => mark + " ".repeat(s.length - 1));

const VERB_ALT = CLAUSE_VERBS.join("|");
const VERB = `(?:${VERB_ALT})(?:ed)?\\b`;
const WHOLE_VERB = new RegExp(`^${VERB}$`);
// "!=" is a comparison, not the end of a sentence. A "!" ends a sentence only right after a word ("show trusts!"):
// one that starts the request, follows a space, a comma, a semicolon or a colon, or sits right before a name, quoted
// text or an amount says "not" (`!advisor "Lane"`, `advisor "Lane",! trusts`), so it stays in the part, and the
// compiler asks about it.
const SPLIT = new RegExp(
  `[;?]+|(?<=[^\\s,;:])!+(?![=\\w"'$\\u00c0-\\uffff])|\\.(?=\\s|$)|,?\\s+then\\s+|,\\s*(?=${VERB})|\\s+and\\s+(?=${VERB})`,
  "g",
);

/**
 * A change that starts mid-line with no comma or "and" before it: "grouped by household sorted largest to smallest",
 * "sort by value only trusts", "group by advisor where value is over 1m". "Order" counts only before "by" or a
 * direction, so "in descending order" never starts a part.
 */
const MID_LINE_VERB =
  /\s(?=(?:sort|order|group)(?:ed)?\s+(?:by|on|from|largest|biggest|smallest|highest|lowest|ascending|descending)\b|(?:show|only|where)\s+\S|filter(?:ed)?\s+(?:to|by|on|for|out|where)\b)/g;
const INSTRUCTION_WORD = new RegExp(`\\b(${VERB_ALT}|where)(?:ed)?\\b`, "g");
/** The kind of change a verb starts. "Show", "only" and "where" all choose rows, so they never split from each other. */
const verbFamily = (verb: string): string =>
  /^(?:sort|order)/.test(verb)
    ? "sort"
    : /^group/.test(verb)
      ? "group"
      : /^(?:show|only|filter|where|keep|display|list|include|exclude)/.test(verb)
        ? "filter"
        : verb;

/**
 * Splits a part where a different kind of change starts mid-line (ADR 0018). The text before it must already give
 * an instruction with words after its verb, so "Roth IRAs grouped by rep" stays one part (the value describes the rows)
 * and "show only trusts" never splits after "show". A second verb of the same kind ("show accounts where …") stays in
 * its part.
 */
/** Words that name rows and nothing else: "accounts", "the rows", "all those records". */
const ROWS_ONLY = /^(?: (?:the|all|any|those|these|rows?|records?|ones|[a-z]+s))+ ?$/;
const splitMidLine = (part: string): string[] => {
  const out: string[] = [];
  const bare = unquoted(part);
  let start = 0;
  for (const m of bare.matchAll(MID_LINE_VERB)) {
    const at = m.index ?? 0;
    const before = bare.slice(start, at);
    const last = [...before.matchAll(INSTRUCTION_WORD)].at(-1);
    const next = bare.slice(at + 1).match(/^[a-z]+/)?.[0] ?? "";
    // A quoted argument counts as words after the verb: 'hide "market value" sorted by name' (review fix).
    if (
      !last ||
      !part
        .slice(start, at)
        .slice((last.index ?? 0) + last[0].length)
        .trim()
    )
      continue;
    if (verbFamily(last[1] ?? "") === verbFamily(next)) continue;
    // "Hide accounts where gain is below $0": the "where" says which rows to leave out, so it stays one part.
    if (
      next === "where" &&
      /^(?:hide|exclude|remove|drop)$/.test(last[1] ?? "") &&
      ROWS_ONLY.test(before.slice((last.index ?? 0) + last[0].length))
    )
      continue;
    out.push(part.slice(start, at));
    start = at + 1;
  }
  out.push(part.slice(start));
  return out;
};

/**
 * A ranking with a count: "top 10", "largest 5 households", "top 10,000". Its number is the count, never a filter value
 * (ADR 0018).
 */
const COUNT =
  /\b(?:top|largest|biggest|smallest)\s+([1-9]\d{0,2}(?:,\d{3})+|[1-9]\d*)\b(?!\s*(?:%|percent\b|k\b|thousand\b|mm?\b|million\b|bn?\b|billion\b|dollars\b|[.,]\d))/;

/**
 * The comparison read before an amount, first match wins. Symbols count with or without spaces around them ("> $1m",
 * "value>$1m"). The two-part phrases come first, so "at or above" is never read as "above", and "less than or equal
 * to" never as "equal to".
 */
const MORE = "(?:more|greater|larger|bigger|higher)";
const LESS = "(?:less|fewer|smaller|lower)";
const COMPARATORS: Array<[RegExp, Comparator]> = [
  // "No greater than" and "not more than" are "at most"; "no lower than" and "not less than" are "at least".
  [
    new RegExp(
      `(?:\\b(?:(?:under|below|${LESS})(?: than)? or equal to|at or below|on or before|(?:no|not) ${MORE} than|at most|up to)|<=|=<|≤)\\s*$`,
    ),
    "lte",
  ],
  [
    new RegExp(
      `(?:\\b(?:(?:over|above|${MORE})(?: than)? or equal to|at or above|on or after|(?:no|not) ${LESS} than|at least|minimum of|since)|>=|=>|≥)\\s*$`,
    ),
    "gte",
  ],
  [new RegExp(`(?:\\b(?:over|above|${MORE} than|exceeding)|(?<![<=])>)\\s*$`), "gt"],
  [new RegExp(`(?:\\b(?:under|below|${LESS} than|before|earlier than)|<)\\s*$`), "lt"],
  [/\b(?:after|later than)\s*$/, "gt"],
  // "=/=" and "!=" are not "equal to", and GridCue reads no "not equal to" from a request: they are asked about.
  [/(?:\b(?:equal to|equals|exactly)|(?<![<>=!/])==?)\s*$/, "eq"],
];
/**
 * A comparison after the amount: "$1m or more", "$500k and up", "$1m+", "$1m at most", "$10k minimum", "2024-01-01 or
 * later", "$1m exactly". Never when more words change it again: "$1m or more or less".
 */
const COMPARATORS_AFTER: Array<[RegExp, Comparator]> = [
  [/^ ?(?:\+|(?:or|and) (?:more|above|over|higher|greater|up)\b|at (?:the )?least\b|min(?:imum)?\b|or better\b)(?! or\b| and\b)/, "gte"],
  [/^ ?(?:(?:or|and) (?:less|below|under|lower|fewer|down)\b|at (?:the )?most\b|max(?:imum)?\b|tops\b)(?! or\b| and\b)/, "lte"],
  [/^ ?exactly\b(?! or\b| and\b)/, "eq"],
];
/** Time words after a date only: "2024-01-01 or later". After any other amount they are asked about. */
const DATE_COMPARATORS_AFTER: Array<[RegExp, Comparator]> = [
  [/^ ?(?:(?:or|and) (?:later|after|beyond)\b|at the earliest\b)(?! or\b| and\b)/, "gte"],
  [/^ ?(?:(?:or|and) (?:earlier|before|prior)\b|at the latest\b)(?! or\b| and\b)/, "lte"],
];
/**
 * Every word the comparisons above are written with, before or after an amount or a date: "more", "than", "up", "to",
 * "equal", "or". They are taken from the patterns themselves, so they never fall behind them. A House Term named only
 * with them would be found inside a comparison ("gain more than $50k"), so `defineSchema` refuses one.
 */
const COMPARISON_WORD_SET: ReadonlySet<string> = new Set(
  [...COMPARATORS, ...COMPARATORS_AFTER, ...DATE_COMPARATORS_AFTER].flatMap(
    ([re]) => re.source.replace(/\\[a-zA-Z]/g, " ").match(/[a-z]+/g) ?? [],
  ),
);
/** Whether `word` (lower case) is one a comparison is written with: "more", "than", "up", "to". */
export const isComparisonWord = (word: string): boolean => COMPARISON_WORD_SET.has(word);
/** The comparison written right after an amount, and how many characters it takes. */
export const trailingComparison = (after: string, date = false): { comparator: Comparator; length: number } | undefined => {
  for (const [re, comparator] of date ? [...DATE_COMPARATORS_AFTER, ...COMPARATORS_AFTER] : COMPARATORS_AFTER) {
    const m = re.exec(after);
    if (m) return { comparator, length: m[0].length };
  }
  return undefined;
};
/** A negation right before a comparison word reverses it ("not over"). GridCue asks rather than reverse it. */
const NEGATED_COMPARISON = /\b(?:not|no|isn't|aren't|never)\s*$/;

/**
 * Where the comparison words read for an amount or a date sit in its part: before it ("over", "at least", "between"),
 * after it ("or more", "at most"), or both. They are the words `extractLiterals` read, found the same way; nothing is
 * read anew. Empty for quoted text, and for an amount read with no comparison. `bare` is the part with its quoted text
 * blanked (`unquoted`), for a caller that reads many literals of one part.
 */
export const comparisonSpans = (text: string, lit: Literal, bare = unquoted(text)): Array<{ start: number; end: number }> => {
  if (lit.kind === "text" || lit.kind === "unreadable") return [];
  const spans: Array<{ start: number; end: number }> = [];
  const from = Math.max(0, lit.at - 40);
  const before = bare.slice(from, lit.at);
  if (lit.words !== undefined) {
    // A relative form's words are its own, and so is what leads it: "in the last 90 days".
    const lead = DATE_LEAD_AT_END.exec(before);
    if (lead) spans.push({ start: from + lead.index, end: lit.at });
    return spans;
  }
  if (lit.comparator === "between") {
    const range = /\b(?:between|from)\s*$/.exec(before);
    if (range) spans.push({ start: from + range.index, end: lit.at });
  } else {
    for (const [re] of COMPARATORS) {
      const m = re.exec(before);
      if (!m) continue;
      if (!NEGATED_COMPARISON.test(before.slice(0, m.index))) spans.push({ start: from + m.index, end: lit.at });
      break;
    }
  }
  const end = lit.at + literalText(text, lit).length;
  const trailing = trailingComparison(bare.slice(end, end + 40), lit.kind === "date");
  if (trailing) spans.push({ start: end, end: end + trailing.length });
  return spans;
};

const MULTIPLIERS: Record<string, number> = {
  k: 1e3,
  thousand: 1e3,
  m: 1e6,
  mm: 1e6,
  million: 1e6,
  b: 1e9,
  bn: 1e9,
  billion: 1e9,
};

/**
 * An amount, with an optional sign: "-$50k", "$-50k", "negative $50k". A minus counts only as a sign, never as a
 * hyphen ("non-retirement", "$50k-$100k", "2020-2024"); `extractLiterals` checks what sits before it.
 */
const NUMBER =
  /(?:(?<=^|[\s(<>=≤≥:])([-−])|\b(?:negative|minus)\s+)?(?:(\$)\s?)?([-−])?(\d[\d,.]*\d|\d)\s*(k|thousand|mm|m|million|bn|b|billion)?\b\s*(%|percent\b|dollars\b)?/g;
/** An amount just before a minus makes it a range, not a sign: "between $50k - $100k". */
// Run on a short tail only (`hyphenAfterAmount`): blanked quoted text and dates can leave long runs of spaces.
const AMOUNT_BEFORE = /\d ?(?:(?:k|thousand|mm|m|million|bn|b|billion) ?)?(?:(?:%|percent|dollars) ?)?$/;
const hyphenAfterAmount = (text: string, at: number) => AMOUNT_BEFORE.test(text.slice(Math.max(0, at - 16), at).replace(/\s+/g, " "));
const ISO_DATE = /\b\d{4}-\d{2}-\d{2}\b/g;
const DESC =
  /\b(?:largest|biggest|highest|greatest|most|top|newest|latest)\b[^,]*?\bfirst\b|\bdescending\b|\bhigh(?:est)? to low(?:est)?\b|\bdesc\b/;
const ASC =
  /\b(?:smallest|lowest|least|oldest|earliest)\b[^,]*?\bfirst\b|\bascending\b|\blow(?:est)? to high(?:est)?\b|\ba to z\b|\balphabetical(?:ly)?\b|\basc\b/;
/** Size words. On their own they rank by size: the schema's `defaultMeasure` when no column is named (ADR 0018). */
export const SIZE_WORDS = /\b(?:top|largest|biggest|smallest)\b/;
/**
 * A part's sort direction, first match wins. "Largest to smallest" names the top of the list first, so it is read
 * before the size word alone, and before "smallest … first" could claim it.
 */
const DIRECTIONS: ReadonlyArray<readonly [RegExp, "asc" | "desc"]> = [
  [/\b(?:largest|biggest|highest|greatest|most|top)\s+to\s+(?:smallest|lowest|least|bottom)\b/, "desc"],
  [/\b(?:smallest|lowest|least|bottom)\s+to\s+(?:largest|biggest|highest|greatest|most|top)\b/, "asc"],
  [DESC, "desc"],
  [ASC, "asc"],
  [/\b(?:top|largest|biggest)\b/, "desc"],
  [/\bsmallest\b/, "asc"],
];

const directionOf = (text: string) => DIRECTIONS.find(([re]) => re.test(unquoted(text)))?.[1];
/** The last two directions: a size word on its own ("largest accounts", "which advisor is largest"), with no phrase. */
const SIZE_ALONE = DIRECTIONS.length - 2;
/**
 * Every direction a part writes, in the order `directionOf` finds them: each phrase found is blanked before the next is
 * looked for, so "largest to smallest" is one direction and "weight descending … date ascending" is two.
 */
export const directionsIn = (text: string): Array<"asc" | "desc"> => {
  const found: Array<"asc" | "desc"> = [];
  let rest = unquoted(text);
  for (;;) {
    const hit = DIRECTIONS.map(([re, direction]) => ({ m: re.exec(rest), direction })).find(({ m }) => m !== null);
    if (!hit?.m) return found;
    found.push(hit.direction);
    rest = rest.slice(0, hit.m.index) + " ".repeat(hit.m[0].length) + rest.slice(hit.m.index + hit.m[0].length);
  }
};
/** Whether words say a direction as a phrase ("descending", "largest first"), not a size word on its own ("largest"). */
const saysDirection = (words: string) => DIRECTIONS.slice(0, SIZE_ALONE).some(([re]) => re.test(words));
/**
 * Whether a part's direction is read from a size word on its own: "largest accounts", but not "largest first",
 * "largest to smallest" or "descending", which say the order of whatever column they sort. `text` is the part's text
 * with its names blanked, as its direction was read (`withoutNamedSizes`).
 */
export const directionFromSizeAlone = (text: string): boolean => {
  const at = DIRECTIONS.findIndex(([re]) => re.test(unquoted(text)));
  return at >= SIZE_ALONE;
};
/** The words of a direction that speak of how big or how old the rows are. */
const SIZE_OR_AGE_WORDS = "largest|biggest|highest|greatest|most|top|bottom|newest|latest|smallest|lowest|least|oldest|earliest|high|low";
const SIZE_OR_AGE = new RegExp(String.raw`\b(?:${SIZE_OR_AGE_WORDS})\b`);
/** A size or age word, or "first", which a direction's phrase ends with: "largest first". */
const ORDER_WORD = new RegExp(`^(?:${SIZE_OR_AGE_WORDS}|first)$`);
/**
 * Whether `words` (lower case, one space between) are words a sort's direction is read from: a size or age word,
 * "first", or a whole direction ("descending", "a to z"). A House Term may hold none of them (ADR 0024).
 */
export const readsOrder = (words: string): boolean => ORDER_WORD.test(words) || DIRECTIONS.some(([re]) => re.test(words));
/**
 * Whether a part's direction is read from a size or age word, on its own or in a phrase: "largest accounts", "largest
 * first", "newest first", "high to low". Not "descending", "A to Z" or "alphabetically", which say only the order of
 * whatever column they sort. `text` is as for `directionFromSizeAlone`.
 */
export const directionBySize = (text: string): boolean => {
  const bare = unquoted(text);
  const found = DIRECTIONS.find(([re]) => re.test(bare))?.[0].exec(bare);
  return !!found && SIZE_OR_AGE.test(found[0]);
};

type Span = { start: number; end: number };
const spanOf = (m: RegExpExecArray | null): Span | undefined => (m ? { start: m.index, end: m.index + m[0].length } : undefined);
/** Where a part writes the direction `directionOf` reads, and the count it reads ("top 10"), if anywhere. */
export const directionSpans = (text: string): { direction?: Span | undefined; count?: Span | undefined } => {
  const found = DIRECTIONS.find(([re]) => re.test(text));
  return { direction: found && spanOf(found[0].exec(text)), count: spanOf(COUNT.exec(text)) };
};

/**
 * Reads each part's direction again with the columns and values it names blanked, so a size word that belongs to a
 * name ("show top tier", where "Top tier" is a value) never asks for a sort (review fix).
 */
export const withoutNamedSizes = (
  input: NormalizedInput,
  mentions: ReadonlyArray<{ clauseIndex: number; start: number; end: number }>,
): NormalizedInput => ({
  ...input,
  clauses: input.clauses.map((clause) => {
    const spans = mentions.filter((m) => m.clauseIndex === clause.index);
    if (spans.length === 0) return clause;
    const { direction: _read, limit, ...rest } = clause;
    const blanked = spans.reduce((t, m) => t.slice(0, m.start) + " ".repeat(m.end - m.start) + t.slice(m.end), clause.text);
    const direction = directionOf(blanked);
    // A count inside a name ("Top 10 Holding") is part of the name, never a count.
    const keepsLimit = limit !== undefined && COUNT.test(unquoted(blanked));
    return { ...rest, ...(direction ? { direction } : {}), ...(keepsLimit ? { limit } : {}) };
  }),
});

/** Dotted thousands ("1.000.000"), or commas not in groups of three ("10,5"), are ambiguous across locales. */
const AMBIGUOUS_NUMBER = /^\d{1,3}(?:\.\d{3})+$|,(?!\d{3}(?:\D|$))/;

/**
 * "Period" said for a full stop: not after a word that makes a span of time of it ("this period", "prior period", "the
 * reporting period"), and not before one that carries it on ("period ending", "period over period").
 */
const PERIOD_SAID =
  /(?<!\b(?:this|last|prior|previous|current|next|that|the|same|each|every|per|a|one|reporting|accounting|fiscal|billing|pay|in|for|during|over|within|by|of)) period\b(?! (?:over|ending|ended|end|start|to|of|from|through)\b)/gi;

const cleanText = (raw: string): string =>
  raw
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    // Whitespace collapses first, so no pattern below scans a long run of spaces from every start.
    .replace(/\s+/g, " ")
    .replace(/ comma\b/gi, ",")
    // A dictated full stop. "Period" stays a word where it names a span of time: "this period", "the period ending".
    .replace(/ full stop\b/gi, ".")
    .replace(PERIOD_SAID, ".")
    .trim()
    .toLowerCase();

const comparatorBefore = (clause: string, at: number): Comparator | undefined => {
  const before = clause.slice(Math.max(0, at - 40), at);
  for (const [re, comparator] of COMPARATORS) {
    const m = re.exec(before);
    if (m) return NEGATED_COMPARISON.test(before.slice(0, m.index)) ? undefined : comparator;
  }
  return undefined;
};

/** The comparison around an amount: before it, else after it ("$1m or more"). */
const comparatorAround = (clause: string, at: number, end: number, date = false): Comparator | undefined =>
  comparatorBefore(clause, at) ?? trailingComparison(clause.slice(end, end + 40), date)?.comparator;

const extractLiterals = (clause: string): Literal[] => {
  const literals: Literal[] = [];
  const withoutQuotes = unquoted(clause);
  for (const m of clause.matchAll(QUOTED)) {
    const match = matchBefore(withoutQuotes, m.index ?? 0);
    literals.push({ kind: "text", value: m[1] ?? "", at: m.index ?? 0, ...(match ? { match } : {}) });
  }
  for (const m of withoutQuotes.matchAll(ISO_DATE)) {
    const comparator = comparatorAround(withoutQuotes, m.index ?? 0, (m.index ?? 0) + m[0].length, true);
    literals.push({ kind: "date", value: m[0], ...(comparator ? { comparator } : {}), at: m.index ?? 0 });
  }
  const withoutDates = withoutQuotes.replace(ISO_DATE, (s) => " ".repeat(s.length));
  for (const m of withoutDates.matchAll(NUMBER)) {
    const [whole, leading, dollar, inner, digits, scale, unit] = m;
    let at = m.index ?? 0;
    // A minus right after another amount ("$50k - $100k") or a word ("2020-2024") is a hyphen, so the amount
    // starts after it. A minus after "$" with no sign before it ("$-50k") is a sign.
    const hyphen = (leading !== undefined && hyphenAfterAmount(withoutDates, at)) || (inner !== undefined && dollar === undefined);
    if (hyphen) at += 1 + (withoutDates.slice(at + 1).match(/^\s*/)?.[0].length ?? 0);
    const negative = !hyphen && (leading !== undefined || inner !== undefined || /^(?:negative|minus)\b/.test(whole));
    const end = (m.index ?? 0) + whole.length;
    if (AMBIGUOUS_NUMBER.test(digits ?? "") || Number.isNaN(Number((digits ?? "").replace(/,/g, "")))) {
      literals.push({ kind: "unreadable", value: withoutDates.slice(at, end).trim(), at });
      continue;
    }
    let value = (negative ? -1 : 1) * Number((digits ?? "").replace(/,/g, "")) * (scale ? (MULTIPLIERS[scale] ?? 1) : 1);
    let kind: LiteralKind = "number";
    if (dollar || unit === "dollars") kind = "currency";
    if (unit === "%" || unit === "percent") {
      kind = "percent";
      value = value / 100;
    }
    const comparator = comparatorAround(withoutDates, at, end);
    literals.push({ kind, value: Number(value.toPrecision(12)), ...(comparator ? { comparator } : {}), at });
  }
  literals.sort((a, b) => a.at - b.at);
  return mergeBetween(clause, literals);
};

/** A literal's words as written in its part, such as "-$50k" or “$1m and $5m”, for questions that name it. */
export const literalText = (text: string, lit: Literal): string => {
  if (lit.kind === "text") return `"${lit.value}"`;
  // A relative date form's literal sits where its words do: "last 90 days".
  if (lit.words !== undefined) return lit.words;
  // A range of two ISO dates runs from the first date to the second: "2026-01-01 and 2026-03-31".
  if (lit.kind === "date" && lit.comparator === "between") {
    const second = ISO_DAY_AT.exec(text.slice(lit.at + 10, lit.at + 64));
    return second ? text.slice(lit.at, lit.at + 10 + second.index + second[0].length) : String(lit.value);
  }
  if (lit.kind === "date" || lit.kind === "unreadable") return String(lit.value);
  const bare = unquoted(text);
  const at = new RegExp(NUMBER.source, "y");
  at.lastIndex = lit.at;
  const first = at.exec(bare);
  if (!first) return String(lit.value);
  let end = first.index + first[0].length;
  if (lit.comparator === "between") {
    const next = new RegExp(NUMBER.source, "g");
    next.lastIndex = end;
    const second = next.exec(bare);
    if (second) end = second.index + second[0].length;
  }
  return text.slice(lit.at, end).trim();
};

const SCALE_AND_UNIT = /(?:(k|thousand|mm|m|million|bn|b|billion)\b)?\s*(%|percent|dollars)?$/;
const take = (value: number, scale?: string, unit?: string) =>
  Number(((value * (scale ? (MULTIPLIERS[scale] ?? 1) : 1)) / (unit === "%" || unit === "percent" ? 100 : 1)).toPrecision(12));

/**
 * One range from two bounds, lower first. A bound written with no scale or unit takes the other bound's: "between
 * 10-20%" is 10% to 20%, "between -10 and -5%" is -10% to -5%, and "between $1-2m" is $1,000,000 to $2,000,000. That
 * is read only when it is certain: the range must rise in the shared unit, and a scale ("m", "k") is shared only by a
 * compact "$1-2m" (a percent sign with any join). Anything else, such as "between $1 and 2m" or "between 5 and 50k", is
 * unreadable, so GridCue asks.
 */
const range = (clause: string, a: Literal, b: Literal, gap: string): Literal => {
  const aText = literalText(clause, a);
  const bText = literalText(clause, b);
  const [, aScale, aUnit] = SCALE_AND_UNIT.exec(aText) ?? [];
  const [, bScale, bUnit] = SCALE_AND_UNIT.exec(bText) ?? [];
  let value = a.value as number;
  let upper = b.value as number;
  const unclear: Literal = { kind: "unreadable", value: `${aText}${gap}${bText}`.replace(/\s+/g, " "), at: a.at };
  // A "$" bound beside a "%" bound ("between $10 and 20%") shares no unit.
  if (a.kind !== b.kind && a.kind !== "number" && b.kind !== "number") return unclear;
  const aBare = !aScale && !aUnit;
  // A bound written in full ("$500,000", "250000") is complete next to a scaled one ("$1m"): nothing to borrow.
  const complete = (text: string) => /\d,\d{3}|\d{4}/.test(text);
  const unitOf = (unit: string | undefined) => (unit === "%" || unit === "percent" ? "%" : undefined);
  // ...and so is a bound with its own "$" next to another with its own "$": "between $999 and $2k".
  const fullNextToScale =
    (aText.includes("$") && bText.includes("$")) ||
    (aBare ? complete(aText) && !!bScale && !unitOf(bUnit) : complete(bText) && !!aScale && !unitOf(aUnit));
  if (aBare !== (!bScale && !bUnit) && !fullNextToScale) {
    const signed = (text: string, lit: Literal) =>
      Math.sign(lit.value as number) * Number(/\d[\d,.]*/.exec(text)?.[0].replaceAll(",", "") ?? Number.NaN);
    // Only the first bound borrows, and only from the second: a scale in the compact "$1-2m" form, a percent sign
    // with any join ("between 10 and 20%"). "Between $1m and 2", "from 1m-2" and "between 5 and 50k" ask.
    if (!aBare || !(signed(aText, a) <= signed(bText, b))) return unclear;
    if (bScale && !/^\s*[-–]\s*$/.test(gap)) return unclear;
    value = take(value, bScale, bUnit);
  }
  if (value > upper) {
    // Written high to low with a scale on only one bound ("between $1m and $2"): the other probably lost its scale,
    // so swapping would invent a range nobody asked for. Bounds at like scales are swapped into order.
    if (!!aScale !== !!bScale) return unclear;
    [value, upper] = [upper, value];
  }
  return { kind: a.kind === "number" ? b.kind : a.kind, value, upper, comparator: "between", at: a.at };
};

/** What joins the two bounds of a range: "between $1m and $5m", "from $2-4m", "from 5% to 15%". */
const BETWEEN_JOIN = /^\s*(?:and|[-–]|to)\s*$/;
const FROM_JOIN = /^\s*(?:[-–]|to|through)\s*$/;

/** "between $1m and $5m", "from $1m to $5m" and "from 5-15%" become one literal with a lower and upper bound. */
const mergeBetween = (clause: string, literals: Literal[]): Literal[] => {
  const out: Literal[] = [];
  for (let i = 0; i < literals.length; i++) {
    const a = literals[i];
    const b = literals[i + 1];
    const before = a ? clause.slice(Math.max(0, a.at - 10), a.at) : "";
    // Two amounts make a range only when they are joined as one: "accounts from Northgate over $1m" is not one.
    const gap = a && b ? clause.slice(a.at + literalText(clause, a).length, b.at) : "";
    const ranged = (/\bbetween\s*$/.test(before) && BETWEEN_JOIN.test(gap)) || (/\bfrom\s*$/.test(before) && FROM_JOIN.test(gap));
    if (a && b && ranged && typeof a.value === "number" && typeof b.value === "number") {
      out.push(range(clause, a, b, gap));
      i++;
    } else if (a) {
      out.push(a);
    }
  }
  return out;
};

// --- Dates (named filters spec, 5.5; ADR 0026) ---------------------------------------------------------------------

/** What may lead a date form: "in", "in the", "over the", "during", "during the", "within the" or "for the". */
const DATE_LEAD = "(?:(?:in|during)(?: the)?|(?:over|within|for) the) ";
const DAY = String.raw`\d{4}-\d{2}-\d{2}`;
/** The first ISO date in some text. */
const ISO_DAY_AT = new RegExp(DAY);
/**
 * A relative date form, with what may lead it: "today", "in the last 90 days", "this quarter", "ytd". The words are
 * checked again by `readDateForm`, which reads a count from 1 to 999 and the right number of the unit: "last 0 days",
 * "last 1000 days" and "last 2 day" are no form. Compiled once: reading must stay fast.
 */
const RELATIVE_FORM = new RegExp(
  String.raw`(?<![\p{L}\p{N}'])(${DATE_LEAD})?(today|yesterday|(?:last|past) \d+ (?:days?|weeks?|months?|years?)|(?:this|last) (?:month|quarter|year)|(?:month|quarter|year) to date|[mqy]td)(?![\p{L}\p{N}])`,
  "gu",
);
/** Two ISO dates as one range: "between 2026-01-01 and 2026-03-31", "from 2026-01-01 to 2026-03-31", "… through …". */
const DAY_RANGE = new RegExp(
  String.raw`(?<![\p{L}\p{N}'])(?:between (${DAY}) and (${DAY})|from (${DAY}) (?:to|through) (${DAY}))(?![\p{L}\p{N}])`,
  "gu",
);
/**
 * A comparison right before a relative form, which asks: "before this quarter", "since last month", "over last year".
 * "Over the" leads a form, and is read with it.
 */
const COMPARED_BEFORE_FORM =
  /(?:(?<![\p{L}\p{N}'])(?:over|under|above|below|before|after|since|until|till|through|between|exceeding|prior to|(?:earlier|later|older|newer|more|less|greater|fewer|larger|smaller|higher|lower) than|at (?:least|most)|up to|on or (?:before|after)|at or (?:above|below))|[<>=≤≥])\s*$/u;
/** A date form's lead-in at the end of some text: "in the ", "during ". */
const DATE_LEAD_AT_END = new RegExp(String.raw`(?<![\p{L}\p{N}'])${DATE_LEAD}$`, "u");

/** Where a date form or a range of two ISO dates sits in a part's text, and the days it means, both included. */
export interface DateReading {
  /** Where its words start, a lead-in included ("in the last 90 days"), and where they end. */
  start: number;
  end: number;
  /** Where the form's own words start, after its lead-in: "last 90 days". For a range, where its first date is written. */
  at: number;
  /** A relative form's words as written: "last 90 days", "ytd". A range of two ISO dates has none. */
  words?: string;
  first: string;
  last: string;
  /** Whether it means one day: "today", "yesterday". */
  oneDay: boolean;
}

/** A form's days, or `undefined` when one of them falls outside the years 0001 to 9999 ("this quarter" late in 9999). */
const daysOf = (form: DateForm, today: string, fiscalYearStart: number): DayRange | undefined => {
  try {
    return datesOf(form, today, fiscalYearStart);
  } catch (error) {
    if (error instanceof RangeError) return undefined;
    throw error;
  }
};

/** What date words are read with: today in the Calendar's time zone, and the month its year starts in. */
export interface DateOptions {
  /** Today, written like 2026-11-13, or a function that gives it, called only when a relative form needs it. */
  today?: string | (() => string);
  /** The first month of the year, 1 to 12. Default 1. */
  fiscalYearStart?: number;
}

/**
 * The date forms and ranges in a part's text (spec 5.5), in the order written, never in quoted text:
 * - a relative form, "today", "last 90 days", "this quarter", "ytd", maybe after "in", "in the", "over the", "during",
 *   "during the", "within the" or "for the". With no `today`, none is read. Right after a comparison word ("before
 *   this quarter", "since last month") it is not read either: the caller asks;
 * - two ISO dates as one range, both real days: "between A and B", "from A to B", "from A through B". Written high to
 *   low, the ends are swapped. With a comparison after the second date ("… or later") it is no range.
 * Every other time word is left unread, and the caller asks about it.
 */
export const dateReadings = (text: string, options: DateOptions = {}): DateReading[] => {
  const bare = unquoted(text);
  const out: DateReading[] = [];
  for (const m of bare.matchAll(DAY_RANGE)) {
    const a = m[1] ?? m[3] ?? "";
    const b = m[2] ?? m[4] ?? "";
    if (!isDay(a) || !isDay(b)) continue;
    // A comparison after the second date changes the range again ("from 2026-01-01 to 2026-03-01 or later"): no range
    // is read, and the two dates are read as they are today.
    if (trailingComparison(bare.slice(m.index + m[0].length, m.index + m[0].length + 40), true)) continue;
    const [first, last] = a <= b ? [a, b] : [b, a];
    out.push({ start: m.index, end: m.index + m[0].length, at: m.index + m[0].indexOf(a), first, last, oneDay: false });
  }
  let today: string | undefined;
  for (const m of bare.matchAll(RELATIVE_FORM)) {
    const lead = m[1] ?? "";
    const said = m[2] ?? "";
    if (!lead && COMPARED_BEFORE_FORM.test(bare.slice(Math.max(0, m.index - 24), m.index))) continue;
    const form = readDateForm(said);
    if (!form || options.today === undefined) continue;
    today ??= typeof options.today === "function" ? options.today() : options.today;
    const days = daysOf(form, today, options.fiscalYearStart ?? 1);
    // A form whose days can't be written, past the years 0001 to 9999, is no form: the caller asks about its words.
    if (!days) continue;
    const { first, last } = days;
    const at = m.index + lead.length;
    // The words as written, in lower case as `normalize` keeps them, but for "MTD", "QTD" and "YTD".
    const words = text.slice(at, at + said.length).replace(/^[mqy]td$/u, (w) => w.toUpperCase());
    out.push({ start: m.index, end: m.index + m[0].length, at, words, first, last, oneDay: form.kind === "day" });
  }
  return out.sort((x, y) => x.start - y.start);
};

/** A date reading as a literal: one day, or a range with `between`. A relative form's literal keeps its words. */
const dateLiteral = (r: DateReading): Literal => ({
  kind: "date",
  value: r.first,
  ...(r.oneDay ? {} : { upper: r.last, comparator: "between" as const }),
  at: r.at,
  ...(r.words !== undefined ? { words: r.words } : {}),
});

/** Replaces the literals inside each date reading with the reading's own literal. */
const withDates = (text: string, literals: Literal[], options: DateOptions): Literal[] => {
  const readings = dateReadings(text, options);
  if (readings.length === 0) return literals;
  const inside = (lit: Literal) => readings.some((r) => lit.at >= r.start && lit.at < r.end);
  return [...literals.filter((lit) => !inside(lit)), ...readings.map(dateLiteral)].sort((a, b) => a.at - b.at);
};

/** A part with no instruction verb at all, such as "advisor" in "group by custodian, then advisor". */
const NO_VERB = new RegExp(`^(?!.*\\b(?:${VERB_ALT})(?:ed)?\\b)`);
/** A verb that takes "by", so a following "then by …" part can continue it. */
const LEVEL_VERB = /\b(sort(?:ed)?|order(?:ed)?|group(?:ed)?)\s+by\b/;

/** Splits the request into parts. Punctuation or a verb inside quoted text never splits it: `"Smith. Jones"`. */
const splitOutsideQuotes = (text: string): string[] => {
  const out: string[] = [];
  let start = 0;
  // Quoted text is filled with letters, not spaces, so it can't form a long run of spaces for SPLIT to scan.
  const filled = text.replace(QUOTED, (s) => `"${"x".repeat(s.length - 2)}"`);
  for (const m of filled.matchAll(SPLIT)) {
    out.push(text.slice(start, m.index));
    start = (m.index ?? 0) + m[0].length;
  }
  out.push(text.slice(start));
  return out.flatMap(splitKeep);
};

/**
 * "Clear filters except accounts over $1m", "reset the view but keep trusts": what to keep is its own part, after the
 * clear or reset. The joining words are dropped, so "except" never reads as excluding what follows.
 */
// Only a clear of the view's own changes splits: "remove northgate accounts except trusts" is not one.
const CLEAR_WORD =
  /^(?:please )?(?:ungroup\b|(?:clear|remove|reset|undo|drop)(?: all| every)?(?: the| my| of the)? (?:filters?|filtering|sorts?|sorting|grouping|groups?|view|everything)\b)/;
const KEEP_WORDS =
  / (?:except(?: for)?|but(?= (?:keep|leave)\b| (?:the |my )?(?:sort|sorting|sorts|grouping|groups?|filters?)\b)|other than|apart from) /g;
/**
 * Whether `words` (lower case, one space between) start an instruction here: a verb a request is split at ("show",
 * "reset", "export"), or one that clears the view ("undo the view"). A House Term may hold none of them (ADR 0024).
 */
export const startsInstruction = (words: string): boolean => WHOLE_VERB.test(words) || CLEAR_WORD.test(`${words} the view`);
/** Marks a part split off by `splitKeep`; `normalize` turns it into `Clause.keeps`. */
const KEPT = "\u0001";
const splitKeep = (part: string): string[] => {
  const bare = unquoted(part).trimStart();
  const clear = CLEAR_WORD.exec(bare);
  if (!clear) return [part];
  const offset = part.length - bare.length;
  KEEP_WORDS.lastIndex = clear[0].length;
  const keep = KEEP_WORDS.exec(bare);
  return keep ? [part.slice(0, offset + keep.index), KEPT + part.slice(offset + keep.index + keep[0].length)] : [part];
};

/** A sort's verb with "by": "sort by", "ordered by". */
const SORT_BY = /\b(?:sort|order)(?:ed)?\s+by\b/;
/**
 * What joins a sort's levels: a comma, "and", or both. A join starts only at the first space of its run, so a long run
 * of spaces (blanked quoted text) is read once, not once for each space in it.
 */
const LEVEL_JOIN = /(?<!\s)\s*,\s*(?:and\s+)?|(?<!\s)\s+and\s+/g;
/**
 * "Sort by weight descending and pickup date ascending": each level says its own direction, so each is its own part,
 * continuing the sort as "then by pickup date ascending" does. A part holds one direction, so read as one part every
 * level would take the first. A join splits only when the words on both sides of it say a direction as a phrase, and
 * the words after it hold no verb: "sort by weight descending and pickup date" stays one part.
 */
const splitSortLevels = (part: string): string[] => {
  const bare = unquoted(part);
  const verb = SORT_BY.exec(bare);
  if (!verb) return [part];
  const from = verb.index + verb[0].length;
  const joins = [...bare.slice(from).matchAll(LEVEL_JOIN)].map((m) => ({
    start: from + (m.index ?? 0),
    end: from + (m.index ?? 0) + m[0].length,
  }));
  if (joins.length === 0) return [part];
  const out: string[] = [];
  let start = 0;
  joins.forEach((join, i) => {
    const before = bare.slice(i === 0 ? 0 : (joins[i - 1]?.end ?? 0), join.start);
    const after = bare.slice(join.end, joins[i + 1]?.start ?? bare.length);
    if (!saysDirection(before) || !saysDirection(after) || !NO_VERB.test(after)) return;
    out.push(part.slice(start, join.start));
    start = join.end;
  });
  if (out.length === 0) return [part];
  // The levels after the first take the sort's verb as "by …" parts do.
  return [out[0] as string, ...[...out.slice(1), part.slice(start)].map((p) => (/^by\b/.test(p) ? p : `by ${p}`))];
};

/** What `normalize` reads dates with (named filters spec, 5.5). */
export interface NormalizeOptions {
  /** Today in the Calendar's time zone, written like 2026-11-13. Without it, relative forms ("last 90 days") are not read. */
  today?: string;
  /** The Calendar. Its first month of the year places quarters and years; its time zone is already in `today`. */
  calendar?: Pick<Calendar, "fiscalYearStart">;
}

/**
 * Deterministically splits a request into clauses and extracts literals code handles better than a model.
 *
 * With `options`, dates are read too (named filters spec, 5.5): two ISO dates written as one range become one `between`
 * literal, and with `today` each relative form ("last 90 days", "this quarter", "ytd") becomes a date literal of its
 * fixed days, with its words in `Literal.words`. Without `today`, relative forms are not read, and the compiler asks
 * about them. Without `options`, the literals are exactly the ones the Intent Provider is sent.
 */
export const normalize = (raw: string, options?: NormalizeOptions): NormalizedInput => {
  if (options?.today !== undefined && !isDay(options.today)) {
    throw new GridCueError("INPUT_CLOCK", "today must be a real day, written like 2026-11-13.");
  }
  const dates: DateOptions | undefined = options && {
    ...(options.today !== undefined ? { today: options.today } : {}),
    ...(options.calendar?.fiscalYearStart !== undefined ? { fiscalYearStart: options.calendar.fiscalYearStart } : {}),
  };
  const text = cleanText(raw);
  // "group by account type, then by advisor": the second part leaves out its verb and continues the first.
  let levelVerb: string | undefined;
  const parts = splitOutsideQuotes(text)
    .flatMap(splitMidLine)
    .flatMap(splitSortLevels)
    .map((p) =>
      p
        .trim()
        .replace(/^(?:and|then)\s+/, "")
        .replace(/[,\s]+$/, ""),
    )
    .map((p) => (p.startsWith(KEPT) ? { p: p.slice(1).trim(), keeps: true } : { p, keeps: false }))
    .filter(({ p }) => p.length > 0)
    .map(({ p, keeps }) => {
      // "then by advisor", or a bare "then advisor" of at most three words, continues the sort or grouping before it.
      const bare = !/^by\b/.test(p) && NO_VERB.test(p) && p.split(" ").length <= 3;
      const verb = levelVerb && (/^by\b/.test(p) || bare) ? levelVerb : undefined;
      const part = verb ? (/^by\b/.test(p) ? `${verb} ${p}` : `${verb} by ${p}`) : p;
      levelVerb = part.match(LEVEL_VERB)?.[1];
      const continues: Clause["continues"] = verb ? (/^group/.test(verb) ? "group" : "sort") : undefined;
      return { part, continues, keeps };
    });
  return {
    text,
    clauses: parts.map(({ part, continues, keeps }, index) => {
      const bare = unquoted(part);
      const direction = directionOf(bare);
      const count = COUNT.exec(bare);
      const digits = count?.[1] ?? "";
      // The count's digits are blanked, keeping offsets, so "top 10" never reads as "equal to 10".
      const at = count ? count.index + count[0].length - digits.length : -1;
      const literalText = count ? part.slice(0, at) + " ".repeat(digits.length) + part.slice(at + digits.length) : part;
      return {
        index,
        text: part,
        literals: dates ? withDates(literalText, extractLiterals(literalText), dates) : extractLiterals(literalText),
        ...(direction ? { direction } : {}),
        ...(continues ? { continues } : {}),
        ...(count ? { limit: Number(digits.replaceAll(",", "")) } : {}),
        ...(keeps ? { keeps: true as const } : {}),
      };
    }),
  };
};
