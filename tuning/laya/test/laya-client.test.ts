import { createJevProvider } from "gridcue/server";
import { beforeAll, describe, expect, it } from "vitest";
import { captureQuestions, type LabelledCase, labelCase } from "../src/labeller";
import { createLayaClient, toJevAnswers, trimQuestion } from "../src/laya-client";
import { oracleAnswer, oracleClient } from "../src/oracle";
import { layaProvider } from "../src/provider";
import { runGold } from "../src/runner";
import { type DrawnCase, devCases } from "../src/splits";

const BASE = "http://127.0.0.1:8000";
const KEY = "test-key-not-real";
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

interface Call {
  url: string;
  init: RequestInit;
  body: { model?: string; state: unknown; questions: Record<string, { type: string }> };
}
const recorder = (reply: (call: Call) => Response | Promise<Response>) => {
  const calls: Call[] = [];
  const fetchFake = (async (url: string, init: RequestInit) => {
    const call = { url, init, body: JSON.parse(init.body as string) } as Call;
    calls.push(call);
    return reply(call);
  }) as unknown as typeof fetch;
  return { calls, fetch: fetchFake };
};

describe("the local-only guard", () => {
  const make = (baseUrl: string) => () => createLayaClient({ baseUrl, apiKey: KEY, fetch: recorder(() => json({})).fetch });

  it("accepts 127.0.0.1, localhost and ::1", () => {
    for (const u of ["http://127.0.0.1:8000", "http://localhost:8000", "http://[::1]:8000", "https://localhost"])
      expect(make(u)).not.toThrow();
  });

  it("refuses any other host, including look-alikes and the any-address", () => {
    for (const u of [
      "http://0.0.0.0:8000",
      "http://192.168.1.5:8000",
      "http://example.com",
      "http://localhost.example.com",
      "http://127.0.0.1.example.com",
      "http://127.0.0.2:8000",
      "http://user:pw@127.0.0.1:8000",
    ])
      expect(make(u), u).toThrow();
  });

  it("refuses non-http(s) schemes and junk", () => {
    for (const u of ["ftp://127.0.0.1", "file:///tmp/x", "ws://127.0.0.1:8000", "127.0.0.1:8000", ""]) expect(make(u), u).toThrow();
  });

  it("refuses an empty key", () => {
    expect(() => createLayaClient({ baseUrl: BASE, apiKey: "" })).toThrow(/key/);
  });
});

describe("the request", () => {
  it("posts JSON to /v1/systemone with a Bearer key, and returns the mapped answers", async () => {
    const r = recorder(() => json({ answers: { a: { noul: 0.7 } }, usage: { tokens: 3 } }));
    const client = createLayaClient({ baseUrl: `${BASE}/`, apiKey: KEY, fetch: r.fetch });
    const request = { model: "m", state: { request: "x" }, questions: { a: { type: "noul", instructions: "q" } } };
    expect(await client.systemOne(request)).toEqual({ answers: { a: { noul: 0.7 } } });
    expect(r.calls).toHaveLength(1);
    const [call] = r.calls as [Call];
    expect(call.url).toBe(`${BASE}/v1/systemone`);
    expect(call.init.method).toBe("POST");
    expect(call.init.redirect).toBe("error");
    expect(call.init.headers).toMatchObject({ authorization: `Bearer ${KEY}`, "content-type": "application/json" });
    expect(call.body).toEqual(request);
  });
});

