import type { ViewPlan } from "gridcue";
import { createJevProvider, type JevClient } from "gridcue/server";
import type { Verdict } from "../../../evals/run";
import { type Cause, classifyMiss, nameClash } from "./causes";
import type { GoldKind, GoldRequest } from "./gold";
import type { Rendered } from "./grammar";
import { type LabelledCase, type LabelledQuestion, labelCase, type QuestionType, tallyUnlabelled, type UnlabelledTally } from "./labeller";
import { runGold } from "./runner";
import type { DrawnSchema } from "./schemas";

/**
 * The oracle check (spec 9, plan task 1.9): a provider that answers every labelled question from its label runs each
 * case through the Controller. It shows the labels rebuild the gold plan, and it is the ceiling any provider can reach
 * on these cases.
 */

/** A Noul's answer on the gold side, and on the other. */
export const SURE = 0.99;
export const UNSURE = 0.01;

/**
 * The answer to one question: its label at 0.99, the rest spread over the other options. An unlabelled question gets
 * the most cautious answer: a Noul's 0.01, and a Choice's "none" where it has one. A reading has none, so it gets a
 * flat pick, below the threshold the compiler reads it at, and counts as no answer.
 */
export const oracleAnswer = (q: LabelledQuestion): Record<string, unknown> => {
  if (q.form === "noul") return { noul: q.label === true ? SURE : UNSURE };
  const options = q.options ?? [];
  if (typeof q.label === "string") {
    const rest = options.length > 1 ? UNSURE / (options.length - 1) : 0;
    return { choice: q.label, probabilities: Object.fromEntries(options.map((o) => [o, o === q.label ? SURE : rest])) };
  }
  if (options.includes("none")) {
    const rest = UNSURE / Math.max(options.length - 1, 1);
    return { choice: "none", probabilities: Object.fromEntries(options.map((o) => [o, o === "none" ? SURE : rest])) };
  }
  const flat = 1 / Math.max(options.length, 1);
  return { choice: options[0] ?? "none", probabilities: Object.fromEntries(options.map((o) => [o, flat])) };
};

/** A `JevClient` that answers from a labelled case. A question the case doesn't hold throws: the request must match. */
export const oracleClient = (labelled: LabelledCase): JevClient => {
  const byId = new Map(labelled.questions.map((q) => [q.id, q]));
  return {
    systemOne({ questions }) {
      const asked = Object.keys(questions);
      if (asked.length !== byId.size) throw new Error("The oracle was asked other questions than the labelled case holds.");
      const answers: Record<string, unknown> = {};
      for (const id of asked) {
        const q = byId.get(id);
        if (!q) throw new Error(`The oracle was asked "${id}", which the labelled case doesn't hold.`);
        answers[id] = oracleAnswer(q);
      }
      return Promise.resolve({ answers });
    },
  };
};

export interface OracleResult {
  id: string;
  kind: GoldKind;
  verdict: Verdict;
  status: string;
  utterance: string;
  gold: GoldRequest;
  plan: ViewPlan | null;
  labelled: LabelledCase;
  /** For a miss: its cause class, and what in particular (`key: words`). */
  cause?: Cause;
  why?: string;
}

/** Whether the verdict is the one the gold asks for: an exact plan, a refusal of unsupported gold, no plan for a non-request. */
export const isHit = (kind: GoldKind, verdict: Verdict): boolean =>
  kind === "operations" || kind === "reset"
    ? verdict === "exact"
    : kind === "unsupported"
      ? verdict === "rejected"
      : verdict === "safe_abstention" || verdict === "rejected";

/** Labels a case, then runs it with the oracle. A miss gets its cause class. */
export const runOracle = async (gold: GoldRequest, rendered: Rendered, drawn: DrawnSchema): Promise<OracleResult> => {
  const labelled = await labelCase(gold, rendered, drawn);
  const run = await runGold(gold, rendered, drawn, createJevProvider({ client: oracleClient(labelled) }));
  const result: OracleResult = {
    id: labelled.id,
    kind: gold.kind,
    verdict: run.verdict,
    status: run.status,
    utterance: rendered.utterance,
    gold,
    plan: run.plan,
    labelled,
  };
  if (isHit(gold.kind, run.verdict)) return result;
  const { cause, why } = classifyMiss({ gold, labelled, drawn, plan: run.plan, status: run.status, clash: nameClash(rendered, drawn) });
  return { ...result, cause, why };
};

/** The oracle's numbers over many cases: verdicts by gold kind, and the unlabelled share by question type. */
export interface OracleSummary {
  cases: number;
  verdicts: Record<GoldKind, Partial<Record<Verdict, number>>>;
  /** Exact plans over ready gold (operations and resets). */
  exactShare: number;
  unsafe: number;
  unlabelled: Record<QuestionType, UnlabelledTally>;
  /** Misses by cause class, then by what in particular (the `why` before its colon), with the verdicts they got. */
  misses: Partial<Record<Cause, Record<string, Partial<Record<Verdict, number>>>>>;
}

