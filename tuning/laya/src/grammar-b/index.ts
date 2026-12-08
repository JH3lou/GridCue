import { matchMentions, normalize, type ViewOperation } from "gridcue";
import type { Grammar, Rendered } from "../grammar";
import { placeClauses } from "../labeller";
import { CLAUSE_VERBS, type Core, type Ctx, Decline, type Mode, startsWithVerb, wrap } from "./context";
import { onlyCore, operationCore } from "./layout";
import { namerFor } from "./names";
import { assemble, type Part, type Piece, textOfPiece } from "./pieces";
import { rng } from "./random";
import { refusalPieces } from "./refusals";

/**
 * Grammar B renders the held-out phrasings. It is written from GridCue's request parsing and the questions Jev is
 * asked, not from grammar A. Each operation picks a mode (an instruction, a first-person need, a question, a terse
 * fragment or a chatty lead-in) and composes a frame, a column reference, a condition and a qualifier in it. A comma or
 * "and" joins two phrases only when the second starts with a verb GridCue splits at, so the Clause count equals the
 * operation count; every other pair gets a sentence break or "then". A pin, a density, a total and a count are read
 * only as a whole part, so they take no lead-in and sit between hard breaks.
 */

const MAX_UTTERANCE = 450;
/** How many times one gold is drawn again when a phrasing is declined. */
const ATTEMPTS = 6;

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

/**
 * Where the phrases go: the words between each pair, and whether a phrase starts a sentence. `hard` is a pair with a
 * phrase GridCue reads only as a whole part, which a comma or "and" must not join to another.
 */