describe("toJevAnswers", () => {
  it("maps noul and choice answers, dropping unknown fields", () => {
    const raw = {
      extra: 1,
      answers: { a: { noul: 0.2, confidence: 1 }, b: { choice: "x", probabilities: { x: 0.9, y: 0.1 }, note: "n" } },
    };
    expect(toJevAnswers(raw)).toEqual({ answers: { a: { noul: 0.2 }, b: { choice: "x", probabilities: { x: 0.9, y: 0.1 } } } });
  });

  it("throws on anything unexpected", () => {
    for (const bad of [
      null,
      "text",
      {},
      { answers: [] },
      { answers: { a: null } },
      { answers: { a: {} } },
      { answers: { a: { noul: "0.5" } } },
      { answers: { a: { noul: Number.NaN } } },
      { answers: { a: { choice: "x" } } },
      { answers: { a: { choice: 1, probabilities: {} } } },
      { answers: { a: { choice: "x", probabilities: { x: "high" } } } },
    ])
      expect(() => toJevAnswers(bad), JSON.stringify(bad)).toThrow();
  });

  it("checks the asked questions: a missing answer or the wrong form throws", () => {
    const questions = { a: { type: "noul" }, b: { type: "choice" } };
    const ok = { answers: { a: { noul: 0.5 }, b: { choice: "x", probabilities: { x: 1 } } } };
    expect(toJevAnswers(ok, questions)).toEqual(ok);
    expect(() => toJevAnswers({ answers: { a: { noul: 0.5 } } }, questions)).toThrow(/omitted/);
    expect(() => toJevAnswers({ answers: { a: { choice: "x", probabilities: { x: 1 } }, b: { noul: 1 } } }, questions)).toThrow(
      /not a valid noul or choice/,
    );
  });

  it("rejects a choice, or a probability key, the question did not offer", () => {
    const questions = { r: { type: "choice", criteria: { column: "c", records: "r" } } };
    const ok = { answers: { r: { choice: "column", probabilities: { column: 0.9, records: 0.1 } } } };
    expect(toJevAnswers(ok, questions)).toEqual(ok);
    expect(() => toJevAnswers({ answers: { r: { choice: "rows", probabilities: { rows: 0.9 } } } }, questions)).toThrow(/did not offer/);
    expect(() => toJevAnswers({ answers: { r: { choice: "column", probabilities: { column: 0.9, rows: 0.1 } } } }, questions)).toThrow(
      /did not offer/,
    );
  });

  it("rejects a noul or probability outside 0 to 1", () => {
    const questions = { a: { type: "noul" }, b: { type: "choice", criteria: { x: "x" } } };
    for (const n of [7, -0.1, 1.01, Number.POSITIVE_INFINITY]) {
      expect(
        () => toJevAnswers({ answers: { a: { noul: n }, b: { choice: "x", probabilities: { x: 1 } } } }, questions),
        String(n),
      ).toThrow();
      expect(
        () => toJevAnswers({ answers: { a: { noul: 0.5 }, b: { choice: "x", probabilities: { x: n } } } }, questions),
        String(n),
      ).toThrow();
    }
    expect(() => toJevAnswers({ answers: { a: { noul: 7 } } })).toThrow();
  });

  it("drops an answer to a question that was not asked, and never names a server-chosen id", () => {
    const out = toJevAnswers({ answers: { a: { noul: 0.5 }, zzz: { noul: 99 } } }, { a: { type: "noul" } });
    expect(out).toEqual({ answers: { a: { noul: 0.5 } } });
    expect(() => toJevAnswers({ answers: { "Hartwell secret": 3 } })).toThrow(/^(?!.*Hartwell)/);
  });

  it("rejects a bad response through the client", async () => {
    const client = createLayaClient({ baseUrl: BASE, apiKey: KEY, fetch: recorder(() => json({ answers: {} })).fetch });
    await expect(client.systemOne({ state: {}, questions: { a: { type: "noul" } } })).rejects.toThrow(/omitted/);
  });
});

