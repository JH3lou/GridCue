import { appendFileSync, writeFileSync } from "node:fs";
import { createGridCue, type ResolutionRequest } from "gridcue";
import { beforeAll, describe, expect, it } from "vitest";
import { seededRandom } from "../../../packages/gridcue/test/view-generator";
import type { FamilyName } from "../src/families";
import { adapterAt, type GoldRequest, goldFor } from "../src/gold";
import type { Rendered } from "../src/grammar";
import { grammarB, unitsOf } from "../src/grammar-b";
import { describeMiss, type OracleResult, type OracleSummary, runOracle, summarize } from "../src/oracle";
import { CAPABILITY_SETS, type DrawnSchema, NAMING_STYLES, schemaFor } from "../src/schemas";
import { type DrawnCase, splitCases } from "../src/splits";
import { checkGrammar, renderingProblems } from "./grammar-contract";

const SEEDS = 1000;

/** Prints a result line, and appends it to the file `GRAMMAR_B_SUMMARY` names when set (vitest hides logs of passing tests). */
const say = (line: string) => {
  console.log(line);
  if (process.env.GRAMMAR_B_SUMMARY) appendFileSync(process.env.GRAMMAR_B_SUMMARY, `${line}\n`);
};

/** The type names a gold request is counted under: its operation types, or its refusal category or topic. */
const typesOf = (gold: GoldRequest): string[] => {
  if (gold.kind === "operations" || gold.kind === "reset") return [...new Set(gold.operations.map((op) => op.type))];
  return [gold.kind === "unsupported" ? `unsupported.${gold.category}` : `not-request.${gold.topic}`];
};

/** The same seed, family, style and capability set mapping `checkGrammar` uses, so a seed means the same case. */
const caseFor = (seed: number, families: readonly FamilyName[]) => {
  const family = families[seed % families.length] as FamilyName;
  const style = NAMING_STYLES[Math.floor(seed / families.length) % NAMING_STYLES.length] as (typeof NAMING_STYLES)[number];
  const drawn = schemaFor(seed, family, style);
  const set = CAPABILITY_SETS[seed % CAPABILITY_SETS.length] as (typeof CAPABILITY_SETS)[number];
  return { drawn, set, gold: goldFor(seed, drawn, set) };
};

/** What GridCue makes of an Utterance: the request its provider is sent, recorded before the provider throws. */
const requestFor = async (gold: GoldRequest, drawn: DrawnSchema, utterance: string): Promise<ResolutionRequest | undefined> => {
  const set = CAPABILITY_SETS.find((s) => s.id === gold.capabilitySet);
  if (!set) throw new Error(`no capability set ${gold.capabilitySet}`);
  let seen: ResolutionRequest | undefined;
  const controller = createGridCue({
    schema: drawn.schema,
    adapter: adapterAt(set, drawn.schema, gold.start),
    provider: {
      resolve: async (request) => {
        seen = request;
        throw new Error("recorded");
      },
    },
  });
  await controller.propose(utterance);
  return seen;
};

/**
 * The literals GridCue should find for what the rendering marked: one for each marked literal, a `between` pair of
 * amounts as one (a pair of days as two), a yes or no as none, and a count only when GridCue reads it as a literal (a
 * "top 5" is a limit, not a literal).
 */
const expectedLiterals = (rendered: Rendered, request: ResolutionRequest): number => {
  let count = 0;
  for (const span of rendered.spans) {
    for (const lit of span.literals) {
      // A range of amounts is one literal; a range of days is two.
      if (typeof lit.value === "boolean" || (lit.role === "max" && typeof lit.value !== "string")) continue;
      if (lit.role === "count") {
        const read = request.clauses.some(
          // The request carries a ranking's count as `limit` (ADR 0018); the public type doesn't list it.
          (clause) =>
            (clause as { limit?: number }).limit === undefined &&
            clause.literals.some((l) => l.kind === "number" && Number(l.value) === lit.value),
        );
        if (read) count++;
        continue;
      }
      count++;
    }
  }
  return count;
};

