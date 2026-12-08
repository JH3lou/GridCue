import { describe, expect, it } from "vitest";
import { goldFor } from "../src/gold";
import type { GoldSpan, Rendered } from "../src/grammar";
import { PRACTICE_SETS, schemaFor } from "../src/schemas";
import { checkGrammar, renderingProblems } from "./grammar-contract";

// The helper's own tests use hand-made renderings. No grammar is written here.
const drawn = schemaFor(5, "crm", "snake");
const gold = (() => {
  for (let seed = 0; seed < 100; seed++) {
    const g = goldFor(seed, drawn, PRACTICE_SETS[0] as (typeof PRACTICE_SETS)[number], { kind: "operations" });
    if (g?.kind === "operations" && g.operations.length >= 2) return g;
  }
  throw new Error("no two-operation gold");
})();
const column = drawn.schema.columns[0]?.id ?? "";
const span = (index: number | null, start: number, end: number): GoldSpan => ({
  operationIndex: index,
  phrase: { start, end },
  columns: [],
  values: [],
  literals: [],
});
const utterance = "aaaaa bbbbb ccccc";
const good = (): Rendered => ({ utterance, spans: gold.operations.map((_, i) => span(i, i * 6, i * 6 + 5)) });

describe("renderingProblems", () => {
  it("accepts a rendering that meets the contract", () => {
    const ok = good();
    ok.spans[0] = { ...span(0, 0, 5), columns: [{ range: { start: 0, end: 5 }, columnId: column }] };
    expect(renderingProblems(ok, gold, drawn)).toEqual([]);
  });

  it("rejects out-of-range, empty and blank ranges", () => {
    const outside = good();
    outside.spans[0] = span(0, 0, 999);
    expect(renderingProblems(outside, gold, drawn).join()).toContain("outside the utterance");
    const empty = good();
    empty.spans[0] = span(0, 4, 4);
    expect(renderingProblems(empty, gold, drawn).join()).toContain("is empty");
    const blank = {
      utterance: "a    b",
      spans: [
        span(0, 1, 4),
        ...good()
          .spans.slice(1)
          .map((s) => ({ ...s, phrase: { start: 5, end: 6 } })),
      ],
    };
    expect(renderingProblems(blank, gold, drawn).join()).toContain("blank");
  });

  it("rejects overlapping operation phrases, a wrong count and a wrong index", () => {
    const overlap = good();
    overlap.spans[1] = span(1, 3, 11);
    expect(renderingProblems(overlap, gold, drawn).join()).toContain("overlap");
    expect(renderingProblems({ utterance, spans: [span(0, 0, 5)] }, gold, drawn).join()).toContain("expected");
    const swapped = good();
    swapped.spans[0] = span(1, 0, 5);
    expect(renderingProblems(swapped, gold, drawn).join()).toContain("operationIndex");
  });

  it("rejects an inner range outside its phrase and an unknown column", () => {
    const stray = good();
    stray.spans[0] = { ...span(0, 0, 5), columns: [{ range: { start: 6, end: 10 }, columnId: column }] };
    expect(renderingProblems(stray, gold, drawn).join()).toContain("outside its phrase");
    const unknown = good();
    unknown.spans[0] = { ...span(0, 0, 5), columns: [{ range: { start: 0, end: 5 }, columnId: "no_such_column" }] };
    expect(renderingProblems(unknown, gold, drawn).join()).toContain("unknown column");
  });

  it("takes at most one span, with a null index, for unsupported gold", () => {
    const refusal = goldFor(1, drawn, PRACTICE_SETS[0] as (typeof PRACTICE_SETS)[number], { kind: "unsupported" });
    if (!refusal) throw new Error("no unsupported gold");
    expect(renderingProblems({ utterance, spans: [span(null, 0, 5)] }, refusal, drawn)).toEqual([]);
    expect(renderingProblems({ utterance, spans: [span(0, 0, 5)] }, refusal, drawn).join()).toContain("null operationIndex");
    expect(renderingProblems({ utterance, spans: [span(null, 0, 5), span(null, 6, 11)] }, refusal, drawn).join()).toContain("at most one");
  });
});

describe("checkGrammar", () => {
  it("counts a grammar that declines everything", () => {
    const report = checkGrammar({ name: "none", render: () => undefined }, 40);
    expect(report.rendered).toBe(0);
    expect(report.declined + report.undrawn).toBe(40);
    expect(report.problems).toEqual([]);
  });

  it("reports a blank rendering with its seed", () => {
    const report = checkGrammar({ name: "blank", render: () => ({ utterance: "", spans: [] }) }, 10);
    expect(report.problems.length).toBeGreaterThan(0);
    expect(report.problems[0]).toMatch(/^seed \d+ /);
  });
});
