import type { AggregationSpec, ColumnKind, SortSpec, ViewOperation } from "gridcue";
import { type Core, type Ctx, colRef, columnOf, cue, listOf, rowsRef } from "./context";
import { filterCore } from "./filters";
import { literalMark } from "./literals";
import { type Marked, marked, type Piece } from "./pieces";

type Direction = "asc" | "desc";
type Flavor = "amount" | "day" | "alpha" | "generic";

const flavorOf = (kinds: readonly ColumnKind[]): Flavor => {
  if (kinds.every((k) => k === "number" || k === "currency" || k === "percent")) return "amount";
  if (kinds.every((k) => k === "date" || k === "datetime")) return "day";
  if (kinds.every((k) => k === "string" || k === "enum" || k === "boolean")) return "alpha";
  return "generic";
};

/** Words for a direction. "Z to A" and "descending" for text: "reverse alphabetical" would read as ascending. */
const DIRECTION_WORDS: Record<Flavor, Record<Direction, string[]>> = {
  amount: {
    desc: ["highest first", "largest first", "biggest first", "high to low", "descending", "desc", "from highest to lowest"],
    asc: ["lowest first", "smallest first", "low to high", "ascending", "asc", "from lowest to highest"],
  },
  day: {
    desc: ["newest first", "latest first", "most recent first", "descending", "newest to oldest", "desc"],
    asc: ["oldest first", "earliest first", "ascending", "oldest to newest", "asc"],
  },
  alpha: { desc: ["Z to A", "descending", "desc"], asc: ["A to Z", "alphabetically", "ascending", "asc"] },
  generic: { desc: ["descending", "desc"], asc: ["ascending", "asc"] },
};

/** One-word rankings that go before a column: "largest usage first". */
const RANK_WORDS: Partial<Record<Flavor, Record<Direction, string[]>>> = {
  amount: { desc: ["largest", "biggest", "highest"], asc: ["smallest", "lowest"] },
  day: { desc: ["newest", "latest"], asc: ["oldest", "earliest"] },
};

const kindOf = (ctx: Ctx, id: string): ColumnKind => columnOf(ctx, id).kind;

/** The sort levels in words, with one direction mark when every level goes the same way. */
const levelsOf = (ctx: Ctx, levels: readonly SortSpec[]): Piece[] => {
  const { r } = ctx;
  const first = levels[0] as SortSpec;
  if (levels.every((l) => l.direction === first.direction)) {
    const flavor = flavorOf(levels.map((l) => kindOf(ctx, l.columnId)));
    const cols = listOf(
      levels.map((l) => colRef(ctx, l.columnId, true)),
      "and",
      r,
    );
    const said = r.pick(DIRECTION_WORDS[flavor][first.direction]);
    const word = marked(said, { kind: "direction", direction: first.direction });
    // "Descending, not ascending": a reversal, written out.
    const flipped: Piece[] =
      levels.length === 1 && (said === "ascending" || said === "descending") && r.chance(0.2)
        ? [", ", cue(`not ${said === "descending" ? "ascending" : "descending"}`, "reversal")]
        : [];
    return [...cols, r.pick([" ", ", "]), word, ...flipped];
  }
  const items = levels.map((l): Piece[] => {
    const flavor = flavorOf([kindOf(ctx, l.columnId)]);
    return [colRef(ctx, l.columnId, true), " ", r.pick(DIRECTION_WORDS[flavor][l.direction])];
  });
  const sep = r.pick([", followed by ", ", and next ", ", with ties broken by "]);
  return items.flatMap((item, i) => (i === 0 ? item : [sep, ...item]));
};

