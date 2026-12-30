// Run A, step 6: end-to-end verdicts on the dev split through the Controller and `judge`.
// Usage: tsx tuning/laya/benchmarks/2026-12-10-run-a-untuned/e2e.ts mock|laya <out.json> [count]
// `laya` sends trimmed questions to a local laya-serve, with the Controller's provider time limit raised so speed
// doesn't decide the verdict. Prints only aggregate verdicts.
import { readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { createGridCue, type IntentProvider } from "gridcue";
import { createMockProvider } from "gridcue/mock";
import { judge } from "../../../../evals/run";
import { adapterAt } from "../../src/gold";
import { layaProvider } from "../../src/provider";
import { caseFor } from "../../src/runner";
import { CAPABILITY_SETS } from "../../src/schemas";
import { devCases } from "../../src/splits";

const [which, outPath, countArg] = process.argv.slice(2);
if (!outPath || (which !== "mock" && which !== "laya")) throw new Error("usage: e2e.ts mock|laya <out> [count]");
const count = Number(countArg ?? 400);
const provider: IntentProvider =
  which === "mock"
    ? createMockProvider()
    : layaProvider({
        baseUrl: "http://127.0.0.1:8765",
        apiKey: readFileSync(`${homedir()}/laya-work/.serve-key`, "utf8").trim(),
        model: "gridcue-english",
        trim: true,
      });

const verdicts: Record<string, number> = {};
const byKind: Record<string, Record<string, number>> = {};
const rows: Array<{ id: string; kind: string; verdict: string; status: string; ms: number }> = [];
const t0 = performance.now();
for (const c of devCases(count)) {
  const set = CAPABILITY_SETS.find((s) => s.id === c.gold.capabilitySet);
  if (!set) throw new Error(`no set ${c.gold.capabilitySet}`);
  const cue = createGridCue({ adapter: adapterAt(set, c.drawn.schema, c.gold.start), provider, providerTimeoutMs: 600_000 });
  const t = performance.now();
  const plan = await cue.propose(c.rendered.utterance);
  const { status } = cue.getState();
  const k = caseFor(c.gold, c.rendered);
  const verdict = judge(k, plan, status);
  verdicts[verdict] = (verdicts[verdict] ?? 0) + 1;
  const kind = c.gold.kind;
  byKind[kind] ??= {};
  (byKind[kind] as Record<string, number>)[verdict] = ((byKind[kind] as Record<string, number>)[verdict] ?? 0) + 1;
  rows.push({ id: k.id, kind, verdict, status, ms: Math.round(performance.now() - t) });
}
const summary = { provider: which, cases: rows.length, seconds: Math.round((performance.now() - t0) / 1000), verdicts, byKind };
writeFileSync(outPath, JSON.stringify({ summary, rows }));
console.log(JSON.stringify(summary));
