import type { ColumnDescriptor, FilterPredicate, Scalar } from "gridcue";
import { type Core, type Ctx, colRef, Decline, groupRef, listOf, rowsRef, valueRef } from "./context";
import { amountText, type Comparison, comparison, literalMark, range, type Steady, steadyStyle } from "./literals";
import type { Marked, Piece } from "./pieces";

/** How the words before a condition's noun go: "with" ("with a tariff of flat"), or "has" ("having" and "that have"). */
type Frame = "with" | "has";

/**
 * How a condition can be fitted into a request: after "where", after "with" or "having", before the rows, or as a whole
 * instruction.
 */
interface Forms {
  /** A full clause: "usage is over 5,000". */
  cond: () => Piece[];
  /**
   * What follows "with", "having" or "that have". "Having a X" is GridCue's own "X is not empty", so a condition on
   * a value says "a X of ..." after "with" alone.
   */
  withs: (frame: Frame) => Piece[];
  /** What goes before the rows: "flat tariff". */
  pre?: () => Piece[];
  /** Whole instructions that don't fit the frames: "hide the flat ones". */
  say?: Array<() => Piece[]>;
  /** The places in `say` of the instructions that start with "hide". */
  sayHides?: readonly number[];
  /** The frames `withs` can follow. Left out: both. */
  frames?: readonly Frame[];
  /** True: GridCue reads the condition with its own code, so the words beside it are only ones it places. */
  codeRead?: boolean;
  /** True: a fragment of "withs" and "only" is not read ("a tariff only"). */
  noWithTerse?: boolean;
  /** True: the rows are named by the Row Noun alone, and no question starts with "which" (quoted text's own rules). */
  quoted?: boolean;
}

const selection = (ctx: Ctx, f: Forms): Core => {
  const { r } = ctx;
  const frames = f.frames ?? (["with", "has"] as const);
  const rows = (): Marked => rowsRef(ctx, f.quoted);
  const rowsPhrase = (): Piece[] => {
    const choice = r.weighted([
      ["pre", f.pre ? 3 : 0],
      ["with", 5],
      ["cond", 3],
    ] as const);
    const det = r.chance(0.25) ? r.pick(["the ", "all ", "all the "]) : "";
    if (choice === "pre" && f.pre) return [det, ...f.pre(), " ", rows()];
    if (choice === "with") {
      const frame = r.pick(frames);
      return [det, rows(), " ", r.pick(frame === "with" ? ["with "] : ["having ", "that have "]), ...f.withs(frame)];
    }
    return [det, rows(), r.pick([" where ", " whose "]), ...f.cond()];
  };
  // "To" is no word GridCue places beside a filter it reads itself.
  const verb = r.pick([
    "show ",
    "show ",
    "display ",
    "list ",
    "keep ",
    "keep only ",
    "find ",
    "include only ",
    ...(f.codeRead ? [] : ["filter to "]),
  ]);
  // "Also hide the flat ones" says "also" of the hiding, so the filters would still be replaced: another way keeps them.
  const sayings = (f.say ?? []).filter((_, i) => !(ctx.keepFilters && f.sayHides?.includes(i)));
  const said: Piece[] | undefined = sayings.length > 0 && r.chance(0.25) ? (r.pick(sayings)() as Piece[]) : undefined;
  const say = said ?? [verb, ...rowsPhrase()];
  const tersely = r.pick([() => f.cond(), ...(f.noWithTerse ? [] : [() => [...f.withs(r.pick(frames)), " only"]]), () => rowsPhrase()]);
  return {
    say,
    see: rowsPhrase(),
    // The question's own "have" is a "has" frame: "which meters have a tariff of flat" would read as "has a tariff".
    ...(f.quoted ? {} : { ask: [f.codeRead ? "which " : r.pick(["which ", "what "]), rows(), " have ", ...f.withs("has")] }),
    terse: tersely(),
    ...(f.codeRead ? { codeRead: true } : {}),
  };
};

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const AMOUNT_KINDS = new Set(["number", "currency", "percent"]);

const isRange = (v: unknown): v is { min: Scalar; max: Scalar } =>
  typeof v === "object" && v !== null && !Array.isArray(v) && "min" in v && "max" in v;

/** The quotes around text, which are part of the literal. GridCue reads the text between them. */
const quoted = (text: string): Marked => {
  if (text.includes('"')) throw new Decline("text with a quote");
  return literalMark(`"${text}"`, text, "value");
};

