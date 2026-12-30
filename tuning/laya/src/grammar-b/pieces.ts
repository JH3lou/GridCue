import type { Scalar } from "gridcue";
import type { CueMention, GoldSpan, LiteralMention, Rendered, TextRange } from "../grammar";

/**
 * Grammar B writes an Utterance as pieces: plain text, or text that carries a mark (a column, a value, a literal, a
 * direction word, a cue). `assemble` computes every offset from the marks, so no range is ever counted by hand.
 */

export type Mark =
  | { kind: "column"; columnId: string }
  | { kind: "value"; columnId: string; valueIds: string[] }
  | { kind: "literal"; value: Scalar; role: LiteralMention["role"] }
  | { kind: "direction"; direction: "asc" | "desc" }
  | { kind: "cue"; cue: CueMention["kind"] }
  /** The words belong to this operation alone: one phrase of several operations GridCue builds from one ask. */
  | { kind: "op"; operationIndex: number };

export interface Marked {
  text: string;
  marks: Mark[];
}
export type Piece = string | Marked;

/** Text that carries one or more marks. */
export const marked = (text: string, ...marks: Mark[]): Marked => ({ text, marks });

export const textOfPiece = (piece: Piece): string => (typeof piece === "string" ? piece : piece.text);
export const textOfPieces = (pieces: readonly Piece[]): string => pieces.map(textOfPiece).join("");

/** One phrase to place: the pieces for one operation (or for one refusal), the words before it and whether to capitalise it. */
export interface Part {
  pieces: Piece[];
  /** The index of the gold operation, or null for a refusal or a non-request. */
  operationIndex: number | null;
  /** The text between the previous phrase and this one. Empty for the first. */
  joiner: string;
  capitalize: boolean;
  /** Punctuation written right after the phrase, outside it (GridCue's parts end before a "?"). */
  suffix?: string;
}

const capitalized = (pieces: Piece[]): Piece[] => {
  const [first, ...rest] = pieces;
  if (first === undefined) return pieces;
  const up = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
  return [typeof first === "string" ? up(first) : { ...first, text: up(first.text) }, ...rest];
};

/** Builds the Utterance and its spans. `tail` is written after the last phrase, outside every phrase. */
export const assemble = (parts: readonly Part[], tail = ""): Rendered => {
  let utterance = "";
  const spans: GoldSpan[] = [];
  for (const part of parts) {
    utterance += part.joiner;
    const joined = part.pieces.filter((piece) => textOfPiece(piece) !== "");
    const pieces = part.capitalize ? capitalized(joined) : joined;
    // Pieces marked with an operation each give that operation its own phrase. Words with no such mark are in none.
    const split = pieces.some((piece) => typeof piece !== "string" && piece.marks.some((m) => m.kind === "op"));
    const here = new Map<number | null, GoldSpan>();
    const spanFor = (index: number | null, at: number): GoldSpan => {
      let span = here.get(index);
      if (!span) {
        span = { operationIndex: index, phrase: { start: at, end: at }, columns: [], values: [], literals: [] };
        here.set(index, span);
      }
      return span;
    };
    const start = utterance.length;
    for (const piece of pieces) {
      const from = utterance.length;
      utterance += textOfPiece(piece);
      const own = typeof piece === "string" ? undefined : piece.marks.find((m) => m.kind === "op");
      const span = split ? (own?.kind === "op" ? spanFor(own.operationIndex, from) : undefined) : spanFor(part.operationIndex, start);
      if (!span) continue;
      span.phrase.end = utterance.length;
      if (typeof piece === "string") continue;
      const range: TextRange = { start: from, end: utterance.length };
      for (const mark of piece.marks) {
        switch (mark.kind) {
          case "column":
            span.columns.push({ range, columnId: mark.columnId });
            break;
          case "value":
            span.values.push({ range, columnId: mark.columnId, valueIds: mark.valueIds });
            break;
          case "literal":
            span.literals.push({ range, value: mark.value, role: mark.role });
            break;
          case "direction":
            span.direction = { range, direction: mark.direction };
            break;
          case "cue":
            span.cues = [...(span.cues ?? []), { range, kind: mark.cue }];
            break;
          case "op":
            break;
        }
      }
    }
    if (!split && !here.has(part.operationIndex)) spanFor(part.operationIndex, start);
    utterance += part.suffix ?? "";
    spans.push(...here.values());
  }
  utterance += tail;
  // Spans for operations run in the order of the gold operations, wherever the phrases sit in the Utterance.
  spans.sort((a, b) => (a.operationIndex ?? 0) - (b.operationIndex ?? 0));
  return { utterance, spans };
};
