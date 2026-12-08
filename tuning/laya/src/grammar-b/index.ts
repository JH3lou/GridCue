import type { Grammar, Rendered } from "../grammar";
import { type Ctx, Decline, type Mode, startsWithVerb, wrap } from "./context";
import { operationCore } from "./layout";
import { namerFor } from "./names";
import { assemble, type Part, type Piece, textOfPiece } from "./pieces";
import { rng } from "./random";
import { refusalPieces } from "./refusals";

/**
 * Grammar B renders the held-out phrasings. It is written from GridCue's request parsing and the questions Jev is
 * asked, not from grammar A. Each operation picks a mode (an instruction, a first-person need, a question, a terse
 * fragment or a chatty lead-in) and composes a frame, a column reference, a condition and a qualifier in it. A comma or
 * "and" joins two phrases only when the second starts with a verb GridCue splits at, so the Clause count equals the
 * operation count; every other pair gets a sentence break or "then".
 */

const MAX_UTTERANCE = 450;

const lastText = (pieces: readonly Piece[]): string => textOfPiece(pieces[pieces.length - 1] ?? "");
const firstText = (pieces: readonly Piece[]): string => textOfPiece(pieces.find((p) => textOfPiece(p) !== "") ?? "");

const pickMode = (ctx: Ctx, first: boolean): Mode =>
  ctx.r.weighted<Mode>([
    ["imperative", 36],
    ["need", 18],
    ["question", 16],
    ["terse", 14],
    ["chatty", first ? 16 : 0],
  ]);

/** Where the phrases go: the words between each pair, and whether a phrase starts a sentence. */
const joinerFor = (ctx: Ctx, previous: readonly Piece[], next: readonly Piece[]): { joiner: string; capitalize: boolean } => {
  const { r } = ctx;
  if (lastText(previous).endsWith("?")) return { joiner: " ", capitalize: r.chance(0.85) };
  if (startsWithVerb(firstText(next))) {
    const joiner = r.weighted<string>([
      [", ", 30],
      [" and ", 25],
      [". ", 15],
      ["; ", 10],
      [", then ", 12],
      [" then ", 8],
    ]);
    return { joiner, capitalize: joiner === ". " && r.chance(0.85) };
  }
  const joiner = r.weighted<string>([
    [". ", 45],
    ["; ", 20],
    [", then ", 20],
    [" then ", 15],
  ]);
  return { joiner, capitalize: joiner === ". " && r.chance(0.85) };
};

const tailFor = (ctx: Ctx, last: readonly Piece[]): string =>
  lastText(last).endsWith("?")
    ? ""
    : ctx.r.weighted<string>([
        ["", 60],
        [".", 33],
        ["!", 7],
      ]);

const build = (ctx: Ctx): Rendered => {
  const { gold, r } = ctx;
  if (gold.kind === "unsupported" || gold.kind === "not-request") {
    const pieces = refusalPieces(ctx, gold);
    return assemble([{ pieces, operationIndex: null, joiner: "", capitalize: r.chance(0.6) }], tailFor(ctx, pieces));
  }
  const indices = gold.operations.map((_, i) => i);
  // Most requests say their operations in order; some don't.
  const order = indices.length > 1 && r.chance(0.2) ? r.shuffled(indices) : indices;
  const parts: Part[] = [];
  let previous: Piece[] = [];
  order.forEach((index, k) => {
    const op = gold.operations[index];
    if (!op) throw new Decline("no operation");
    const pieces = wrap(ctx, operationCore(ctx, op), pickMode(ctx, k === 0));
    const place = k === 0 ? { joiner: "", capitalize: r.chance(0.6) } : joinerFor(ctx, previous, pieces);
    parts.push({ pieces, operationIndex: index, ...place });
    previous = pieces;
  });
  return assemble(parts, tailFor(ctx, previous));
};

export const grammarB: Grammar = {
  name: "b",
  render(gold, drawn, rand) {
    const r = rng(rand);
    const ctx: Ctx = { drawn, gold, r, namer: namerFor(drawn), lower: r.chance(0.7) };
    try {
      const rendered = build(ctx);
      return rendered.utterance.length > MAX_UTTERANCE ? undefined : rendered;
    } catch (error) {
      if (error instanceof Decline) return undefined;
      throw error;
    }
  },
};
