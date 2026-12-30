import { createGridCue, createRowsAdapter, type FilterOperator, type ResolutionRequest, type ViewOperation } from "gridcue";
import { describe, expect, it } from "vitest";
import { seededRandom } from "../../../packages/gridcue/test/view-generator";
import type { FamilyName } from "../src/families";
import { adapterAt, type GoldRequest, goldFor, type OperationsGold } from "../src/gold";
import type { Rendered } from "../src/grammar";
import { grammarA } from "../src/grammar-a";
import { CAPABILITY_SETS, type CapabilitySet, type DrawnSchema, NAMING_STYLES, ROWS_DEFAULT_SET, schemaFor } from "../src/schemas";
import { checkGrammar, renderingProblems } from "./grammar-contract";

const SEEDS = 2000;
const FAMILIES: readonly FamilyName[] = ["crm", "logistics", "hr", "retail"];

interface Case {
  seed: number;
  drawn: DrawnSchema;
  set: CapabilitySet;
  gold: GoldRequest;
  rendered: Rendered;
}

/** The same seeds `checkGrammar` draws: a family, naming style and capability set for each, rendered with the seed's own sequence. */
const cases: Case[] = [];
for (let seed = 0; seed < SEEDS; seed++) {
  const family = FAMILIES[seed % FAMILIES.length] as FamilyName;
  const style = NAMING_STYLES[Math.floor(seed / FAMILIES.length) % NAMING_STYLES.length] as (typeof NAMING_STYLES)[number];
  const drawn = schemaFor(seed, family, style);
  const set = CAPABILITY_SETS[seed % CAPABILITY_SETS.length] as CapabilitySet;
  const gold = goldFor(seed, drawn, set);
  const rendered = gold && grammarA.render(gold, drawn, seededRandom(seed));
  if (gold && rendered) cases.push({ seed, drawn, set, gold, rendered });
}

const tally = <T extends string>(items: Iterable<T>): Record<string, number> => {
  const out: Record<string, number> = {};
  for (const item of items) out[item] = (out[item] ?? 0) + 1;
  return Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b)));
};

const operationsOf = (gold: GoldRequest): ViewOperation[] => (gold.kind === "operations" || gold.kind === "reset" ? gold.operations : []);

/** How many literals GridCue should read in a rendering: a range counts once, but two dates stay two (they merge only later). */
const wantedLiterals = (rendered: Rendered): number =>
  rendered.spans.reduce((total, span) => {
    let n = 0;
    for (const l of span.literals) {
      if (l.role === "value") n++;
      else if (l.role === "min") n += typeof l.value === "string" ? 2 : 1;
      // A count after "top", "largest", "biggest" or "smallest" is the ranking's count; any other is read as a number.
      else if (l.role === "count" && !/(?:top|largest|biggest|smallest)\s+$/.test(rendered.utterance.slice(0, l.range.start).toLowerCase()))
        n++;
    }
    return total + n;
  }, 0);

/** The request GridCue builds for the rendering on the grid, with a provider that records it and throws. */
const requestFor = async (utterance: string, adapter: ReturnType<typeof adapterAt>): Promise<ResolutionRequest | undefined> => {
  let seen: ResolutionRequest | undefined;
  const cue = createGridCue({
    adapter,
    provider: {
      resolve: async (request) => {
        seen = structuredClone(request);
        throw new Error("recorded");
      },
    },
  });
  await cue.propose(utterance).catch(() => undefined);
  return seen;
};

const percent = (n: number, of: number) => `${((100 * n) / Math.max(of, 1)).toFixed(1)}%`;

