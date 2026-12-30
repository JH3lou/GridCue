import type { ViewOperation } from "gridcue";
import { describe, expect, it } from "vitest";
import {
  cleanedOffsets,
  type LabelledCase,
  labelCase,
  NULL_REASONS,
  parseQuestionId,
  placeClauses,
  QUESTION_TYPES,
  tallyUnlabelled,
} from "../src/labeller";
import { devCases } from "../src/splits";
import { DRAWN, notRequestGold, operationsGold, rendered, span, unsupportedGold } from "./fixture";

/** The labels of a case, by question ID. */
const labels = (c: LabelledCase) => Object.fromEntries(c.questions.map((q) => [q.id, q.label]));
/** The ID of the question about family `f` (its index in the candidates). */
const fam = (c: LabelledCase, clause: number, family: string) => {
  const families = (c.questions.find((q) => q.id === `c${clause}_kind`)?.options ?? []).filter((o) => o !== "none");
  return `c${clause}_f${families.indexOf(family)}`;
};
/** The index of a column among the candidates, from the column question's words. */
const col = (c: LabelledCase, label: string) => {
  const q = c.questions.find((x) => x.type === "col" && x.text.includes(`(“${label}”)`));
  if (!q) throw new Error(`No column question names ${label}.`);
  return /_col(\d+)$/.exec(q.id)?.[1];
};

describe("question IDs", () => {
  it("reads every pattern jev.ts writes", () => {
    const ids: Record<string, string> = {
      c0_f3: "f",
      c1_col12: "col",
      c0_val2: "val",
      c0_is2_1: "is",
      c2_bool4: "bool",
      c0_role3_1: "role",
      c0_kind: "kind",
      c0_adds: "adds",
      c0_reading5: "reading",
      c3_outer1_4: "outer",
      c0_lit0: "lit",
      c0_dir: "dir",
    };
    for (const [id, type] of Object.entries(ids)) expect(parseQuestionId(id).type).toBe(type);
    expect(new Set(Object.values(ids))).toEqual(new Set(QUESTION_TYPES));
    expect(parseQuestionId("c3_outer1_4")).toEqual({ type: "outer", form: "noul", clause: 3, a: 1, b: 4 });
  });

  it("throws on a pattern it doesn't know, so a change in jev.ts stops it", () => {
    for (const id of ["c0_values1", "c0_f", "x0_f1", "c0_kind2", "c0_role1", "c0_dir_1", ""]) {
      expect(() => parseQuestionId(id)).toThrow(/Unknown question ID/);
    }
  });
});

describe("placing GridCue's parts in the Utterance", () => {
  it("maps the cleaned text back to the raw one: case, runs of spaces, curly quotes", () => {
    const raw = "  Show  shipments with “Rail”";
    const cleaned = 'show shipments with "rail"';
    const at = cleanedOffsets(raw, cleaned);
    expect(at?.map((i) => raw[i]?.toLowerCase().replace("“", '"').replace("”", '"')).join("")).toBe(cleaned);
    expect(cleanedOffsets("show, comma rail", "show,, rail")).toBeUndefined();
  });

  it("places a part that continues a sort, mapping only its own words", () => {
    const utterance = "Sort by weight descending, then by pickup date";
    const placed = placeClauses(utterance, {
      utterance: utterance.toLowerCase(),
      clauses: [
        { index: 0, text: "sort by weight descending", literals: [], direction: "desc" },
        { index: 1, text: "sort by pickup date", literals: [], continues: "sort" },
      ],
    });
    // GridCue's part reads "sort by pickup date"; the Utterance says "by pickup date", and "sort " maps to nothing.
    expect(placed.get(1)?.range).toEqual({ start: utterance.indexOf("by pickup"), end: utterance.length });
    expect(placed.get(1)?.offsets.slice(0, 5)).toEqual(Array(5).fill(undefined));
    expect(placed.get(1)?.offsets[5]).toBe(utterance.indexOf("by pickup"));
  });

  it("leaves out a part it can't find", () => {
    const placed = placeClauses("sort by weight", {
      utterance: "sort by weight",
      clauses: [{ index: 0, text: "group by weight", literals: [] }],
    });
    expect(placed.size).toBe(0);
  });
});

