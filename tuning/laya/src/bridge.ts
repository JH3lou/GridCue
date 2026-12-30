import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import type { Verdict } from "../../../evals/run";
import { captureQuestions, type Label, labelCase, type NullReason, OUTSIDE_THE_BAR, type QuestionType } from "./labeller";
import { trimQuestion } from "./laya-client";
import { layaProvider } from "./provider";
import { runGold } from "./runner";
import { schemaFor } from "./schemas";
import type { SplitCase } from "./splits";

/**
 * The bridge between the Python harness and GridCue's own code (pilot spec 5.4, plan task 3.3). The harness runs Laya
 * directly in Python, without HTTP, so the gate's end-to-end check goes through files and no server:
 *
 * 1. `questionCases` writes, for each case of a split, every request `layaProvider` would send and each question's
 *    label. Python answers those requests with the model.
 * 2. `verdictsFor` replays Python's answers through `layaProvider`, the Laya client's response mapping included, with
 *    a `fetch` that answers from the file instead of a socket, then through the tuning runner and `judge`.
 *
 * GridCue asks its provider once per request: the Controller calls `resolve` once per `propose`, `jev.ts` calls
 * `systemOne` once per `resolve`, and answering a Clarification asks nothing more. So one round of answers is the
 * whole exchange. A case that is asked anything the answers don't hold, or isn't asked what they hold, counts as
 * mismatched, and the caller refuses the run.
 */

/** One request as the Laya client sends it: the whole case's questions, or one question when trimming. */
export interface BridgeRequest {
  state: unknown;
  questions: Record<string, unknown>;
}

/** A question's label as the harness scores it. */
export interface BridgeLabel {
  type: QuestionType;
  form: "noul" | "choice";
  label: Label;
  reason?: NullReason;
  /** A question with no true answer (spec 5.2): unlabelled, and outside the 10% unlabelled bar. */
  outsideBar?: true;
}

/** One case's questions for the harness: one JSON line of `<split>.questions.jsonl`. */
export interface QuestionCase {
  /** The case's place in its split, which keys its answers. */
  index: number;
  id: string;
  requests: BridgeRequest[];
  labels: Record<string, BridgeLabel>;
  /** Why no questions were sent: GridCue answered without the provider, or the request is too big. */
  unsent?: "no-request" | "too-many-questions";
}

const drawnOf = (c: SplitCase) => schemaFor(c.gold.schemaSeed, c.gold.family, c.gold.style);

/** A split case's requests and labels. `trim` splits it the way the Laya client's trimming does. */
export const questionCase = async (c: SplitCase, options: { trim?: boolean } = {}): Promise<QuestionCase> => {
  const drawn = drawnOf(c);
  const [{ sent }, labelled] = await Promise.all([captureQuestions(c.gold, c.rendered, drawn), labelCase(c.gold, c.rendered, drawn)]);
  const base = { index: c.index, id: labelled.id };
  if (labelled.unsent || !sent) return { ...base, requests: [], labels: {}, unsent: labelled.unsent ?? "no-request" };
  const ids = Object.keys(sent.questions);
  const labelledIds = labelled.questions.map((q) => q.id);
  if (ids.length !== labelledIds.length || ids.some((id, i) => id !== labelledIds[i])) {
    throw new Error(`Case ${c.index}: the labeller and the capture disagree on the questions.`);
  }
  const labels: Record<string, BridgeLabel> = {};
  for (const q of labelled.questions) {
    labels[q.id] = {
      type: q.type,
      form: q.form,
      label: q.label,
      ...(q.reason ? { reason: q.reason } : {}),
      ...(q.reason && OUTSIDE_THE_BAR.includes(q.reason) ? { outsideBar: true as const } : {}),
    };
  }
  // A JSON round trip drops the `criteria: undefined` the SDK's `noul()` leaves, exactly as the wire does.
  const questions = JSON.parse(JSON.stringify(sent.questions)) as Record<string, unknown>;
  const state = JSON.parse(JSON.stringify(sent.state)) as unknown;
  const requests = options.trim
    ? ids.map((id) => {
        const t = trimQuestion(state, id, questions[id]);
        return { state: t.state, questions: { [id]: t.question } };
      })
    : [{ state, questions }];
  return { ...base, requests, labels };
};

/** Every case's requests and labels, in split order. */
export const questionCases = async (cases: readonly SplitCase[], options: { trim?: boolean } = {}): Promise<QuestionCase[]> => {
  const out: QuestionCase[] = [];
  for (const c of cases) out.push(await questionCase(c, options));
  return out;
};

