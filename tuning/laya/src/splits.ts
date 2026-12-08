import { createHash, randomInt } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import type { EvalCase } from "../../../evals/run";
import { seededRandom } from "../../../packages/gridcue/test/view-generator";
import { HELD_OUT_FAMILY, PRACTICE_FAMILIES } from "./families";
import { type GoldRequest, goldFor } from "./gold";
import type { Grammar, Rendered } from "./grammar";
import { grammarA } from "./grammar-a";
import { grammarB } from "./grammar-b";
import { caseFor } from "./runner";
import { CAPABILITY_SETS, type DrawnSchema, NAMING_STYLES, PRACTICE_SETS, schemaFor } from "./schemas";

/**
 * Seeded splits (spec 5.2, plan task 1.7). A split's seed picks every case in it: the family, naming style and
 * capability set, the schema, the gold and its rendering. The same split and seed give the same cases on any machine.
 *
 * - practice, dev, reserved and final: grammar A, on the four practice families, across `PRACTICE_SETS`;
 * - heldout: grammar B, on the held-out family (energy), across every set in `CAPABILITY_SETS`, the held-out-only one
 *   included.
 *
 * The practice and dev seeds go in `protocol.json`. The reserved, final and heldout seeds are drawn by `sealInit`, kept
 * only in the sealed directory, and stand in `protocol.json` as their SHA-256 hashes. No case equals an `evals/`
 * Utterance after normalising.
 */

export const SPLITS = ["practice", "dev", "reserved", "final", "heldout"] as const;
export type Split = (typeof SPLITS)[number];

/** The splits whose seeds are sealed: drawn at setup and never shown. */
export const SEALED_SPLITS = ["reserved", "final", "heldout"] as const satisfies readonly Split[];

/** A gold request rendered on its schema. */
export interface DrawnCase {
  gold: GoldRequest;
  rendered: Rendered;
  drawn: DrawnSchema;
}

/** A case of a split, as `generate` writes it: one JSON line. The schema is rebuilt from its seed, family and style. */
export interface SplitCase {
  split: Split;
  /** The case's place in the split. */
  index: number;
  grammar: string;
  gold: GoldRequest;
  rendered: Rendered;
  /** The case as `judge` reads it. */
  case: EvalCase;
}

/** A 32-bit seed for case `k` of a split: the split's name and seed mixed, so practice seed 1 is not dev seed 1. */
const caseSeed = (split: Split, seed: number, k: number): number => {
  const digest = createHash("sha256").update(`${split}:${seed}:${k}`).digest();
  return digest.readUInt32BE(0);
};

const grammarOf = (split: Split): Grammar => (split === "heldout" ? grammarB : grammarA);

/** Words as decontamination compares them: lower case, letters and digits, one space between. */
export const normalizeUtterance = (text: string): string =>
  (
    text
      .toLowerCase()
      .replace(/[“”]/g, '"')
      .replace(/[‘’]/g, "'")
      .match(/[\p{L}\p{N}]+/gu) ?? []
  ).join(" ");

const ngrams = (text: string, n: number): string[] => {
  const words = normalizeUtterance(text).split(" ").filter(Boolean);
  const out: string[] = [];
  for (let i = 0; i + n <= words.length; i++) out.push(words.slice(i, i + n).join(" "));
  return out;
};

const EVALS = fileURLToPath(new URL("../../../evals/", import.meta.url));

/** Every Utterance in `evals/`: each `utterance` string in any line of any `.jsonl` file, at any depth. */
export const evalUtterances = (dir = EVALS): string[] => {
  const out: string[] = [];
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) for (const v of value) visit(v);
    else if (value && typeof value === "object") {
      for (const [key, v] of Object.entries(value)) {
        if (key === "utterance" && typeof v === "string") out.push(v);
        else visit(v);
      }
    }
  };
  for (const name of readdirSync(dir).filter((f) => f.endsWith(".jsonl"))) {
    for (const line of readFileSync(join(dir, name), "utf8").split("\n")) if (line.trim()) visit(JSON.parse(line));
  }
  return out;
};

/** What decontamination compares against, built once. */
export interface Contamination {
  utterances: Set<string>;
  eightGrams: Set<string>;
}

export const contaminationOf = (utterances: readonly string[]): Contamination => ({
  utterances: new Set(utterances.map(normalizeUtterance)),
  eightGrams: new Set(utterances.flatMap((u) => ngrams(u, 8))),
});

let evalsContamination: Contamination | undefined;
const fromEvals = (): Contamination => {
  evalsContamination ??= contaminationOf(evalUtterances());
  return evalsContamination;
};

/** How a split met decontamination. */
export interface SplitReport {
  split: Split;
  cases: number;
  /** Drawn cases dropped because their Utterance equals an `evals/` Utterance after normalising. */
  dropped: number;
  /** Seeds whose gold or rendering was undefined, and so were skipped. */
  skipped: number;
  /** Cases sharing at least one 8-gram of words with an `evals/` Utterance, and how many 8-grams they share in all. */
  eightGramCases: number;
  eightGramsShared: number;
}

/**
 * `count` cases of a split from its seed, and how the split met decontamination. Case `k` takes its own seed, so a
 * split's first cases are the same whatever `count` is. A case whose gold or rendering is undefined is skipped, and
 * one whose Utterance equals an `evals/` Utterance after normalising is dropped; the next seed takes its place.
 */