const sortCore = (ctx: Ctx, sorts: readonly SortSpec[]): Core => {
  const { r } = ctx;
  const start = ctx.gold.start.sorts;
  const extends_ =
    start.length > 0 &&
    sorts.length > start.length &&
    start.every((s, i) => sorts[i]?.columnId === s.columnId && sorts[i]?.direction === s.direction);
  const levels = extends_ ? sorts.slice(start.length) : sorts;
  const L = () => levelsOf(ctx, levels);
  const rows = () => rowsRef(ctx);
  const rankable = levels.length === 1 && ["amount", "day"].includes(flavorOf([kindOf(ctx, (levels[0] as SortSpec).columnId)]));
  const instead = !extends_ && start.length > 0 && r.chance(0.3) ? [" ", cue("instead", "adds")] : [];
  const say = (): Piece[] => {
    if (extends_) {
      return r.pick([
        (): Piece[] => [cue("also", "adds"), " sort by ", ...L()],
        (): Piece[] => ["sort by ", ...L(), " ", cue("as well", "adds")],
        (): Piece[] => ["sort by ", ...L(), " ", cue("too", "adds")],
        (): Piece[] => [cue("also", "adds"), " order by ", ...L()],
      ])();
    }
    return [
      ...r.pick([
        (): Piece[] => [r.pick(["sort by ", "sort by ", "order by ", "rank by "]), ...L()],
        (): Piece[] => ["sort ", rows(), " by ", ...L()],
        (): Piece[] => ["list ", rows(), " by ", ...L()],
      ])(),
      ...instead,
    ];
  };
  const terse = (): Piece[] => {
    if (extends_) return [cue("also", "adds"), " by ", ...L()];
    const level = levels[0] as SortSpec;
    if (rankable && r.chance(0.4)) {
      const flavor = flavorOf([kindOf(ctx, level.columnId)]);
      const word = r.pick(RANK_WORDS[flavor]?.[level.direction] ?? ["highest"]);
      return [marked(word, { kind: "direction", direction: level.direction }), " ", colRef(ctx, level.columnId, true), " first"];
    }
    return r.weighted<() => Piece[]>([
      [() => L(), 1],
      [() => ["sorted by ", ...L()], 2],
      [() => ["by ", ...L()], 1],
    ])();
  };
  return {
    say: say(),
    see: extends_ ? undefined : ["the ", rows(), r.pick([" sorted by ", " ordered by ", " ranked by "]), ...L()],
    terse: terse(),
    noShow: true,
  };
};

const groupCore = (ctx: Ctx, ids: readonly string[]): Core => {
  const { r } = ctx;
  const start = ctx.gold.start.groupBy;
  const extends_ = start.length > 0 && ids.length > start.length && start.every((id, i) => ids[i] === id);
  const levels = extends_ ? ids.slice(start.length) : ids;
  const rows = () => rowsRef(ctx);
  const L = (): Piece[] => {
    const cols = levels.map((id) => colRef(ctx, id, true));
    if (levels.length === 2 && !extends_ && r.chance(0.4)) {
      // Inner first, outer last: "by site within tariff" groups by tariff, then site.
      const word = r.pick(["within", "inside", "in each", "per"]);
      return [cols[1] as Marked, " ", cue(word, "reversal"), " ", cols[0] as Marked];
    }
    return listOf(cols, "and", r);
  };
  const instead = !extends_ && start.length > 0 && r.chance(0.3) ? [" ", cue("instead", "adds")] : [];
  const say = (): Piece[] => {
    if (extends_) {
      return r.pick([
        (): Piece[] => [cue("also", "adds"), " group by ", ...L()],
        (): Piece[] => ["group by ", ...L(), " ", cue("as well", "adds")],
        (): Piece[] => ["group by ", ...L(), " ", cue("too", "adds")],
        (): Piece[] => [cue("also", "adds"), " group ", rows(), " by ", ...L()],
      ])();
    }
    return [
      ...r.pick([
        (): Piece[] => ["group by ", ...L()],
        (): Piece[] => ["group ", rows(), " by ", ...L()],
        (): Piece[] => ["group the ", rows(), " by ", ...L()],
        (): Piece[] => ["grouped by ", ...L()],
      ])(),
      ...instead,
    ];
  };
  return {
    say: say(),
    see: extends_ ? undefined : ["the ", rows(), " grouped by ", ...L()],
    terse: extends_ ? undefined : r.pick([(): Piece[] => ["grouped by ", ...L()], (): Piece[] => ["group by ", ...L()]])(),
    noShow: true,
  };
};

const columnList = (ctx: Ctx, ids: readonly string[]) => ({
  list: (): Piece[] =>
    listOf(
      ids.map((id) => colRef(ctx, id)),
      "and",
      ctx.r,
    ),
  word: ids.length > 1 ? "columns" : "column",
});

const hideCore = (ctx: Ctx, ids: readonly string[]): Core => {
  const { r } = ctx;
  const { list, word } = columnList(ctx, ids);
  return {
    say: r.pick([
      (): Piece[] => ["hide ", ...list()],
      (): Piece[] => ["hide the ", ...list(), ` ${word}`],
      (): Piece[] => ["drop the ", ...list(), ` ${word}`],
      (): Piece[] => ["remove the ", ...list(), ` ${word} from the view`],
      (): Piece[] => ["get rid of the ", ...list(), ` ${word}`],
      (): Piece[] => ["take the ", ...list(), ` ${word} out`],
      (): Piece[] => ["hide ", ...list(), " from view"],
    ])(),
    terse: r.pick([(): Piece[] => ["hide ", ...list()], (): Piece[] => ["no ", ...list(), ` ${word}`]])(),
  };
};

