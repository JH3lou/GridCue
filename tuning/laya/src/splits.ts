import { execFileSync } from "node:child_process";
import { createHash, randomBytes, randomInt } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, statSync, writeFileSync } from "node:fs";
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
 * only in the sealed directory, and stand in `protocol.json` as their salted SHA-256 hashes. A sealed split is drawn
 * from its sealed seed, or from a plain seed only with `unsealed: true`, which is for tooling development and never for
 * an editor session. No case equals an `evals/` Utterance after normalising, no case of dev, reserved, final or heldout
 * equals a practice case, and no heldout case equals a dev case.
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
  /** Drawn cases dropped because their Utterance equals one of another split's (practice, or dev for heldout). */
  repeated: number;
  /** Seeds whose gold or rendering was undefined, and so were skipped. */
  skipped: number;
  /** Cases sharing at least one 8-gram of words with an `evals/` Utterance, and how many 8-grams they share in all. */
  eightGramCases: number;
  eightGramsShared: number;
}

/** A sealed split's seed, as read from the sealed directory: the only seed a sealed split takes without `unsealed`. */
export class SealedSeed {
  constructor(
    readonly dir: string,
    readonly split: (typeof SEALED_SPLITS)[number],
    readonly seed: number,
  ) {}
  toJSON(): string {
    return "[sealed]";
  }
}

/** Another split, by its seed and size, whose Utterances a split must not repeat. */
export interface SplitRef {
  seed: number;
  count: number;
}

/**
 * The practice and dev splits tooling and tests check against until `protocol.json` pins the real ones. `generate`
 * never falls back on these: it takes the seeds and sizes as flags.
 */
export const TOOLING_REFS: { practice: SplitRef; dev: SplitRef } = { practice: { seed: 0, count: 2000 }, dev: { seed: 0, count: 2000 } };

export interface SplitOptions {
  /** Draws reserved, final or heldout from a plain seed: for tooling development only, never for an editor session. */
  unsealed?: boolean;
  contamination?: Contamination;
  /** The practice split (and for heldout, the dev split) whose Utterances this split must not repeat. */
  practice?: SplitRef;
  dev?: SplitRef;
}

const isSealedSplit = (split: Split): split is (typeof SEALED_SPLITS)[number] => (SEALED_SPLITS as readonly string[]).includes(split);

const utterancesCache = new Map<string, Set<string>>();
/** The normalised Utterances of a practice or dev split, drawn once per process. */
const utterancesOf = (split: "practice" | "dev", ref: SplitRef, practice: SplitRef): Set<string> => {
  const key = `${split}:${ref.seed}:${ref.count}:${split === "dev" ? `${practice.seed}:${practice.count}` : ""}`;
  const known = utterancesCache.get(key);
  if (known) return known;
  const { cases } = splitCases(split, ref.seed, ref.count, split === "dev" ? { practice } : {});
  const set = new Set(cases.map((c) => normalizeUtterance(c.rendered.utterance)));
  utterancesCache.set(key, set);
  return set;
};

/**
 * `count` cases of a split from its seed, and how the split met decontamination. Case `k` takes its own seed, so a
 * split's first cases are the same whatever `count` is. A case whose gold or rendering is undefined is skipped. One
 * whose Utterance equals an `evals/` Utterance after normalising is dropped, and so is one that repeats a practice case
 * (dev, reserved, final and heldout) or a dev case (heldout); the next seed takes its place. Left out, the practice and
 * dev splits are `TOOLING_REFS`.
 */
