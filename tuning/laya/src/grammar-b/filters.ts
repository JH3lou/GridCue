import type { ColumnDescriptor, FilterPredicate, Scalar } from "gridcue";
import { type Core, type Ctx, colRef, Decline, groupRef, listOf, rowsRef, valueRef } from "./context";
import { amountText, type Comparison, comparison, literalMark, range } from "./literals";
import type { Marked, Piece } from "./pieces";

/** How a condition can be fitted into a request: after "where", after "with", before the rows, or as a whole instruction. */
interface Forms {
  /** A full clause: "usage is over 5,000". */
  cond: () => Piece[];
  /** What follows "with": "usage over 5,000", "no installer". */
  withs: () => Piece[];
  /** What goes before the rows: "flat tariff". */
  pre?: () => Piece[];
  /** Whole instructions that don't fit the frames: "hide the flat ones". */
  say?: Array<() => Piece[]>;
}

const selection = (ctx: Ctx, f: Forms): Core => {
  const { r } = ctx;
  const rowsPhrase = (): Piece[] => {
    const choice = r.weighted([
      ["pre", f.pre ? 3 : 0],
      ["with", 5],
      ["cond", 3],
    ] as const);
    const det = r.chance(0.25) ? r.pick(["the ", "all ", "all the "]) : "";
    if (choice === "pre" && f.pre) return [det, ...f.pre(), " ", rowsRef(ctx)];
    if (choice === "with") return [det, rowsRef(ctx), r.pick([" with ", " having ", " that have "]), ...f.withs()];
    return [det, rowsRef(ctx), r.pick([" where ", " whose "]), ...f.cond()];
  };
  const verb = r.pick(["show ", "show ", "display ", "list ", "keep ", "keep only ", "filter to ", "find ", "include only "]);
  const say = f.say && r.chance(0.25) ? (r.pick(f.say)() as Piece[]) : [verb, ...rowsPhrase()];
  const tersely = r.pick([() => f.cond(), () => [...f.withs(), " only"], () => rowsPhrase()]);
  return {
    say,
    see: rowsPhrase(),
    ask: [r.pick(["which ", "what "]), rowsRef(ctx), " have ", ...f.withs()],
    terse: tersely(),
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
        cond: () => [c(), r.pick([" is empty", " is blank", " is missing", " is not set", " has no value"])],
        withs: () => r.pick([() => ["no ", c()], () => ["an empty ", c()], () => ["a missing ", c()], () => [c(), " blank"]])(),
      }
    : {
        cond: () => [c(), r.pick([" is filled in", " is not empty", " is set", " is not blank"])],
        withs: () => r.pick([() => ["a ", c()], () => ["some ", c()], () => ["any ", c()], () => [c(), " on record"]])(),
      };
};

const enumForms = (ctx: Ctx, column: ColumnDescriptor, p: FilterPredicate): Forms => {
  const { r } = ctx;
  const c = () => colRef(ctx, column.id);
  const one = (id: string) => () => valueRef(ctx, column.id, id);
  if (p.operator === "eq" && typeof p.value === "string") {
    const v = one(p.value);
    return {
      cond: () => [c(), r.pick([" is ", " is ", " = ", " equals "]), v()],
      withs: () => r.pick([() => [c(), " ", v()], () => ["a ", c(), " of ", v()], () => [v(), " as ", c()]])() as Piece[],
      pre: () => (r.chance(0.55) ? [v(), " ", c()] : [v()]),
      say: [() => ["only the ", v(), " ones"], () => ["just the ", v(), " ", rowsRef(ctx)]],
    };
  }
  if (p.operator === "neq" && typeof p.value === "string") {
    const v = one(p.value);
    return {
      cond: () => [c(), r.pick([" is not ", " isn't "]), v()],
      withs: () => r.pick([() => [c(), " other than ", v()], () => ["a ", c(), " that isn't ", v()]])(),
      pre: () => ["non-", v()],
      say: [
        () => ["hide the ", v(), " ones"],
        () => ["exclude ", v(), " ", rowsRef(ctx)],
        () => ["drop the ", v(), " ", rowsRef(ctx)],
        () => ["everything except ", v()],
      ],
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
      withs: () => r.pick([() => [c(), " ", ...items()], () => ["a ", c(), " of ", ...items()]])(),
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
  return on
    ? {
        cond: () => [c(), " is ", word()],
        withs: () => r.pick([() => [c()], () => ["the ", c(), " flag on"], () => [c(), " turned on"]])(),
        pre: () => [c()],
      }
    : {
        cond: () => [c(), " is ", word()],
        withs: () => r.pick([() => ["no ", c()], () => [c(), " turned off"], () => ["the ", c(), " flag off"]])(),
        pre: () => ["non-", c()],
        say: [() => ["hide the ", c(), " ones"]],
      };
};

const stringForms = (ctx: Ctx, column: ColumnDescriptor, p: FilterPredicate): Forms => {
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
        withs: () => r.pick([() => [c(), " containing ", q()], () => [c(), " that has ", q(), " in it"]])(),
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
  const lit = (v: Scalar, role: "value" | "min" | "max"): Marked => {
    if (date) {
      if (typeof v !== "string" || !ISO_DAY.test(v)) throw new Decline("not a plain day");
      return literalMark(v, v, role);
    }
    if (typeof v !== "number") throw new Decline("not a number");
    return literalMark(amountText(column.kind, v, r), v, role);
  };
  if (p.operator === "between" && isRange(p.value)) {
    const { min, max } = p.value;
    const spell = () => range(lit(min, "min"), lit(max, "max"), r);
    return {
      cond: () => [c(), " is ", ...(r.chance(0.5) ? spell().between : spell().from)],
      withs: () => [c(), " ", ...(r.chance(0.5) ? spell().between : spell().from)],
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
        return orderedForms(ctx, column, p);
      default:
        if (AMOUNT_KINDS.has(column.kind)) return orderedForms(ctx, column, p);
        throw new Decline(`kind ${column.kind}`);
    }
  })();
  return selection(ctx, forms);
};