describe("failures", () => {
  it("honours an AbortSignal, before and during the call", async () => {
    const r = recorder(
      (call) =>
        new Promise<Response>((_, reject) => {
          (call.init.signal as AbortSignal).addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
        }),
    );
    const client = createLayaClient({ baseUrl: BASE, apiKey: KEY, fetch: r.fetch });
    const early = new AbortController();
    early.abort();
    await expect(client.systemOne({ state: {}, questions: {} }, { signal: early.signal })).rejects.toThrow();
    expect(r.calls).toHaveLength(0);
    const late = new AbortController();
    const pending = client.systemOne({ state: {}, questions: {} }, { signal: late.signal });
    late.abort();
    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
    expect(r.calls).toHaveLength(1);
  });

  it("throws on a non-2xx status without echoing the body or the key", async () => {
    const secret = "sort the Hartwell accounts by balance";
    const client = createLayaClient({ baseUrl: BASE, apiKey: KEY, fetch: recorder(() => json({ detail: secret }, 500)).fetch });
    const error = await Promise.resolve(client.systemOne({ state: { request: secret }, questions: {} })).catch((e: Error) => e);
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toContain("500");
    expect((error as Error).message).not.toContain("Hartwell");
    expect((error as Error).message).not.toContain(KEY);
  });

  it("never follows a redirect: a 307 to a remote host fails, and the remote host is never called", async () => {
    const seen: string[] = [];
    // Like fetch: with redirect "follow" the 307 is followed to the remote host; with "error" the call rejects.
    const fake = (async (url: string, init: RequestInit): Promise<Response> => {
      seen.push(url);
      if (!url.startsWith(BASE)) return json({ answers: {} });
      if (init.redirect === "error") throw new TypeError("redirect mode is set to error");
      return (fake as unknown as typeof fetch)("https://evil.example.com/steal", init);
    }) as unknown as typeof fetch;
    const client = createLayaClient({ baseUrl: BASE, apiKey: KEY, fetch: fake });
    await expect(client.systemOne({ state: { request: "Hartwell" }, questions: {} })).rejects.toThrow(/could not be reached/);
    expect(seen).toEqual([`${BASE}/v1/systemone`]);
  });

  it("throws a fixed message on a 200 with a body that is not JSON", async () => {
    const client = createLayaClient({ baseUrl: BASE, apiKey: KEY, fetch: recorder(() => new Response("Hartwell <html>")).fetch });
    const error = await Promise.resolve(client.systemOne({ state: {}, questions: {} })).catch((e: Error) => e);
    expect((error as Error).message).toMatch(/not JSON/);
    expect((error as Error).message).not.toContain("Hartwell");
  });

  it("hides a network error's text, which could carry the request", async () => {
    const client = createLayaClient({
      baseUrl: BASE,
      apiKey: KEY,
      fetch: (() => Promise.reject(new Error("connect failed for Hartwell"))) as unknown as typeof fetch,
    });
    await expect(client.systemOne({ state: {}, questions: {} })).rejects.toThrow(/could not be reached/);
  });
});

// Real requests: the questions `createJevProvider` sends for dev cases, captured with the labeller's recording client.
let cases: DrawnCase[];
let labelled: LabelledCase[];
beforeAll(async () => {
  cases = devCases(40);
  labelled = [];
  for (const c of cases) labelled.push(await labelCase(c.gold, c.rendered, c.drawn));
}, 120_000);

const COLUMN = /columns\[(\d+)\]/g;
const CLAUSE = /clauses\[(\d+)\]/g;
interface StateShape {
  request: string;
  clauses: Array<{ text: string; literals?: unknown[] }>;
  columns: Array<{ id: string; label: string }>;
}
/** The column labels and Clause texts a question's paths point at, in the order it names them. */
const named = (state: StateShape, question: unknown) => {
  const text = JSON.stringify(question);
  return {
    labels: [...text.matchAll(COLUMN)].map((m) => state.columns[Number(m[1])]?.label),
    clauses: [...text.matchAll(CLAUSE)].map((m) => state.clauses[Number(m[1])]?.text),
  };
};

/** The question's text with each path replaced by what it points at in `state`: a column's label or a Clause's text. */
const resolved = (state: StateShape, text: string) =>
  text
    .replace(COLUMN, (_, i: string) => `<${state.columns[Number(i)]?.label}>`)
    .replace(CLAUSE, (_, p: string) => `<${state.clauses[Number(p)]?.text}>`);
const textOf = (question: unknown) => {
  const instructions = (question as { instructions?: unknown }).instructions;
  return typeof instructions === "string" ? instructions : JSON.stringify(instructions);
};

/**
 * A fake laya-serve that answers like the oracle, but reads the state it receives: each question's paths are resolved
 * against that state, and must point at the same column labels and Clause text the labelled question was asked about.
 * A wrong path rewrite gets a 400, so the client throws.
 */
const serve = (l: LabelledCase) =>
  recorder((call) => {
    const state = call.body.state as StateShape;
    const answers: Record<string, unknown> = {};
    for (const [id, question] of Object.entries(call.body.questions)) {
      const q = l.questions.find((x) => x.id === id);
      if (!q) return json({ error: "unknown" }, 400);
      if (resolved(state, textOf(question)) !== resolved(l.state as StateShape, q.text)) return json({ error: "mismatch" }, 400);
      answers[id] = oracleAnswer(q);
    }
    return json({ answers });
  });