const showCore = (ctx: Ctx, ids: readonly string[]): Core => {
  const { r } = ctx;
  const { list, word } = columnList(ctx, ids);
  return {
    say: r.pick([
      (): Piece[] => ["unhide ", ...list()],
      (): Piece[] => ["show ", ...list(), " again"],
      (): Piece[] => ["show the hidden ", ...list(), ` ${word}`],
      (): Piece[] => ["bring back the ", ...list(), ` ${word}`],
      (): Piece[] => ["put the ", ...list(), ` ${word} back`],
      (): Piece[] => ["restore the ", ...list(), ` ${word}`],
    ])(),
  };
};

const orderCore = (ctx: Ctx, ids: readonly string[]): Core => {
  const { r } = ctx;
  const { list, word } = columnList(ctx, ids);
  const order = ids.length > 1 && r.chance(0.35) ? " in that order" : "";
  return {
    say: r.pick([
      (): Piece[] => ["put the ", ...list(), ` ${word} first${order}`],
      (): Piece[] => ["move the ", ...list(), ` ${word} to the front${order}`],
      (): Piece[] => ["bring the ", ...list(), ` ${word} to the front${order}`],
      (): Piece[] => ["put the ", ...list(), ` ${word} at the start${order}`],
      (): Piece[] => ["move the ", ...list(), ` ${word} to the left${order}`],
      (): Piece[] => ["show the ", ...list(), ` ${word} first${order}`],
    ])(),
    terse: [...list(), ` ${word} first${order}`],
  };
};

const pinCore = (ctx: Ctx, ids: readonly string[], position: "start" | "end" | "none"): Core => {
  const { r } = ctx;
  const { list, word } = columnList(ctx, ids);
  const side = position === "end" ? r.pick(["right", "right", "right", "end", "back"]) : r.pick(["left", "left", "left", "start", "front"]);
  return {
    say: r.pick([
      (): Piece[] => ["pin the ", ...list(), ` ${word} to the ${side}`],
      (): Piece[] => ["pin the ", ...list(), ` ${word} on the ${side}`],
      (): Piece[] => ["freeze the ", ...list(), ` ${word} at the ${side}`],
      (): Piece[] => ["keep the ", ...list(), ` ${word} pinned to the ${side}`],
    ])(),
    terse: ["pin ", ...list(), ` ${word} ${side}`],
  };
};

const totalCore = (ctx: Ctx, aggregations: readonly AggregationSpec[]): Core => {
  const { r } = ctx;
  const item = (a: AggregationSpec): Piece[] => {
    const col = colRef(ctx, a.columnId);
    switch (a.function) {
      case "sum":
        return [r.pick(["total ", "the total of ", "sum of ", "the sum of "]), col];
      case "avg":
        return [r.pick(["average ", "the average of ", "avg "]), col];
      case "min":
        return [r.pick(["minimum ", "the minimum of "]), col];
      case "max":
        return [r.pick(["maximum ", "the maximum of "]), col];
      case "count":
        return [r.pick(["count of ", "the number of "]), col];
    }
  };
  const L = (): Piece[] =>
    listOf(
      aggregations.map((a) => item(a)),
      "and",
      r,
    );
  return { say: [r.pick(["show ", "show ", "give me ", "get me "]), ...L()], see: L(), terse: L() };
};

const DENSITY_WORDS = {
  compact: ["compact", "compact", "dense", "tight"],
  comfortable: ["comfortable", "comfortable"],
  spacious: ["spacious", "spacious", "roomy", "airy"],
} as const;

const densityCore = (ctx: Ctx, density: "compact" | "comfortable" | "spacious"): Core => {
  const { r } = ctx;
  const w = () => r.pick(DENSITY_WORDS[density]);
  return {
    say: r.pick([
      (): Piece[] => [`${w()} view`],
      (): Piece[] => [`show ${w()} rows`],
      (): Piece[] => [`use ${w()} density`],
      (): Piece[] => [`make it ${w()}`],
      (): Piece[] => [`switch to ${w()} mode`],
      (): Piece[] => [`set the density to ${w()}`],
      (): Piece[] => [`go with ${w()} rows`],
    ])(),
    see: [r.pick([`a ${w()} view`, `the grid in ${w()} density`])],
    terse: r.pick([(): Piece[] => [`${w()} view`], (): Piece[] => [`${w()} mode`], (): Piece[] => [`density: ${w()}`]])(),
  };
};

