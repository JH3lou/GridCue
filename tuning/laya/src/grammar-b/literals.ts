import type { ColumnKind } from "gridcue";
import { type Marked, marked, type Piece } from "./pieces";
import type { R } from "./random";

/** How an amount is written, from the gold number. GridCue reads the digits back as the same number. */
/** One way to write every end of a range, so GridCue reads "$5 and $10" and not "5 dollars and $10". */
export interface Steady {
  percent: "%" | " percent";
  currency: "symbol" | "dollars" | "plain";
  grouped: boolean;
}

export const steadyStyle = (r: R): Steady => ({
  percent: r.chance(0.7) ? "%" : " percent",
  currency: r.weighted([
    ["symbol", 70],
    ["dollars", 15],
    ["plain", 15],
  ] as const),
  grouped: r.chance(0.55),
});

export const amountText = (kind: ColumnKind, value: number, r: R, steady?: Steady): string => {
  const negative = value < 0;
  const abs = Math.abs(value);
  if (steady) {
    if (kind === "percent") return `${negative ? "-" : ""}${Math.round(abs * 1e6) / 1e4}${steady.percent}`;
    const body = abs.toLocaleString("en-US", { maximumFractionDigits: 4, useGrouping: steady.grouped && abs >= 1000 });
    if (kind === "currency" && steady.currency === "symbol") return `${negative ? "-" : ""}$${body}`;
    if (kind === "currency" && steady.currency === "dollars") return `${negative ? "-" : ""}${body} dollars`;
    return `${negative ? "-" : ""}${body}`;
  }
  if (kind === "percent") {
    // Gold holds a fraction of four decimals: 0.0731 is "7.31%".
    const shown = Math.round(abs * 1e6) / 1e4;
    return `${negative ? "-" : ""}${shown}${r.chance(0.7) ? "%" : " percent"}`;
  }
  const grouped = abs >= 1000 && r.chance(0.55);
  const body = (() => {
    if (abs >= 1000 && abs % 1000 === 0 && r.chance(0.2)) return `${abs / 1000}k`;
    if (kind === "currency" && r.chance(0.35)) {
      return abs.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: grouped });
    }
    return abs.toLocaleString("en-US", { maximumFractionDigits: 4, useGrouping: grouped });
  })();
  if (kind === "currency") {
    const form = r.weighted([
      ["symbol", 70],
      ["dollars", 15],
      ["plain", 15],
    ] as const);
    if (form === "symbol") return `${negative ? "-" : ""}$${body}`;
    if (form === "dollars") return `${negative ? "-" : ""}${body} dollars`;
  }
  return `${negative ? "-" : ""}${body}`;
};

export type Comparison = "eq" | "neq" | "gt" | "gte" | "lt" | "lte";

/** What goes before and after a literal to say a comparison. Each is one way to say it. */
interface Form {
  before: string;
  after?: string;
}

const AMOUNT_FORMS: Record<Comparison, Form[]> = {
  gt: [
    { before: "over " },
    { before: "above " },
    { before: "greater than " },
    { before: "more than " },
    { before: "exceeding " },
    { before: "higher than " },
    { before: "> " },
  ],
  gte: [
    { before: "at least " },
    { before: "no less than " },
    { before: "greater than or equal to " },
    { before: "at or above " },
    { before: "≥ " },
    { before: "", after: " or more" },
    { before: "", after: " or above" },
    { before: "", after: " and up" },
  ],
  lt: [
    { before: "under " },
    { before: "below " },
    { before: "less than " },
    { before: "lower than " },
    { before: "smaller than " },
    { before: "< " },
  ],
  lte: [
    { before: "at most " },
    { before: "up to " },
    { before: "no more than " },
    { before: "at or below " },
    { before: "less than or equal to " },
    { before: "≤ " },
    { before: "", after: " or less" },
    { before: "", after: " or below" },
  ],
  eq: [{ before: "exactly " }, { before: "equal to " }, { before: "equals " }, { before: "= " }, { before: "of " }],
  neq: [{ before: "not equal to " }, { before: "other than " }, { before: "anything but " }, { before: "not " }, { before: "except " }],
};

const DATE_FORMS: Record<Comparison, Form[]> = {
  gt: [{ before: "after " }, { before: "later than " }],
  gte: [{ before: "on or after " }, { before: "since " }, { before: "", after: " or later" }],
  lt: [{ before: "before " }, { before: "earlier than " }],
  lte: [{ before: "on or before " }, { before: "", after: " or earlier" }],
  eq: [{ before: "exactly " }, { before: "equal to " }],
  neq: [{ before: "other than " }],
};

export type Literal = (text: string) => Marked;

/** The comparison written around a literal, as a run of pieces: "over 5,000", "5,000 or more", "on or after 2026-03-05". */
export const comparison = (op: Comparison, date: boolean, literal: Marked, r: R, predicate = false): Piece[] => {
  const all = (date ? DATE_FORMS : AMOUNT_FORMS)[op];
  // After "is", "of" and "except" don't read ("usage is of 5"), and a bare value does ("usage is 5").
  const bare: Form[] = op === "eq" && !date ? [{ before: "" }] : [];
  const forms = predicate ? [...all.filter((f) => f.before !== "of " && f.before !== "except "), ...bare] : all;
  const form = r.pick(forms);
  return [form.before, literal, ...(form.after ? [form.after] : [])];
};

/** "between 5 and 10". GridCue reads no "from 5 to 10", which asks how to compare. */
export const range = (low: Marked, high: Marked): Piece[] => ["between ", low, " and ", high];

export const literalMark = (text: string, value: number | string | boolean, role: "value" | "min" | "max" | "count"): Marked =>
  marked(text, { kind: "literal", value, role });