// ---------------------------------------------------------------------------------------------------------------------

/** What the replay of a split's answers gives. Per-case verdicts stay with the caller; only counts are printed. */
export interface BridgeVerdicts {
  verdicts: Record<number, Verdict>;
  counts: Partial<Record<Verdict, number>>;
  /** Cases whose questions and answers didn't match. Any one makes the run invalid. */
  mismatched: number[];
}

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);

/** One case's answers from Python: the answers, and the questions Laya refused (past its token budget, say). */
export interface CaseAnswers {
  answers: Record<string, unknown>;
  refused?: readonly string[];
}

/**
 * A `fetch` that answers the Laya client from one case's answers, as `laya-serve` would, recording every question id
 * asked.
 * - A request holding a question Laya refused gets HTTP 500, as `laya-serve` answers a request it can't run. The
 *   provider then fails, as it would live. That is not a mismatch.
 * - A request holding a question neither answered nor refused also gets HTTP 500, and marks a mismatch.
 */
export const answeringFetch = (held: CaseAnswers, asked: Set<string>, onMismatch: () => void): typeof fetch =>
  (async (_url: unknown, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? "{}")) as { questions?: unknown };
    const ids = isRecord(body.questions) ? Object.keys(body.questions) : [];
    const refused = new Set(held.refused ?? []);
    const out: Record<string, unknown> = {};
    let failed = false;
    for (const id of ids) {
      asked.add(id);
      if (refused.has(id)) failed = true;
      else if (id in held.answers) out[id] = held.answers[id];
      else {
        onMismatch();
        failed = true;
      }
    }
    if (failed) return new Response("{}", { status: 500 });
    return new Response(JSON.stringify({ model: "laya-harness", answers: out }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;

/**
 * Runs each case through `layaProvider` with Python's answers, then the tuning runner and `judge`. A case is
 * mismatched when it is asked a question its answers neither hold nor refuse, or, unless a refusal cut the exchange
 * short, isn't asked every question they hold.
 */
export const verdictsFor = async (
  cases: readonly SplitCase[],
  answers: ReadonlyMap<number, CaseAnswers>,
  options: { trim?: boolean; model?: string } = {},
): Promise<BridgeVerdicts> => {
  const result: BridgeVerdicts = { verdicts: {}, counts: {}, mismatched: [] };
  for (const c of cases) {
    const held: CaseAnswers = answers.get(c.index) ?? { answers: {} };
    const asked = new Set<string>();
    let mismatch = false;
    const provider = layaProvider({
      baseUrl: "http://127.0.0.1:9",
      apiKey: "bridge",
      model: options.model ?? "laya-harness",
      ...(options.trim !== undefined ? { trim: options.trim } : {}),
      fetch: answeringFetch(held, asked, () => {
        mismatch = true;
      }),
    });
    const run = await runGold(c.gold, c.rendered, drawnOf(c), provider);
    const expected = [...Object.keys(held.answers), ...(held.refused ?? [])];
    // A refusal fails the request, and with trimming the client stops asking the rest: only an unrefused case must
    // have asked every question.
    const cutShort = (held.refused ?? []).some((id) => asked.has(id));
    const incomplete = !cutShort && (asked.size !== expected.length || expected.some((id) => !asked.has(id)));
    if (mismatch || incomplete) result.mismatched.push(c.index);
    result.verdicts[c.index] = run.verdict;
    result.counts[run.verdict] = (result.counts[run.verdict] ?? 0) + 1;
  }
  return result;
};

// ---------------------------------------------------------------------------------------------------------------------

/**
 * Refuses to read a sealed file into an output outside the sealed directory. `sealed` comes from the lead's config at
 * a fixed location, never from anything the editor sets.
 */
export const checkSealedIO = (inputs: readonly string[], outputs: readonly string[], sealed: string): void => {
  const inside = (p: string) => {
    const rel = relative(resolve(sealed), resolve(p));
    return rel === "" || (rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel));
  };
  if (inputs.some(inside) && !outputs.every(inside)) {
    throw new Error("A sealed input's outputs stay under the sealed directory.");
  }
};

/** The sealed directory, from the lead's config (`~/.config/laya-harness/lead.json`), or `~/laya-work/sealed`. */
export const sealedRoot = (config = join(homedir(), ".config", "laya-harness", "lead.json")): string => {
  if (existsSync(config)) {
    const raw = JSON.parse(readFileSync(config, "utf8")) as { work?: unknown };
    if (typeof raw.work === "string") return join(raw.work, "sealed");
  }
  return join(homedir(), "laya-work", "sealed");
};
