import { describe, expect, it } from "vitest";
import { compile } from "../src/core/compile";
import { createGridCue } from "../src/core/controller";
import { matchMentions } from "../src/core/mentions";
import { normalize } from "../src/core/normalize";
import { emptyViewState } from "../src/core/protocol";
import type { ClauseResolution } from "../src/core/resolution";
import { createRowsAdapter } from "../src/core/rows-adapter";
import { defineSchema, isExposed } from "../src/core/schema";
import { createMockProvider } from "../src/mock";

// A Host's filter-only column whose name joins two others' ("Assignee or topic" beside Assignee and Topic) names no
// column to hide, so "hide assignee or topic" asks which column. With every provider, the User's answer then asked "I'm
// not sure what to do with “assignee or topic”": the words named a column no change used (2026-12-10). Labelled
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

const answered = (text: string, columnId: string) => {
  const parts = normalize(text).clauses.map((_, i) => (i === 0 ? hide() : { families: [{ id: "filter", confidence: 0.97 }] }));
  const asked = run(text, parts);
  expect(asked.clarifications.map((q) => q.prompt)).toEqual(["Which column should be hidden?"]);
  return run(text, parts, { [asked.clarifications[0]?.id ?? ""]: columnId });
};

describe("an answer for words inside another column's name", () => {
  it.each(["topic", "assignee"])("hides the column the User picks (%s) and asks nothing more", (columnId) => {
    const plan = answered("hide assignee or topic", columnId);
    expect(plan.clarifications).toEqual([]);
    expect(plan.operations).toEqual([{ type: "columns.hide", columnIds: [columnId] }]);
  });

  it("hides the picked column through the Controller and the Mock Provider", async () => {
    const cue = createGridCue({ adapter: createRowsAdapter({ schema }), provider: createMockProvider() });
    await cue.propose("hide assignee or topic");
    const asked = cue.getState().plan?.clarifications[0];
    expect(asked?.prompt).toBe("Which column should be hidden?");
    cue.answer(asked?.id ?? "", "topic");
    const s = cue.getState();
    expect(s.status).toBe("ready");
    expect(s.plan?.operations).toEqual([{ type: "columns.hide", columnIds: ["topic"] }]);
  });

  it("still asks what “where” means after the answer: a column is hidden for every row", () => {
    const plan = answered("hide assignee or topic where status is open", "topic");
    expect(plan.operations).toEqual([]);
    expect(plan.clarifications.map((q) => q.prompt)).toEqual([
      "GridCue hides a column for every row, not only where something is true. Say “hide Topic” on its own, or ask for the rows to keep.",
    ]);
  });
});