const joinerFor = (ctx: Ctx, next: readonly Piece[], asked: boolean, hard: boolean): { joiner: string; capitalize: boolean } => {
  const { r } = ctx;
  if (asked) return { joiner: " ", capitalize: r.chance(0.85) };
  if (!hard && startsWithVerb(firstText(next))) {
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

const tailFor = (ctx: Ctx): string =>
  ctx.r.weighted<string>([
    ["", 60],
    [".", 33],
    ["!", 7],
  ]);

/** The operations said together: GridCue builds "show only a and b" as a show, a hide and an order from one ask. */
export const unitsOf = (operations: readonly ViewOperation[]): number[][] => {
  const units: number[][] = [];
  for (let i = 0; i < operations.length; i++) {
    const op = operations[i];
    const hide = operations[i + 1]?.type === "columns.hide";
    const order = operations[i + (hide ? 2 : 1)];
    if (op?.type === "columns.show" && order?.type === "columns.order" && order.columnIds.join() === op.columnIds.join()) {
      const unit = hide ? [i, i + 1, i + 2] : [i, i + 1];
      units.push(unit);
      i += unit.length - 1;
    } else units.push([i]);
  }
  return units;
};

/** The words of a phrase GridCue makes of a bare part ("compact view", "total usage") that follows a sort or grouping. */
const LEVEL_VERB = /\b(?:sort(?:ed)?|order(?:ed)?|group(?:ed)?)\s+by\b/;
const CLAUSE_VERB = new RegExp(`\\b(?:${CLAUSE_VERBS.join("|")})(?:ed)?\\b`);
const textOf = (pieces: readonly Piece[]): string => pieces.map(textOfPiece).join("");

/**
 * GridCue reads a part of three words or fewer with no verb ("compact view", "no totals", "usage over 5") right after
 * a sort or grouping as one more level of it ("then by advisor"), so no phrase may sit there.
 */
const absorbed = (before: readonly Piece[], next: readonly Piece[]): boolean => {
  const said = textOf(next)
    .replace(/[?.!]+$/, "")
    .trim()
    .toLowerCase();
  return LEVEL_VERB.test(textOf(before).toLowerCase()) && !CLAUSE_VERB.test(said) && said.split(/\s+/).length <= 3 && !startsWithVerb(said);
};

interface Item {
  unit: number[];
  core: Core;
  pieces: Piece[];
  also: string;
  /** True: the phrase is a question, and its mark is written after it, outside it. */
  asked: boolean;
}

/**
 * GridCue's Mentions drop a name that two columns or values share, or that runs into the name beside it ("supply kind"
 * and "supply line"). Every name the rendering marks must be one GridCue finds, or the phrasing is declined.
 */
const namesAreFound = (ctx: Ctx, rendered: Rendered, input: ReturnType<typeof normalize>): void => {
  const exposed = ctx.drawn.schema.columns.filter((c) => c.sensitivity !== "restricted" && c.exposeToProvider !== false);
  const found = matchMentions(input.clauses, exposed, { rowNoun: ctx.drawn.schema.rowNoun });
  const placed = placeClauses(rendered.utterance, { utterance: input.text, clauses: input.clauses });
  const seen = found.flatMap((m) => {
    const offsets = placed.get(m.clauseIndex)?.offsets;
    const start = offsets?.[m.start];
    const end = offsets?.[m.end - 1];
    return start === undefined || end === undefined ? [] : [{ start, end: end + 1, columnId: m.columnId, valueId: m.valueId }];
  });
  for (const span of rendered.spans) {
    for (const c of span.columns) {
      if (!seen.some((m) => m.valueId === undefined && m.columnId === c.columnId && m.start < c.range.end && m.end > c.range.start)) {
        throw new Decline(`GridCue does not find the column named at ${c.range.start}`);
      }
    }
    for (const v of span.values) {
      if (!seen.some((m) => m.valueId !== undefined && m.columnId === v.columnId && m.start < v.range.end && m.end > v.range.start)) {
        throw new Decline(`GridCue does not find the value named at ${v.range.start}`);
      }
    }
  }
};

const build = (ctx: Ctx): Rendered => {
  const { gold, r } = ctx;
  if (gold.kind === "unsupported" || gold.kind === "not-request") {
    const pieces = refusalPieces(ctx, gold);
    const asked = lastText(pieces).endsWith("?");
    const refusal = assemble([{ pieces, operationIndex: null, joiner: "", capitalize: r.chance(0.6) }], asked ? "" : tailFor(ctx));
    // A name that ends in a word GridCue splits at ("group" before "on") would cut the words in two.
    if (normalize(refusal.utterance).clauses.length !== 1) throw new Decline("GridCue splits the Utterance");
    return refusal;
  }
  const ops = gold.operations;
  const units = unitsOf(ops);
  // A request with a clear among its operations says them in gold order: GridCue applies a clear where it stands.
  const clears = ops.some(
    (op) =>
      op.type === "filter.clear" ||
      op.type === "view.reset" ||
      (op.type === "sort.set" && op.sorts.length === 0) ||
      (op.type === "group.set" && op.columnIds.length === 0) ||
      (op.type === "limit.set" && op.count === null) ||
      (op.type === "aggregation.set" && op.aggregations.length === 0) ||
      (op.type === "columns.pin" && op.position === "none"),
  );
  // Shows, hides and pins change the order of the visible columns, and one column's may undo another's, so two of them
  // stay in gold order too.
  const columnChanges = ops.filter((op) => op.type === "columns.show" || op.type === "columns.hide" || op.type === "columns.pin");
  // A count keeps the first rows of the new view, so GridCue reads it only as the request's last change (ADR 0027).
  const counts = ops.some((op) => op.type === "limit.set" && op.count !== null);
  const fixedOrder = clears || counts || columnChanges.length > 1;
  const order = units.length > 1 && !fixedOrder && r.chance(0.2) ? r.shuffled(units) : units;
  // A new filter replaces the view's filters unless its part says to keep them (ADR 0017), so the request's first
  // filtering part says "also" whenever the gold keeps what the view has.
  const keeping =
    gold.start.filters !== null &&
    gold.start.filters.children.length > 0 &&
    !ops.some((op) => op.type === "filter.clear" || op.type === "view.reset");
  const firstFilter = keeping ? order.find((unit) => ops[unit[0] as number]?.type === "filter.add")?.[0] : undefined;
  // A pin or a total of a column the view hides: GridCue shows it first, which gold doesn't, or says later.
  const shown = new Set(gold.start.visibleColumnIds);
  for (const op of ops) {
    if (op.type === "columns.show") for (const id of op.columnIds) shown.add(id);
    const named = op.type === "columns.pin" && op.position !== "none" ? op.columnIds : [];
    if (named.some((id) => !shown.has(id))) throw new Decline("a pin of a hidden column, with no show before it");
    // GridCue shows the column of a total itself, and drops a total that comes after a show of the same column.
    if (op.type === "aggregation.set" && op.aggregations.some((a) => !gold.start.visibleColumnIds.includes(a.columnId))) {
      throw new Decline("a total of a hidden column");
    }
  }
  const items: Item[] = [];
  order.forEach((unit, k) => {
    const index = unit[0] as number;
    const op = ops[index];
    if (!op) throw new Decline("no operation");
    ctx.keepFilters = index === firstFilter;
    const core: Core =
      unit.length > 1
        ? onlyCore(
            ctx,
            (op as Extract<ViewOperation, { type: "columns.show" }>).columnIds,
            index,
            unit.length === 3 ? index + 1 : undefined,
            index + unit.length - 1,
          )
        : operationCore(ctx, op);
    const also = index === firstFilter ? r.pick(["also ", "also ", "now also "]) : "";
    const mode = pickMode(ctx, k === 0);
    const wrapped = wrap(ctx, core, mode, also);
    const asked = lastText(wrapped) === "?";
    items.push({ unit, core, pieces: asked ? wrapped.slice(0, -1) : wrapped, also, asked });
  });
  // A pin list may run on into a part that starts with a column ("pin rate" before "cleared is empty"): GridCue asks.
  const runsOn = (before: Item, item: Item): boolean => {
    const first = item.pieces.find((piece) => textOfPiece(piece) !== "");
    return (
      ops[before.unit[0] as number]?.type === "columns.pin" && typeof first === "object" && first.marks.some((m) => m.kind === "column")
    );
  };
  const clash = (before: Item, item: Item): boolean => absorbed(before.pieces, item.pieces) || runsOn(before, item);
  // Keep a phrase GridCue would take as a level of the sort or grouping before it out of that place.
  for (let pass = 0; pass <= items.length; pass++) {
    const at = items.findIndex((item, k) => k > 0 && clash(items[k - 1] as Item, item));
    if (at < 0) break;
    const item = items[at] as Item;
    if (!item.core.bare) {
      // Say it as an instruction, which has a verb.
      const again = wrap(ctx, item.core, "imperative", item.also);
      if (clash(items[at - 1] as Item, { ...item, pieces: again })) throw new Decline("a short phrase after a sort");
      item.pieces = again;
      item.asked = false;
    } else if (!fixedOrder) {
      [items[at - 1], items[at]] = [items[at] as Item, items[at - 1] as Item];
    } else throw new Decline("a bare phrase after a sort, with the order fixed");
  }
  const parts: Part[] = [];
  let asks = false;
  let previousBare = false;
  items.forEach((item, k) => {
    const { asked } = item;
    const place = k === 0 ? { joiner: "", capitalize: r.chance(0.6) } : joinerFor(ctx, item.pieces, asks, previousBare || !!item.core.bare);
    parts.push({ pieces: item.pieces, operationIndex: item.unit[0] as number, suffix: asked ? "?" : "", ...place });
    asks = asked;
    previousBare = !!item.core.bare;
  });
  const rendered = assemble(parts, asks ? "" : tailFor(ctx));
  // A name that ends in a word GridCue splits at ("consumer group" before "descending") would cut a phrase in two.
  const input = normalize(rendered.utterance);
  if (input.clauses.length !== items.length) throw new Decline("GridCue splits the Utterance differently");
  namesAreFound(ctx, rendered, input);
  return rendered;
};

export const grammarB: Grammar = {
  name: "b",
  render(gold, drawn, rand) {
    const r = rng(rand);
    const ctx: Ctx = { drawn, gold, r, namer: namerFor(drawn), lower: r.chance(0.7) };
    // A name GridCue doesn't find, or a split in the wrong place, is another draw of the same sequence away.
    for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
      try {
        const rendered = build(ctx);
        return rendered.utterance.length > MAX_UTTERANCE ? undefined : rendered;
      } catch (error) {
        if (!(error instanceof Decline)) throw error;
      }
    }
    return undefined;
  },
};
