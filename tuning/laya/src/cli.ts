import { homedir } from "node:os";
import { SEALED_SPLITS, SPLITS, type Split, type SplitRef, sealedSeed, sealInit, splitCases, writeSplit } from "./splits";

/**
 * The splits' command line (plan task 1.7):
 *
 *   tsx tuning/laya/src/cli.ts generate --split <practice|dev> --seed <n> --out <dir> [--count <n>]
 *     [--practice-seed <n> --practice-count <n>]
 *   tsx tuning/laya/src/cli.ts generate --split <reserved|final|heldout> [--sealed <dir>] --out <dir under it> [--count <n>]
 *     --practice-seed <n> --practice-count <n> [--dev-seed <n> --dev-count <n>]
 *   tsx tuning/laya/src/cli.ts seal-init [--dir <dir>]
 *
 * `generate` writes `<out>/<split>.jsonl`, `<out>/<split>.report.json` and `<out>/<split>.manifest.json`, and prints the
 * report. Practice and dev go outside the repository or in `tuning/laya/out/`. Reserved, final and heldout take their
 * seed from the sealed directory (`--sealed`, `~/laya-work/sealed` by default), never print it, and are written only
 * under that directory. Every split but practice names the practice split it must not repeat, and heldout the dev split
 * too. `--unsealed --seed <n>` draws a sealed split from a plain seed, for tooling development only: never for an editor
 * session. `seal-init` draws the reserved, final and heldout seeds with their salts, writes them to the directory it is
 * given (outside the repository), and prints only their salted SHA-256 hashes.
 */
const [command, ...rest] = process.argv.slice(2);
const flag = (name: string): string | undefined => {
  const at = rest.indexOf(`--${name}`);
  return at >= 0 ? rest[at + 1] : undefined;
};
const whole = (name: string, value: string | undefined): number => {
  const n = Number(value);
  if (value === undefined || !Number.isInteger(n) || n < 0) throw new Error(`--${name} takes a whole number.`);
  return n;
};
const ref = (name: "practice" | "dev"): SplitRef => ({
  seed: whole(`${name}-seed`, flag(`${name}-seed`)),
  count: whole(`${name}-count`, flag(`${name}-count`)),
});
const home = (path: string) => path.replace(/^~(?=$|\/)/, homedir());

if (command === "generate") {
  const split = flag("split") as Split | undefined;
  if (!split || !SPLITS.includes(split)) throw new Error(`--split takes one of ${SPLITS.join(", ")}.`);
  const out = flag("out");
  if (!out) throw new Error("--out takes the directory to write to.");
  const isSealed = (SEALED_SPLITS as readonly string[]).includes(split);
  const unsealed = rest.includes("--unsealed");
  const sealedDir = home(flag("sealed") ?? "~/laya-work/sealed");
  if (!isSealed && (unsealed || flag("sealed") !== undefined)) throw new Error(`The ${split} split's seed is not sealed: pass --seed.`);
  if (isSealed && flag("seed") !== undefined && !unsealed) {
    throw new Error(
      `The ${split} split is sealed: it takes its seed from --sealed. --seed needs --unsealed, for tooling development only.`,
    );
  }
  if (unsealed) console.warn("Warning: an unsealed draw is for tooling development only, never for an editor session.");
  const seed = isSealed && !unsealed ? sealedSeed(sealedDir, split as (typeof SEALED_SPLITS)[number]) : whole("seed", flag("seed"));
  const count = whole("count", flag("count") ?? "2000");
  const practice = split === "practice" ? undefined : ref("practice");
  const dev = split === "heldout" ? ref("dev") : undefined;
  const { cases, report } = splitCases(split, seed, count, { unsealed, ...(practice ? { practice } : {}), ...(dev ? { dev } : {}) });
  writeSplit(home(out), cases, report, {
    seed,
    ...(practice ? { practice } : {}),
    ...(dev ? { dev } : {}),
    ...(isSealed ? { sealedDir } : {}),
  });
  console.log(JSON.stringify(report, null, 2));
} else if (command === "seal-init") {
  const hashes = sealInit(home(flag("dir") ?? "~/laya-work/sealed"));
  for (const [split, hash] of Object.entries(hashes)) console.log(`${split} sha256:${hash}`);
} else {
  throw new Error("Commands: generate, seal-init. See the comment at the top of tuning/laya/src/cli.ts.");
}