export const splitCases = (
  split: Split,
  seedOrSealed: number | SealedSeed,
  count: number,
  options: SplitOptions = {},
): { cases: SplitCase[]; drawn: DrawnSchema[]; report: SplitReport } => {
  if (isSealedSplit(split) && !(seedOrSealed instanceof SealedSeed) && !options.unsealed) {
    throw new Error(`The ${split} split is sealed: draw it from its sealed seed, or pass unsealed for tooling development only.`);
  }
  if (seedOrSealed instanceof SealedSeed && seedOrSealed.split !== split) throw new Error(`That seed is ${seedOrSealed.split}'s.`);
  const seed = seedOrSealed instanceof SealedSeed ? seedOrSealed.seed : seedOrSealed;
  const contamination = options.contamination ?? fromEvals();
  const practice = options.practice ?? TOOLING_REFS.practice;
  const taken = new Set<string>();
  if (split !== "practice") for (const u of utterancesOf("practice", practice, practice)) taken.add(u);
  if (split === "heldout") for (const u of utterancesOf("dev", options.dev ?? TOOLING_REFS.dev, practice)) taken.add(u);
  const heldout = split === "heldout";
  const families = heldout ? [HELD_OUT_FAMILY] : PRACTICE_FAMILIES;
  const sets = heldout ? CAPABILITY_SETS : PRACTICE_SETS;
  const grammar = grammarOf(split);
  const cases: SplitCase[] = [];
  const drawn: DrawnSchema[] = [];
  const report: SplitReport = { split, cases: 0, dropped: 0, repeated: 0, skipped: 0, eightGramCases: 0, eightGramsShared: 0 };
  for (let k = 0; cases.length < count; k++) {
    if (k > count * 4 + 100) throw new Error(`The ${split} split draws too few cases from its seed.`);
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
    const said = normalizeUtterance(rendered.utterance);
    if (contamination.utterances.has(said)) {
      report.dropped++;
      continue;
    }
    if (taken.has(said)) {
      report.repeated++;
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
export const devCases = (count: number, seed = 0, options: SplitOptions = {}): DrawnCase[] => {
  const { cases, drawn } = splitCases("dev", seed, count, options);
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

/**
 * The commitment to a sealed seed, as `protocol.json` records it: the hex SHA-256 of `salt:seed`, the salt 32 random
 * bytes in hex. A seed below 2^31 alone could be found by trying them all; with the salt it can't.
 */
export const seedHash = (seed: number, salt: string): string => createHash("sha256").update(`${salt}:${seed}`).digest("hex");

const SEEDS_FILE = "seeds.json";

type Sealed = (typeof SEALED_SPLITS)[number];

/**
 * Draws a random seed and a random 32-byte salt for each sealed split, writes them to `<dir>/seeds.json` (readable by
 * its owner only), and returns only the salted hashes. Refuses a directory inside the repository, and never overwrites
 * seeds already drawn.
 */
export const sealInit = (dir: string): Record<Sealed, string> => {
  checkOutDir(dir, { sealed: true });
  const file = join(dir, SEEDS_FILE);
  if (existsSync(file)) throw new Error(`${file} exists: sealed seeds are drawn once.`);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const seeds = Object.fromEntries(
    SEALED_SPLITS.map((s) => [s, { seed: randomInt(0, 2 ** 31), salt: randomBytes(32).toString("hex") }]),
  ) as Record<Sealed, { seed: number; salt: string }>;
  writeFileSync(file, `${JSON.stringify(seeds)}\n`, { mode: 0o600, flag: "wx" });
  return Object.fromEntries(SEALED_SPLITS.map((s) => [s, seedHash(seeds[s].seed, seeds[s].salt)])) as Record<Sealed, string>;
};

const readSeal = (dir: string, split: Sealed): { seed: number; salt: string } => {
  const seeds = JSON.parse(readFileSync(join(dir, SEEDS_FILE), "utf8")) as Record<string, { seed?: unknown; salt?: unknown }>;
  const entry = seeds[split];
  if (!entry || !Number.isInteger(entry.seed) || typeof entry.salt !== "string") throw new Error(`No sealed seed for ${split} in ${dir}.`);
  return { seed: entry.seed as number, salt: entry.salt };
};

/** A sealed split's seed, read from the sealed directory. Never printed: it writes itself as "[sealed]". */
export const sealedSeed = (dir: string, split: Sealed): SealedSeed => new SealedSeed(resolve(dir), split, readSeal(dir, split).seed);

/** A sealed split's salted hash, as `seal-init` printed it. */
export const sealedHash = (dir: string, split: Sealed): string => {
  const { seed, salt } = readSeal(dir, split);
  return seedHash(seed, salt);
};

/** The hex SHA-256 of a file's bytes, or of a directory's files in name order. */
const hashOf = (path: string): string => {
  const hash = createHash("sha256");
  const visit = (p: string) => {
    if (statSync(p).isDirectory()) for (const name of readdirSync(p).sort()) visit(join(p, name));
    else hash.update(relative(REPO, p)).update("\0").update(readFileSync(p)).update("\0");
  };
  visit(path);
  return hash.digest("hex");
};

/** What pins a split: the GridCue commit, the sources that made it, and the content written. */
export interface SplitManifest {
  split: Split;
  cases: number;
  /** The seed for practice and dev; for a sealed split, its salted hash, or "unsealed" for a plain-seed draw. */
  seed: number | string;
  practice?: SplitRef;
  dev?: SplitRef;
  gridcueCommit: string;
  /** True when the working tree had changes `gridcueCommit` doesn't hold. */
  dirty: boolean;
  grammar: string;
  sources: Record<string, string>;
  /** The hex SHA-256 of `<split>.jsonl` as written. */
  contentHash: string;
}

const SRC = fileURLToPath(new URL("./", import.meta.url));
const git = (...args: string[]) => execFileSync("git", args, { cwd: REPO, encoding: "utf8" }).trim();

/**
 * Writes a split's cases to `<dir>/<split>.jsonl`, its report to `<dir>/<split>.report.json` and its manifest to
 * `<dir>/<split>.manifest.json`. A reserved, final or heldout split is written only under `sealedDir`.
 */
export const writeSplit = (
  dir: string,
  cases: readonly SplitCase[],
  report: SplitReport,
  pin: { seed: number | SealedSeed; practice?: SplitRef; dev?: SplitRef; sealedDir?: string },
): SplitManifest => {
  if (isSealedSplit(report.split)) {
    if (!pin.sealedDir || !within(dir, pin.sealedDir)) {
      throw new Error(`The ${report.split} split is written only under the sealed directory: not ${dir}.`);
    }
    checkOutDir(pin.sealedDir, { sealed: true });
  } else checkOutDir(dir);
  mkdirSync(dir, { recursive: true });
  const content = `${cases.map((c) => JSON.stringify(c)).join("\n")}\n`;
  writeFileSync(join(dir, `${report.split}.jsonl`), content);
  writeFileSync(join(dir, `${report.split}.report.json`), `${JSON.stringify(report, null, 2)}\n`);
  const grammar = grammarOf(report.split);
  const manifest: SplitManifest = {
    split: report.split,
    cases: cases.length,
    seed: pin.seed instanceof SealedSeed ? sealedHash(pin.seed.dir, pin.seed.split) : isSealedSplit(report.split) ? "unsealed" : pin.seed,
    ...(report.split !== "practice" ? { practice: pin.practice ?? TOOLING_REFS.practice } : {}),
    ...(report.split === "heldout" ? { dev: pin.dev ?? TOOLING_REFS.dev } : {}),
    gridcueCommit: git("rev-parse", "HEAD"),
    dirty: git("status", "--porcelain").length > 0,
    grammar: grammar.name,
    sources: Object.fromEntries(
      [`grammar-${grammar.name}`, "gold.ts", "schemas.ts", "families", "grammar.ts", "splits.ts"].map((p) => [p, hashOf(join(SRC, p))]),
    ),
    contentHash: createHash("sha256").update(content).digest("hex"),
  };
  writeFileSync(join(dir, `${report.split}.manifest.json`), `${JSON.stringify(manifest, null, 2)}\n`);
  return manifest;
};
