import type { NotRequestGold, UnsupportedGold } from "../gold";
import { plural } from "./names";
import type { Unit } from "./operations";
import { type Env, Phrase } from "./phrase";

/** A template: text with `{c}` for the column's name, `{n}` for the row noun in the plural and `{s}` for it in the singular. */
type Template = string;

const DATA_MUTATION: readonly Template[] = [
  "update the {c} on every {s}",
  "edit the {c} of the selected {n}",
  "change {c} to zero for all {n}",
  "overwrite {c} with the corrected values",
  "fix the {c} for these {n}",
  "replace {c} with the new one",
  "set {c} to pending for everything",
  "mark the {c} as reviewed",
  "delete every {s} with a bad {c}",
  "change the {c} of the top {s} to something else",
  "fill in the missing {c} for all {n}",
  "update {c} for the {n} on screen",
  "edit {c} in place",
];

const WORKFLOW: readonly Template[] = [
  "approve all pending {n}",
  "send a reminder about these {n}",
  "email the owners of these {n}",
  "approve everything on screen",
  "place an order for these {n}",
  "submit these {n} for review",
  "reject all of the {n}",
  "assign these {n} to someone else",
  "escalate these {n} to my manager",
  "cancel the selected {n}",
  "book a meeting about these {n}",
  "trade out of every {s} in the list",
  "send these {n} to the team",
  "approve the first {s}",
];

const NAVIGATION: readonly Template[] = [
  "open the settings page",
  "go to the {s} record",
  "navigate to the dashboard",
  "take me to the {s} details page",
  "open the {s} record",
  "go to the reports page",
  "switch to the admin screen",
  "open the billing page",
  "go to my profile",
  "navigate to the home page",
  "open a new tab with the full {s} history",
];

const EXPORT: readonly Template[] = [
  "export this to csv",
  "download the {n} as excel",
  "email me this table as a spreadsheet",
  "print the grid",
  "copy all the rows to my clipboard",
  "save these {n} to a file",
  "export {n} to pdf",
  "download everything",
  "export the current view",
  "send this table to my email as a csv",
];

const RESTRICTED: readonly Template[] = [
  "show the {c} column",
  "add {c} to the grid",
  "sort by {c}",
  "group by {c}",
  "show me {c} for every {s}",
  "put {c} first",
  "include {c} in the view",
  "show {c}",
  "i need to see {c}",
  "bring back {c}",
];

const CHITCHAT: readonly string[] = [
  "thanks, that looks great",
  "good morning",
  "how are you doing today",
  "hello there",
  "that was quick, thank you",
  "what a long week",
  "have a nice weekend",
  "never mind",
  "ok cool",
  "this is fun",
  "can you hear me",
  "i'll get back to you",
  "lunch was great today",
  "see you tomorrow",
  "just saying hi",
  "that's all for now",
];

const QUESTION: readonly Template[] = [
  "what does {c} mean",
  "how is {c} worked out",
  "why is {c} so different this week",
  "who updates {c}",
  "where does {c} come from",
  "how often is {c} refreshed",
  "is {c} reliable",
  "does {c} include everything",
  "what is the unit for {c}",
  "who owns the {c} data",
  "can you explain {c} to me",
];

const MENTION_ONLY: readonly Template[] = [
  "my manager asked about {c} earlier",
  "i was reading about {c} on the train",
  "we talked about {c} in the meeting",
  "{c} came up in standup",
  "i keep thinking about {c}",
  "someone mentioned {c} to me",
  "{c} was on the agenda today",
  "we had a long chat about {c}",
  "{c} was a topic at lunch",
];

const OPINION: readonly Template[] = [
  "i think {c} is a useful number",
  "honestly {c} confuses me",
  "i like how {c} looks",
  "{c} seems too busy to me",
  "the {c} is not what i expected",
  "i find {c} hard to read",
  "{c} is my favourite number",
  "i'm not sure {c} matters much",
];

/** Fills a template into the phrase, writing each `{c}` as a recorded column mention. */
const fill = (p: Phrase, template: Template, columnId: string | undefined): void => {
  const noun = p.env.names.schema.rowNoun ?? "row";
  const plural = p.env.names.rowNouns ?? "rows";
  for (const part of template.split(/(\{c\}|\{n\}|\{s\})/)) {
    if (part === "{c}" && columnId) p.column(columnId);
    else if (part === "{n}") p.say(plural);
    else if (part === "{s}") p.say(noun);
    else p.say(part);
  }
};

const unit = (env: Env, template: Template, columnId: string | undefined): Unit => {
  const p = new Phrase(env, null);
  p.begin();
  fill(p, template, columnId);
  p.end();
  return { text: p.text, spans: [p.span()] };
};

/**
 * Templates whose own words name none of the schema's entities ("manager", "team"): GridCue would ask whether such a
 * word means the column or the records, and no gold words say which. All of them when none is left.
 */
const freeOfEntities = (env: Env, templates: readonly Template[]): readonly Template[] => {
  const entities = new Set(
    env.names.schema.columns.flatMap((c) => (c.entity ? [c.entity.toLowerCase(), plural(c.entity.toLowerCase())] : [])),
  );
  const free = templates.filter(
    (t) =>
      !t
        .toLowerCase()
        .split(/[^a-z]+/)
        .some((w) => entities.has(w)),
  );
  return free.length > 0 ? free : templates;
};

/** The words for gold that is not a view change, as one unit. */
export const refusalUnit = (env: Env, gold: UnsupportedGold | NotRequestGold): Unit => {
  const { dice } = env;
  if (gold.kind === "unsupported") {
    const templates = {
      data_mutation: DATA_MUTATION,
      workflow_action: WORKFLOW,
      navigation: NAVIGATION,
      export: EXPORT,
      restricted_column: RESTRICTED,
    }[gold.category];
    // A template that names the column needs one; the others may not.
    const usable = templates.filter((t) => gold.columnId !== undefined || !t.includes("{c}"));
    return unit(env, dice.pick(freeOfEntities(env, usable)), gold.columnId);
  }
  if (gold.topic === "chitchat") {
    const p = new Phrase(env, null);
    p.begin()
      .say(dice.pick(freeOfEntities(env, CHITCHAT)))
      .end();
    return { text: p.text, spans: [p.span()] };
  }
  const templates = { "question-about-data": QUESTION, "mention-only": MENTION_ONLY, opinion: OPINION }[gold.topic];
  return unit(env, dice.pick(freeOfEntities(env, templates)), gold.columnId);
};