describe("grammar A", () => {
  it("renders 2,000 seeds across the four practice families by the contract", () => {
    const report = checkGrammar(grammarA, SEEDS, FAMILIES);
    expect(report.problems).toEqual([]);
    expect((report.declined + report.undrawn) / SEEDS).toBeLessThan(0.05);
    console.log(
      `grammar A: ${report.rendered} rendered, ${report.declined} declined (${percent(report.declined, SEEDS)}), ${report.undrawn} undrawn\n` +
        `  by kind: ${JSON.stringify(report.byKind)}`,
    );
    for (const kind of ["operations", "reset", "unsupported", "not-request"]) expect(report.byKind[kind] ?? 0).toBeGreaterThan(0);
    const samples = [0, 7, 14, 21, 28, 35, 42, 49, 56, 63].map((i) => cases[i * 30 + 5]).filter((c): c is Case => c !== undefined);
    console.log(`  samples:\n${samples.map((c) => `    [${c.gold.kind}] ${c.rendered.utterance}`).join("\n")}`);
  });

  it("covers every operation type, filter operator, refusal category and non-request topic the gold draws", () => {
    const opTypes = tally(cases.flatMap((c) => operationsOf(c.gold).map((o) => o.type)));
    const operators = tally(
      cases.flatMap((c) => operationsOf(c.gold).flatMap((o) => (o.type === "filter.add" ? [o.predicate.operator as FilterOperator] : []))),
    );
    const categories = tally(cases.flatMap((c) => (c.gold.kind === "unsupported" ? [c.gold.category] : [])));
    const topics = tally(cases.flatMap((c) => (c.gold.kind === "not-request" ? [c.gold.topic] : [])));
    const cues = tally(cases.flatMap((c) => c.rendered.spans.flatMap((s) => (s.cues ?? []).map((cue) => cue.kind))));
    const directions = tally(cases.flatMap((c) => c.rendered.spans.flatMap((s) => (s.direction ? [s.direction.direction] : []))));
    const roles = tally(cases.flatMap((c) => c.rendered.spans.flatMap((s) => s.literals.map((l) => l.role))));
    const lengths = tally(cases.flatMap((c) => (operationsOf(c.gold).length > 0 ? [operationsOf(c.gold).length] : [])).map(String));
    console.log(
      `  operation types: ${JSON.stringify(opTypes)}\n  filter operators: ${JSON.stringify(operators)}\n  refusal categories: ${JSON.stringify(categories)}\n` +
        `  non-request topics: ${JSON.stringify(topics)}\n  cues: ${JSON.stringify(cues)}\n  directions: ${JSON.stringify(directions)}\n` +
        `  literal roles: ${JSON.stringify(roles)}\n  operations per request (counted over operation requests): ${JSON.stringify(lengths)}`,
    );

    // Every type the practice grid sets draw, the pins, density and totals of the grid that draws them included.
    for (const type of [
      "filter.add",
      "filter.clear",
      "sort.set",
      "group.set",
      "columns.show",
      "columns.hide",
      "columns.order",
      "columns.pin",
      "density.set",
      "aggregation.set",
      "limit.set",
      "view.reset",
    ]) {
      expect(opTypes[type] ?? 0, type).toBeGreaterThan(0);
    }
    // Every operator GridCue builds from words. No `neq`: see the exclusions at the top of gold.ts.
    for (const operator of ["eq", "gt", "gte", "lt", "lte", "between", "contains", "startsWith", "in", "isEmpty", "isNotEmpty"]) {
      expect(operators[operator] ?? 0, operator).toBeGreaterThan(0);
    }
    for (const category of ["data_mutation", "workflow_action", "navigation", "export", "restricted_column"]) {
      expect(categories[category] ?? 0, category).toBeGreaterThan(0);
    }
    for (const topic of ["chitchat", "question-about-data", "mention-only", "opinion"])
      expect(topics[topic] ?? 0, topic).toBeGreaterThan(0);
    for (const cue of ["adds", "reversal", "row-noun", "entity", "clear", "reset"]) expect(cues[cue] ?? 0, cue).toBeGreaterThan(0);
    expect(directions.asc ?? 0).toBeGreaterThan(0);
    expect(directions.desc ?? 0).toBeGreaterThan(0);
    for (const role of ["value", "min", "max", "count"]) expect(roles[role] ?? 0, role).toBeGreaterThan(0);
  });

  it("names columns by label and by alias, and values by label, alias and Value Group", () => {
    let byLabel = 0;
    let byAlias = 0;
    let valueByLabel = 0;
    let valueByAlias = 0;
    let byGroup = 0;
    for (const { rendered, drawn } of cases) {
      for (const span of rendered.spans) {
        for (const m of span.columns) {
          const column = drawn.schema.columns.find((c) => c.id === m.columnId);
          const said = rendered.utterance.slice(m.range.start, m.range.end).toLowerCase();
          if (column?.label.toLowerCase() === said) byLabel++;
          else if (column?.aliases?.some((a) => a.toLowerCase() === said)) byAlias++;
        }
        for (const m of span.values) {
          const column = drawn.schema.columns.find((c) => c.id === m.columnId);
          const said = rendered.utterance.slice(m.range.start, m.range.end).toLowerCase();
          const value = column?.enumValues?.find((v) => v.id === m.valueIds[0]);
          const group = column?.valueGroups?.find(
            (g) => g.label.toLowerCase() === said || g.aliases?.some((a) => a.toLowerCase() === said),
          );
          if (m.valueIds.length > 1 || group) byGroup++;
          else if (value?.label.toLowerCase() === said) valueByLabel++;
          else if (value?.aliases?.some((a) => a.toLowerCase() === said)) valueByAlias++;
        }
      }
    }
    console.log(
      `  columns by label ${byLabel}, by alias ${byAlias}; values by label ${valueByLabel}, by alias ${valueByAlias}, by group ${byGroup}`,
    );
    for (const n of [byLabel, byAlias, valueByLabel, valueByAlias, byGroup]) expect(n).toBeGreaterThan(0);
  });

  it("names a Value Group in at least 5% of the filters that keep values", () => {
    let filters = 0;
    let named = 0;
    for (const { gold, rendered, drawn } of cases) {
      for (const span of rendered.spans) {
        const op = span.operationIndex === null ? undefined : operationsOf(gold)[span.operationIndex];
        if (op?.type !== "filter.add" || (op.predicate.operator !== "eq" && op.predicate.operator !== "in")) continue;
        const column = drawn.schema.columns.find((c) => c.id === op.predicate.columnId);
        if (column?.kind !== "enum") continue;
        filters++;
        const said = (m: (typeof span.values)[number]) => rendered.utterance.slice(m.range.start, m.range.end).toLowerCase();
        const isGroup = (m: (typeof span.values)[number]) =>
          column.valueGroups?.some((g) => [g.label, ...(g.aliases ?? [])].some((n) => n.toLowerCase() === said(m)));
        if (span.values.some(isGroup)) named++;
      }
    }
    console.log(`  Value Groups named in ${named} of ${filters} value filters (${percent(named, filters)})`);
    expect(named / filters).toBeGreaterThanOrEqual(0.05);
  });

  it("renders the operations the practice grids don't draw (pins, density, totals), by the contract and into one Clause each", async () => {
    const problems: string[] = [];
    let n = 0;
    let parsed = 0;
    const seen = new Set<string>();
    for (let seed = 0; seed < 240; seed++) {
      const family = FAMILIES[seed % FAMILIES.length] as FamilyName;
      const drawn = schemaFor(seed, family, NAMING_STYLES[seed % NAMING_STYLES.length] as (typeof NAMING_STYLES)[number]);
      const base = goldFor(seed, drawn, ROWS_DEFAULT_SET, { kind: "operations" });
      if (base?.kind !== "operations") continue;
      const random = seededRandom(seed + 7);
      const below = (k: number) => Math.floor(random() * k);
      const open = drawn.schema.columns.filter((c) => c.sensitivity !== "restricted");
      const numeric = open.filter((c) => c.kind === "number" || c.kind === "currency");
      const pick = <T>(items: T[]): T => items[below(items.length)] as T;
      const options: ViewOperation[] = [
        { type: "columns.pin", columnIds: [pick(open).id], position: "start" },
        { type: "columns.pin", columnIds: open.slice(0, 2).map((c) => c.id), position: "end" },
        { type: "columns.pin", columnIds: [pick(open).id], position: "none" },
        { type: "density.set", density: pick(["compact", "comfortable", "spacious"] as const) },
        { type: "aggregation.set", aggregations: [] },
        ...(numeric.length > 0
          ? ([
              { type: "aggregation.set", aggregations: [{ columnId: pick(numeric).id, function: "sum" }] },
              { type: "aggregation.set", aggregations: [{ columnId: pick(numeric).id, function: "avg" }] },
            ] as ViewOperation[])
          : []),
      ];
      const first = pick(options);
      const second = pick(options.filter((o) => o.type !== first.type));
      const gold: OperationsGold = { ...base, operations: below(2) === 0 ? [first] : [first, second] };
      const rendered = grammarA.render(gold, drawn, seededRandom(seed));
      if (!rendered) continue;
      n++;
      for (const op of gold.operations) seen.add(op.type);
      for (const problem of renderingProblems(rendered, gold, drawn)) problems.push(`seed ${seed}: ${problem}`);
      const adapter = createRowsAdapter({ schema: drawn.schema, renders: ["pinning", "density", "totals"] });
      adapter.setState(() => structuredClone(gold.start));
      const request = await requestFor(rendered.utterance, adapter);
      if (request && request.clauses.length === gold.operations.length) parsed++;
    }
    console.log(`  pins, density and totals: ${n} rendered, ${parsed} into one Clause per operation (${percent(parsed, n)})`);
    expect(problems).toEqual([]);
    expect([...seen].sort()).toEqual(["aggregation.set", "columns.pin", "density.set"]);
    expect(parsed / n).toBeGreaterThanOrEqual(0.8);
  });

  it("is read by GridCue into one Clause per operation and the literals written", { timeout: 180_000 }, async () => {
    const rows: Record<string, { n: number; clauses: number; literals: number; both: number }> = {};
    const tally1 = (key: string, clausesOk: boolean, literalsOk: boolean) => {
      const row = rows[key] ?? { n: 0, clauses: 0, literals: 0, both: 0 };
      rows[key] = row;
      row.n++;
      if (clausesOk) row.clauses++;
      if (literalsOk) row.literals++;
      if (clausesOk && literalsOk) row.both++;
    };
    const misses: string[] = [];
    for (const { gold, drawn, set, rendered } of cases) {
      if (gold.kind !== "operations" && gold.kind !== "reset") continue;
      const request = await requestFor(rendered.utterance, adapterAt(set, drawn.schema, gold.start));
      const clausesOk = request?.clauses.length === gold.operations.length;
      const literalsOk = request?.clauses.reduce((n, c) => n + c.literals.length, 0) === wantedLiterals(rendered);
      for (const type of new Set(gold.operations.map((o) => o.type))) tally1(type, clausesOk, literalsOk);
      tally1("ALL operation cases", clausesOk, literalsOk);
      if (!(clausesOk && literalsOk) && misses.length < 12) misses.push(`  ${rendered.utterance}`);
    }
    const lines = Object.entries(rows)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(
        ([key, r]) =>
          `  ${key.padEnd(22)} n=${String(r.n).padStart(4)}  clauses ${percent(r.clauses, r.n).padStart(6)}  literals ${percent(r.literals, r.n).padStart(6)}  both ${percent(r.both, r.n).padStart(6)}`,
      );
    console.log(
      `  parse check (Clause count = gold operations, literal count = gold literals):\n${lines.join("\n")}\n  sample misses:\n${misses.join("\n")}`,
    );
    const all = rows["ALL operation cases"] as { n: number; both: number };
    expect(all.both / all.n).toBeGreaterThanOrEqual(0.8);
  });
});
