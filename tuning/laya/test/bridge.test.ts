import { mkdtempSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { type CaseAnswers, checkSealedIO, type QuestionCase, questionCases, sealedRoot, verdictsFor } from "../src/bridge";
import type { LabelledQuestion } from "../src/labeller";
import { oracleAnswer, runOracle } from "../src/oracle";
import { schemaFor } from "../src/schemas";
import { type SplitCase, splitCases } from "../src/splits";

const COUNT = 24;
let cases: SplitCase[];
let exported: QuestionCase[];

/** The oracle's answers to a case, built only from what the bridge exports. */
const oracleAnswers = (q: QuestionCase): Record<string, unknown> => {
  const out: Record<string, unknown> = {};
  for (const request of q.requests) {
    for (const [id, def] of Object.entries(request.questions)) {
      const label = q.labels[id];
      if (!label) throw new Error(`No label for ${id}.`);
      const criteria = (def as { criteria?: Record<string, unknown> }).criteria;
      const question: LabelledQuestion = {
        id,
        type: label.type,
        form: label.form,
        clause: 0,
        text: "",
        ...(label.form === "choice" ? { options: Object.keys(criteria ?? {}) } : {}),
        label: label.label,
      };
      out[id] = oracleAnswer(question);
    }
  }
  return out;
};

beforeAll(async () => {
  cases = splitCases("dev", 0, COUNT).cases;
  exported = await questionCases(cases);
}, 120_000);

describe("the bridge's questions", () => {
  it("writes, for each case, the request the provider sends and a label for each of its questions", () => {
    expect(exported).toHaveLength(COUNT);
    const sent = exported.filter((c) => !c.unsent);
    expect(sent.length).toBeGreaterThan(COUNT / 2);
    for (const c of sent) {
      expect(c.requests).toHaveLength(1);
      const ids = Object.keys(c.requests[0]?.questions ?? {});
      expect(ids).toEqual(Object.keys(c.labels));
      // The state is what jev.ts sends: the Utterance, its parts and the columns.
      expect(c.requests[0]?.state).toMatchObject({ request: expect.any(String), clauses: expect.any(Array), columns: expect.any(Array) });
    }
  });

  it("writes the questions as the wire carries them, with no undefined criteria", () => {
    for (const c of exported) {
      for (const r of c.requests) {
        for (const q of Object.values(r.questions) as Array<Record<string, unknown>>) {
          expect(["noul", "choice"]).toContain(q.type);
          expect(typeof q.instructions).toBe("string");
          if (q.type === "noul") expect("criteria" in q).toBe(false);
          else expect(Object.keys(q.criteria as object).length).toBeGreaterThan(1);
        }
      }
    }
  });

  it("marks the questions with no true answer as outside the bar", () => {
    const labels = exported.flatMap((c) => Object.values(c.labels));
    for (const l of labels) {
      if (l.reason === "premise-false" || l.reason === "no-option") expect(l.outsideBar).toBe(true);
      else expect(l.outsideBar).toBeUndefined();
    }
  });

  it("splits a case into one request per question when trimming, covering the same questions", async () => {
    const whole = exported.find((q) => !q.unsent);
    if (!whole) throw new Error("No sent case in the sample.");
    const [trimmed] = await questionCases(
      cases.filter((c) => c.index === whole.index),
      { trim: true },
    );
    if (!trimmed) throw new Error("The trimmed export is empty.");
    expect(trimmed.requests.length).toBe(Object.keys(whole.labels).length);
    expect(trimmed.requests.flatMap((r) => Object.keys(r.questions))).toEqual(Object.keys(whole.labels));
    for (const r of trimmed.requests) expect((r.state as { clauses: unknown[] }).clauses).toHaveLength(1);
  });
});

const held = (answers: Record<string, unknown>, refused?: string[]): CaseAnswers => ({ answers, ...(refused ? { refused } : {}) });

describe("the bridge's verdicts", () => {
  it("gives the oracle's own verdicts when it replays the oracle's answers through layaProvider", async () => {
    const answers = new Map(exported.map((q) => [q.index, held(oracleAnswers(q))]));
    const replayed = await verdictsFor(cases, answers);
    expect(replayed.mismatched).toEqual([]);
    for (const c of cases) {
      const oracle = await runOracle(c.gold, c.rendered, schemaFor(c.gold.schemaSeed, c.gold.family, c.gold.style));
      expect(replayed.verdicts[c.index]).toBe(oracle.verdict);
    }
    expect(Object.values(replayed.counts).reduce((a, b) => a + (b ?? 0), 0)).toBe(COUNT);
  }, 120_000);

  it("flags a case asked a question its answers lack, and a case not asked an answer it holds", async () => {
    const sent = exported.find((q) => !q.unsent && Object.keys(q.labels).length > 1);
    const quiet = exported.find((q) => q.unsent === "no-request");
    if (!sent) throw new Error("No sent case in the sample.");
    const c = cases.find((x) => x.index === sent.index) as SplitCase;
    const full = oracleAnswers(sent);
    const [dropped] = Object.keys(full);
    const missing = { ...full };
    delete missing[dropped as string];
    expect((await verdictsFor([c], new Map([[c.index, held(missing)]]))).mismatched).toEqual([c.index]);
    const extra = { ...full, c99_f0: { noul: 0.5 } };
    expect((await verdictsFor([c], new Map([[c.index, held(extra)]]))).mismatched).toEqual([c.index]);
    expect((await verdictsFor([c], new Map())).mismatched).toEqual([c.index]);
    if (quiet) {
      const q = cases.find((x) => x.index === quiet.index) as SplitCase;
      expect((await verdictsFor([q], new Map())).mismatched).toEqual([]);
      expect((await verdictsFor([q], new Map([[q.index, held({ c0_f0: { noul: 0.5 } })]]))).mismatched).toEqual([q.index]);
    }
  });

  it("replays a question Laya refused as a laya-serve error, not a mismatch, whole or trimmed", async () => {
    const sent = exported.find((q) => !q.unsent && Object.keys(q.labels).length > 1);
    if (!sent) throw new Error("No sent case in the sample.");
    const c = cases.find((x) => x.index === sent.index) as SplitCase;
    const full = oracleAnswers(sent);
    const ids = Object.keys(full);
    const refusedId = ids[Math.floor(ids.length / 2)] as string;
    const rest = { ...full };
    delete rest[refusedId];
    const whole = await verdictsFor([c], new Map([[c.index, held(rest, [refusedId])]]));
    expect(whole.mismatched).toEqual([]);
    // A provider that fails leaves no plan to apply: never ready, so never exact or unsafe.
    expect(["rejected", "safe_abstention", "mismatch"]).toContain(whole.verdicts[c.index]);
    const [trimmedCase] = await questionCases([c], { trim: true });
    if (!trimmedCase) throw new Error("The trimmed export is empty.");
    const trimmed = await verdictsFor([c], new Map([[c.index, held(rest, [refusedId])]]), { trim: true });
    expect(trimmed.mismatched).toEqual([]);
    expect(trimmed.verdicts[c.index]).toBe(whole.verdicts[c.index]);
  });

  it("replays trimmed answers through the trimming client", async () => {
    const sample = cases.slice(0, 6);
    const trimmed = await questionCases(sample, { trim: true });
    const answers = new Map(trimmed.map((q) => [q.index, held(oracleAnswers(q))]));
    const replayed = await verdictsFor(sample, answers, { trim: true });
    expect(replayed.mismatched).toEqual([]);
  });
});

describe("the bridge and the seal", () => {
  const sealed = "/work/laya-work/sealed";

  it("refuses to read a sealed file into an output outside the sealed directory", () => {
    expect(() => checkSealedIO([`${sealed}/reserved/reserved.jsonl`], ["/tmp/out.jsonl"], sealed)).toThrow(/sealed/);
    expect(() => checkSealedIO(["/tmp/a.jsonl", `${sealed}/gate/runs/x/answers.jsonl`], ["/tmp/v.json"], sealed)).toThrow(/sealed/);
    expect(() => checkSealedIO([`${sealed}/../sealed/reserved/reserved.jsonl`], ["/tmp/out.jsonl"], sealed)).toThrow(/sealed/);
  });

  it("lets a sealed input write under the sealed directory, and a practice input write anywhere", () => {
    expect(() => checkSealedIO([`${sealed}/reserved/reserved.jsonl`], [`${sealed}/reserved/q.jsonl`], sealed)).not.toThrow();
    expect(() => checkSealedIO(["/work/laya-work/editor/practice.jsonl"], ["/tmp/q.jsonl"], sealed)).not.toThrow();
    expect(() => checkSealedIO(["/work/laya-work/sealedish/x.jsonl"], ["/tmp/q.jsonl"], sealed)).not.toThrow();
  });

  it("reads the sealed root from the lead's config, not from the environment", () => {
    const dir = mkdtempSync(join(tmpdir(), "lead-"));
    const config = join(dir, "lead.json");
    writeFileSync(config, JSON.stringify({ work: "/elsewhere/laya-work" }));
    process.env.LAYA_WORK = "/editor/chosen";
    try {
      expect(sealedRoot(config)).toBe("/elsewhere/laya-work/sealed");
    } finally {
      delete process.env.LAYA_WORK;
    }
    expect(sealedRoot(join(dir, "missing.json"))).toBe(join(homedir(), "laya-work", "sealed"));
  });
});
