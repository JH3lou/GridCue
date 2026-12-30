import type { ColumnDescriptor } from "gridcue";
import type { GoldRequest } from "../gold";
import type { DrawnSchema } from "../schemas";
import { type Namer, nameKey, pluralize } from "./names";
import { type Mark, type Marked, marked, type Piece, textOfPiece } from "./pieces";
import type { R } from "./random";

/** Thrown when the gold has no wording grammar B trusts, such as a name GridCue would not match. The renderer declines. */
export class Decline extends Error {}

/** Everything one rendering draws on. */
export interface Ctx {
  drawn: DrawnSchema;
  gold: GoldRequest;
  r: R;
  namer: Namer;
  /** True: names are written in lower case, as most people type them. */
  lower: boolean;
  /** True while a phrase is made that must say to keep the view's filters ("also", or "from these"): ADR 0017. */
  keepFilters?: boolean;
}

export const columnOf = (ctx: Ctx, id: string): ColumnDescriptor => {
  const found = ctx.drawn.schema.columns.find((c) => c.id === id);
  if (!found) throw new Decline(`no column ${id}`);
  return found;
};

/** A column named by its label or an alias. With `plural`, a column that names an entity may be written as "sites". */
export const colRef = (ctx: Ctx, id: string, plural = false): Marked => {
  const column = columnOf(ctx, id);
  const name = ctx.namer.columnName(column, ctx.r);
  if (!name) throw new Decline(`no usable name for ${id}`);
  let text = ctx.lower ? name.toLowerCase() : name;
  const marks: Mark[] = [{ kind: "column", columnId: id }];
  if (plural && column.entity && nameKey(name) === nameKey(column.entity) && ctx.r.chance(0.4)) {
    text = pluralize(text);
    marks.push({ kind: "cue", cue: "entity" });
  }
  return marked(text, ...marks);
};

/** A value of an enum column, by its label or an alias. */
export const valueRef = (ctx: Ctx, columnId: string, valueId: string): Marked => {
  const column = columnOf(ctx, columnId);
  const value = column.enumValues?.find((v) => v.id === valueId);
  const name = value ? ctx.namer.valueName(column, value, ctx.r) : undefined;
  if (!name) throw new Decline(`no usable name for value ${valueId}`);
  return marked(ctx.lower ? name.toLowerCase() : name, { kind: "value", columnId, valueIds: [valueId] });
};

/** A Value Group, by its label or an alias, standing for all of its values. */
export const groupRef = (ctx: Ctx, columnId: string, ids: readonly string[]): Marked | undefined => {
  const column = columnOf(ctx, columnId);
  const group = column.valueGroups?.find((g) => g.values.length === ids.length && g.values.every((v, i) => ids[i] === v));
  const name = group ? ctx.namer.groupName(column, group, ctx.r) : undefined;
  if (!group || !name) return undefined;
  return marked(ctx.lower ? name.toLowerCase() : name, { kind: "value", columnId, valueIds: [...group.values] });
};

/** What the rows are called: the Row Noun, or a plain word for them. */
export const rowsRef = (ctx: Ctx, nounOnly = false): Marked => {
  const noun = ctx.drawn.schema.rowNoun;
  if (nounOnly) {
    if (!noun) throw new Decline("no Row Noun");
    return marked(pluralize(noun), { kind: "cue", cue: "row-noun" });
  }
  const form = ctx.r.weighted([
    ["noun", noun ? 62 : 0],
    ["rows", 22],
    ["records", 16],
  ] as const);
  if (form === "noun" && noun) return marked(pluralize(noun), { kind: "cue", cue: "row-noun" });
  return marked(form === "records" ? "records" : "rows");
};

export const cue = (text: string, kind: "adds" | "reversal" | "clear" | "reset" | "row-noun" | "entity"): Marked =>
  marked(text, { kind: "cue", cue: kind });

/** The verbs GridCue starts a new part at, after a comma or "and" (core/normalize.ts). A copy, so a change there shows in the tests. */
export const CLAUSE_VERBS = [
  ..."show|only|keep|hide|group|ungroup|sort|order|filter|clear|reset|remove|display|list|include|exclude|place|sell|buy|trade|submit|export|download|email|send|delete|edit|update|open|go|navigate|make|put|approve".split(
    "|",
  ),
];
const SPLITS = new RegExp(`^(?:${CLAUSE_VERBS.join("|")})(?:ed)?\\b`);
export const startsWithVerb = (text: string): boolean => SPLITS.test(text.toLowerCase());

/**
 * A list: "a, b and c". A comma or "and" before a word GridCue starts a part with ("Order date") would split the
 * request, so such a list is joined with "plus" (and) or "or" and no commas.
 */
export const listOf = (items: ReadonlyArray<Piece | Piece[]>, word: "and" | "or", r: R): Piece[] => {
  const runs = items.map((item): Piece[] => (Array.isArray(item) ? item : [item]));
  if (runs.length <= 1) return runs.flat();
  const block = runs.slice(1).some((run) => startsWithVerb(run.map(textOfPiece).join("")));
  const last = block ? (word === "and" ? " plus " : " or ") : ` ${word} `;
  const oxford = !block && runs.length > 2 && r.chance(0.4);
  const out: Piece[] = [];
  runs.forEach((run, i) => {
    if (i > 0) {
      const final = i === runs.length - 1;
      out.push(final ? (oxford ? `,${last}` : last) : block ? last : ", ");
    }
    out.push(...run);
  });
  return out;
};