const missingForms = (ctx: Ctx, column: ColumnDescriptor, empty: boolean): Forms => {
  const { r } = ctx;
  const c = () => colRef(ctx, column.id);
  return empty
    ? {
        cond: () => [c(), r.pick([" is empty", " is blank", " is missing"])],
        withs: () => ["no ", c()],
        codeRead: true,
      }
    : {
        cond: () => [c(), r.pick([" is not empty", " is not blank", " isn't empty"])],
        // "Having a X" is the form GridCue reads: after "with" it would not be read.
        withs: () => {
          const name = c();
          return [/^[aeiou]/i.test(name.text) ? "an " : "a ", name];
        },
        frames: ["has"],
        codeRead: true,
        noWithTerse: true,
      };
};

const enumForms = (ctx: Ctx, column: ColumnDescriptor, p: FilterPredicate): Forms => {
  const { r } = ctx;
  const c = () => colRef(ctx, column.id);
  const one = (id: string) => () => valueRef(ctx, column.id, id);
  if (p.operator === "eq" && typeof p.value === "string") {
    const v = one(p.value);
    return {
      cond: () => [c(), r.pick([" is ", " is ", " equals "]), v()],
      withs: (frame) =>
        r.pick([
          () => [c(), " ", v()],
          ...(frame === "with" ? [() => ["a ", c(), " of ", v()]] : []),
          () => [v(), " as ", c()],
        ])() as Piece[],
      pre: () => [v()],
      say: [() => ["only the ", v(), " ones"], () => ["just the ", v(), " ", rowsRef(ctx)]],
    };
  }
  if (p.operator === "neq" && typeof p.value === "string") {
    const v = one(p.value);
    return {
      cond: () => [c(), r.pick([" is not ", " isn't "]), v()],
      withs: (frame) => r.pick([() => [c(), " other than ", v()], ...(frame === "with" ? [() => ["a ", c(), " that isn't ", v()]] : [])])(),
      pre: () => ["non-", v()],
      say: [
        () => ["hide the ", v(), " ones"],
        () => ["exclude ", v(), " ", rowsRef(ctx)],
        () => ["drop the ", v(), " ", rowsRef(ctx)],
        () => ["everything except ", v()],
      ],
      sayHides: [0],
    };
  }
  if (p.operator === "in" && Array.isArray(p.value)) {
    const ids = [...new Set(p.value.filter((x): x is string => typeof x === "string"))];
    if (ids.length === 0) throw new Decline("empty in list");
    if (ids.length === 1) return enumForms(ctx, column, { ...p, operator: "eq", value: ids[0] as string });
    const items = (): Piece[] => {
      const group = r.chance(0.6) ? groupRef(ctx, column.id, ids) : undefined;
      return group
        ? [group]
        : listOf(
            ids.map((id) => valueRef(ctx, column.id, id)),
            "or",
            r,
          );
    };
    return {
      cond: () => [c(), r.pick([" is ", " is one of ", " is either "]), ...items()],
      withs: (frame) => r.pick([() => [c(), " ", ...items()], ...(frame === "with" ? [() => ["a ", c(), " of ", ...items()]] : [])])(),
      pre: () => items(),
      say: [() => ["only the ", ...items(), " ones"]],
    };
  }
  if (p.operator === "isEmpty" || p.operator === "isNotEmpty") return missingForms(ctx, column, p.operator === "isEmpty");
  throw new Decline(`enum ${p.operator}`);
};

const booleanForms = (ctx: Ctx, column: ColumnDescriptor, p: FilterPredicate): Forms => {
  const { r } = ctx;
  const c = () => colRef(ctx, column.id);
  if (p.operator !== "eq" || typeof p.value !== "boolean") throw new Decline("boolean operator");
  const on = p.value;
  const word = () => {
    const text = r.pick(on ? ["true", "yes"] : ["false", "no"]);
    return literalMark(text, on, "value");
  };
  const flag = (): Piece[] => {
    const name = c();
    // "The prepaid flag flag" would say it twice.
    return /flag$/i.test(name.text) ? [name] : ["the ", name, " flag"];
  };
  return on
    ? {
        cond: () => [c(), " is ", word()],
        withs: () => r.pick([() => [c()], () => [...flag(), " on"], () => [c(), " turned on"]])(),
        pre: () => [c()],
      }
    : {
        cond: () => [c(), " is ", word()],
        withs: () => r.pick([() => ["no ", c()], () => [c(), " turned off"], () => [...flag(), " off"]])(),
        pre: () => ["non-", c()],
        say: [() => ["hide the ", c(), " ones"]],
        sayHides: [0],
      };
};

const stringForms = (ctx: Ctx, column: ColumnDescriptor, p: FilterPredicate): Forms => ({
  ...stringFormsOf(ctx, column, p),
  codeRead: true,
  ...(p.operator === "isEmpty" || p.operator === "isNotEmpty" ? {} : { quoted: true }),
});

