// Run B: spec 9's Laya client bar. 200 seeded dev questions go untrimmed through the real client (trim on) to a local
// laya-serve, one question per request, and their argmax is compared with the harness's fp32 answer. Also checks that
// the client's trimmed body equals the harness's and names the same columns as the untrimmed question.
// Usage: tsx tuning/laya/benchmarks/2026-12-30-run-b-baseline/agree.ts <untrimmed questions> <trimmed questions> <harness answers> <out.json>
import { readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { createLayaClient, trimQuestion } from "../../src/laya-client";

type Req = { state: { columns: Array<{ id: string }> } & Record<string, unknown>; questions: Record<string, unknown> };
type Case = { index: number; requests: Req[] };
type Answer = { noul?: number; choice?: string };
const [untrimmedPath, trimmedPath, answersPath, outPath] = process.argv.slice(2);
if (!untrimmedPath || !trimmedPath || !answersPath || !outPath) throw new Error("usage: agree.ts <untrimmed> <trimmed> <answers> <out>");
const lines = <T>(p: string): T[] =>
  readFileSync(p, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l) as T);
const untrimmed = lines<Case>(untrimmedPath);
const trimmed = new Map(lines<Case>(trimmedPath).map((c) => [c.index, c]));
const harness = new Map(lines<{ index: number; answers: Record<string, Answer> }>(answersPath).map((a) => [a.index, a.answers]));

const pool: Array<{ index: number; id: string; req: Req }> = [];
for (const c of untrimmed)
  for (const req of c.requests) for (const id of Object.keys(req.questions)) pool.push({ index: c.index, id, req });
let seed = 20261230;
const next = () => {
  seed = (seed * 1103515245 + 12345) % 2147483648;
  return seed / 2147483648;
};
const picked = new Set<number>();
while (picked.size < 200) picked.add(Math.floor(next() * pool.length));

const client = createLayaClient({
  baseUrl: "http://127.0.0.1:8765",
  apiKey: readFileSync(`${homedir()}/laya-work/.serve-key`, "utf8").trim(),
  trim: true,
  concurrency: 1,
});
const argmax = (a: Answer | undefined) => (a === undefined ? undefined : typeof a.noul === "number" ? a.noul > 0.5 : a.choice);
const paths = (q: unknown, re: RegExp) => [...JSON.stringify(q).matchAll(re)].map((m) => Number(m[1]));
let agree = 0;
let sameBody = 0;
let sameColumns = 0;
const misses: unknown[] = [];
for (const k of picked) {
  const { index, id, req } = pool[k] as (typeof pool)[number];
  const question = req.questions[id];
  const t = trimQuestion(structuredClone(req.state), id, question) as { state: Req["state"]; question: unknown };
  const harnessReq = trimmed.get(index)?.requests.find((r) => id in r.questions);
  if (
    harnessReq &&
    JSON.stringify(harnessReq.state) === JSON.stringify(t.state) &&
    JSON.stringify(harnessReq.questions[id]) === JSON.stringify(t.question)
  )
    sameBody++;
  const criteria = (question as { criteria?: Record<string, unknown> }).criteria ?? {};
  const named = new Set([
    ...paths(question, /columns\[(\d+)\]/g).map((i) => req.state.columns[i]?.id),
    ...req.state.columns.map((c) => c.id).filter((cid) => cid in criteria),
  ]);
  const kept = new Set(t.state.columns.map((c) => c.id));
  if (named.size === kept.size && [...named].every((n) => n !== undefined && kept.has(n))) sameColumns++;
  const res = await client.systemOne({ model: "gridcue-english", state: req.state, questions: { [id]: question } } as never);
  const viaClient = res.answers[id] as Answer | undefined;
  const viaHarness = harness.get(index)?.[id];
  if (argmax(viaClient) === argmax(viaHarness) && argmax(viaClient) !== undefined) agree++;
  else misses.push({ index, id, client: viaClient, harness: viaHarness });
}
const summary = {
  sampled: picked.size,
  argmaxAgree: agree,
  trimmedBodyEqualsHarness: sameBody,
  trimmedKeepsNamedColumns: sameColumns,
  misses,
};
writeFileSync(outPath, JSON.stringify(summary, null, 1));
console.log(JSON.stringify(summary));
