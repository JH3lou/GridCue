import type { JevClient } from "gridcue/server";

/**
 * A `JevClient` for a local `laya-serve` (pilot spec 5.3). It speaks Jev's request shape to `POST {baseUrl}/v1/systemone`
 * and returns answers in the shape `jev.ts` reads, so `createJevProvider({ client })` runs Laya unchanged.
 *
 * It only ever talks to the machine it runs on: `laya-serve` binds `0.0.0.0` by default and has no auth unless
 * `LAYA_API_KEY` is set, so a remote address is refused at creation, and a redirect is never followed. The caller reads
 * the key from the environment and passes it in; this file never reads one from disk and never logs it.
 */

type Request = Parameters<JevClient["systemOne"]>[0];
type Answers = Awaited<ReturnType<JevClient["systemOne"]>>["answers"];

export interface LayaClientOptions {
  /** `http://127.0.0.1:<port>`. Only a loopback host is accepted. */
  baseUrl: string;
  /** The `LAYA_API_KEY` the server was started with, sent as a Bearer token. */
  apiKey: string;
  /** Tests pass a fake. Defaults to the global `fetch`. */
  fetch?: typeof fetch;
  /**
   * Send one request per question, each carrying only its own Clause and the columns it names (spec 5.3). Off by
   * default: the spike turns it on only if questions overflow Laya's context.
   */
  trim?: boolean;
  /** Trimmed requests in flight at once. Default 8. */
  concurrency?: number;
}

// WHATWG `URL.hostname` keeps the brackets on an IPv6 address.
const LOOPBACK = new Set(["127.0.0.1", "localhost", "[::1]"]);

/** The base URL without a trailing slash, or an error when it is not plain http(s) on a loopback host. */
const checkBaseUrl = (baseUrl: string): string => {
  let url: URL;
  try {
    url = new URL(baseUrl);
  } catch {
    throw new Error("The Laya base URL is not a valid URL.");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("The Laya base URL must be http or https.");
  if (!LOOPBACK.has(url.hostname)) throw new Error("The Laya client only talks to 127.0.0.1, localhost or ::1.");
  if (url.username || url.password) throw new Error("The Laya base URL must not carry credentials.");
  return `${url.origin}${url.pathname}`.replace(/\/+$/, "");
};

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const inUnit = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x) && x >= 0 && x <= 1;

/**
 * The one place `laya-serve`'s response is mapped. ASSUMPTION, unverified until Run A confirms it: the body is Jev's
 * own, `{ answers: { [questionId]: { noul: number } | { choice: string, probabilities: { [option]: number } } } }`.
 * Unknown fields are dropped. A missing answer, a field of the wrong type, or a number outside 0 to 1 throws.
 *
 * `questions`, when given, are the questions asked: only their answers are read (an answer to an unasked id is dropped),
 * each must be in the form of its question's `type`, and a choice, with every key of its `probabilities`, must be one of
 * the question's `criteria` options. Messages never carry a server-chosen id or value.
 */
export const toJevAnswers = (raw: unknown, questions?: Record<string, unknown>): { answers: Answers } => {
  if (!isRecord(raw) || !isRecord(raw.answers)) throw new Error("laya-serve returned no `answers` object.");
  const wanted = questions ? Object.keys(questions) : Object.keys(raw.answers);
  const answers: Answers = {};
  for (const id of wanted) {
    const a = raw.answers[id];
    if (a === undefined) throw new Error(`laya-serve omitted the answer to "${questions ? id : "a question"}".`);
    if (!isRecord(a)) throw new Error("laya-serve returned an answer that is not an object.");
    const question = questions?.[id];
    const form = isRecord(question) ? question.type : undefined;
    if (form !== "choice" && inUnit(a.noul)) {
      answers[id] = { noul: a.noul };
    } else if (form !== "noul" && typeof a.choice === "string" && isRecord(a.probabilities)) {
      const options = isRecord(question) && isRecord(question.criteria) ? Object.keys(question.criteria) : undefined;
      if (options && !options.includes(a.choice)) throw new Error("laya-serve chose an option the question did not offer.");
      const probabilities: Record<string, number> = {};
      for (const [option, p] of Object.entries(a.probabilities)) {
        if (options && !options.includes(option))
          throw new Error("laya-serve gave a probability for an option the question did not offer.");
        if (!inUnit(p)) throw new Error("laya-serve returned a probability that is not a number from 0 to 1.");
        probabilities[option] = p;
      }
      answers[id] = { choice: a.choice, probabilities };
    } else {
      throw new Error("laya-serve returned an answer that is not a valid noul or choice for its question.");
    }
  }
  return { answers };
};

// ---------------------------------------------------------------------------------------------------------------------
// Trimming

