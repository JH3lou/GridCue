import { describe, expect, it } from "vitest";
import { compile } from "../src/core/compile";
import { matchMentions } from "../src/core/mentions";
import { normalize } from "../src/core/normalize";
import { emptyViewState } from "../src/core/protocol";
import type { ClauseResolution } from "../src/core/resolution";
import { defineSchema, isExposed } from "../src/core/schema";

// ADR 0041. Rule 1: a change the part's words say is taken when the change-type answer is 0.9 or more, whatever its
// family score. Rule 2: a column and an amount with only comparison words between them filter. The held-out set is
// evals/cases-said-and-sure-heldout.jsonl; these check the evidence each rule records and the edges of each.
const schema = defineSchema(
  [
    { id: "account", label: "Account" },
    { id: "household", label: "Household" },
    { id: "custodian", label: "Custodian" },
    { id: "market_value", label: "Market value" },
  ],
  {
    rowNoun: "account",
    columns: {
      custodian: {
        kind: "enum",
        enumValues: [
          { id: "northgate", label: "Northgate" },
          { id: "harborline", label: "Harborline" },
        ],
      },
      market_value: { kind: "currency" },
    },
  },
);
const run = (text: string, ...clauses: Array<Partial<ClauseResolution>>) => compileWith(undefined, text, ...clauses);
function compileWith(answers: Record<string, string> | undefined, text: string, ...clauses: Array<Partial<ClauseResolution>>) {
  const input = normalize(text);
  return compile({
    ...(answers ? { answers } : {}),
    input,
    resolution: {
      clauses: (clauses.length > 0 ? clauses : [{}]).map((c, i) => ({
        clauseIndex: i,
        families: [],
        columns: [],
        values: [],
        unmatchedTerms: [],
        ...c,
      })),
    },
    schema,
    state: emptyViewState(schema.columns.map((c) => c.id)),
    baseRevision: "r1",
    channel: "typed",
    mentions: matchMentions(input.clauses, schema.columns.filter(isExposed), { rowNoun: schema.rowNoun }),
    newId: (p) => `${p}_1`,
  });
}
const hide = (kind: number, id = "columns.hide"): Partial<ClauseResolution> => ({
  families: [{ id: "columns.hide", confidence: 0.58 }],
  kind: { id, confidence: kind },
  columns: [{ id: "custodian", confidence: 0.95 }],
});

describe("a change the words say and the provider is sure of (ADR 0041, rule 1)", () => {
  it("is taken at 0.9, and recorded as the provider's", () => {
    const plan = run("hide custodian", hide(0.9));
    expect(plan.status).toBe("ready");
    expect(plan.operations).toEqual([{ type: "columns.hide", columnIds: ["custodian"] }]);
    expect(plan.evidence).toContainEqual({ key: "c0.said", selectedId: "columns.hide", confidence: 0.9, source: "provider" });
  });

  it("is not taken below 0.9", () => {
    const plan = run("hide custodian", hide(0.89));
    expect(plan.status).toBe("needs_clarification");
    expect(plan.evidence.some((e) => e.key === "c0.said")).toBe(false);
  });

  it("is not taken when the words don't say it, or say another change", () => {
    expect(run("close the custodian accounts", hide(0.97)).status).toBe("needs_clarification");
    expect(run("hide custodian", hide(0.97, "sort")).status).toBe("needs_clarification");
  });

  it("is not taken when the words say another change too (review finding)", () => {
    // "Column" says a show, but "hide" says a hide: a change type of show would show the column the User hides.
    const show = { families: [{ id: "columns.show", confidence: 0.58 }], kind: { id: "columns.show", confidence: 0.97 } };
    expect(run("hide the custodian column", { ...show, columns: [{ id: "custodian", confidence: 0.95 }] }).status).toBe(
      "needs_clarification",
    );
  });

  it("never takes a filter", () => {
    const plan = run("show me the risky accounts", {
      families: [{ id: "filter", confidence: 0.55 }],
      kind: { id: "filter", confidence: 0.97 },
    });
    expect(plan.status).toBe("needs_clarification");
  });
});

describe("an amount by its column (ADR 0041, rule 2)", () => {
  it("filters on that column with no provider family, and records it as code's", () => {
    const plan = run("market value is over $1m");
    expect(plan.status).toBe("ready");
    expect(plan.operations).toMatchObject([
      { type: "filter.add", predicate: { columnId: "market_value", operator: "gt", value: 1_000_000 } },
    ]);
    expect(plan.evidence).toContainEqual({ key: "c0.amount", selectedId: "market_value", confidence: 1, source: "deterministic" });
  });

  it("asks with no comparison word, another word between, a column that can't hold it, or another change", () => {
    for (const text of ["market value $1m", "market value growth over 10%", "household over 500k", "sort market value over $1m"])
      expect(run(text).status, text).not.toBe("ready");
  });

  it("leaves one question for the q1-06 shape, about the word no column is called", () => {
    // Jev's saved answers on a real Host application: hide 0.97 as the change type and 0.58 as a family; filter 0.58
    // and 0.57.
    const plan = run(
      "hide exposure where market value is over $1m",
      {
        families: [{ id: "columns.hide", confidence: 0.58 }],
        kind: { id: "columns.hide", confidence: 0.97 },
        unmatchedTerms: ["exposure"],
      },
      { families: [{ id: "filter", confidence: 0.57 }], kind: { id: "filter", confidence: 0.58 } },
    );
    expect(plan.clarifications.map((q) => q.prompt)).toEqual(["There's no column called “exposure”. Which column should be hidden?"]);
    expect(plan.evidence).toContainEqual({ key: "c1.amount", selectedId: "market_value", confidence: 1, source: "deterministic" });
    expect(plan.evidence.some((e) => e.key === "c1.family")).toBe(false);
  });

  it("asks for a part that doesn't read as a view request", () => {
    expect(run("close accounts where market value is over $1m").status).not.toBe("ready");
  });

  // Review findings: each was a ready plan the User didn't ask for, where the base asked.
  it("asks where the provider scores the column below the Mention floor", () => {
    const plan = run("market value is over $1m", { columns: [{ id: "market_value", confidence: 0.1 }] });
    expect(plan.status).not.toBe("ready");
    expect(plan.evidence.some((e) => e.key === "c0.amount")).toBe(false);
  });

  it("keeps a filter the User declined declined", () => {
    const plan = compileWith({ "c0.family.filter": "none" }, "market value is over $1m", {
      families: [{ id: "filter", confidence: 0.7 }],
    });
    expect(plan.status).not.toBe("ready");
  });

  it("asks beside a clear, or a word that leaves rows out", () => {
    for (const text of [
      "clear market value over $1m",
      "accounts without market value over $1m",
      "accounts except market value over $1m",
      "accounts excluding market value over $1m",
      "accounts not market value over $1m",
      "accounts other than market value over $1m",
    ])
      expect(run(text).status, text).not.toBe("ready");
  });
});
