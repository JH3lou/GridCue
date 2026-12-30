import { seededRandom } from "../../../packages/gridcue/test/view-generator";
import type { FamilyName } from "../src/families";
import { type GoldRequest, goldFor } from "../src/gold";
import type { GoldSpan, Grammar, Rendered, TextRange } from "../src/grammar";
import { CAPABILITY_SETS, type DrawnSchema, NAMING_STYLES, schemaFor } from "../src/schemas";

/** The text a range covers. */
export const textOf = (rendered: Rendered, range: TextRange): string => rendered.utterance.slice(range.start, range.end);

const rangeProblem = (rendered: Rendered, range: TextRange, what: string): string | undefined => {
  if (!Number.isInteger(range.start) || !Number.isInteger(range.end)) return `${what}: offsets are not whole numbers`;
  if (range.start < 0 || range.end > rendered.utterance.length) return `${what}: ${range.start}-${range.end} is outside the utterance`;
  if (range.end <= range.start) return `${what}: ${range.start}-${range.end} is empty`;
  if (textOf(rendered, range).trim() === "") return `${what}: its text is blank`;
  return undefined;
};

const within = (inner: TextRange, outer: TextRange) => inner.start >= outer.start && inner.end <= outer.end;

/** Every inner range of a span, with a label for messages. */
const innerRanges = (span: GoldSpan): Array<[string, TextRange]> => [
  ...span.columns.map((m, i): [string, TextRange] => [`columns[${i}]`, m.range]),
  ...span.values.map((m, i): [string, TextRange] => [`values[${i}]`, m.range]),
  ...span.literals.map((m, i): [string, TextRange] => [`literals[${i}]`, m.range]),
  ...(span.direction ? ([["direction", span.direction.range]] as Array<[string, TextRange]>) : []),
  ...(span.cues ?? []).map((m, i): [string, TextRange] => [`cues[${i}]`, m.range]),
];

/**
 * What is wrong with a rendering of `gold` on `drawn`, as a list of messages; empty when it meets the contract:
 * - the utterance is not blank;
 * - every range is whole, inside the utterance and holds text;
 * - operation gold has one span per operation, in order, and unsupported gold and non-requests have at most one span
 *   with a null `operationIndex`;
 * - operation phrases don't overlap, and every inner range lies in its phrase;
 * - every column and value mention names a column and values of the schema.
 */
export const renderingProblems = (rendered: Rendered, gold: GoldRequest, drawn: DrawnSchema): string[] => {
  const problems: string[] = [];
  if (rendered.utterance.trim() === "") problems.push("the utterance is blank");
  const holdsOperations = gold.kind === "operations" || gold.kind === "reset";
  if (holdsOperations) {
    if (rendered.spans.length !== gold.operations.length) {
      problems.push(`expected ${gold.operations.length} spans, got ${rendered.spans.length}`);
    }
    rendered.spans.forEach((span, i) => {
      if (span.operationIndex !== i) problems.push(`spans[${i}] has operationIndex ${String(span.operationIndex)}, expected ${i}`);
    });
  } else {
    if (rendered.spans.length > 1) problems.push(`expected at most one span, got ${rendered.spans.length}`);
    for (const span of rendered.spans)
      if (span.operationIndex !== null) problems.push("a span without operations needs a null operationIndex");
  }

  rendered.spans.forEach((span, i) => {
    const phrase = rangeProblem(rendered, span.phrase, `spans[${i}].phrase`);
    if (phrase) problems.push(phrase);
    for (const [label, range] of innerRanges(span)) {
      const problem = rangeProblem(rendered, range, `spans[${i}].${label}`);
      if (problem) problems.push(problem);
      else if (!phrase && !within(range, span.phrase)) problems.push(`spans[${i}].${label} is outside its phrase`);
    }
    for (const m of span.columns) {
      if (!drawn.schema.columns.some((c) => c.id === m.columnId)) problems.push(`spans[${i}] names the unknown column ${m.columnId}`);
    }
    for (const m of span.values) {
      const column = drawn.schema.columns.find((c) => c.id === m.columnId);
      const known = new Set(column?.enumValues?.map((v) => v.id));
      if (!column) problems.push(`spans[${i}] names values of the unknown column ${m.columnId}`);
      else if (m.valueIds.length === 0 || m.valueIds.some((id) => !known.has(id))) {
        problems.push(`spans[${i}] names values that ${m.columnId} does not have: ${m.valueIds.join(", ")}`);
      }
    }
  });

  const ordered = rendered.spans.filter((s) => s.operationIndex !== null).sort((a, b) => a.phrase.start - b.phrase.start);
  for (let i = 1; i < ordered.length; i++) {
    const [before, after] = [ordered[i - 1] as GoldSpan, ordered[i] as GoldSpan];
    if (after.phrase.start < before.phrase.end) {
      problems.push(`the phrases for operations ${before.operationIndex} and ${after.operationIndex} overlap`);
    }
  }
  return problems;
};

/** What `checkGrammar` found over a run of seeds. */
export interface GrammarReport {
  rendered: number;
  /** Gold the grammar returned undefined for. */
  declined: number;
  /** Gold that could not be drawn at all. */
  undrawn: number;
  /** One line for each broken rendering, with its seed. */
  problems: string[];
  /** Renderings of each gold kind. */
  byKind: Record<string, number>;
}

/**
 * Renders gold for seeds 0 to `seeds` - 1 across every family, naming style and capability set, and checks each
 * rendering against the contract. A grammar's own test passes this to `expect(report.problems).toEqual([])`.
 * `families` limits the draw, for a grammar that must not touch the held-out family.
 */
export const checkGrammar = (
  grammar: Grammar,
  seeds: number,
  families: readonly FamilyName[] = ["crm", "logistics", "hr", "retail"],
): GrammarReport => {
  const report: GrammarReport = { rendered: 0, declined: 0, undrawn: 0, problems: [], byKind: {} };
  for (let seed = 0; seed < seeds; seed++) {
    const family = families[seed % families.length] as FamilyName;
    const style = NAMING_STYLES[Math.floor(seed / families.length) % NAMING_STYLES.length] as (typeof NAMING_STYLES)[number];
    const drawn = schemaFor(seed, family, style);
    const set = CAPABILITY_SETS[seed % CAPABILITY_SETS.length] as (typeof CAPABILITY_SETS)[number];
    const gold = goldFor(seed, drawn, set);
    if (!gold) {
      report.undrawn++;
      continue;
    }
    const rendered = grammar.render(gold, drawn, seededRandom(seed));
    if (!rendered) {
      report.declined++;
      continue;
    }
    report.rendered++;
    report.byKind[gold.kind] = (report.byKind[gold.kind] ?? 0) + 1;
    for (const problem of renderingProblems(rendered, gold, drawn)) report.problems.push(`seed ${seed} (${gold.kind}): ${problem}`);
    // The same gold and the same sequence must give the same rendering.
    const again = grammar.render(gold, drawn, seededRandom(seed));
    if (JSON.stringify(again) !== JSON.stringify(rendered))
      report.problems.push(`seed ${seed} (${gold.kind}): the rendering is not deterministic`);
  }
  return report;
};
