import { type Clause, type LiteralKind, unquoted } from "./normalize";
import type { ColumnKind, EnumValue } from "./protocol";
import { findMentions, type TextMatch } from "./text-match";

/** The column kinds a literal of each kind can filter. An unreadable number fits none, so GridCue asks. */
export const LITERAL_COLUMN_KINDS: Readonly<Record<LiteralKind, readonly ColumnKind[]>> = {
  number: ["number", "currency", "percent"],
  currency: ["currency", "number"],
  percent: ["percent"],
  date: ["date", "datetime"],
  text: ["string"],
  unreadable: [],
};

/** A column or enum value a Clause names by one of its Host-declared names. */
export interface Mention {
  clauseIndex: number;
  columnId: string;
  /** Set when the text named an enum value, such as "roth". Its column is implied. */
  valueId?: string;
  /**
   * A row or entity noun that grammar couldn't place, such as "households" in "largest households first": it may mean
   * the column or the records (ADR 0015). The provider may be asked which.
   */
  ambiguous?: true;
  /** The words as written. Set on ambiguous Mentions. */
  text?: string;
  /** The value was excluded, not chosen: "non-retirement", "excluding trusts". The compiler filters to the others. */
  negated?: true;
  /**
   * Another entity ranked by size ("largest households first") whose column can't hold a size, such as the text
   * Household: it can only mean the records. Code reads that from the column's kind, like the amount rule (ADR 0015).
   */
  records?: true;
  start: number;
  end: number;
}

/** What matching needs from a column. Schema columns and provider candidates both fit. */
export interface MentionColumn {
  id: string;
  label: string;
  kind: ColumnKind;
  aliases?: readonly string[] | undefined;
  enumValues?: readonly EnumValue[] | undefined;
  entity?: string | undefined;
  valueGroups?: ReadonlyArray<{ label: string; aliases?: readonly string[] | undefined; values: readonly string[] }> | undefined;
}

// A column name "where the rows go" names the rows, not the column (ADR 0013): "Roth accounts",
// "accounts with …", "sort households by …", "accounts over $1M" when Account number can't hold an amount.
// The rules lean toward "the rows": a name wrongly read as the rows falls back to the provider, while one
// wrongly read as a column overrides it.
// "At" is a qualifier ("accounts at Northgate") except where it starts a comparison or an amount: "gain at least
// $100k", "market value at $1m".
const QUALIFIER_AFTER =
  /^\s*(?:with|without|where|whose|that|which|at(?!\s+(?:(?:least|most|or\s+(?:above|below))\b|[-−$\d]))|in|from(?!\s+[-−$\d])|having|held|owned)\b/;
const BY_AFTER = /^\s*by\b/;
const COMPARISON_AFTER =
  /^\s*(?:(?:is|are)\s+)?(?:(?:no|not)\s+)?(?:over|under|above|below|exceed(?:s|ing)?|(?:more|greater|larger|bigger|higher|less|fewer|smaller|lower) than|at least|at most|at or above|at or below|up to|between|from(?=\s+[-−$\d])|[<>=≤≥])/;
// A superlative ranks rows: "biggest accounts first", "largest households first", "top 10 households" (ADR 0018).
const SUPERLATIVE_BEFORE =
  /\b(?:biggest|largest|smallest|highest|lowest|greatest|least|most|top|bottom|best|worst|richest|poorest|newest|oldest)\s+(?:(?:\d{1,3}(?:,\d{3})+|\d+)\s+)?(?:[\p{L}-]+\s+)?$/u;
// These slots always hold a column: "sort by value in descending order", "hide the account column".
const COLUMN_SLOT_BEFORE = /\b(?:by|on)\s+(?:the\s+)?$/;
const COLUMN_WORD_AFTER = /^\s*columns?\b/;
/** Where a quoted name is a column: 'hide "gain"', 'sort by "market value"', 'columns: "gain", "advisor"'. */
const QUOTED_COLUMN_BEFORE = /(?:\b(?:hide|unhide|show|by|on|keep|only|columns?|and)|,|:) ?(?:the )?$/;

// A symbol that ends a name ("Available Cash $") is part of it, so "Available Cash $" and "Available Cash %" stay apart.
const nameKey = (name: string) =>
  [...(name.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []), ...(/([^\p{L}\p{N}\s])\s*$/u.exec(name)?.slice(1) ?? [])].join(" ");

/** Keeps only names that point at exactly one item. An ambiguous name is left to the provider. */
const unambiguous = <T>(entries: Array<{ item: T; key: string; names: string[] }>) => {
  const owners = new Map<string, Set<string>>();
  for (const e of entries) {
    for (const n of e.names) {
      const k = nameKey(n);
      owners.set(k, (owners.get(k) ?? new Set()).add(e.key));
    }
  }
  return entries.map((e) => ({ item: e.item, names: e.names.filter((n) => owners.get(nameKey(n))?.size === 1) }));
};

