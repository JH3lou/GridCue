// Run A (spike, spec 5.1): records the exact `systemOne` bodies GridCue's Jev provider sends, with no model called.
// Usage: tsx tuning/laya/benchmarks/2026-12-10-run-a-untuned/bodies.ts <out dir> <dev count>
// Writes <out>/evals-bodies.jsonl (every labelled request in evals/) and <out>/dev-cases.jsonl (dev split: body plus
// each question's label).
import { createWriteStream } from "node:fs";
import type { JevClient } from "gridcue/server";
import { createJevProvider } from "gridcue/server";
import { loadPayloads } from "../../../../evals/payloads";
import { captureQuestions, labelCase } from "../../src/labeller";
import { devCases } from "../../src/splits";

const [outDir, devCount] = [process.argv[2], Number(process.argv[3] ?? 400)];
if (!outDir) throw new Error("usage: bodies.ts <out dir> [dev count]");

const recorder = (into: unknown[]): JevClient => ({
  systemOne(request) {
    into.push(structuredClone(request));
    throw new Error("recorded");
  },
});

const evalsOut = createWriteStream(`${outDir}/evals-bodies.jsonl`);
let evals = 0;
let evalsNone = 0;
for (const [key, request] of loadPayloads()) {
  if (!request) {
    evalsNone++;
    continue;
  }
  const sent: unknown[] = [];
  try {
    await createJevProvider({ client: recorder(sent) }).resolve(request);
  } catch {}
  if (sent.length === 0) {
    evalsNone++;
    continue;
  }
  evalsOut.write(`${JSON.stringify({ key, body: sent[0] })}\n`);
  evals++;
}
evalsOut.end();

const devOut = createWriteStream(`${outDir}/dev-cases.jsonl`);
let dev = 0;
let devNone = 0;
for (const c of devCases(devCount)) {
  const { sent } = await captureQuestions(c.gold, c.rendered, c.drawn);
  const labelled = await labelCase(c.gold, c.rendered, c.drawn);
  if (!sent) {
    devNone++;
    continue;
  }
  devOut.write(
    `${JSON.stringify({
      id: labelled.id,
      columns: c.drawn.schema.columns.length,
      body: sent,
      labels: labelled.questions.map((q) => ({ id: q.id, type: q.type, form: q.form, label: q.label, reason: q.reason ?? null })),
    })}\n`,
  );
  dev++;
}
devOut.end();
console.log(JSON.stringify({ evals, evalsNone, dev, devNone }));
