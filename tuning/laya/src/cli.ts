import { homedir } from "node:os";
import { SEALED_SPLITS, SPLITS, type Split, sealedSeed, sealInit, splitCases, writeSplit } from "./splits";

/**
 * The splits' command line (plan task 1.7):
 *
 *   tsx tuning/laya/src/cli.ts generate --split <practice|dev|reserved|final|heldout> (--seed <n> | --sealed <dir>)
 *     --out <dir> [--count <n>]
 *   tsx tuning/laya/src/cli.ts seal-init --dir <dir>
 *
 * `generate` writes `<out>/<split>.jsonl` and `<out>/<split>.report.json`, outside the repository or in
 * `tuning/laya/out/`, and prints the report. A sealed split takes its seed from `--sealed`, the directory `seal-init`
 * wrote, and never prints it. `seal-init` draws the reserved, final and heldout seeds, writes them to the directory it
 * is given (outside the repository; `~/laya-work/sealed` by default), and prints only their SHA-256 hashes.
 */
const [command, ...rest] = process.argv.slice(2);
const flag = (name: string): string | undefined => {
  const at = rest.indexOf(`--${name}`);
  return at >= 0 ? rest[at + 1] : undefined;
};
const whole = (name: string, value: string | undefined): number => {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 0) throw new Error(`--${name} takes a whole number.`);
  return n;
};
const home = (path: string) => path.replace(/^~(?=$|\/)/, homedir());

if (command === "generate") {
  const split = flag("split") as Split | undefined;
  if (!split || !SPLITS.includes(split)) throw new Error(`--split takes one of ${SPLITS.join(", ")}.`);
  const out = flag("out");
  if (!out) throw new Error("--out takes the directory to write to.");
  const sealed = flag("sealed");
  const isSealed = (SEALED_SPLITS as readonly string[]).includes(split);
  if (sealed !== undefined && !isSealed) throw new Error(`The ${split} split's seed is not sealed: pass --seed.`);
  const seed = sealed !== undefined ? sealedSeed(home(sealed), split as (typeof SEALED_SPLITS)[number]) : whole("seed", flag("seed"));
  const count = whole("count", flag("count") ?? "2000");
  const { cases, report } = splitCases(split, seed, count);
  writeSplit(home(out), cases, report);
  console.log(JSON.stringify(report, null, 2));
} else if (command === "seal-init") {
  const hashes = sealInit(home(flag("dir") ?? "~/laya-work/sealed"));
  for (const [split, hash] of Object.entries(hashes)) console.log(`${split} sha256:${hash}`);
} else {
  throw new Error("Commands: generate, seal-init. See the comment at the top of tuning/laya/src/cli.ts.");
}
