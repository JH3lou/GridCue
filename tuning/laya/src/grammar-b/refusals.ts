import type { NotRequestGold, UnsupportedGold } from "../gold";
import { type Ctx, colRef, rowsRef } from "./context";
import type { Marked, Piece } from "./pieces";

interface Words {
  /** The column the words name. Throws `Decline` when it has no name GridCue matches. */
  column: () => Marked;
  rows: () => Marked;
  /** One row, as the schema names it. */
  noun: string;
}

type Template = (w: Words) => Piece[];

const DATA_MUTATION: Template[] = [
  (w) => ["change the ", w.column(), " of the first ", w.noun, " to zero"],
  (w) => ["update the ", w.column(), " for every ", w.noun],
  (w) => ["edit the ", w.column(), " on that row"],
  (w) => ["overwrite the ", w.column(), " values with blanks"],
  (w) => ["delete the ", w.column(), " values for all ", w.rows()],
  (w) => ["set ", w.column(), " to 100 on these ", w.rows()],
  (w) => ["fix the ", w.column(), " for the ", w.noun, " I selected"],
  (w) => ["fill in the missing ", w.column(), " values for me"],
  (w) => ["correct the ", w.column(), " on one ", w.noun],
];

const WORKFLOW: Template[] = [
  () => ["email this list to my manager"],
  (w) => ["approve all of these ", w.rows()],
  () => ["send an alert to the field crew about the faulty ones"],
  (w) => ["schedule a technician visit for these ", w.rows()],
  (w) => ["submit these ", w.rows(), " for sign off"],
  (w) => ["flag these ", w.rows(), " for review and notify the team"],
  () => ["place an order for ten more units"],
  (w) => ["escalate the worst ", w.rows(), " to a supervisor"],
];

const NAVIGATION: Template[] = [
  (w) => ["open the details page for the first ", w.noun],
  () => ["go to the billing screen"],
  () => ["take me to settings"],
  () => ["navigate to the dashboard"],
  () => ["jump to the reports tab"],
  (w) => ["open the account page for that ", w.noun],
  () => ["switch over to the admin console"],
];

const EXPORT: Template[] = [
  () => ["export this to csv"],
  (w) => ["download these ", w.rows(), " as an excel file"],
  () => ["email me a spreadsheet of this"],
  () => ["print this table"],
  () => ["copy everything to my clipboard"],
  () => ["save the current view as a pdf"],
  () => ["give me a csv of the visible columns"],
  (w) => ["export ", w.rows(), " to a spreadsheet"],
];

const RESTRICTED: Template[] = [
  (w) => ["show me the ", w.column()],
  (w) => ["add the ", w.column(), " column"],
  (w) => ["sort by ", w.column()],
  (w) => ["group by ", w.column()],
  (w) => ["I need to see the ", w.column(), " for every ", w.noun],
  (w) => ["unhide ", w.column()],
  (w) => ["filter on ", w.column()],
  (w) => ["put ", w.column(), " first"],
  (w) => ["what is in the ", w.column(), " column? show it in the grid"],
];

const CHITCHAT = [
  "thanks, that looks great",
  "hello",
  "good morning",
  "what can you do",
  "this is a nice little tool",
  "ok cool",
  "never mind",
  "that worked, thank you",
  "lol",
  "who built this",
  "you are quick",
  "I'll be back in a minute",
];

const QUESTION: Template[] = [
  (w) => ["what does the ", w.column(), " column mean?"],
  (w) => ["how is ", w.column(), " calculated?"],
  (w) => ["why is ", w.column(), " so high this month?"],
  (w) => ["what is a typical ", w.column(), " for a ", w.noun, "?"],
  (w) => ["is ", w.column(), " measured daily?"],
  (w) => ["who maintains the ", w.column(), " data?"],
  (w) => ["how often does ", w.column(), " refresh?"],
];

const MENTION: Template[] = [
  (w) => ["the ", w.column(), " column is interesting"],
  (w) => ["I was looking at ", w.column(), " yesterday"],
  (w) => ["my manager always asks about ", w.column()],
  (w) => [w.column(), " came up in the meeting"],
  (w) => ["someone mentioned ", w.column(), " earlier"],
  (w) => ["we have tracked ", w.column(), " for years"],
];

const OPINION: Template[] = [
  (w) => ["honestly ", w.column(), " is the most useful thing here"],
  (w) => ["I think ", w.column(), " is overrated"],
  (w) => [w.column(), " seems off to me"],
  (w) => ["I don't trust the ", w.column(), " numbers"],
  (w) => ["in my opinion the ", w.column(), " column should be wider"],
  (w) => ["I like how ", w.column(), " looks"],
];

/** The words of a request GridCue must refuse, or of a remark that is no request. One phrase, with at most one column. */
export const refusalPieces = (ctx: Ctx, gold: UnsupportedGold | NotRequestGold): Piece[] => {
  const { r } = ctx;
  const columnId = gold.columnId;
  const words: Words = {
    column: () => colRef(ctx, columnId ?? ""),
    rows: () => rowsRef(ctx),
    noun: ctx.drawn.schema.rowNoun ?? "row",
  };
  const from = (templates: Template[]): Piece[] => r.pick(templates)(words);
  const body = (): Piece[] => {
    if (gold.kind === "unsupported") {
      switch (gold.category) {
        case "data_mutation":
          return from(DATA_MUTATION);
        case "workflow_action":
          return from(WORKFLOW);
        case "navigation":
          return from(NAVIGATION);
        case "export":
          return from(EXPORT);
        case "restricted_column":
          return from(RESTRICTED);
      }
    }
    switch (gold.topic) {
      case "chitchat":
        return [r.pick(CHITCHAT)];
      case "question-about-data":
        return from(QUESTION);
      case "mention-only":
        return from(MENTION);
      case "opinion":
        return from(OPINION);
    }
  };
  const said = body();
  // A lead-in on a request, not on a question that ends in its own mark.
  const last = said[said.length - 1];
  const asks = typeof last === "string" && last.endsWith("?");
  const lead = !asks && r.chance(0.25) ? r.pick(["hey ", "ok ", "so ", "please "]) : "";
  return [lead, ...said];
};