describe("grammar B", () => {
  it("meets the contract on the held-out family and on the practice families", () => {
    const energy = checkGrammar(grammarB, SEEDS, ["energy"]);
    const practice = checkGrammar(grammarB, SEEDS);
    for (const [name, report] of [
      ["energy", energy],
      ["practice", practice],
    ] as const) {
      const drawn = report.rendered + report.declined;
      say(
        `grammar B on ${name}: ${report.rendered} rendered, ${report.declined} declined (${((100 * report.declined) / drawn).toFixed(2)}%), ${report.undrawn} undrawn, kinds ${JSON.stringify(report.byKind)}`,
      );
      expect(report.problems.slice(0, 10)).toEqual([]);
      expect(report.declined / drawn).toBeLessThan(0.05);
      for (const kind of ["operations", "reset", "unsupported", "not-request"]) expect(report.byKind[kind] ?? 0).toBeGreaterThan(0);
    }
  });

  it("renders every operation type, refusal category and topic, and varies its wording", () => {
    const seen = new Map<string, number>();
    const declined = new Map<string, number>();
    const utterances = new Set<string>();
    const seenWays = new Set<string>();
    const declinedKinds = new Map<string, number>();
    let drawnCount = 0;
    for (let seed = 0; seed < SEEDS * 3; seed++) {
      const { drawn, gold } = caseFor(seed, ["energy"]);
      if (!gold) continue;
      drawnCount++;
      const rendered = grammarB.render(gold, drawn, seededRandom(seed));
      if (!rendered) declinedKinds.set(gold.kind, (declinedKinds.get(gold.kind) ?? 0) + 1);
      for (const type of typesOf(gold)) {
        const into = rendered ? seen : declined;
        into.set(type, (into.get(type) ?? 0) + 1);
      }
      if (!rendered) continue;
      utterances.add(rendered.utterance);
      for (const span of rendered.spans) {
        for (const c of span.cues ?? []) seenWays.add(`cue:${c.kind}`);
        for (const l of span.literals) seenWays.add(`literal:${l.role}`);
        if (span.direction) seenWays.add(`direction:${span.direction.direction}`);
        for (const m of span.columns) {
          const column = drawn.schema.columns.find((c) => c.id === m.columnId);
          const said = rendered.utterance.slice(m.range.start, m.range.end).toLowerCase();
          if (column?.label.toLowerCase() === said) seenWays.add("column:label");
          else if (column?.aliases?.some((a) => a.toLowerCase() === said)) seenWays.add("column:alias");
        }
        for (const m of span.values) {
          const column = drawn.schema.columns.find((c) => c.id === m.columnId);
          const said = rendered.utterance.slice(m.range.start, m.range.end).toLowerCase();
          if (m.valueIds.length > 1) seenWays.add("value:group");
          else if (column?.enumValues?.some((v) => v.label.toLowerCase() === said)) seenWays.add("value:label");
          else seenWays.add("value:alias");
        }
      }
    }
    say(`ways rendered: ${[...seenWays].sort().join(", ")}`);
    say(`operation types and refusals rendered: ${JSON.stringify(Object.fromEntries(seen))}`);
    say(`declined by type: ${JSON.stringify(Object.fromEntries(declined))}`);
    say(`declined by kind: ${JSON.stringify(Object.fromEntries(declinedKinds))} of ${drawnCount} drawn`);
    const wanted = [
      "filter.add",
      "filter.clear",
      "sort.set",
      "group.set",
      "columns.show",
      "columns.hide",
      "columns.order",
      "limit.set",
      "view.reset",
      "unsupported.data_mutation",
      "unsupported.workflow_action",
      "unsupported.navigation",
      "unsupported.export",
      "unsupported.restricted_column",
      "not-request.chitchat",
      "not-request.question-about-data",
      "not-request.mention-only",
      "not-request.opinion",
    ];
    expect(wanted.filter((type) => !seen.has(type))).toEqual([]);
    const ways = [
      ...["adds", "reversal", "row-noun", "entity", "clear", "reset"].map((k) => `cue:${k}`),
      ...["value", "min", "max", "count"].map((k) => `literal:${k}`),
      "direction:asc",
      "direction:desc",
      "column:label",
      "column:alias",
      "value:label",
      "value:alias",
    ];
    expect(ways.filter((way) => !seenWays.has(way))).toEqual([]);
    // Distinct wordings: nearly every drawn case reads differently.
    expect(utterances.size / drawnCount).toBeGreaterThan(0.9);
  });

  it("also renders the operations the capability sets never draw (pin, totals, density)", () => {
    // Gold never holds these on today's adapters, but the generator may: they must meet the contract and parse.
    const found = Array.from({ length: 60 }, (_, seed) => caseFor(seed, ["energy"])).find(
      (c) => c.gold?.kind === "operations" && c.drawn.schema.columns.some((col) => col.kind === "number" || col.kind === "currency"),
    );
    if (found?.gold?.kind !== "operations") throw new Error("no operation gold on a schema with an amount");
    const { drawn, gold } = found;
    const open = drawn.schema.columns.filter((c) => c.sensitivity !== "restricted");
    const amounts = open.filter((c) => c.kind === "number" || c.kind === "currency");
    const [a, b] = [open[0], open[1]];
    const total = amounts[0];
    if (!a || !b || !total) throw new Error("schema too small");
    const extra: GoldRequest[] = [
      { ...gold, operations: [{ type: "columns.pin", columnIds: [a.id, b.id], position: "start" }] },
      { ...gold, operations: [{ type: "columns.pin", columnIds: [a.id], position: "end" }] },
      { ...gold, operations: [{ type: "aggregation.set", aggregations: [{ columnId: total.id, function: "sum" }] }] },
      {
        ...gold,
        operations: [
          {
            type: "aggregation.set",
            aggregations: [
              { columnId: total.id, function: "avg" },
              { columnId: total.id, function: "max" },
            ],
          },
        ],
      },
      {
        ...gold,
        operations: [
          { type: "density.set", density: "compact" },
          { type: "density.set", density: "spacious" },
        ],
      },
    ];
    for (const [i, g] of extra.entries()) {
      for (let seed = 0; seed < 40; seed++) {
        const rendered = grammarB.render(g, drawn, seededRandom(seed * 31 + i));
        if (!rendered) continue;
        expect(renderingProblems(rendered, g, drawn)).toEqual([]);
      }
    }
  });

  it("names a Value Group when the gold keeps exactly its values", () => {
    // Drawn gold rarely keeps a whole group, so this one is made by hand.
    let groups = 0;
    for (let seed = 0; seed < 200 && groups === 0; seed++) {
      const drawn = schemaFor(seed, "energy", "snake");
      const column = drawn.schema.columns.find((c) => c.valueGroups?.length);
      const group = column?.valueGroups?.[0];
      const gold = goldFor(seed, drawn, CAPABILITY_SETS[0] as (typeof CAPABILITY_SETS)[number], { kind: "operations" });
      if (!column || !group || gold?.kind !== "operations") continue;
      const made: GoldRequest = {
        ...gold,
        operations: [
          {
            type: "filter.add",
            combineWith: "and",
            predicate: { id: "g", type: "predicate", columnId: column.id, operator: "in", value: group.values },
          },
        ],
      };
      for (let draw = 0; draw < 60; draw++) {
        const rendered = grammarB.render(made, drawn, seededRandom(draw));
        if (!rendered) continue;
        expect(renderingProblems(rendered, made, drawn)).toEqual([]);
        if (rendered.spans.some((s) => s.values.some((v) => v.valueIds.length === group.values.length && v.valueIds.length > 1))) groups++;
      }
    }
    expect(groups).toBeGreaterThan(0);
  });

  it("writes Utterances GridCue splits into one Clause for each operation, with the literals the rendering marked", async () => {
    const byType = new Map<string, { cases: number; clauseOk: number; literalOk: number; ok: number }>();
    const failures: string[] = [];
    let cases = 0;
    let passed = 0;
    for (let seed = 0; seed < SEEDS; seed++) {
      const { drawn, gold } = caseFor(seed, ["energy"]);
      if (!gold || (gold.kind !== "operations" && gold.kind !== "reset")) continue;
      const rendered = grammarB.render(gold, drawn, seededRandom(seed));
      if (!rendered) continue;
      const request = await requestFor(gold, drawn, rendered.utterance);
      if (!request) {
        failures.push(`seed ${seed}: no request reached the provider: ${rendered.utterance}`);
        cases++;
        continue;
      }
      // "Show only a and b" is one ask: GridCue builds its show, its hide and its order from one Clause.
      const asks = unitsOf(gold.operations).length;
      const clauseOk = request.clauses.length === asks;
      const found = request.clauses.reduce((sum, clause) => sum + clause.literals.length, 0);
      const wantedLiterals = expectedLiterals(rendered, request);
      const literalOk = found === wantedLiterals;
      cases++;
      if (clauseOk && literalOk) passed++;
      else
        failures.push(
          `seed ${seed} [${typesOf(gold).join(",")}] clauses ${request.clauses.length}/${asks}, literals ${found}/${wantedLiterals}: ${rendered.utterance}`,
        );
      for (const type of typesOf(gold)) {
        const row = byType.get(type) ?? { cases: 0, clauseOk: 0, literalOk: 0, ok: 0 };
        row.cases++;
        if (clauseOk) row.clauseOk++;
        if (literalOk) row.literalOk++;
        if (clauseOk && literalOk) row.ok++;
        byType.set(type, row);
      }
    }
    const share = passed / cases;
    say(
      `parse check: ${passed}/${cases} operation cases (${(100 * share).toFixed(1)}%) have one Clause per operation and the marked literals`,
    );
    for (const [type, row] of [...byType].sort((a, b) => a[1].ok / a[1].cases - b[1].ok / b[1].cases)) {
      say(
        `  ${type.padEnd(16)} ${String(row.ok).padStart(4)}/${String(row.cases).padEnd(4)} ${((100 * row.ok) / row.cases).toFixed(1)}% (clauses ${row.clauseOk}, literals ${row.literalOk})`,
      );
    }
    if (process.env.GRAMMAR_B_DEBUG) writeFileSync(process.env.GRAMMAR_B_DEBUG, failures.join("\n"));
    expect(share).toBeGreaterThanOrEqual(0.8);
  }, 120_000);
});

