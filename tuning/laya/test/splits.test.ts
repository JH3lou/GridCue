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
  sealedSeed,
  sealInit,
  seedHash,
  splitCases,
  writeSplit,
} from "../src/splits";

const REPO = fileURLToPath(new URL("../../../", import.meta.url));
const temp = mkdtempSync(join(tmpdir(), "laya-splits-"));
afterAll(() => rmSync(temp, { recursive: true, force: true }));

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
      const { cases } = splitCases(split, 1, 120);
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
    const { cases } = splitCases("heldout", 1, 200);
    for (const c of cases) {
      expect(c.grammar).toBe("b");
      expect(c.gold.family).toBe(HELD_OUT_FAMILY.name);
    }
    expect(new Set(cases.map((c) => c.gold.capabilitySet))).toEqual(new Set(CAPABILITY_SETS.map((s) => s.id)));
    expect(cases.some((c) => c.gold.capabilitySet === HELD_OUT_ONLY_SET.id)).toBe(true);
  });

  it("drops any case whose Utterance equals an evals/ Utterance after normalising, and counts 8-grams shared", () => {
    const evals = evalUtterances();
    expect(evals.length).toBeGreaterThan(1000);
    // A dev split's own Utterances, written as an eval set would hold them, are all dropped.
    const { cases } = splitCases("dev", 5, 30);
    const own = cases.map((c) => `  ${c.rendered.utterance.toUpperCase()}!`);
    const again = splitCases("dev", 5, 30, contaminationOf([...evals, ...own]));
    expect(again.report.dropped).toBeGreaterThanOrEqual(30);
    const taken = new Set(cases.map((c) => normalizeUtterance(c.rendered.utterance)));
    for (const c of again.cases) expect(taken.has(normalizeUtterance(c.rendered.utterance))).toBe(false);
    // Against evals/ alone, nothing left equals an eval Utterance, and the 8-gram overlap is reported.
    const checked = splitCases("dev", 5, 200);
    const evalSet = new Set(evals.map(normalizeUtterance));
    for (const c of checked.cases) expect(evalSet.has(normalizeUtterance(c.rendered.utterance))).toBe(false);
    expect(checked.report.eightGramCases).toBeGreaterThanOrEqual(0);
    expect(checked.report.cases).toBe(200);
  });

  it("writes only outside the repository or into tuning/laya/out/", () => {
    expect(() => checkOutDir(temp)).not.toThrow();
    expect(() => checkOutDir(join(REPO, "tuning", "laya", "out", "dev"))).not.toThrow();
    expect(() => checkOutDir(join(REPO, "tuning", "laya", "src"))).toThrow(/outside the repository/);
    expect(() => checkOutDir(REPO)).toThrow(/outside the repository/);
    expect(() => checkOutDir(join(REPO, "evals"))).toThrow(/outside the repository/);
    const { cases, report } = splitCases("dev", 2, 5);
    writeSplit(join(temp, "dev"), cases, report);
    const lines = readFileSync(join(temp, "dev", "dev.jsonl"), "utf8")
      .trim()
      .split("\n");
    expect(lines.map((l) => JSON.parse(l).index)).toEqual([0, 1, 2, 3, 4]);
    expect(JSON.parse(readFileSync(join(temp, "dev", "dev.report.json"), "utf8")).cases).toBe(5);
  });

  it("seals the reserved, final and heldout seeds outside the repository and returns only their hashes", () => {
    expect(() => sealInit(join(REPO, "tuning", "laya", "out", "sealed"))).toThrow(/outside the repository/);
    const dir = join(temp, "sealed");
    const hashes = sealInit(dir);
    expect(Object.keys(hashes).sort()).toEqual([...SEALED_SPLITS].sort());
    for (const split of SEALED_SPLITS) {
      const seed = sealedSeed(dir, split);
      expect(hashes[split]).toBe(seedHash(seed));
      expect(hashes[split]).toMatch(/^[0-9a-f]{64}$/);
      expect(JSON.stringify(hashes)).not.toContain(String(seed));
    }
    expect(statSync(join(dir, "seeds.json")).mode & 0o077).toBe(0);
    // Seeds are drawn once.
    expect(() => sealInit(dir)).toThrow(/drawn once/);
    expect(existsSync(join(dir, "seeds.json"))).toBe(true);
  });
});