describe("labels", () => {
  it("labels a sort: its family, column, role, kind and adds", async () => {
    const u = "Sort by weight, largest first";
    const c = await labelCase(
      operationsGold([{ type: "sort.set", sorts: [{ columnId: "weight_kg", direction: "desc" }] }]),
      rendered(u, [span(u, 0, u, { columns: [["weight", "weight_kg"]], direction: ["largest first", "desc"] })]),
      DRAWN,
    );
    const l = labels(c);
    const w = col(c, "Weight");
    expect(l[fam(c, 0, "sort")]).toBe(true);
    expect(l[fam(c, 0, "filter")]).toBe(false);
    expect(l[fam(c, 0, "unsupported.export")]).toBe(false);
    expect(l[`c0_col${w}`]).toBe(true);
    expect(l[`c0_col${col(c, "Pickup date")}`]).toBe(false);
    expect(l[`c0_role${w}_0`]).toBe(true);
    expect(l[`c0_role${w}_1`]).toBe(false);
    expect(l.c0_kind).toBe("sort");
    expect(l.c0_adds).toBe(false);
    // GridCue read "largest first" itself, so it doesn't ask the direction.
    expect(l.c0_dir).toBeUndefined();
  });

  it("labels a filter's literal with its column, and leaves the add-a-level question to parts that sort", async () => {
    const u = "show shipments with weight over 500";
    const c = await labelCase(
      operationsGold([
        {
          type: "filter.add",
          combineWith: "and",
          predicate: { id: "f0", type: "predicate", columnId: "weight_kg", operator: "gt", value: 500 },
        },
      ]),
      rendered(u, [
        span(u, 0, u, { columns: [["weight", "weight_kg"]], literals: [["500", 500, "value"]], cues: [["shipments", "row-noun"]] }),
      ]),
      DRAWN,
    );
    const l = labels(c);
    expect(l[fam(c, 0, "filter")]).toBe(true);
    expect(l.c0_lit0).toBe("weight_kg");
    expect(l.c0_kind).toBe("filter");
    expect(l.c0_dir).toBe("none");
    expect(l[`c0_bool${col(c, "Hazardous")}`]).toBe("none");
    expect(c.questions.find((q) => q.id === "c0_adds")).toMatchObject({ label: null, reason: "premise-false" });
  });

  it("labels a yes/no filter on its column", async () => {
    const u = "show shipments with no hazardous";
    const c = await labelCase(
      operationsGold([
        {
          type: "filter.add",
          combineWith: "and",
          predicate: { id: "f0", type: "predicate", columnId: "hazardous", operator: "eq", value: false },
        },
      ]),
      rendered(u, [span(u, 0, u, { columns: [["hazardous", "hazardous"]], cues: [["shipments", "row-noun"]] })]),
      DRAWN,
    );
    expect(labels(c)[`c0_bool${col(c, "Hazardous")}`]).toBe("false");
  });

  it("labels which level is outer for reversal wording", async () => {
    const u = "sort by weight within transport mode";
    const c = await labelCase(
      operationsGold([
        {
          type: "sort.set",
          sorts: [
            { columnId: "transport_mode", direction: "asc" },
            { columnId: "weight_kg", direction: "asc" },
          ],
        },
      ]),
      rendered(u, [
        span(u, 0, u, {
          columns: [
            ["weight", "weight_kg"],
            ["transport mode", "transport_mode"],
          ],
          cues: [["within", "reversal"]],
        }),
      ]),
      DRAWN,
    );
    const l = labels(c);
    const [w, t] = [col(c, "Weight"), col(c, "Transport mode")];
    expect(l[`c0_outer${t}_${w}`]).toBe(true);
    expect(l[`c0_outer${w}_${t}`]).toBe(false);
    expect(l.c0_dir).toBe("none");
  });

  it("labels a sort GridCue reads as a part and a part that continues it", async () => {
    const u = "sort by weight descending, then by pickup date";
    const c = await labelCase(
      operationsGold([
        {
          type: "sort.set",
          sorts: [
            { columnId: "weight_kg", direction: "desc" },
            { columnId: "pickup_date", direction: "asc" },
          ],
        },
      ]),
      rendered(u, [
        span(u, 0, u, {
          columns: [
            ["weight", "weight_kg"],
            ["pickup date", "pickup_date"],
          ],
          direction: ["descending", "desc"],
        }),
      ]),
      DRAWN,
    );
    const l = labels(c);
    const p = col(c, "Pickup date");
    expect(c.parts.map((x) => x.operations)).toEqual([[0], [0]]);
    expect(l[fam(c, 1, "sort")]).toBe(true);
    expect(l[`c1_col${p}`]).toBe(true);
    expect(l[`c0_col${p}`]).toBe(false);
    expect(l[`c1_role${p}_0`]).toBe(true);
    expect(l.c0_adds).toBe(false);
    expect(c.questions.find((q) => q.id === "c1_adds")).toMatchObject({ label: null, reason: "span-split" });
  });

  it("asks the per-value question only with the values signal, and labels it from the filter", async () => {
    const u = "show rail shipments";
    const gold = operationsGold([
      {
        type: "filter.add",
        combineWith: "and",
        predicate: { id: "f0", type: "predicate", columnId: "transport_mode", operator: "eq", value: "rail" },
      },
    ]);
    const r = rendered(u, [span(u, 0, u, { values: [["rail", "transport_mode", ["rail"]]], cues: [["shipments", "row-noun"]] })]);
    expect((await labelCase(gold, r, DRAWN)).questions.some((q) => q.type === "is")).toBe(false);
    const c = await labelCase(gold, r, DRAWN, { signals: { values: true } });
    const is = c.questions.filter((q) => q.type === "is");
    expect(is).toHaveLength(1);
    expect(is[0]?.label).toBe(true);
  });

  it("labels unsupported gold: its own family yes, every other no", async () => {
    const u = "export this to csv";
    const c = await labelCase(unsupportedGold("export"), rendered(u, [span(u, null, u)]), DRAWN);
    const l = labels(c);
    expect(l[fam(c, 0, "unsupported.export")]).toBe(true);
    const others = c.questions.filter((q) => q.type === "f" && q.id !== fam(c, 0, "unsupported.export"));
    expect(others.length).toBeGreaterThan(5);
    expect(others.every((q) => q.label === false)).toBe(true);
    expect(l.c0_kind).toBe("unsupported.export");
  });

  it("labels a pin from its words: no show, whether or not the column is hidden, and no true kind", async () => {
    const u = "pin weight";
    const renders = { capabilitySet: "rows-renders" } as const;
    const words = (show: boolean) =>
      rendered(
        u,
        show
          ? [span(u, 0, "weight", { columns: [["weight", "weight_kg"]] }), span(u, 1, "pin")]
          : [span(u, 0, u, { columns: [["weight", "weight_kg"]] })],
      );
    const pin: ViewOperation = { type: "columns.pin", columnIds: ["weight_kg"], position: "start" };
    const visible = await labelCase({ ...operationsGold([pin]), ...renders }, words(false), DRAWN);
    const hiddenStart = {
      ...operationsGold([]).start,
      visibleColumnIds: operationsGold([]).start.visibleColumnIds.filter((id) => id !== "weight_kg"),
    };
    const hidden = await labelCase(
      { ...operationsGold([{ type: "columns.show", columnIds: ["weight_kg"] }, pin], hiddenStart), ...renders },
      words(true),
      DRAWN,
    );
    for (const c of [visible, hidden]) {
      const l = labels(c);
      expect(l[fam(c, 0, "columns.show")]).toBe(false);
      expect(l[`c0_role${col(c, "Weight")}_2`]).toBe(false);
      expect(c.questions.find((q) => q.id === "c0_kind")).toMatchObject({ label: null, reason: "no-option" });
    }
  });

  it("leaves “does it show” and “does it hide” unlabelled for “show only”, and labels the columns it keeps", async () => {
    const u = "show only the weight and pickup date columns";
    const c = await labelCase(
      operationsGold([
        { type: "columns.show", columnIds: ["weight_kg", "pickup_date"] },
        { type: "columns.hide", columnIds: ["shipment_number", "transport_mode", "hazardous"] },
        { type: "columns.order", columnIds: ["weight_kg", "pickup_date"] },
      ]),
      rendered(u, [
        span(u, 0, "the weight and pickup date columns", {
          columns: [
            ["weight", "weight_kg"],
            ["pickup date", "pickup_date"],
          ],
        }),
        span(u, 1, "only"),
        span(u, 2, "show"),
      ]),
      DRAWN,
    );
    const l = labels(c);
    expect(l[fam(c, 0, "columns.only")]).toBe(true);
    for (const family of ["columns.show", "columns.hide"]) {
      expect(c.questions.find((q) => q.id === fam(c, 0, family))).toMatchObject({ label: null, reason: "only-overlap" });
    }
    expect(l[`c0_role${col(c, "Weight")}_2`]).toBe(true);
    expect(l[`c0_role${col(c, "Weight")}_3`]).toBe(false);
    expect(l.c0_kind).toBe("columns.only");
  });

  it("labels a non-request: no family, and the column it names is named", async () => {
    const u = "what does weight mean";
    const c = await labelCase(notRequestGold("weight_kg"), rendered(u, [span(u, null, u, { columns: [["weight", "weight_kg"]] })]), DRAWN);
    const l = labels(c);
    expect(c.questions.filter((q) => q.type === "f").every((q) => q.label === false)).toBe(true);
    expect(l[`c0_col${col(c, "Weight")}`]).toBe(true);
    expect(l.c0_kind).toBe("none");
  });

  it("sends no questions for a restricted column, and says so", async () => {
    const u = "show the cost basis column";
    const c = await labelCase(unsupportedGold("restricted_column", "cost_basis"), rendered(u, [span(u, null, u)]), DRAWN);
    expect(c.questions).toEqual([]);
    expect(c.unsent).toBe("no-request");
  });

  it("leaves a part with no gold words unlabelled, with its reason", async () => {
    const u = "sort by weight";
    // A span that covers only part of GridCue's single part: the rest of it can't be settled.
    const c = await labelCase(
      operationsGold([{ type: "sort.set", sorts: [{ columnId: "weight_kg", direction: "asc" }] }]),
      rendered(u, [{ ...span(u, 0, "weight", { columns: [["weight", "weight_kg"]] }), phrase: { start: 0, end: u.length + 5 } }]),
      DRAWN,
    );
    expect(c.parts[0]).toMatchObject({ operations: null, reason: "span-split" });
    expect(c.questions.every((q) => q.label === null && q.reason === "span-split")).toBe(true);
  });
});

describe("labelling generated cases", () => {
  const cases = devCases(60);

  it("gives every question a label of its form, or a null with a known reason, as plain JSON", async () => {
    const labelled: LabelledCase[] = [];
    for (const c of cases) labelled.push(await labelCase(c.gold, c.rendered, c.drawn));
    for (const c of labelled) {
      expect(JSON.parse(JSON.stringify(c))).toEqual(c);
      for (const q of c.questions) {
        expect(QUESTION_TYPES).toContain(q.type);
        if (q.label === null) expect(NULL_REASONS).toContain(q.reason);
        else if (q.form === "noul") expect(typeof q.label).toBe("boolean");
        else expect(q.options).toContain(q.label);
      }
    }
    const tally = tallyUnlabelled(labelled);
    expect(tally.f.asked).toBeGreaterThan(0);
    expect(tally.role.asked).toBeGreaterThan(0);
  });
});