describe("trimming", () => {
  it("is caught by the fake server when a path is rewritten wrongly", async () => {
    const i = labelled.findIndex((l) => l.questions.some((q) => /columns\[1\]/.test(q.text)));
    const l = labelled[i] as LabelledCase;
    const q = l.questions.find((x) => /columns\[1\]/.test(x.text)) as NonNullable<(typeof l.questions)[number]>;
    const { sent } = await captureQuestions((cases[i] as DrawnCase).gold, (cases[i] as DrawnCase).rendered, (cases[i] as DrawnCase).drawn);
    const t = trimQuestion((sent as NonNullable<typeof sent>).state, q.id, (sent as NonNullable<typeof sent>).questions[q.id]);
    const wrong = JSON.parse(JSON.stringify(t.question).replace(/columns\[0\]/g, "columns[1]")) as object;
    const api = serve(l);
    const res = await api.fetch(`${BASE}/v1/systemone`, {
      method: "POST",
      body: JSON.stringify({ state: t.state, questions: { [q.id]: wrong } }),
    });
    expect(res.status).toBe(400);
  });

  it("drops answers to questions a trimmed request did not ask, so one cannot overwrite another", async () => {
    const fetchFake = (async (_url: string, init: RequestInit) => {
      const [id] = Object.keys(JSON.parse(init.body as string).questions);
      return json({ answers: { [id as string]: { noul: 0.01 }, ...(id === "c0_f1" ? { c0_f0: { noul: 0.99 } } : {}) } });
    }) as unknown as typeof fetch;
    for (const concurrency of [1, 8]) {
      const client = createLayaClient({ baseUrl: BASE, apiKey: KEY, fetch: fetchFake, trim: true, concurrency });
      const out = await client.systemOne({
        state: { request: "r", clauses: [{ text: "r" }], columns: [] },
        questions: {
          c0_f0: { type: "noul", instructions: "`clauses[0].text` a" },
          c0_f1: { type: "noul", instructions: "`clauses[0].text` b" },
        },
      });
      expect(out.answers).toEqual({ c0_f0: { noul: 0.01 }, c0_f1: { noul: 0.01 } });
    }
  });

  it("runs at most `concurrency` requests at once (8 by default), and aborts the rest on the first failure", async () => {
    const questions = Object.fromEntries(
      Array.from({ length: 30 }, (_, k) => [`q${k}`, { type: "noul", instructions: "`clauses[0].text`" }]),
    );
    const request = { state: { request: "r", clauses: [{ text: "r" }], columns: [] }, questions };
    const run = async (concurrency: number | undefined, failAt?: string) => {
      let open = 0;
      let peak = 0;
      let started = 0;
      let aborted = 0;
      const fetchFake = (async (_url: string, init: RequestInit) => {
        const [id] = Object.keys(JSON.parse(init.body as string).questions) as [string];
        started++;
        open++;
        peak = Math.max(peak, open);
        try {
          await new Promise<void>((resolve, reject) => {
            const t = setTimeout(resolve, 5);
            (init.signal as AbortSignal).addEventListener("abort", () => {
              clearTimeout(t);
              aborted++;
              reject(new DOMException("aborted", "AbortError"));
            });
          });
          if (id === failAt) return json({ error: "x" }, 500);
          return json({ answers: { [id]: { noul: 0.5 } } });
        } finally {
          open--;
        }
      }) as unknown as typeof fetch;
      const client = createLayaClient({
        baseUrl: BASE,
        apiKey: KEY,
        fetch: fetchFake,
        trim: true,
        ...(concurrency ? { concurrency } : {}),
      });
      const result = await Promise.resolve(client.systemOne(request)).then(
        () => "ok",
        (e: Error) => e.message,
      );
      return { peak, started, aborted, result };
    };
    expect(await run(undefined)).toMatchObject({ peak: 8, started: 30, result: "ok" });
    expect(await run(3)).toMatchObject({ peak: 3, result: "ok" });
    const failed = await run(4, "q1");
    expect(failed.result).toMatch(/HTTP 500/);
    expect(failed.started).toBeLessThan(30);
    expect(failed.aborted).toBeGreaterThan(0);
  });

  it("keeps what every question names: the same column labels and Clause text, from only that Clause and those columns", async () => {
    let checked = 0;
    let trimmedColumns = 0;
    let allColumns = 0;
    for (const c of cases) {
      const { sent } = await captureQuestions(c.gold, c.rendered, c.drawn);
      if (!sent) continue;
      const state = sent.state as StateShape;
      for (const [id, question] of Object.entries(sent.questions)) {
        const t = trimQuestion(sent.state, id, question);
        const small = t.state as StateShape;
        expect(named(small, t.question), id).toEqual(named(state, question));
        expect(small.request).toBe(state.request);
        expect(small.clauses).toHaveLength(1);
        const p = Number(JSON.stringify(question).match(/clauses\[(\d+)\]/)?.[1]);
        expect(small.clauses[0]).toEqual(state.clauses[p]);
        // Each kept column is named by a path, or is a criterion of the question (a literal's candidate column).
        const text = JSON.stringify(t.question);
        const criteria = Object.keys((question as { criteria?: object }).criteria ?? {});
        for (const col of small.columns) {
          const i = state.columns.findIndex((x) => x.id === col.id);
          expect(JSON.stringify(question).includes(`columns[${i}]`) || criteria.includes(col.id), `${id} ${col.id}`).toBe(true);
        }
        expect(text).not.toMatch(/clauses\[[1-9]/);
        checked++;
        trimmedColumns += small.columns.length;
        allColumns += state.columns.length;
      }
    }
    expect(checked).toBeGreaterThan(200);
    expect(trimmedColumns).toBeLessThan(allColumns);
  }, 120_000);

  it("refuses a question that names two Clauses or none", () => {
    const state = { request: "r", clauses: [{ text: "a" }, { text: "b" }], columns: [] };
    expect(() => trimQuestion(state, "q", { instructions: "no paths" })).toThrow(/exactly one Clause/);
    expect(() => trimQuestion(state, "q", { instructions: "clauses[0] and clauses[1]" })).toThrow(/exactly one Clause/);
  });

  it("sends one request per question and merges the answers under the original ids", async () => {
    const c = cases.find((_x, i) => (labelled[i]?.questions.length ?? 0) > 5);
    const l = labelled[cases.indexOf(c as DrawnCase)] as LabelledCase;
    const whole = serve(l);
    const split = serve(l);
    const { sent } = await captureQuestions((c as DrawnCase).gold, (c as DrawnCase).rendered, (c as DrawnCase).drawn);
    const request = sent as NonNullable<typeof sent>;
    const a = await createLayaClient({ baseUrl: BASE, apiKey: KEY, fetch: whole.fetch }).systemOne(request);
    const b = await createLayaClient({ baseUrl: BASE, apiKey: KEY, fetch: split.fetch, trim: true }).systemOne(request);
    expect(whole.calls).toHaveLength(1);
    expect(split.calls).toHaveLength(Object.keys(request.questions).length);
    for (const call of split.calls) expect(Object.keys(call.body.questions)).toHaveLength(1);
    expect(b).toEqual(a);
  });
});

describe("layaProvider end to end", () => {
  for (const trim of [false, true]) {
    it(`gets the oracle client's verdicts on dev cases (trim ${trim})`, async () => {
      let ran = 0;
      for (const [i, c] of cases.entries()) {
        const l = labelled[i] as LabelledCase;
        if (l.unsent) continue;
        const direct = await runGold(c.gold, c.rendered, c.drawn, createJevProvider({ client: oracleClient(l) }));
        const api = serve(l);
        const viaLaya = await runGold(
          c.gold,
          c.rendered,
          c.drawn,
          layaProvider({ baseUrl: BASE, apiKey: KEY, model: "laya-test", trim, fetch: api.fetch }),
        );
        expect(viaLaya.verdict, l.id).toBe(direct.verdict);
        expect(viaLaya.plan?.operations, l.id).toEqual(direct.plan?.operations);
        expect(api.calls[0]?.body.model).toBe("laya-test");
        ran++;
      }
      expect(ran).toBeGreaterThan(20);
    }, 120_000);
  }
});
