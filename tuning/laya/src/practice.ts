import { seededRandom } from "../../../packages/gridcue/test/view-generator";
import { PRACTICE_FAMILIES } from "./families";
import { type GoldRequest, goldFor } from "./gold";
import type { Rendered } from "./grammar";
import { grammarA } from "./grammar-a";
import { type DrawnSchema, NAMING_STYLES, PRACTICE_SETS, schemaFor } from "./schemas";

/** A gold request rendered on its schema. */
export interface DrawnCase {
  gold: GoldRequest;
  rendered: Rendered;
  drawn: DrawnSchema;
}

/**
 * `count` cases drawn the way the practice split will be, for the labeller's and the oracle's checks until there are
 * splits to read: gold from `goldFor` across the four practice families, the naming styles and the practice capability
 * sets, rendered with grammar A. Seed `k` picks them all, from `from` on, so the same arguments give the same cases. A
 * seed whose gold or rendering is undefined is skipped. Never the held-out family.
 */
export const practiceCases = (count: number, from = 0): DrawnCase[] => {
  const out: DrawnCase[] = [];
  for (let k = from; out.length < count; k++) {
    const family = PRACTICE_FAMILIES[k % PRACTICE_FAMILIES.length];
    const style = NAMING_STYLES[Math.floor(k / PRACTICE_FAMILIES.length) % NAMING_STYLES.length];
    const set = PRACTICE_SETS[Math.floor(k / 16) % PRACTICE_SETS.length];
    if (!family || !style || !set) continue;
    const drawn = schemaFor(k, family.name, style);
    const gold = goldFor(k, drawn, set);
    const rendered = gold && grammarA.render(gold, drawn, seededRandom(k));
    if (gold && rendered) out.push({ gold, rendered, drawn });
  }
  return out;
};