interface TrimState {
  request: unknown;
  clauses: unknown[];
  columns: Array<{ id?: unknown }>;
  view?: unknown;
}

const COLUMN_PATH = /columns\[(\d+)\]/g;
const CLAUSE_PATH = /clauses\[(\d+)\]/g;

/**
 * One question with its own slice of the state: the Utterance, its Clause, and the columns it names, either by a
 * `columns[i]` path or, for a Clause's literal, as an option. Paths are rewritten to the trimmed positions. The view
 * rides along only for a question that mentions it.
 */
export const trimQuestion = (state: unknown, id: string, question: unknown): { state: unknown; question: unknown } => {
  const s = state as Partial<TrimState> | null;
  if (!s || !Array.isArray(s.clauses) || !Array.isArray(s.columns)) throw new Error("Cannot trim a state without clauses and columns.");
  const text = JSON.stringify(question);
  const clauseAt = [...text.matchAll(CLAUSE_PATH)].map((m) => Number(m[1]));
  const clauseIndex = clauseAt[0];
  if (clauseIndex === undefined || clauseAt.some((p) => p !== clauseIndex) || !(clauseIndex in s.clauses)) {
    throw new Error(`Question "${id}" does not name exactly one Clause.`);
  }
  const named = new Set([...text.matchAll(COLUMN_PATH)].map((m) => Number(m[1])));
  const criteria = isRecord(question) && isRecord(question.criteria) ? Object.keys(question.criteria) : [];
  s.columns.forEach((c, i) => {
    if (typeof c.id === "string" && criteria.includes(c.id)) named.add(i);
  });
  const kept = [...named].sort((a, b) => a - b);
  if (kept.some((i) => !(i in (s.columns as unknown[])))) throw new Error(`Question "${id}" names a column the state does not hold.`);
  const to = new Map(kept.map((from, k) => [from, k]));
  const rewritten = text.replace(COLUMN_PATH, (_, i: string) => `columns[${to.get(Number(i))}]`).replace(CLAUSE_PATH, () => "clauses[0]");
  return {
    question: JSON.parse(rewritten) as unknown,
    state: {
      request: s.request,
      clauses: [s.clauses[clauseIndex]],
      columns: kept.map((i) => (s.columns as unknown[])[i]),
      ...(text.includes("`view`") ? { view: s.view } : {}),
    },
  };
};

// ---------------------------------------------------------------------------------------------------------------------

export const createLayaClient = (options: LayaClientOptions): JevClient => {
  const base = checkBaseUrl(options.baseUrl);
  if (!options.apiKey) throw new Error("The Laya client needs an API key.");
  const send = options.fetch ?? fetch;
  const url = `${base}/v1/systemone`;
  const width = Math.max(1, Math.floor(options.concurrency ?? 8));

  const post = async (body: Request, signal?: AbortSignal): Promise<{ answers: Answers }> => {
    signal?.throwIfAborted();
    let response: Response;
    try {
      response = await send(url, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${options.apiKey}` },
        body: JSON.stringify(body),
        // A redirect would resend the Utterance and labels to wherever it points.
        redirect: "error",
        ...(signal ? { signal } : {}),
      });
    } catch (error) {
      if (signal?.aborted) throw error;
      throw new Error("laya-serve could not be reached.");
    }
    // The body can echo the Utterance, so an error carries the status only.
    if (!response.ok) throw new Error(`laya-serve answered HTTP ${response.status}.`);
    let raw: unknown;
    try {
      raw = await response.json();
    } catch {
      throw new Error("laya-serve returned a body that is not JSON.");
    }
    return toJevAnswers(raw, body.questions);
  };

  return {
    async systemOne(request, { signal } = {}) {
      if (!options.trim) return post(request, signal);
      // The first failure aborts the requests still in flight and stops new ones.
      const stop = new AbortController();
      const chain = () => stop.abort(signal?.reason);
      signal?.addEventListener("abort", chain, { once: true });
      if (signal?.aborted) chain();
      const entries = Object.entries(request.questions);
      const answers: Answers = {};
      let next = 0;
      let failure: { error: unknown } | undefined;
      const worker = async () => {
        while (!failure && next < entries.length) {
          const [id, question] = entries[next++] as [string, unknown];
          try {
            const t = trimQuestion(request.state, id, question);
            const part = await post({ ...request, state: t.state, questions: { [id]: t.question } }, stop.signal);
            Object.assign(answers, part.answers);
          } catch (error) {
            failure ??= { error };
            stop.abort();
          }
        }
      };
      try {
        await Promise.all(Array.from({ length: Math.min(width, entries.length) }, worker));
      } finally {
        signal?.removeEventListener("abort", chain);
      }
      if (failure) throw failure.error;
      return { answers };
    },
  };
};