export const splitCases = (
  split: Split,
  seed: number,
  count: number,
  contamination: Contamination = fromEvals(),
): { cases: SplitCase[]; drawn: DrawnSchema[]; report: SplitReport } => {
  const heldout = split === "heldout";
  const families = heldout ? [HELD_OUT_FAMILY] : PRACTICE_FAMILIES;
  const sets = heldout ? CAPABILITY_SETS : PRACTICE_SETS;
  const grammar = grammarOf(split);
  const cases: SplitCase[] = [];
  const drawn: DrawnSchema[] = [];
  const report: SplitReport = { split, cases: 0, dropped: 0, skipped: 0, eightGramCases: 0, eightGramsShared: 0 };
  for (let k = 0; cases.length < count; k++) {
    if (k > count * 4 + 100) throw new Error(`The ${split} split draws too few cases from seed ${seed}.`);
    const random = seededRandom(caseSeed(split, seed, k));
    const below = (n: number) => Math.floor(random() * n);
    const family = families[below(families.length)];
    const style = NAMING_STYLES[below(NAMING_STYLES.length)];
    const set = sets[below(sets.length)];
    if (!family || !style || !set) throw new Error("Nothing to draw from.");
    const [schemaSeed, goldSeed, renderSeed] = [below(2 ** 31), below(2 ** 31), below(2 ** 31)];
    const schema = schemaFor(schemaSeed, family.name, style);
    const gold = goldFor(goldSeed, schema, set);
    const rendered = gold && grammar.render(gold, schema, seededRandom(renderSeed));
    if (!gold || !rendered) {
      report.skipped++;
      continue;
    }
    if (contamination.utterances.has(normalizeUtterance(rendered.utterance))) {
      report.dropped++;
      continue;
    }
    const shared = ngrams(rendered.utterance, 8).filter((g) => contamination.eightGrams.has(g)).length;
    if (shared > 0) report.eightGramCases++;
    report.eightGramsShared += shared;
    cases.push({ split, index: cases.length, grammar: grammar.name, gold, rendered, case: caseFor(gold, rendered) });
    drawn.push(schema);
  }
  report.cases = cases.length;
  return { cases, drawn, report };
};

/** The dev split's cases with their schemas, for the oracle check: `count` of them from `seed`. */
export const devCases = (count: number, seed = 0): DrawnCase[] => {
  const { cases, drawn } = splitCases("dev", seed, count);
  return cases.map((c, i) => ({ gold: c.gold, rendered: c.rendered, drawn: drawn[i] as DrawnSchema }));
};

// ---------------------------------------------------------------------------------------------------------------------
// Where output may go, and the seal.

const REPO = resolve(fileURLToPath(new URL("../../../", import.meta.url)));
const OUT = join(REPO, "tuning", "laya", "out");

/** The real path of `path`, or of its nearest existing parent with the rest appended. */
const realish = (path: string): string => {
  const full = resolve(path);
  if (existsSync(full)) return realpathSync(full);
  const parent = dirname(full);
  return parent === full ? full : join(realish(parent), relative(parent, full));
};

const within = (path: string, dir: string): boolean => {
  const rel = relative(realish(dir), realish(path));
  return rel === "" || (rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel));
};

/**
 * Throws unless `dir` is outside the repository, or inside `tuning/laya/out/`, which git ignores. With `sealed`, only
 * outside the repository: a sealed seed never sits in the working tree.
 */
export const checkOutDir = (dir: string, options: { sealed?: boolean } = {}): void => {
  if (!within(dir, REPO)) return;
  if (!options.sealed && within(dir, OUT)) return;
  throw new Error(
    options.sealed
      ? `Sealed seeds go outside the repository, such as ~/laya-work/sealed: not ${dir}.`
      : `Generated data goes outside the repository, or in tuning/laya/out/: not ${dir}.`,
  );
};

/** The SHA-256 of a seed, as `protocol.json` records it: the hex digest of the seed written in decimal. */
export const seedHash = (seed: number): string => createHash("sha256").update(String(seed)).digest("hex");

const SEEDS_FILE = "seeds.json";

/**
 * Draws a random seed for each sealed split, writes them to `<dir>/seeds.json` (readable by its owner only), and
 * returns only their hashes. Refuses a directory inside the repository, and never overwrites seeds already drawn.
 */
export const sealInit = (dir: string): Record<(typeof SEALED_SPLITS)[number], string> => {
  checkOutDir(dir, { sealed: true });
  const file = join(dir, SEEDS_FILE);
  if (existsSync(file)) throw new Error(`${file} exists: sealed seeds are drawn once.`);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const seeds = Object.fromEntries(SEALED_SPLITS.map((s) => [s, randomInt(0, 2 ** 31)])) as Record<(typeof SEALED_SPLITS)[number], number>;
  writeFileSync(file, `${JSON.stringify(seeds)}\n`, { mode: 0o600, flag: "wx" });
  return Object.fromEntries(SEALED_SPLITS.map((s) => [s, seedHash(seeds[s])])) as Record<(typeof SEALED_SPLITS)[number], string>;
};

/** A sealed split's seed, read from the sealed directory. Never printed. */
export const sealedSeed = (dir: string, split: (typeof SEALED_SPLITS)[number]): number => {
  const seeds = JSON.parse(readFileSync(join(dir, SEEDS_FILE), "utf8")) as Record<string, unknown>;
  const seed = seeds[split];
  if (!Number.isInteger(seed)) throw new Error(`No sealed seed for ${split} in ${dir}.`);
  return seed as number;
};

/** Writes a split's cases to `<dir>/<split>.jsonl` and its report to `<dir>/<split>.report.json`. */
export const writeSplit = (dir: string, cases: readonly SplitCase[], report: SplitReport): void => {
  checkOutDir(dir);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `${report.split}.jsonl`), `${cases.map((c) => JSON.stringify(c)).join("\n")}\n`);
  writeFileSync(join(dir, `${report.split}.report.json`), `${JSON.stringify(report, null, 2)}\n`);
};