const limitCore = (ctx: Ctx, count: number | null): Core => {
  const { r } = ctx;
  if (count === null) {
    const text = r.pick(["show every row", "show all rows", "remove the row limit", "remove the count", "show all of them again"]);
    return { say: [cue(text, "clear")], terse: [cue(r.pick(["no row limit", "no count", "all rows"]), "clear")] };
  }
  const sorted = ctx.gold.kind === "operations" ? ctx.gold.operations.find((o) => o.type === "sort.set") : undefined;
  const direction: Direction | undefined =
    (sorted && sorted.type === "sort.set" ? sorted.sorts[0]?.direction : undefined) ?? ctx.gold.start.sorts[0]?.direction;
  const n = () => literalMark(String(count), count, "count");
  const rank = (): string =>
    direction === "asc" ? r.pick(["smallest ", "smallest ", "bottom "]) : r.pick(["top ", "top ", "largest ", "biggest "]);
  const ranked = direction !== undefined && r.chance(0.65);
  const rows = () => rowsRef(ctx);
  const say = (): Piece[] =>
    ranked
      ? r.pick([
          (): Piece[] => ["show the ", rank(), n()],
          (): Piece[] => ["show the ", rank(), n(), " ", rows()],
          (): Piece[] => ["keep the ", rank(), n()],
          (): Piece[] => ["limit it to the ", rank(), n()],
          (): Piece[] => ["show only the ", rank(), n()],
        ])()
      : r.pick([
          (): Piece[] => ["show only the first ", n(), " rows"],
          (): Piece[] => ["limit it to ", n(), " rows"],
          (): Piece[] => ["show just ", n(), " rows"],
          (): Piece[] => ["cap it at ", n(), " rows"],
          (): Piece[] => ["show the first ", n(), " ", rows()],
        ])();
  return {
    say: say(),
    see: ranked ? [rank(), n(), " ", rows()] : ["the first ", n(), " ", rows()],
    terse: ranked
      ? [rank(), n()]
      : r.pick([(): Piece[] => ["first ", n()], (): Piece[] => [n(), " rows only"], (): Piece[] => ["just ", n()]])(),
  };
};

const clearCore = (ctx: Ctx, kind: "filter" | "sort" | "group"): Core => {
  const { r } = ctx;
  const WORDS = {
    filter: [
      "clear the filters",
      "clear all filters",
      "remove all filters",
      "drop every filter",
      "remove the filtering",
      "clear all filtering",
      "stop filtering",
    ],
    sort: ["clear the sort", "clear the sorting", "remove the sort", "remove all sorting", "unsort", "drop the sorting"],
    group: ["ungroup", "ungroup everything", "remove the grouping", "clear the grouping", "clear all groups", "stop grouping"],
  } as const;
  const TERSE = {
    filter: ["no more filters", "no filters"],
    sort: ["no sorting", "no sort"],
    group: ["no grouping", "ungrouped"],
  } as const;
  return { say: [cue(r.pick(WORDS[kind]), "clear")], terse: [cue(r.pick(TERSE[kind]), "clear")] };
};

const resetCore = (ctx: Ctx): Core => {
  const { r } = ctx;
  const say = r.pick([
    "reset the view",
    "reset everything",
    "reset to defaults",
    "go back to the default view",
    "start over",
    "put everything back to default",
    "undo all my changes",
    "wipe my changes",
    "reset all",
    "clear everything",
    "reset it all back to normal",
  ]);
  return { say: [cue(say, "reset")], terse: [cue(r.pick(["reset", "default view", "back to defaults", "start over"]), "reset")] };
};

/** How one gold operation is said, in the frames each mode needs. Throws `Decline` for wording grammar B does not trust. */
export const operationCore = (ctx: Ctx, op: ViewOperation): Core => {
  switch (op.type) {
    case "filter.add":
      return filterCore(ctx, op.predicate);
    case "filter.clear":
      return clearCore(ctx, "filter");
    case "sort.set":
      return op.sorts.length === 0 ? clearCore(ctx, "sort") : sortCore(ctx, op.sorts);
    case "group.set":
      return op.columnIds.length === 0 ? clearCore(ctx, "group") : groupCore(ctx, op.columnIds);
    case "columns.show":
      return showCore(ctx, op.columnIds);
    case "columns.hide":
      return hideCore(ctx, op.columnIds);
    case "columns.order":
      return orderCore(ctx, op.columnIds);
    case "columns.pin":
      return pinCore(ctx, op.columnIds, op.position);
    case "aggregation.set":
      return totalCore(ctx, op.aggregations);
    case "density.set":
      return densityCore(ctx, op.density);
    case "limit.set":
      return limitCore(ctx, op.count);
    case "view.reset":
      return resetCore(ctx);
  }
};