/**
 * A list of names in a phrase GridCue reads word for word: "a, b and c". A name that starts with a word GridCue splits
 * at would split the phrase after "and" or a comma, and "plus" is not read, so the phrase is declined.
 */
export const bareList = (items: ReadonlyArray<Piece | Piece[]>, r: R): Piece[] => {
  const runs = items.map((item): Piece[] => (Array.isArray(item) ? item : [item]));
  if (runs.slice(1).some((run) => startsWithVerb(run.map(textOfPiece).join("")))) throw new Decline("a name GridCue splits at");
  const oxford = runs.length > 2 && r.chance(0.4);
  const out: Piece[] = [];
  runs.forEach((run, i) => {
    if (i > 0) out.push(i === runs.length - 1 ? (oxford ? ", and " : " and ") : ", ");
    out.push(...run);
  });
  return out;
};

export type Mode = "imperative" | "need" | "question" | "terse" | "chatty";

/** One operation, said the ways a mode needs. Every piece list starts lower case and has no end punctuation. */
export interface Core {
  /** An instruction: "sort by usage, highest first". */
  say: Piece[];
  /** A noun phrase for "I want to see ..." and "give me ...". Left out when the operation has none. */
  see?: Piece[];
  /** A whole question, without its question mark. */
  ask?: Piece[];
  /** A fragment. Left out: the instruction is used. */
  terse?: Piece[];
  /** True: the phrase holds a word ("sorted by") that splits after "show me", so "show me" is not used with it. */
  noShow?: boolean;
  /**
   * True: GridCue reads the phrase only as a whole part (a pin, a density, a total, a count), so it takes no lead-in,
   * courtesy word or "also" around it, and sits between hard breaks.
   */
  bare?: boolean;
  /**
   * True: GridCue reads the filter with its own code (an empty form, quoted text, a date), so every word beside it must
   * be one it places. No thanks, no "when you get a moment", no "any chance you could".
   */
  codeRead?: boolean;
  /** True: nothing may follow the phrase in its part, not even a courtesy: GridCue reads it whole ("reset all"). */
  noTrail?: boolean;
  /** True: a first-person need is not said around the phrase ("I want to" is no lead-in GridCue places before it). */
  noNeed?: boolean;
  /** True: the rows are named by the Row Noun alone, the one name for them GridCue places before quoted text. */
  rowNounOnly?: boolean;
}

const LEADS = ["hey ", "ok ", "okay ", "ok so ", "so ", "hey so "];
const TRAILS = ["", ", thanks", " please", " if you can", ", that would be great", " when you get a moment", ", cheers"];
/** What GridCue places beside a filter it reads itself (ADR 0023). */
const CODE_READ_TRAILS = ["", "", " please"];
const CODE_READ_ASKS = ["can you ", "could you ", "would you ", "can you please ", "could you please ", "would you please "];

const plain = (ctx: Ctx, core: Core, mode: Exclude<Mode, "chatty">): Piece[] => {
  const { r } = ctx;
  switch (mode) {
    case "imperative": {
      if (core.see && r.chance(0.2)) {
        const leads = core.noShow ? ["give me ", "get me ", "find me "] : ["show me ", "give me ", "get me ", "find me ", "let me see "];
        return [r.pick(leads), ...core.see];
      }
      return [r.chance(0.12) ? r.pick(["please ", "now ", "just "]) : "", ...core.say];
    }
    case "need": {
      if (core.noNeed) return plain(ctx, core, r.pick(["imperative", "question"] as const));
      if (core.see) return [r.pick(["I want to see ", "I'd like to see ", "I need to see ", "let me see ", "I want "]), ...core.see];
      return [r.pick(["I want to ", "I'd like to ", "I need to "]), ...core.say];
    }
    case "question": {
      if (core.ask && r.chance(0.5)) return [...core.ask, "?"];
      if (core.see && !core.noShow && r.chance(0.3)) return ["can you show me ", ...core.see, "?"];
      const lead = r.pick(
        core.codeRead
          ? CODE_READ_ASKS
          : ["can you ", "could you ", "would you ", "can you please ", "could you please ", "any chance you could "],
      );
      return [lead, ...core.say, "?"];
    }
    case "terse":
      return core.terse ?? core.say;
  }
};

/** Says `core` in `mode`. */
export const wrap = (ctx: Ctx, core: Core, mode: Mode, also = ""): Piece[] => {
  const { r } = ctx;
  if (core.bare) {
    // Terse fragments, plain instructions, and now and then a bare one asked as a question.
    const said = mode === "terse" ? (core.terse ?? core.say) : core.say;
    return mode === "question" && r.chance(0.3) ? [...said, "?"] : said;
  }
  if (mode !== "chatty") return [also, ...plain(ctx, core, mode)];
  const inner = plain(ctx, core, r.pick(["imperative", "need", "question"] as const));
  const asked = textOfPiece(inner[inner.length - 1] ?? "") === "?";
  const body = asked ? inner.slice(0, -1) : inner;
  const first = startsWithVerb(textOfPiece(body.find((p) => textOfPiece(p) !== "") ?? ""));
  const lead = r.pick(LEADS).trimEnd();
  // A comma before a word GridCue splits at would cut the lead-in off as a part of its own.
  const comma = !first && !core.codeRead && r.chance(0.35) ? "," : "";
  const trail = core.noTrail ? "" : r.pick(core.codeRead ? CODE_READ_TRAILS : TRAILS);
  return [`${lead}${comma} ${also}`, ...body, trail, ...(asked ? ["?"] : [])];
};