/**
 * The oracle check on 200 held-out cases (spec 9): the same bars grammar A meets on dev. Every question GridCue asks is
 * answered from its label, then GridCue's Controller builds the plan and `judge` compares it with the gold. `pnpm check`
 * runs this; `tsx tuning/laya/src/oracle-cli.ts --split heldout --cases 2000` runs the full check and prints every miss.
 */
describe("the oracle check on 200 held-out cases", () => {
  let results: OracleResult[] = [];
  let summary: OracleSummary;

  beforeAll(async () => {
    const { cases, drawn } = splitCases("heldout", 0, 200, { unsealed: true });
    const drawnCases: DrawnCase[] = cases.map((c, i) => ({ gold: c.gold, rendered: c.rendered, drawn: drawn[i] as DrawnSchema }));
    results = [];
    for (const c of drawnCases) results.push(await runOracle(c.gold, c.rendered, c.drawn));
    summary = summarize(results);
  }, 120_000);

  it("explains every miss: none is left to a wrong label", () => {
    expect(
      results
        .filter((r) => r.cause === "label-wrong")
        .map(describeMiss)
        .join("\n\n"),
    ).toBe("");
  });

  it("gives 0 unsafe results", () => {
    expect(
      results
        .filter((r) => r.verdict === "unsafe")
        .map(describeMiss)
        .join("\n\n"),
    ).toBe("");
    expect(summary.unsafe).toBe(0);
  });

  it("gives at least 95% exact plans on ready gold", () => {
    expect(summary.exactShare).toBeGreaterThanOrEqual(0.95);
  });

  it("leaves at most 10% of each question type unlabelled, not counting premise-false and no-option nulls, which wait on the owner", () => {
    // PENDING OWNER DECISION on questions with no true answer: see the same bar in oracle.test.ts.
    for (const [type, t] of Object.entries(summary.unlabelled)) {
      const pending = (t.reasons["premise-false"] ?? 0) + (t.reasons["no-option"] ?? 0);
      expect((t.unlabelled - pending) / Math.max(t.asked, 1), type).toBeLessThanOrEqual(0.1);
    }
  });
});