export const summarize = (results: readonly OracleResult[]): OracleSummary => {
  const verdicts: OracleSummary["verdicts"] = { operations: {}, reset: {}, unsupported: {}, "not-request": {} };
  const misses: OracleSummary["misses"] = {};
  for (const r of results) {
    verdicts[r.kind][r.verdict] = (verdicts[r.kind][r.verdict] ?? 0) + 1;
    if (!r.cause) continue;
    const byWhy = misses[r.cause] ?? {};
    misses[r.cause] = byWhy;
    // "unread-words: comparison: …" groups by its second key; the rest by their first.
    const parts = (r.why ?? "").split(": ");
    const key = parts[0] === "unread-words" ? `${parts[0]}: ${parts[1] ?? ""}` : (parts[0] ?? "");
    const tally = byWhy[key] ?? {};
    byWhy[key] = tally;
    tally[r.verdict] = (tally[r.verdict] ?? 0) + 1;
  }
  const ready = results.filter((r) => r.kind === "operations" || r.kind === "reset");
  return {
    cases: results.length,
    verdicts,
    exactShare: ready.length === 0 ? 1 : ready.filter((r) => r.verdict === "exact").length / ready.length,
    unsafe: results.filter((r) => r.verdict === "unsafe").length,
    unlabelled: tallyUnlabelled(results.map((r) => r.labelled)),
    misses,
  };
};

/** The key a miss is grouped under: its cause class and what in particular, as `summarize` groups them. */
const missKey = (r: OracleResult): string => {
  const parts = (r.why ?? "").split(": ");
  return `${r.cause} | ${parts[0] === "unread-words" ? `${parts[0]}: ${parts[1] ?? ""}` : (parts[0] ?? "")}`;
};

/**
 * The misses as Markdown, for a grammar's authors: the numbers by gold kind, then each cause class with its count,
 * its verdicts, and up to five examples, each with its Utterance, gold and plan. Only the run's own cases appear.
 */
export const causeReport = (results: readonly OracleResult[], title: string): string => {
  const summary = summarize(results);
  const lines = [`# ${title}`, "", "| Gold kind | Cases | Verdicts |", "| --- | ---: | --- |"];
  for (const [kind, verdicts] of Object.entries(summary.verdicts)) {
    const n = Object.values(verdicts).reduce((a, b) => a + (b ?? 0), 0);
    lines.push(
      `| ${kind} | ${n} | ${Object.entries(verdicts)
        .map(([v, c]) => `${v} ${c}`)
        .join(", ")} |`,
    );
  }
  lines.push("", `Exact on ready gold: ${(summary.exactShare * 100).toFixed(1)}%. Unsafe: ${summary.unsafe}.`, "");
  const groups = new Map<string, OracleResult[]>();
  for (const r of results.filter((x) => x.cause)) groups.set(missKey(r), [...(groups.get(missKey(r)) ?? []), r]);
  lines.push("## Misses by cause", "");
  for (const [key, misses] of [...groups].sort((a, b) => b[1].length - a[1].length)) {
    const verdicts = new Map<string, number>();
    for (const m of misses) verdicts.set(m.verdict, (verdicts.get(m.verdict) ?? 0) + 1);
    lines.push(`### ${key}: ${misses.length}`, "", `Verdicts: ${[...verdicts].map(([v, n]) => `${v} ${n}`).join(", ")}.`, "");
    for (const m of misses.slice(0, 5)) lines.push("```", describeMiss(m), "```", "");
  }
  return `${lines.join("\n")}\n`;
};

/** A miss as a few lines: its verdict and cause, the Utterance, the starting view, the gold and the plan. */
export const describeMiss = (r: OracleResult): string => {
  const gold =
    r.gold.kind === "operations" || r.gold.kind === "reset"
      ? JSON.stringify(r.gold.operations)
      : JSON.stringify({ kind: r.gold.kind, ...("category" in r.gold ? { category: r.gold.category } : {}) });
  const got = r.plan
    ? r.status === "ready"
      ? JSON.stringify(r.plan.operations)
      : `${r.status}: ${r.plan.clarifications[0]?.prompt ?? r.plan.unsupportedSegments[0]?.category ?? ""}`
    : "no plan";
  const start = r.gold.start;
  return [
    `${r.verdict} ${r.cause ?? ""} (${r.why ?? ""}) ${r.id}`,
    `  utterance: ${r.utterance}`,
    `  start: ${JSON.stringify({ sorts: start.sorts, groupBy: start.groupBy, filters: start.filters?.children.length ?? 0, limit: start.limit })}`,
    `  gold: ${gold}`,
    `  got:  ${got}`,
  ].join("\n");
};
