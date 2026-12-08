import { createGridCue, type IntentProvider, type ResolutionRequest, type ViewOperation, type ViewPlan } from "gridcue";
import { type EvalCase, judge, type Verdict } from "../../../evals/run";
import { adapterAt, expectFor, type GoldRequest } from "./gold";
import type { Rendered } from "./grammar";
import { CAPABILITY_SETS, type DrawnSchema } from "./schemas";

/** What one gold request gives when GridCue runs it. */
export interface GoldRun {
  verdict: Verdict;
  plan: ViewPlan | null;
  status: string;
  /** The request GridCue sent the provider, or null when it answered without one (a restricted column, for example). */
  request: ResolutionRequest | null;
}

/**
 * `expectFor(gold)` as the eval labels write it. `judge` drops a plan's generated filter IDs, and the eval labels write
 * a predicate without its `id` and `type`; the gold keeps both, so every filter would be judged a different view. They
 * are dropped here. (`expectFor` in gold.ts should do this itself; reported to the lead.)
 */
export const expectedFor = (gold: GoldRequest): EvalCase["expect"] => {
  const expect = expectFor(gold);
  if (!expect.operations) return expect;
  return {
    ...expect,
    operations: (expect.operations as ViewOperation[]).map((op) => {
      if (op.type !== "filter.add") return op;
      const { id: _id, type: _type, ...predicate } = op.predicate;
      return { ...op, predicate };
    }),
  };
};

/** The `EvalCase` that carries a rendered gold request, so `judge` judges it as it judges every other set. */
export const caseFor = (gold: GoldRequest, rendered: Rendered): EvalCase => ({
  id: `${gold.family}-${gold.style}-${gold.capabilitySet}-${gold.seed}`,
  utterance: rendered.utterance,
  expect: expectedFor(gold),
});

/**
 * Runs a rendered gold request the way `runCase` runs a case, on a schema given as data: a fresh adapter of the gold's
 * capability set showing `gold.start`, a Controller made by `createGridCue`, then `propose`. `runCase` takes only the
 * named fixture schemas, so this is its counterpart for the generated ones.
 */
export const runGold = async (gold: GoldRequest, rendered: Rendered, drawn: DrawnSchema, provider: IntentProvider): Promise<GoldRun> => {
  const set = CAPABILITY_SETS.find((s) => s.id === gold.capabilitySet);
  if (!set) throw new Error(`No capability set "${gold.capabilitySet}".`);
  const adapter = adapterAt(set, drawn.schema, gold.start);
  let request: ResolutionRequest | null = null;
  const recording: IntentProvider = {
    resolve: (sent, signal) => {
      request = structuredClone(sent);
      return provider.resolve(sent, signal);
    },
  };
  const cue = createGridCue({ adapter, provider: recording });
  const plan = await cue.propose(rendered.utterance);
  const { status } = cue.getState();
  return { verdict: judge(caseFor(gold, rendered), plan, status), plan, status, request };
};
