import type { ViewOperation } from "gridcue";
import type { GoldRequest, OperationsGold, ResetGold } from "../gold";
import type { GoldSpan, Grammar, Rendered } from "../grammar";
import { nameBookOf } from "./names";
import { fusedFilters, topN, type Unit, unitFor } from "./operations";
import { refusalUnit } from "./others";
import { diceOf, type Env, shiftSpan, startsLikeVerb } from "./phrase";

/** The verbs GridCue splits a request at. A unit that starts with one can follow a comma or "and" and still be its own Clause. */

/** Words that are not the first of an instruction's own verbs but may lead it. */
const LEAD_INS = [
  ["", 62],
  ["please ", 12],
  ["can you ", 8],
  ["could you ", 4],
  ["ok ", 3],
  ["now ", 4],
  ["hey ", 2],
  ["just ", 5],
] as const;

const MAX_LENGTH = 490;

/** What an operation changes, for deciding which can swap places in the text. */
const classOf = (op: ViewOperation): string => op.type.split(".")[0] as string;

/** The operations as units: some neighbours are fused into one clause, as a User would write them. */
const unitsFor = (env: Env, gold: OperationsGold | ResetGold): Unit[] | undefined => {
  const { dice } = env;
  const ops = gold.operations as ViewOperation[];
  const units: Unit[] = [];
  for (let i = 0; i < ops.length; ) {
    const op = ops[i] as ViewOperation;
    const next = ops[i + 1];
    if (op.type === "sort.set" && next?.type === "limit.set" && dice.chance(0.3)) {
      const fused = topN(env, op, i, next, i + 1);
      if (fused) {
        units.push(fused);
        i += 2;
        continue;
      }
    }
    if (op.type === "filter.add" && next?.type === "filter.add" && dice.chance(0.15)) {
      const third = ops[i + 2];
      const run = third?.type === "filter.add" && dice.chance(0.5) ? [op, next, third] : [op, next];
      const fused = fusedFilters(
        env,
        run.map((o, k) => ({ op: o, index: i + k })),
      );
      if (fused) {
        units.push(fused);
        i += run.length;
        continue;
      }
    }
    const unit = unitFor(env, op, i, gold.start);
    if (!unit) return undefined;
    units.push(unit);
    i++;
  }
  // Operations of different kinds may be said in either order, unless a count depends on a sort.
  if (units.length > 1 && !ops.some((o) => o.type === "limit.set") && dice.chance(0.25)) {
    const at = dice.below(units.length - 1);
    const [a, b] = [units[at] as Unit, units[at + 1] as Unit];
    const [ia, ib] = [a.spans[0]?.operationIndex, b.spans[0]?.operationIndex];
    if (a.spans.length === 1 && b.spans.length === 1 && ia != null && ib != null) {
      if (classOf(ops[ia] as ViewOperation) !== classOf(ops[ib] as ViewOperation)) [units[at], units[at + 1]] = [b, a];
    }
  }
  return units;
};

/** How the next unit follows the one before it. */
const connective = (env: Env, next: Unit): string => {
  const { dice } = env;
  if (startsLikeVerb(next.text)) {
    return dice.weighted([
      [", ", 28],
      [" and ", 34],
      [", and ", 8],
      [". ", 14],
      ["; ", 5],
      [", then ", 8],
      [" then ", 3],
    ] as const);
  }
  return dice.weighted([
    [", then ", 40],
    [" then ", 15],
    [". ", 30],
    ["; ", 15],
  ] as const);
};

/** Joins units into one utterance and moves each span to where its words ended up. */
const assemble = (env: Env, units: Unit[], gold: GoldRequest): Rendered => {
  const { dice } = env;
  const picked = dice.weighted(LEAD_INS);
  // "Can you only …" and "just only …" don't read; a unit that leads with its own lead-in word takes none.
  const lead = /^(?:only|just|also|now|then|and|add)\b/i.test(units[0]?.text ?? "") && picked !== "" && picked !== "please " ? "" : picked;
  const sentenceCase = dice.chance(0.35);
  let text: string = lead;
  const spans: GoldSpan[] = [];
  units.forEach((unit, i) => {
    if (i > 0) text += connective(env, unit);
    const at = text.length;
    text += unit.text;
    for (const span of unit.spans) spans.push(shiftSpan(span, at));
  });
  const ending =
    lead === "can you " || lead === "could you "
      ? dice.weighted([
          ["?", 60],
          ["", 25],
          [".", 15],
        ] as const)
      : dice.weighted([
          ["", 55],
          [".", 38],
          ["!", 2],
          [" please", 5],
        ] as const);
  text += ending;
  if (sentenceCase) text = text.replace(/^[a-z]/, (c) => c.toUpperCase()).replace(/\. ([a-z])/g, (_m, c: string) => `. ${c.toUpperCase()}`);
  const ordered =
    gold.kind === "operations" || gold.kind === "reset"
      ? [...spans].sort((a, b) => (a.operationIndex ?? 0) - (b.operationIndex ?? 0))
      : spans;
  return { utterance: text, spans: ordered };
};

export const grammarA: Grammar = {
  name: "a",
  render(gold, drawn, rand) {
    const dice = diceOf(rand);
    const env: Env = { dice, names: nameBookOf(drawn.schema), proper: dice.chance(0.25) };
    const units = gold.kind === "operations" || gold.kind === "reset" ? unitsFor(env, gold) : [refusalUnit(env, gold)];
    if (!units || units.length === 0) return undefined;
    const rendered = assemble(env, units, gold);
    if (rendered.utterance.length > MAX_LENGTH) return undefined;
    return rendered;
  },
};
