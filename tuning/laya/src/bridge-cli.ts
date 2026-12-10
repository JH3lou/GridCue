import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { type CaseAnswers, checkSealedIO, questionCases, sealedRoot, verdictsFor } from "./bridge";
import { checkOutDir, type SplitCase } from "./splits";

/**
 * The bridge's command line, which the Python harness calls (see `bridge.ts`):
 *
 *   tsx tuning/laya/src/bridge-cli.ts questions --cases <split.jsonl> --out <split.questions.jsonl> [--trim]
 *   tsx tuning/laya/src/bridge-cli.ts verdicts --cases <split.jsonl> --answers <answers.jsonl> --out <verdicts.json>
 *     [--trim] [--model <name>]
 *
 * `questions` writes each case's requests and labels, one JSON line per case. `verdicts` reads Python's answers, one
 * JSON line per case (`{"index": n, "answers": {questionId: answer}, "refused": [questionId]}`, `refused` for the
 * questions Laya couldn't run), replays them through `layaProvider`, the runner
 * and `judge`, and writes the per-case verdicts to `--out`. Both print only counts: never an Utterance, a question or an
 * answer, because the gate runs them on the sealed reserved split. Outputs go outside the repository, or in
 * `tuning/laya/out/`, and a sealed input's outputs only under the sealed directory, as the lead's config names it. A
 * mismatch between the questions asked and the answers given exits with status 2.
 */
const [command, ...rest] = process.argv.slice(2);
const flag = (name: string): string | undefined => {
  const at = rest.indexOf(`--${name}`);
  return at >= 0 ? rest[at + 1] : undefined;
};
const required = (name: string): string => {
  const value = flag(name);
  if (!value) throw new Error(`--${name} is required.`);
  return resolve(value);
};
const lines = (file: string): unknown[] =>
  readFileSync(file, "utf8")
    .split("\n")
    .filter((l) => l.trim())
    .map((l) => JSON.parse(l) as unknown);
const writeOut = (file: string, content: string) => {
  checkOutDir(dirname(file));
  writeFileSync(file, content);
};
const trim = rest.includes("--trim");

if (command === "questions" || command === "verdicts") {
  const inputs = [required("cases"), ...(command === "verdicts" ? [required("answers")] : [])];
  checkSealedIO(inputs, [required("out")], sealedRoot());
}

if (command === "questions") {
  const cases = lines(required("cases")) as SplitCase[];
  const out = await questionCases(cases, { trim });
  writeOut(required("out"), `${out.map((c) => JSON.stringify(c)).join("\n")}\n`);
  const questions = out.reduce((n, c) => n + Object.keys(c.labels).length, 0);
  console.log(JSON.stringify({ cases: out.length, questions, unsent: out.filter((c) => c.unsent).length }));
} else if (command === "verdicts") {
  const cases = lines(required("cases")) as SplitCase[];
  const answers = new Map<number, CaseAnswers>();
  for (const line of lines(required("answers")) as Array<{ index: number } & CaseAnswers>) {
    answers.set(line.index, { answers: line.answers, ...(line.refused ? { refused: line.refused } : {}) });
  }
  const model = flag("model");
  const result = await verdictsFor(cases, answers, { trim, ...(model ? { model } : {}) });
  writeOut(required("out"), `${JSON.stringify(result)}\n`);
  console.log(JSON.stringify({ cases: cases.length, counts: result.counts, mismatched: result.mismatched.length }));
  if (result.mismatched.length > 0) process.exitCode = 2;
} else {
  throw new Error("Commands: questions, verdicts. See the comment at the top of tuning/laya/src/bridge-cli.ts.");
}
