import { describe, expect, it } from "vitest";
import { compile } from "../src/core/compile";
import { matchMentions } from "../src/core/mentions";
import { normalize } from "../src/core/normalize";
import { emptyViewState } from "../src/core/protocol";
import type { ClauseResolution } from "../src/core/resolution";
import { defineSchema, isExposed } from "../src/core/schema";

// Words a Host-declared name places belong to that column. Live on a real Host, a grid had a filter-only column whose
// name joined two others' ("Assignee or topic" beside Assignee and Topic). For "hide assignee or topic where status is
// open", Jev's role answers added Assignee, Topic, both or neither from run to run, so the part asked a different
// question each time, and one suggested "hide Assignee and Topic" for words that said "or" (2026-12-10). Labelled
// before the fix.
const SHOWN = ["sort", "group", "show", "hide", "reorder"] as const;
const schema = defineSchema(
  [
    { id: "status", label: "Status", kind: "enum" },
    { id: "topic", label: "Topic", kind: "string" },
    { id: "assignee", label: "Assignee", kind: "string" },
    { id: "either", label: "Assignee or topic", kind: "string" },
    { id: "due", label: "Due", kind: "date" },
  ],
  {
    rowNoun: "case",
    columns: {
      topic: { capabilities: [...SHOWN] },
      assignee: { capabilities: [...SHOWN] },
      either: { capabilities: ["filter"] },
      status: {
        capabilities: [...SHOWN, "filter"],
        enumValues: [
          { id: "open", label: "Open" },
          { id: "waiting", label: "Waiting" },
        ],
      },
    },
  },
);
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
    newId: (p) => `${p}_1`,
  });
};
const hide = (more: Partial<ClauseResolution> = {}): Partial<ClauseResolution> => ({
  families: [{ id: "columns.hide", confidence: 0.85 }],
  kind: { id: "columns.hide", confidence: 1 },
  ...more,
});
const role = (columnId: string, confidence: number) => ({ columnId, family: "columns.hide", confidence });
const jevRuns: [string, Partial<ClauseResolution>][] = [
  ["no other pick", hide()],
  [
    "role answers for both",
    hide({
      columns: [
        { id: "assignee", confidence: 0.4 },
        { id: "topic", confidence: 0.4 },
      ],
      roles: [role("assignee", 0.7), role("topic", 0.74)],
    }),
  ],
  ["a role answer for one", hide({ columns: [{ id: "topic", confidence: 0.4 }], roles: [role("topic", 0.75)] })],
  ["a confident pick of one", hide({ columns: [{ id: "topic", confidence: 0.9 }] })],
];

describe("a name inside another column's name", () => {
  it.each(jevRuns)("asks which column to hide, whatever the provider adds (%s)", (_, part) => {
    for (const text of ["hide assignee or topic where status is open", "hide assignee or topic"]) {
      const plan = run(
        text,
        normalize(text).clauses.map((_, i) => (i === 0 ? part : { families: [{ id: "filter", confidence: 0.97 }] })),
      );
      expect(plan.operations, text).toEqual([]);
      expect(
        plan.clarifications.map((q) => q.prompt),
        text,
      ).toEqual(["Which column should be hidden?"]);
      expect(
        plan.clarifications[0]?.options?.map((o) => o.label),
        text,
      ).toEqual(["Status", "Topic", "Assignee", "Due"]);
    }
  });

  it("still uses a provider's column whose name no other column's words hold", () => {
    const plan = run("hide topic", [hide({ columns: [{ id: "topic", confidence: 0.9 }] })]);
    expect(plan.operations).toEqual([{ type: "columns.hide", columnIds: ["topic"] }]);
  });
});
