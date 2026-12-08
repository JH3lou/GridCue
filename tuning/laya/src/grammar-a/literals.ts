import { type ColumnKind, normalize, type Scalar } from "gridcue";

/** Today for the date check; no wording here is relative, so the day only has to be real. */
const TODAY = "2026-12-08";

/** The literals GridCue reads in `text`, as `[value, upper]` pairs in the order written. */
const readLiterals = (text: string): Array<[Scalar, Scalar | undefined]> =>
  normalize(text, { today: TODAY }).clauses.flatMap((c) => c.literals.map((l): [Scalar, Scalar | undefined] => [l.value, l.upper]));

/** Whether GridCue reads `text` as exactly these literals, in this order. */
export const readsAs = (text: string, expected: ReadonlyArray<[Scalar, Scalar?]>): boolean => {
  const got = readLiterals(text);
  return got.length === expected.length && got.every(([v, u], i) => v === expected[i]?.[0] && u === expected[i]?.[1]);
};

const comma = (v: number): string => v.toLocaleString("en-US", { maximumFractionDigits: 6 });
const plain = (v: number): string => String(v);

/** The ways one amount can be written, before any is checked. `v` is the gold value, so a percent is a fraction. */
const amountForms = (kind: ColumnKind, v: number): string[] => {
  const sign = v < 0 ? "-" : "";
  const abs = Math.abs(v);
  if (kind === "percent") {
    const pct = Number((abs * 100).toPrecision(12));
    return [`${sign}${pct}%`, `${sign}${pct} percent`, `${sign}${pct}%`];
  }
  const scaled: string[] = [];
  if (abs >= 1000 && abs % 1000 === 0) scaled.push(`${abs / 1000}k`);
  if (abs >= 1_000_000 && abs % 100_000 === 0) scaled.push(`${abs / 1_000_000}m`);
  if (kind === "currency") {
    return [
      `${sign}$${comma(abs)}`,
      `${sign}$${comma(abs)}`,
      `${sign}$${plain(abs)}`,
      ...scaled.map((s) => `${sign}$${s}`),
      ...(v < 0 ? [`negative $${comma(abs)}`] : []),
    ];
  }
  return [
    `${sign}${comma(abs)}`,
    `${sign}${plain(abs)}`,
    ...scaled.map((s) => `${sign}${s}`),
    ...(v < 0 ? [`negative ${comma(abs)}`] : []),
  ];
};

/** The first form of the amount (starting from a drawn one) that GridCue reads back as exactly `v`. */
export const amountText = (kind: ColumnKind, v: number, start: number): string | undefined => {
  const forms = amountForms(kind, v);
  for (let i = 0; i < forms.length; i++) {
    const form = forms[(start + i) % forms.length] as string;
    if (readsAs(form, [[v]])) return form;
  }
  return undefined;
};

/** A range of two amounts, as the phrase GridCue reads as one range, or undefined when none does. */
export const rangeText = (
  kind: ColumnKind,
  min: number,
  max: number,
  start: number,
): { text: string; a: string; b: string } | undefined => {
  const aForms = amountForms(kind, min);
  const bForms = amountForms(kind, max);
  const frames: Array<(a: string, b: string) => string> = [
    (a, b) => `between ${a} and ${b}`,
    (a, b) => `from ${a} to ${b}`,
    (a, b) => `between ${a} and ${b}`,
    (a, b) => `${a} to ${b}`,
    (a, b) => `from ${a} through ${b}`,
  ];
  for (let i = 0; i < frames.length; i++) {
    const frame = frames[(start + i) % frames.length] as (a: string, b: string) => string;
    for (const a of aForms) {
      for (const b of bForms) {
        if (readsAs(frame(a, b), [[min, max]])) return { text: frame(a, b), a, b };
      }
    }
  }
  return undefined;
};

/** A date as written: the day of an ISO date or datetime. GridCue reads days, so a time of day can't be written. */
export const dayOf = (value: string): string => value.slice(0, 10);

/** A range of two days that GridCue reads as one range. */
export const dayRangeText = (min: string, max: string, start: number): { text: string; a: string; b: string } | undefined => {
  const [a, b] = [dayOf(min), dayOf(max)];
  const frames = [`between ${a} and ${b}`, `from ${a} to ${b}`, `from ${a} through ${b}`, `between ${a} and ${b}`];
  for (let i = 0; i < frames.length; i++) {
    const text = frames[(start + i) % frames.length] as string;
    if (readsAs(text, [[a <= b ? a : b, a <= b ? b : a]])) return { text, a, b };
  }
  return undefined;
};

/** Text GridCue can read back from quotes: no quote mark inside, and no space at either end. */
export const quotable = (value: string): boolean => value.length > 0 && value === value.trim() && !value.includes('"');
