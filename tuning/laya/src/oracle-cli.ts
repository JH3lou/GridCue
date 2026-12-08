import { mkdirSync, writeFileSync } from "node:fs";
import { describeMiss, type OracleResult, runOracle, summarize } from "./oracle";
import { practiceCases } from "./practice";

/**
 * The full oracle check, run locally: `tsx tuning/laya/src/oracle-cli.ts --cases 2000`. It prints the numbers and every
 * miss with its cause, and writes them to `tuning/laya/out/`, which git ignores. `--from <seed>` starts the draw at
 * another seed. `--labels` also writes every labelled case, one JSON line each, for reading labels by hand.
 */
const arg = (name: string, fallback: number) => {
  const at = process.argv.indexOf(`--${name}`);
  const value = at >= 0 ? Number(process.argv[at + 1]) : fallback;
  if (!Number.isInteger(value) || value < 0) throw new Error(`--${name} takes a whole number.`);
  return value;
};
const count = arg("cases", 2000);
const from = arg("from", 0);

const results: OracleResult[] = [];
for (const c of practiceCases(count, from)) results.push(await runOracle(c.gold, c.rendered, c.drawn));
const summary = summarize(results);
const misses = results.filter((r) => r.cause);

const out = new URL("../out/", import.meta.url);
mkdirSync(out, { recursive: true });
writeFileSync(new URL("oracle-summary.json", out), `${JSON.stringify(summary, null, 2)}\n`);
writeFileSync(new URL("oracle-misses.txt", out), `${misses.map(describeMiss).join("\n\n")}\n`);
if (process.argv.includes("--labels")) {
  writeFileSync(new URL("oracle-labels.jsonl", out), `${results.map((r) => JSON.stringify(r.labelled)).join("\n")}\n`);
}

console.log(JSON.stringify(summary, null, 2));
console.log(`\n${misses.length} misses, written to tuning/laya/out/oracle-misses.txt`);
for (const r of misses) console.log(`\n${describeMiss(r)}`);