const stringFormsOf = (ctx: Ctx, column: ColumnDescriptor, p: FilterPredicate): Forms => {
  const { r } = ctx;
  const c = () => colRef(ctx, column.id);
  if (p.operator === "isEmpty" || p.operator === "isNotEmpty") return missingForms(ctx, column, p.operator === "isEmpty");
  if (p.operator === "in" && Array.isArray(p.value)) {
    const texts = [...new Set(p.value.filter((x): x is string => typeof x === "string"))];
    if (texts.length === 0) throw new Decline("empty in list");
    const items = () =>
      listOf(
        texts.map((t) => quoted(t)),
        "or",
        r,
      );
    return {
      cond: () => [c(), r.pick([" is one of ", " is either ", " is "]), ...items()],
      withs: () => [c(), " of ", ...items()],
    };
  }
  if (typeof p.value !== "string") throw new Decline("string value");
  const text = p.value;
  const q = () => quoted(text);
  switch (p.operator) {
    case "eq":
      return {
        cond: () => [c(), r.pick([" is exactly ", " equals ", " = "]), q()],
        withs: () => [c(), r.pick([" exactly ", " equal to "]), q()],
      };
    case "neq":
      return { cond: () => [c(), r.pick([" is not ", " isn't "]), q()], withs: () => [c(), " other than ", q()] };
    case "contains":
      return {
        cond: () => [c(), r.pick([" contains ", " includes "]), q()],
        withs: () => r.pick([() => [c(), " containing ", q()], () => [c(), " matching ", q()]])(),
      };
    case "startsWith":
      return {
        cond: () => [c(), r.pick([" starts with ", " begins with "]), q()],
        withs: () => [c(), r.pick([" starting with ", " beginning with "]), q()],
      };
    default:
      throw new Decline(`string ${p.operator}`);
  }
};

const COMPARISONS: ReadonlySet<string> = new Set(["eq", "neq", "gt", "gte", "lt", "lte"]);

const orderedForms = (ctx: Ctx, column: ColumnDescriptor, p: FilterPredicate): Forms => {
  const { r } = ctx;
  const date = column.kind === "date";
  const c = () => colRef(ctx, column.id);
  if (p.operator === "isEmpty" || p.operator === "isNotEmpty") return missingForms(ctx, column, p.operator === "isEmpty");
  const lit = (v: Scalar, role: "value" | "min" | "max", steady?: Steady): Marked => {
    if (date) {
      if (typeof v !== "string" || !ISO_DAY.test(v)) throw new Decline("not a plain day");
      return literalMark(v, v, role);
    }
    if (typeof v !== "number") throw new Decline("not a number");
    return literalMark(amountText(column.kind, v, r, steady), v, role);
  };
  if (p.operator === "between" && isRange(p.value)) {
    const { min, max } = p.value;
    const spell = () => {
      const steady = steadyStyle(r);
      return range(lit(min, "min", steady), lit(max, "max", steady));
    };
    return {
      cond: () => [c(), " is ", ...spell()],
      withs: () => [c(), " ", ...spell()],
    };
  }
  if (!COMPARISONS.has(p.operator) || p.value === undefined || typeof p.value === "object") throw new Decline(`ordered ${p.operator}`);
  const op = p.operator as Comparison;
  const value = p.value;
  return {
    cond: () => [c(), " is ", ...comparison(op, date, lit(value, "value"), r, true)],
    withs: () => [c(), " ", ...comparison(op, date, lit(value, "value"), r)],
  };
};

/** How a `filter.add` says what it keeps, fitted into the frames of every mode. */
export const filterCore = (ctx: Ctx, p: FilterPredicate): Core => {
  const column = ctx.drawn.schema.columns.find((c) => c.id === p.columnId);
  if (!column) throw new Decline("unknown column");
  if (column.kind === "datetime") throw new Decline("a datetime has a time GridCue cannot read as a literal");
  const forms = (() => {
    switch (column.kind) {
      case "enum":
        return enumForms(ctx, column, p);
      case "boolean":
        return booleanForms(ctx, column, p);
      case "string":
        return stringForms(ctx, column, p);
      case "date":
        return { ...orderedForms(ctx, column, p), codeRead: true };
      default:
        // A courtesy after an amount is a word GridCue doesn't read, and asks about the amount.
        if (AMOUNT_KINDS.has(column.kind)) return { ...orderedForms(ctx, column, p), codeRead: true };
        throw new Decline(`kind ${column.kind}`);
    }
  })();
  return selection(ctx, forms);
};
