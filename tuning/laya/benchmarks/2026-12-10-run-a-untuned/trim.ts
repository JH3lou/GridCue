// Run A: writes each recorded question trimmed (laya-client's trimQuestion), one body per question.
// Usage: tsx tuning/laya/benchmarks/2026-12-10-run-a-untuned/trim.ts <in.jsonl> <out.jsonl> [request limit]
import { createWriteStream, readFileSync } from "node:fs";
import { trimQuestion } from "../../src/laya-client";

const [inPath, outPath, limitArg] = process.argv.slice(2);
if (!inPath || !outPath) throw new Error("usage: trim.ts <in> <out> [limit]");
const limit = limitArg ? Number(limitArg) : Number.POSITIVE_INFINITY;
const out = createWriteStream(outPath);
const failed: Record<string, number> = {};
let written = 0;
let requests = 0;
for (const line of readFileSync(inPath, "utf8").split("\n")) {
  if (!line || requests >= limit) continue;
  requests++;
  const rec = JSON.parse(line) as {
    id?: string;
    body: { model?: string; state: unknown; questions: Record<string, unknown> };
    labels?: Array<{ id: string; type: string; form: string; label: unknown; reason: string | null }>;
  };
  const labels = new Map((rec.labels ?? []).map((l) => [l.id, l]));
  for (const [id, q] of Object.entries(rec.body.questions)) {
    try {
      const t = trimQuestion(rec.body.state, id, q);
      const l = labels.get(id);
      out.write(
        `${JSON.stringify({ case: rec.id ?? requests, id, ...(l ? { type: l.type, form: l.form, label: l.label, reason: l.reason } : {}), body: { state: t.state, questions: { [id]: t.question } } })}\n`,
      );
      written++;
    } catch (e) {
      const type = id.replace(/^c\d+_/, "").replace(/[\d_]+$/, "");
      failed[`${type}: ${(e as Error).message.replace(/"[^"]*"/, "<id>")}`] = (failed[type] ?? 0) + 1;
    }
  }
}
out.end();
console.log(JSON.stringify({ requests, written, failed }));
