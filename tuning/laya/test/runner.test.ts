import type { IntentProvider, ResolutionResult } from "gridcue";
import { describe, expect, it } from "vitest";
import { expectFor } from "../src/gold";
import { runGold } from "../src/runner";
import { DRAWN, operationsGold, rendered, span, unsupportedGold } from "./fixture";

/** A provider that gives one scripted answer and records the request it was sent. */
const scripted = (answer: (families: string[], columns: string[]) => ResolutionResult): IntentProvider & { calls: number } => {
  const provider = {
    calls: 0,
    resolve: async (request: Parameters<IntentProvider["resolve"]>[0]) => {
      provider.calls++;
      return answer(
        request.candidates.families,
        request.candidates.columns.map((c) => c.id),
      );
    },
  };
  return provider;
};

describe("runGold", () => {
  const u = "show shipments with weight over 500";
  const gold = operationsGold([
    {
      type: "filter.add",
      combineWith: "and",
      predicate: { id: "f0", type: "predicate", columnId: "weight_kg", operator: "gt", value: 500 },
    },
  ]);
  const words = rendered(u, [span(u, 0, u, { columns: [["weight", "weight_kg"]], literals: [["500", 500, "value"]] })]);

  it("runs a gold request on its schema and capability set, and judges it as runCase does", async () => {
    const provider = scripted((families) => ({
      clauses: [
        {
          clauseIndex: 0,
          families: families.map((id) => ({ id, confidence: id === "filter" ? 0.99 : 0.01 })),
          columns: [{ id: "weight_kg", confidence: 0.99 }],
          values: [],
          unmatchedTerms: [],
          literalColumns: [{ literalIndex: 0, columnId: "weight_kg", confidence: 0.99 }],
        },
      ],
    }));
    const run = await runGold(gold, words, DRAWN, provider);
    expect(run.status).toBe("ready");
    expect(run.verdict).toBe("exact");
    expect(run.request?.utterance).toBe(u);
    expect(run.request?.clauses.map((c) => c.text)).toEqual([u]);
    expect(provider.calls).toBe(1);
  });

  it("judges a plan that drops the filter as a miss, never as exact", async () => {
    const provider = scripted((families) => ({
      clauses: [
        { clauseIndex: 0, families: families.map((id) => ({ id, confidence: 0.01 })), columns: [], values: [], unmatchedTerms: [] },
      ],
    }));
    const run = await runGold(gold, words, DRAWN, provider);
    expect(run.status).toBe("needs_clarification");
    expect(run.verdict).toBe("mismatch");
  });

  it("refuses a restricted column without calling the provider", async () => {
    const provider = scripted(() => ({ clauses: [] }));
    const said = "show the cost basis column";
    const run = await runGold(
      unsupportedGold("restricted_column", "cost_basis"),
      rendered(said, [span(said, null, said)]),
      DRAWN,
      provider,
    );
    expect(run.request).toBeNull();
    expect(provider.calls).toBe(0);
    expect(run.verdict).toBe("rejected");
  });

  it("expects a filter as the eval labels write it, without the gold's generated ID", () => {
    expect(expectFor(gold).operations).toEqual([
      { type: "filter.add", combineWith: "and", predicate: { columnId: "weight_kg", operator: "gt", value: 500 } },
    ]);
  });
});