/** Where grammar puts a column-name match: a column slot, the rows, or undecided. */
const placement = (
  clause: Clause,
  hit: TextMatch<MentionColumn>,
  others: ReadonlyArray<TextMatch<unknown>>,
): "column" | "rows" | "ranked" | "mismatch" | undefined => {
  const before = clause.text.slice(0, hit.start);
  const after = clause.text.slice(hit.end);
  // A name written with its symbol ("account #") is the declared column name, never the rows.
  if (COLUMN_SLOT_BEFORE.test(before) || COLUMN_WORD_AFTER.test(after) || /[^\p{L}\p{N}\s]/u.test(clause.text.slice(hit.start, hit.end)))
    return "column";
  const wordEnd = before.trimEnd().length;
  if (others.some((o) => o !== hit && o.end <= hit.start && o.end >= wordEnd)) return "rows";
  if (QUALIFIER_AFTER.test(after) || BY_AFTER.test(after)) return "rows";
  // A yes/no column can't be ranked, so "the most restricted accounts" still names Restricted holdings.
  // Ranked by a superlative. For the grid's own row noun that is the rows; for another entity it may be the records.
  if (SUPERLATIVE_BEFORE.test(before) && hit.item.kind !== "boolean") return "ranked";
  // An amount right after the name reads like a comparison: "accounts $500k minimum".
  const amountNext = clause.literals.some((l) => l.at >= hit.end && l.kind !== "text" && /^\s*$/.test(clause.text.slice(hit.end, l.at)));
  if (COMPARISON_AFTER.test(after) || amountNext) {
    // With an amount after it, the kind decides: "value over $1M" is a column, "accounts over $1M" the rows (the
    // caller decides which, from the noun). With none, the word is a preposition: "accounts under each advisor".
    const literal = clause.literals.filter((l) => l.at >= hit.end).sort((a, b) => a.at - b.at)[0];
    if (!literal) return "rows";
    return literal.kind !== "unreadable" && !LITERAL_COLUMN_KINDS[literal.kind].includes(hit.item.kind) ? "mismatch" : undefined;
  }
  return undefined;
};

/** "for each account", "every account", "per account". */
const EACH_BEFORE = /\b(?:each|every|per)\s+$/;
/** "households" and "household" name the same noun. */
const singular = (words: string) => nameKey(words).replace(/(?:es|s)$/, "");
/** A value named after one of these is excluded, not chosen: "non-retirement", "excluding trusts". Left to the provider. */
// "Hide taxable accounts", "exclude the trusts": the rows named are the ones to leave out (filtered to the others).
export const LEAVES_OUT = String.raw`(?:non|not(?: including)?|no|excluding|except|but|other than|apart from|besides|without|hide|exclude|remove|(?:don't|dont|do not|never|no longer) (?:show|include|display|list|see)(?: me)?)(?:\s+(?:at|in|from|with|the|all|any))?[\s-]*`;
const NEGATED_BEFORE = new RegExp(String.raw`\b${LEAVES_OUT}$`);
/** What joins the values of one list: "Northgate or Harborline", "trusts, IRAs, and Roths". */
const LIST_JOIN = /^\s*(?:,\s*)?(?:(?:or|and|nor)\s+)?(?:(?:at|in|from)\s+)?$/;

/**
 * Finds the columns and enum values each Clause names by a Host-declared label or alias. Deterministic,
 * so these never depend on a provider's score. Pass exposed columns only: Mentions are sent to the provider.
 */
