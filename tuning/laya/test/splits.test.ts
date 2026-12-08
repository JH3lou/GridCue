import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { HELD_OUT_FAMILY, PRACTICE_FAMILIES } from "../src/families";
import { CAPABILITY_SETS, HELD_OUT_ONLY_SET, PRACTICE_SETS } from "../src/schemas";
import {
  checkOutDir,
  contaminationOf,
  evalUtterances,
  normalizeUtterance,
  SEALED_SPLITS,
  sealedHash,
  sealedSeed,
  sealInit,
  seedHash,
  splitCases,
  writeSplit,
} from "../src/splits";

const REPO = fileURLToPath(new URL("../../../", import.meta.url));
const temp = mkdtempSync(join(tmpdir(), "laya-splits-"));
afterAll(() => rmSync(temp, { recursive: true, force: true }));

/** The normalised Utterances of a split. */
const said = (cases: ReturnType<typeof splitCases>["cases"]) => new Set(cases.map((c) => normalizeUtterance(c.rendered.utterance)));

describe("splits", () => {
  it("gives the same cases for the same split and seed, and others for another split or seed", () => {
    const a = JSON.stringify(splitCases("dev", 3, 40).cases);
    expect(JSON.stringify(splitCases("dev", 3, 40).cases)).toBe(a);
    expect(JSON.stringify(splitCases("dev", 4, 40).cases)).not.toBe(a);
    expect(JSON.stringify(splitCases("practice", 3, 40).cases)).not.toBe(a);
    // A split's first cases don't depend on how many are drawn.
    expect(JSON.stringify(splitCases("dev", 3, 20).cases)).toBe(JSON.stringify(JSON.parse(a).slice(0, 20)));
  });

  it("renders practice, dev, reserved and final with grammar A on the practice families and sets", () => {
    const practice = new Set(PRACTICE_FAMILIES.map((f) => f.name));
    const sets = new Set(PRACTICE_SETS.map((s) => s.id));
    for (const split of ["practice", "dev", "reserved", "final"] as const) {
      const { cases } = splitCases(split, 1, 120, { unsealed: true });
      expect(cases).toHaveLength(120);
      for (const c of cases) {
        expect(c.grammar).toBe("a");
        expect(practice.has(c.gold.family), c.gold.family).toBe(true);
        expect(sets.has(c.gold.capabilitySet), c.gold.capabilitySet).toBe(true);
      }
      expect(new Set(cases.map((c) => c.gold.capabilitySet)).size).toBe(PRACTICE_SETS.length);
    }
  });

  it("renders heldout with grammar B on energy, across every capability set, the held-out-only one included", () => {
    const { cases } = splitCases("heldout", 1, 200, { unsealed: true });
    for (const c of cases) {
      expect(c.grammar).toBe("b");
      expect(c.gold.family).toBe(HELD_OUT_FAMILY.name);
    }
    expect(new Set(cases.map((c) => c.gold.capabilitySet))).toEqual(new Set(CAPABILITY_SETS.map((s) => s.id)));
    expect(cases.some((c) => c.gold.capabilitySet === HELD_OUT_ONLY_SET.id)).toBe(true);
  });

  it("draws a sealed split from a plain seed only when told it is an unsealed draw", () => {
    for (const split of SEALED_SPLITS) expect(() => splitCases(split, 1, 5)).toThrow(/sealed/);
    expect(() => splitCases("dev", 1, 5)).not.toThrow();
  });

  it("drops any case whose Utterance equals an evals/ Utterance after normalising, and reports 8-grams shared", () => {
    const evals = evalUtterances();
    expect(evals.length).toBeGreaterThan(1000);
    // A dev split's own Utterances, written as an eval set would hold them, are all dropped.
    const { cases } = splitCases("dev", 5, 30);
    const own = cases.map((c) => `  ${c.rendered.utterance.toUpperCase()}!`);
    const again = splitCases("dev", 5, 30, { contamination: contaminationOf([...evals, ...own]) });
    expect(again.report.dropped).toBeGreaterThanOrEqual(30);
    const taken = said(cases);
    for (const c of again.cases) expect(taken.has(normalizeUtterance(c.rendered.utterance))).toBe(false);
    // An eval line that shares eight words with a case, and is not equal to it, is counted, not dropped.
    const long = cases.find((c) => normalizeUtterance(c.rendered.utterance).split(" ").length >= 8);
    if (!long) throw new Error("no case of eight words");
    const eight = normalizeUtterance(long.rendered.utterance).split(" ").slice(0, 8).join(" ");
    const overlap = splitCases("dev", 5, 30, { contamination: contaminationOf([...evals, `well ${eight} anyway`]) });
    expect(overlap.report.eightGramCases).toBeGreaterThanOrEqual(1);
    expect(overlap.cases.map((c) => c.rendered.utterance)).toContain(long.rendered.utterance);
    // Against evals/ alone, nothing left equals an eval Utterance.
    const evalSet = new Set(evals.map(normalizeUtterance));
    for (const c of splitCases("dev", 5, 200).cases) expect(evalSet.has(normalizeUtterance(c.rendered.utterance))).toBe(false);
  });

  it("drops from dev, reserved, final and heldout what practice holds, and from heldout what dev holds", () => {
    const practice = { seed: 11, count: 600 };
    const dev = { seed: 12, count: 600 };
    const practiceSaid = said(splitCases("practice", practice.seed, practice.count).cases);
    const devSplit = splitCases("dev", dev.seed, dev.count, { practice });
    const devSaid = said(devSplit.cases);
    expect(devSplit.report.repeated).toBeGreaterThan(0);
    for (const u of devSaid) expect(practiceSaid.has(u), u).toBe(false);
    for (const split of ["reserved", "final", "heldout"] as const) {
      const { cases } = splitCases(split, 13, 300, { unsealed: true, practice, dev });
      for (const u of said(cases)) {
        expect(practiceSaid.has(u), `${split}: ${u}`).toBe(false);
        if (split === "heldout") expect(devSaid.has(u), `heldout: ${u}`).toBe(false);
      }
    }
  });

  it("writes practice and dev only outside the repository or into tuning/laya/out/, with a manifest that pins them", () => {
    expect(() => checkOutDir(temp)).not.toThrow();
    expect(() => checkOutDir(join(REPO, "tuning", "laya", "out", "dev"))).not.toThrow();
    expect(() => checkOutDir(join(REPO, "tuning", "laya", "src"))).toThrow(/outside the repository/);
    expect(() => checkOutDir(REPO)).toThrow(/outside the repository/);
    expect(() => checkOutDir(join(REPO, "evals"))).toThrow(/outside the repository/);
    const { cases, report } = splitCases("dev", 2, 5);
    const manifest = writeSplit(join(temp, "dev"), cases, report, { seed: 2 });
    const content = readFileSync(join(temp, "dev", "dev.jsonl"), "utf8");
    expect(
      content
        .trim()
        .split("\n")
        .map((l) => JSON.parse(l).index),
    ).toEqual([0, 1, 2, 3, 4]);
    expect(JSON.parse(readFileSync(join(temp, "dev", "dev.report.json"), "utf8")).cases).toBe(5);
    const written = JSON.parse(readFileSync(join(temp, "dev", "dev.manifest.json"), "utf8"));
    expect(written).toEqual(manifest);
    expect(manifest.gridcueCommit).toMatch(/^[0-9a-f]{40}$/);
    expect(manifest.contentHash).toBe(createHash("sha256").update(content).digest("hex"));
    expect(Object.keys(manifest.sources)).toEqual(expect.arrayContaining(["grammar-a", "gold.ts"]));
    expect(manifest.seed).toBe(2);
  });

  it("seals the reserved, final and heldout seeds outside the repository and returns only their salted hashes", () => {
    expect(() => sealInit(join(REPO, "tuning", "laya", "out", "sealed"))).toThrow(/outside the repository/);
    const dir = join(temp, "sealed");
    const hashes = sealInit(dir);
    expect(Object.keys(hashes).sort()).toEqual([...SEALED_SPLITS].sort());
    const file = JSON.parse(readFileSync(join(dir, "seeds.json"), "utf8"));
    for (const split of SEALED_SPLITS) {
      const { seed } = sealedSeed(dir, split);
      const { salt } = file[split];
      expect(salt).toMatch(/^[0-9a-f]{64}$/);
      expect(hashes[split]).toBe(seedHash(seed, salt));
      expect(hashes[split]).toBe(sealedHash(dir, split));
      // Not the unsalted hash, which anyone could find by trying every seed.
      expect(hashes[split]).not.toBe(createHash("sha256").update(String(seed)).digest("hex"));
      expect(JSON.stringify(hashes)).not.toContain(String(seed));
      expect(JSON.stringify(sealedSeed(dir, split))).toBe('"[sealed]"');
    }
    expect(statSync(join(dir, "seeds.json")).mode & 0o077).toBe(0);
    // Seeds are drawn once.
    expect(() => sealInit(dir)).toThrow(/drawn once/);
    expect(existsSync(join(dir, "seeds.json"))).toBe(true);
  });

  it("writes a sealed split only under the sealed directory", () => {
    const dir = join(temp, "sealed-writes");
    sealInit(dir);
    const seed = sealedSeed(dir, "reserved");
    const { cases, report } = splitCases("reserved", seed, 5);
    expect(() => writeSplit(join(temp, "elsewhere"), cases, report, { seed, sealedDir: dir })).toThrow(/only under the sealed directory/);
    expect(() => writeSplit(join(temp, "elsewhere"), cases, report, { seed })).toThrow(/only under the sealed directory/);
    expect(() => writeSplit(join(REPO, "tuning", "laya", "out", "reserved"), cases, report, { seed, sealedDir: dir })).toThrow();
    const manifest = writeSplit(join(dir, "reserved"), cases, report, { seed, sealedDir: dir });
    expect(manifest.seed).toBe(sealedHash(dir, "reserved"));
    expect(readFileSync(join(dir, "reserved", "reserved.manifest.json"), "utf8")).not.toContain(`"seed": ${seed.seed}`);
  });
});
