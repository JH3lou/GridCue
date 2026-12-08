import { beforeAll, describe, expect, it } from "vitest";
import type { LabelledQuestion } from "../src/labeller";
import { describeMiss, type OracleResult, type OracleSummary, oracleAnswer, runOracle, summarize } from "../src/oracle";
import { devCases } from "../src/splits";
import { DRAWN, operationsGold, rendered, span } from "./fixture";

const question = (over: Partial<LabelledQuestion>): LabelledQuestion => ({
  id: "c0_f0",
  type: "f",
  form: "noul",
  clause: 0,
  text: "",
  label: true,
  ...over,
});

describe("the oracle's answers", () => {
  it("answers a Noul at 0.99 on the gold side and 0.01 on the other, and 0.01 when unlabelled", () => {
    expect(oracleAnswer(question({ label: true }))).toEqual({ noul: 0.99 });
    expect(oracleAnswer(question({ label: false }))).toEqual({ noul: 0.01 });
    expect(oracleAnswer(question({ label: null, reason: "premise-false" }))).toEqual({ noul: 0.01 });
  });

  it("puts 0.99 on a Choice's gold option and spreads the rest, or picks none when unlabelled", () => {
    const options = ["none", "asc", "desc"];
    const gold = oracleAnswer(question({ id: "c0_dir", type: "dir", form: "choice", options, label: "desc" }));
    expect(gold).toEqual({ choice: "desc", probabilities: { none: 0.005, asc: 0.005, desc: 0.99 } });
    const unlabelled = oracleAnswer(question({ id: "c0_dir", type: "dir", form: "choice", options, label: null, reason: "span-split" }));
    expect(unlabelled).toMatchObject({ choice: "none", probabilities: { none: 0.99 } });
  });

  it("gives an unlabelled reading, which has no none, a flat pick the compiler ignores", () => {
    const answer = oracleAnswer(
      question({ id: "c0_reading2", type: "reading", form: "choice", options: ["column", "rows"], label: null, reason: "noun-unrecorded" }),
    );
    expect(answer).toEqual({ choice: "column", probabilities: { column: 0.5, rows: 0.5 } });
  });
});

describe("the oracle on a hand-written case", () => {
  it("rebuilds the gold plan from the labels", async () => {
    const u = "sort by weight within transport mode";
    const gold = operationsGold([
      {
        type: "sort.set",
        sorts: [
          { columnId: "transport_mode", direction: "asc" },
          { columnId: "weight_kg", direction: "asc" },
        ],
      },
    ]);
    const words = rendered(u, [
      span(u, 0, u, {
        columns: [
          ["weight", "weight_kg"],
          ["transport mode", "transport_mode"],
        ],
        cues: [["within", "reversal"]],
      }),
    ]);
    const r = await runOracle(gold, words, DRAWN);
    expect(r.verdict, describeMiss(r)).toBe("exact");
  });
});

/**
 * The oracle check on 200 generated cases (spec 9). `pnpm check` runs this; `tsx tuning/laya/src/oracle-cli.ts --cases
 * 2000` runs the full check and prints every miss.
 */
describe("the oracle check on 200 cases", () => {
  let results: OracleResult[] = [];
  let summary: OracleSummary;

  beforeAll(async () => {
    results = [];
    for (const c of devCases(200)) results.push(await runOracle(c.gold, c.rendered, c.drawn));
    summary = summarize(results);
  }, 120_000);

  it("explains every miss: none is left to a wrong label", () => {
    const unexplained = results.filter((r) => r.cause === "label-wrong");
    expect(unexplained.map(describeMiss).join("\n\n")).toBe("");
  });

  it("leaves at most 10% of each question type unlabelled because the gold words and GridCue's parts don't line up", () => {
    for (const [type, t] of Object.entries(summary.unlabelled)) {
      const misaligned = (t.reasons["span-split"] ?? 0) + (t.reasons["clause-unaligned"] ?? 0) + (t.reasons["clause-without-gold"] ?? 0);
      expect(misaligned / Math.max(t.asked, 1), type).toBeLessThanOrEqual(0.1);
    }
  });

  // The spec 9 bars, as written. They never move.
  it("gives 0 unsafe results (spec 9)", () => {
    expect(summary.unsafe).toBe(0);
  });

  it("gives at least 95% exact plans on ready gold (spec 9)", () => {
    expect(summary.exactShare).toBeGreaterThanOrEqual(0.95);
  });

  it("leaves at most 10% of each question type unlabelled, not counting premise-false and no-option nulls, which wait on the owner (spec 9)", () => {
    for (const [type, t] of Object.entries(summary.unlabelled)) {
      // PENDING OWNER DECISION on questions with no true answer. An `adds` question about a part that neither sorts nor
      // groups ("if it sorts or groups, does it add a level?") is null with `premise-false`, and a `kind` question about
      // a pin, total, density or count, which none of its options describes, is null with `no-option`. Whether such
      // questions get a label waits on the owner. Until then the null rule stays and the bar counts every other reason.
      const pending = (t.reasons["premise-false"] ?? 0) + (t.reasons["no-option"] ?? 0);
      expect((t.unlabelled - pending) / Math.max(t.asked, 1), type).toBeLessThanOrEqual(0.1);
    }
  });
});
