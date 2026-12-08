import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { causeReport, describeMiss, type OracleResult, runOracle, summarize } from "./oracle";
import { checkOutDir, type DrawnCase, SEALED_SPLITS, SPLITS, type Split, splitCases } from "./splits";

/**
 * The full oracle check, run locally: `tsx tuning/laya/src/oracle-cli.ts --cases 2000`. It runs the dev split (seed 0
 * unless `--seed` says another), prints the numbers and every miss with its cause, and writes them to
 * `tuning/laya/out/`, which git ignores. `--split heldout --unsealed` runs grammar B's held-out cases from a plain
 * seed instead, for tooling development only and never for an editor session: the oracle never reads a sealed seed,
 * and a sealed split's plain-seed draw needs `--unsealed`. `--labels` also
 * writes every labelled case, one JSON line each, for reading labels by hand. `--report <file.md>` writes the misses by
 * cause class, with examples, for a grammar's authors.
 */
const value = (name: string): string | undefined => {
  const at = process.argv.indexOf(`--${name}`);
  return at >= 0 ? process.argv[at + 1] : undefined;
};
const arg = (name: string, fallback: number) => {
  const given = value(name);
  const n = given === undefined ? fallback : Number(given);
  if (!Number.isInteger(n) || n < 0) throw new Error(`--${name} takes a whole number.`);
  return n;
};
const count = arg("cases", 2000);
const seed = arg("seed", 0);
const split = (value("split") ?? "dev") as Split;
if (!SPLITS.includes(split)) throw new Error(`--split takes one of ${SPLITS.join(", ")}.`);
const unsealed = process.argv.includes("--unsealed");
if ((SEALED_SPLITS as readonly string[]).includes(split)) {
  if (!unsealed) throw new Error(`The ${split} split is sealed: the oracle draws it from a plain seed only with --unsealed.`);
  console.warn("Warning: an unsealed draw is for tooling development only, never for an editor session.");
}

const { cases, drawn } = splitCases(split, seed, count, { unsealed });
const drawnCases: DrawnCase[] = cases.map((c, i) => ({ gold: c.gold, rendered: c.rendered, drawn: drawn[i] as DrawnCase["drawn"] }));
const results: OracleResult[] = [];
for (const c of drawnCases) results.push(await runOracle(c.gold, c.rendered, c.drawn));
const summary = summarize(results);
const misses = results.filter((r) => r.cause);

const out = new URL("../out/", import.meta.url);
mkdirSync(out, { recursive: true });
writeFileSync(new URL("oracle-summary.json", out), `${JSON.stringify(summary, null, 2)}\n`);
writeFileSync(new URL("oracle-misses.txt", out), `${misses.map(describeMiss).join("\n\n")}\n`);
if (process.argv.includes("--labels")) {
  writeFileSync(new URL("oracle-labels.jsonl", out), `${results.map((r) => JSON.stringify(r.labelled)).join("\n")}\n`);
}
const report = value("report");
if (report) {
  const file = resolve(report);
  checkOutDir(dirname(file));
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, causeReport(results, `The oracle on ${results.length} ${split} cases (seed ${seed})`));
}

console.log(JSON.stringify(summary, null, 2));
console.log(`\n${misses.length} misses, written to tuning/laya/out/oracle-misses.txt`);
for (const r of misses) console.log(`\n${describeMiss(r)}`);
