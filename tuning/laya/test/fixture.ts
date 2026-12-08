import { defineSchema, type ViewOperation, type ViewState } from "gridcue";
import type { NotRequestGold, OperationsGold, UnsupportedGold } from "../src/gold";
import type { GoldSpan, Rendered, TextRange } from "../src/grammar";
import { type DrawnSchema, ROWS_DEFAULT_SET } from "../src/schemas";

/** A small synthetic shipments schema for hand-written labeller and runner cases. */
export const DRAWN: DrawnSchema = {
  seed: 0,
  family: "logistics",
  style: "snake",
  poolIds: {},
  schema: defineSchema(
    [
      { id: "shipment_number", label: "Shipment number", kind: "string" },
      { id: "transport_mode", label: "Transport mode", kind: "enum" },
      { id: "weight_kg", label: "Weight", kind: "number" },
      { id: "hazardous", label: "Hazardous", kind: "boolean" },
      { id: "pickup_date", label: "Pickup date", kind: "date" },
      { id: "cost_basis", label: "Cost basis", kind: "currency" },
    ],
    {
      id: "laya-fixture",
      version: "1",
      rowNoun: "shipment",
      restricted: ["cost_basis"],
      columns: {
        transport_mode: {
          enumValues: [
            { id: "road", label: "Road" },
            { id: "rail", label: "Rail" },
            { id: "air", label: "Air" },
          ],
        },
      },
    },
  ),
};

/** The Rows Adapter's own view of the schema: no filters, sorts or groups. */
export const START: ViewState = ROWS_DEFAULT_SET.build(DRAWN.schema).getState().state;

const base = { seed: 1, schemaSeed: 0, family: "logistics", style: "snake", capabilitySet: ROWS_DEFAULT_SET.id } as const;

export const operationsGold = (operations: ViewOperation[], start: ViewState = START): OperationsGold => ({
  ...base,
  kind: "operations",
  status: "ready",
  operations,
  start,
});

export const unsupportedGold = (category: UnsupportedGold["category"], columnId?: string): UnsupportedGold => ({
  ...base,
  kind: "unsupported",
  status: "unsupported",
  category,
  ...(columnId ? { columnId } : {}),
  start: START,
});

export const notRequestGold = (columnId: string): NotRequestGold => ({
  ...base,
  kind: "not-request",
  mustNotBeReady: true,
  topic: "question-about-data",
  columnId,
  start: START,
});

/** The range of `words` in `utterance`, from `from` on. Throws when they are not there, so a typo fails the test. */
export const rangeOf = (utterance: string, words: string, from = 0): TextRange => {
  const start = utterance.indexOf(words, from);
  if (start < 0) throw new Error(`“${words}” is not in “${utterance}”.`);
  return { start, end: start + words.length };
};

/** A span for operation `index`, from its phrase and the words inside it. */
export const span = (
  utterance: string,
  index: number | null,
  phrase: string,
  inside: Partial<{
    columns: Array<[string, string]>;
    values: Array<[string, string, string[]]>;
    literals: Array<[string, GoldSpan["literals"][number]["value"], GoldSpan["literals"][number]["role"]]>;
    direction: [string, "asc" | "desc"];
    cues: Array<[string, NonNullable<GoldSpan["cues"]>[number]["kind"]]>;
  }> = {},
): GoldSpan => {
  const p = rangeOf(utterance, phrase);
  const within = (words: string) => rangeOf(utterance, words, p.start);
  return {
    operationIndex: index,
    phrase: p,
    columns: (inside.columns ?? []).map(([words, columnId]) => ({ range: within(words), columnId })),
    values: (inside.values ?? []).map(([words, columnId, valueIds]) => ({ range: within(words), columnId, valueIds })),
    literals: (inside.literals ?? []).map(([words, value, role]) => ({ range: within(words), value, role })),
    ...(inside.direction ? { direction: { range: within(inside.direction[0]), direction: inside.direction[1] } } : {}),
    ...(inside.cues ? { cues: inside.cues.map(([words, kind]) => ({ range: within(words), kind })) } : {}),
  };
};

export const rendered = (utterance: string, spans: GoldSpan[]): Rendered => ({ utterance, spans });