export const matchMentions = (
  clauses: readonly Clause[],
  columns: readonly MentionColumn[],
  options: { rowNoun?: string | undefined } = {},
): Mention[] => {
  // A value group ("retirement") names several values of one column, so it yields one Mention per value (ADR 0015).
  const valueEntries = unambiguous(
    columns.flatMap((c) => [
      ...(c.enumValues ?? []).map((v) => ({
        item: { columnId: c.id, valueIds: [v.id] },
        key: `${c.id}\u0000${v.id}`,
        names: [v.label, ...(v.aliases ?? [])],
      })),
      ...(c.valueGroups ?? []).map((g) => ({
        item: { columnId: c.id, valueIds: [...g.values] },
        key: `${c.id}\u0000group\u0000${g.label}`,
        names: [g.label, ...(g.aliases ?? [])],
      })),
    ]),
  );
  // A row noun or entity word that grammar leaves undecided may mean the column or the records.
  const nouns = (col: MentionColumn) => [options.rowNoun, col.entity].filter((n): n is string => !!n).map(singular);
  // A name that ends in a symbol ("Yield %") is also read without it ("yield over 5%"), unless another column's name
  // reads the same without its symbol ("Cash $" and "Cash %"): then the symbol is needed to tell them apart.
  const bare = (n: string) => n.replace(/\s*[^\p{L}\p{N}\s]\s*$/u, "");
  const bareOwners = new Map<string, Set<string>>();
  for (const c of columns)
    for (const n of [c.label, ...(c.aliases ?? [])])
      bareOwners.set(nameKey(bare(n)), (bareOwners.get(nameKey(bare(n))) ?? new Set()).add(c.id));
  const withBare = (names: string[]) => [
    ...names,
    ...names.filter((n) => bare(n) !== n && bare(n) && bareOwners.get(nameKey(bare(n)))?.size === 1).map(bare),
  ];
  const columnEntries = unambiguous(columns.map((c) => ({ item: c, key: c.id, names: withBare([c.label, ...(c.aliases ?? [])]) })));
  const columnNames = new Set(columnEntries.flatMap((e) => e.names.map(nameKey)));
  return clauses.flatMap((clause) => {
    // A quoted column name in a column slot is still that column ('hide "market value"'). Quoted text anywhere else
    // is a value as written (`advisor containing "custodian"`), never a name.
    const quotedColumns = clause.text.replace(/"([^"]+)"/g, (s, inner: string, at: number) =>
      columnNames.has(nameKey(inner)) &&
      (QUOTED_COLUMN_BEFORE.test(clause.text.slice(Math.max(0, at - 24), at)) || COLUMN_WORD_AFTER.test(clause.text.slice(at + s.length)))
        ? s
        : " ".repeat(s.length),
    );
    // Values first, masked out, so "Roth IRA" is not also read as a column name. Quoted text is a value as written
    // (`advisor containing "Northgate"`), never one of the Host's values. The longer name still wins, as within each
    // list: a value's name inside a longer column name ("border" in "border flag") is the column's.
    const valueHits = findMentions(unquoted(clause.text), valueEntries);
    const unmasked = valueHits.length > 0 ? findMentions(quotedColumns, columnEntries) : [];
    const values = valueHits.filter(
      (v) => !unmasked.some((col) => col.start < v.end && v.start < col.end && col.end - col.start > v.end - v.start),
    );
    const masked = values.reduce((t, h) => t.slice(0, h.start) + " ".repeat(h.end - h.start) + t.slice(h.end), quotedColumns);
    // With no value left to mask, the columns are the ones already found, if any were looked for.
    const cols =
      values.length > 0
        ? findMentions(masked, columnEntries)
        : valueHits.length > 0
          ? unmasked
          : findMentions(quotedColumns, columnEntries);
    const all: TextMatch<unknown>[] = [...values, ...cols];
    // A negation covers a list of values of the same column: "not at Northgate or Harborline".
    const negatedHits = new Set<TextMatch<unknown>>();
    values.forEach((h, i) => {
      const prev = values[i - 1];
      const listed =
        !!prev && negatedHits.has(prev) && prev.item.columnId === h.item.columnId && LIST_JOIN.test(clause.text.slice(prev.end, h.start));
      if (listed || NEGATED_BEFORE.test(clause.text.slice(0, h.start))) negatedHits.add(h);
    });
    return [
      ...values.flatMap((h) => {
        const negated = negatedHits.has(h);
        return h.item.valueIds.map((valueId) => ({
          clauseIndex: clause.index,
          columnId: h.item.columnId,
          valueId,
          start: h.start,
          end: h.end,
          ...(negated ? { negated: true as const } : {}),
        }));
      }),
      ...cols.flatMap((h): Mention[] => {
        const place = placement(clause, h, all);
        const text = clause.text.slice(h.start, h.end);
        const isRowNoun = !!options.rowNoun && singular(text) === singular(options.rowNoun);
        // "the household for each account", "per account": the grid's own row noun after "each" or "per" is the rows.
        if (isRowNoun && EACH_BEFORE.test(clause.text.slice(0, h.start))) return [];
        // Any name of a column that declares an entity names that entity: "reps" for Advisor.
        const isEntity = !!h.item.entity;
        const sized = ["number", "currency", "percent", "date", "datetime"].includes(h.item.kind);
        // "largest households first" ranks another entity: the column's values or the households as records. "Top 10
        // scores" may rank by a column that holds a size, so it is asked about too, never dropped for the main value
        // column (review fix).
        const rankedEntity = place === "ranked" && (isEntity || sized) && !isRowNoun;
        if (place === "rows" || (place === "ranked" && !rankedEntity)) return [];
        // A name before an amount it can't hold is the rows when it is the grid's row noun or another entity
        // ("accounts over 10%", "households over $10M"), or when the Host declares no row noun to tell them apart.
        // Any other column stays named, so the compiler asks about it rather than filter another column: "gain
        // over 10%".
        // With no row noun declared, only a column that holds no amount at all can be the rows: "accounts over $1M"
        // (Account number is text). A column that holds another kind of amount is a measure: "gain over 10%".
        const holdsAmount = ["number", "currency", "percent", "date", "datetime"].includes(h.item.kind);
        if (place === "mismatch" && (isEntity || nouns(h.item).includes(singular(text)) || (!options.rowNoun && !holdsAmount))) return [];
        const ambiguous = rankedEntity || (place === undefined && nouns(h.item).includes(singular(text)));
        if (rankedEntity && !sized) {
          return [{ clauseIndex: clause.index, columnId: h.item.id, start: h.start, end: h.end, ambiguous: true, text, records: true }];
        }
        return [
          {
            clauseIndex: clause.index,
            columnId: h.item.id,
            start: h.start,
            end: h.end,
            ...(ambiguous ? { ambiguous: true as const, text } : {}),
          },
        ];
      }),
    ].sort((a, b) => a.start - b.start);
  });
};
