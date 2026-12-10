import { describe, expect, it } from "vitest";
import { compile } from "../src/core/compile";
import { matchMentions } from "../src/core/mentions";
import { normalize } from "../src/core/normalize";
import { emptyViewState } from "../src/core/protocol";
import type { ClauseResolution } from "../src/core/resolution";
import { defineSchema, isExposed } from "../src/core/schema";

// A name several columns share is ambiguous, however sure the provider is of one of them. Live on a real Host, Jev
// picked Available Cash $ at 0.85-0.95 for "hide available cash", where the grid also has Available Cash %, and the
// rules path asks which one (2026-12-10). Labelled before the fix.
const schema = defineSchema(
  [
    { id: "account", label: "Account name" },
    { id: "cash", label: "Available Cash $", kind: "currency" },
    { id: "cashpct", label: "Available Cash %", kind: "percent" },
    { id: "gain", label: "Gain", kind: "currency" },
    { id: "a", label: "Owner", kind: "string" },
    { id: "b", label: "Owner name", kind: "string" },
  ],
  { rowNoun: "account", columns: { b: { aliases: ["owner"] } } },
);
let n = 0;
const run = (text: string, clauses: Array<Partial<ClauseResolution>>, answers?: Record<string, string>) => {
  const input = normalize(text);
  return compile({
    input,
    resolution: { clauses: clauses.map((c, i) => ({ clauseIndex: i, families: [], columns: [], values: [], unmatchedTerms: [], ...c })) },
    schema,
    state: emptyViewState(schema.columns.map((c) => c.id)),
    baseRevision: "r1",
    channel: "typed",
    mentions: matchMentions(input.clauses, schema.columns.filter(isExposed), { rowNoun: schema.rowNoun }),
    ...(answers ? { answers } : {}),
    newId: (p) => `${p}_${++n}`,
  });
};
const hi = (id: string) => ({ id, confidence: 0.95 });

describe("a shared name the provider is sure of", () => {
  it("asks which column it means", () => {
    const plan = run("hide available cash", [{ families: [hi("columns.hide")], columns: [{ id: "cash", confidence: 0.92 }] }]);
    expect(plan.operations).toEqual([]);
    expect(plan.clarifications).toEqual([
      {
        id: "c0.columns.hide.column",
        prompt: "“available cash” could mean Available Cash $ or Available Cash %. Which column should be hidden?",
        options: [
          { id: "cash", label: "Available Cash $" },
          { id: "cashpct", label: "Available Cash %" },
        ],
        required: true,
      },
    ]);
  });

  it("applies the column the User chose", () => {
    const plan = run("hide available cash", [{ families: [hi("columns.hide")], columns: [{ id: "cash", confidence: 0.92 }] }], {
      "c0.columns.hide.column": "cashpct",
    });
    expect(plan.clarifications).toEqual([]);
    expect(plan.operations).toEqual([{ type: "columns.hide", columnIds: ["cashpct"] }]);
  });

  it("asks about a shared alias too", () => {
    const plan = run("sort by owner", [{ families: [hi("sort")], columns: [hi("a")] }]);
    expect(plan.clarifications[0]?.prompt).toBe("“owner” could mean Owner or Owner name. Which column should be sorted by?");
  });

  it("asks before the question about hiding where something is true", () => {
    const plan = run("hide available cash where account name contains trust", [
      { families: [hi("columns.hide")], columns: [{ id: "cash", confidence: 0.92 }] },
      { families: [hi("filter")] },
    ]);
    expect(plan.clarifications[0]?.id).toBe("c0.columns.hide.column");
  });

  it("applies a name the User completed", () => {
    const plan = run("hide available cash $", [{ families: [hi("columns.hide")], columns: [{ id: "cash", confidence: 0.92 }] }]);
    expect(plan.clarifications).toEqual([]);
    expect(plan.operations).toEqual([{ type: "columns.hide", columnIds: ["cash"] }]);
  });

  it("applies a name no other column shares", () => {
    const plan = run("hide gain", [{ families: [hi("columns.hide")], columns: [hi("gain")] }]);
    expect(plan.operations).toEqual([{ type: "columns.hide", columnIds: ["gain"] }]);
  });
});
