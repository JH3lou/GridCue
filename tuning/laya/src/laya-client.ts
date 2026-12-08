import type { JevClient } from "gridcue/server";

/**
 * A `JevClient` for a local `laya-serve` (pilot spec 5.3). It speaks Jev's request shape to `POST {baseUrl}/v1/systemone`
 * and returns answers in the shape `jev.ts` reads, so `createJevProvider({ client })` runs Laya unchanged.
 *
 * It only ever talks to the machine it runs on: `laya-serve` binds `0.0.0.0` by default and has no auth unless
 * `LAYA_API_KEY` is set, so a remote address is refused at creation. The caller reads the key from the environment and
 * passes it in; this file never reads one from disk and never logs it.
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
}

const LOOPBACK = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);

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

/**
 * The one place `laya-serve`'s response is mapped. ASSUMPTION, unverified until Run A confirms it: the body is Jev's
 * own, `{ answers: { [questionId]: { noul: number } | { choice: string, probabilities: { [option]: number } } } }`.
 * Unknown fields are dropped; a missing answer, or a field of the wrong type, throws. `questions`, when given, also
 * checks that each asked id is answered and that the answer's form matches the question's `type`.
 */
export const toJevAnswers = (raw: unknown, questions?: Record<string, unknown>): { answers: Answers } => {
  if (!isRecord(raw) || !isRecord(raw.answers)) throw new Error("laya-serve returned no `answers` object.");
  const answers: Answers = {};
  for (const [id, a] of Object.entries(raw.answers)) {
    if (!isRecord(a)) throw new Error(`laya-serve answer "${id}" is not an object.`);
    if (typeof a.noul === "number" && Number.isFinite(a.noul)) {
      answers[id] = { noul: a.noul };
    } else if (typeof a.choice === "string" && isRecord(a.probabilities)) {
      const probabilities: Record<string, number> = {};
      for (const [option, p] of Object.entries(a.probabilities)) {
        if (typeof p !== "number" || !Number.isFinite(p)) throw new Error(`laya-serve answer "${id}" has a non-numeric probability.`);
        probabilities[option] = p;
      }
      answers[id] = { choice: a.choice, probabilities };
    } else {
      throw new Error(`laya-serve answer "${id}" is neither a noul number nor a choice with probabilities.`);
    }
  }
  for (const [id, question] of Object.entries(questions ?? {})) {
    const answer = answers[id] as { noul?: number; choice?: string } | undefined;
    if (!answer) throw new Error(`laya-serve omitted the answer to "${id}".`);
    const form = isRecord(question) ? question.type : undefined;
    if ((form === "noul" && typeof answer.noul !== "number") || (form === "choice" && typeof answer.choice !== "string")) {
      throw new Error(`laya-serve answered "${id}" in the wrong form.`);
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

  const post = async (body: Request, signal?: AbortSignal): Promise<{ answers: Answers }> => {
    signal?.throwIfAborted();
    let response: Response;
    try {
      response = await send(url, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${options.apiKey}` },
        body: JSON.stringify(body),
        ...(signal ? { signal } : {}),
      });
    } catch (error) {
      if (signal?.aborted) throw error;
      throw new Error("laya-serve could not be reached.");
    }
    // The body can echo the Utterance, so an error carries the status only.
    if (!response.ok) throw new Error(`laya-serve answered HTTP ${response.status}.`);
    return toJevAnswers(await response.json(), body.questions);
  };

  return {
    async systemOne(request, { signal } = {}) {
      if (!options.trim) return post(request, signal);
      const parts = await Promise.all(
        Object.entries(request.questions).map(async ([id, question]) => {
          const t = trimQuestion(request.state, id, question);
          return post({ ...request, state: t.state, questions: { [id]: t.question } }, signal);
        }),
      );
      return { answers: Object.assign({}, ...parts.map((p) => p.answers)) as Answers };
    },
  };
};
