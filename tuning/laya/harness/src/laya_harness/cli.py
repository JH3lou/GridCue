"""``uv run harness <command>``: the editing harness's command line.

  questions --cases <split.jsonl> --out <questions.jsonl> [--trim]
      Labels a split's cases through the TypeScript bridge, for scoring. Prints counts only.
  score --questions <questions.jsonl> [--edit <script.py> ...] [--no-stack] [--correct-out <file>] [--answers-out <file>]
      Scores the accepted edit stack, plus any candidate edits, on a practice or dev split.
  mcnemar <correct-a.json> <correct-b.json>
      McNemar's test between two scored weight states on the same questions.
  replay [<script.py> ...] [--twice]
      Replays the accepted stack plus the scripts, and prints the weights' hash. --twice checks byte identity.
  gate <script.py>
      Submits an edit. At most five per session. Prints only the verdict and aggregate numbers.
  audit <transcript.jsonl>
      Searches an editor session's transcript for sealed paths, seeds and Utterances.
  session-start <name> | session-end
      Opens or closes an editing session's gate count. The lead runs these, never the editor.
  editor-settings --out <settings.json>
      Writes the editor's Claude Code settings with this repository's paths filled in.

Every command takes --work (or LAYA_WORK, default ~/laya-work) and --repo (or LAYA_REPO).
"""

from __future__ import annotations

import argparse
import json
import sys
import tempfile
from pathlib import Path

from .paths import Work


def _within(path: Path, root: Path) -> bool:
    try:
        path.resolve().relative_to(root.resolve())
        return True
    except ValueError:
        return False


def cmd_questions(work: Work, args: argparse.Namespace) -> int:
    from .bridge import export_questions

    counts = export_questions(work, Path(args.cases).resolve(), Path(args.out).resolve(), trim=args.trim)
    print(json.dumps(counts))
    return 0


def _stack_weights(work: Work, edits: list[Path], use_stack: bool, workdir: Path):
    from .gate import accepted_scripts
    from .load import WEIGHTS, read_weights, weights_hash
    from .replay import CheckpointStore, replay, stack_id

    accepted = accepted_scripts(work) if use_stack else []
    if not edits:
        if not accepted:
            weights = read_weights(work.base / WEIGHTS)
            return weights, weights_hash(weights)
        found = CheckpointStore(work.checkpoints).find(stack_id(accepted))
        if found:
            weights = read_weights(found)
            return weights, weights_hash(weights)
    blocked = [work.sealed, work.repo / "evals", work.repo / "fixtures", work.repo / "tuning/laya/src/grammar-b"]
    result = replay([*accepted, *edits], work.base, workdir, blocked=blocked)
    return result.weights(), result.weights_hash


def cmd_score(work: Work, args: argparse.Namespace) -> int:
    from .load import apply_weights, load_agent, read_question_cases, write_jsonl
    from .score import answer_cases, score

    questions = Path(args.questions)
    if _within(questions, work.sealed):
        print("score: refused: sealed splits are scored only by the gate.", file=sys.stderr)
        return 2
    cases = read_question_cases(questions)
    with tempfile.TemporaryDirectory(prefix="laya-score-") as tmp:
        weights, digest = _stack_weights(work, [Path(e) for e in args.edit], not args.no_stack, Path(tmp))
    agent = load_agent(work.base, args.device)
    apply_weights(agent, weights)
    answers = answer_cases(agent, cases, args.batch_size)
    report = score(cases, {a.index: a for a in answers})
    print(json.dumps({"weightsHash": digest, "device": str(agent.device), **report.summary()}, indent=2))
    if args.correct_out:
        Path(args.correct_out).write_text(json.dumps({"weightsHash": digest, "correct": report.correct}) + "\n")
    if args.answers_out:
        write_jsonl(Path(args.answers_out), (a.to_json() for a in answers))
    return 0


def cmd_mcnemar(_work: Work, args: argparse.Namespace) -> int:
    from .mcnemar import mcnemar

    a = json.loads(Path(args.a).read_text())["correct"]
    b = json.loads(Path(args.b).read_text())["correct"]
    print(json.dumps(mcnemar(a, b).summary(), indent=2))
    return 0


def cmd_replay(work: Work, args: argparse.Namespace) -> int:
    from .gate import accepted_scripts
    from .replay import replay, replay_twice

    scripts = [*accepted_scripts(work), *[Path(s) for s in args.scripts]]
    blocked = [work.sealed, work.repo / "evals", work.repo / "fixtures", work.repo / "tuning/laya/src/grammar-b"]
    with tempfile.TemporaryDirectory(prefix="laya-replay-") as tmp:
        result = (replay_twice if args.twice else replay)(scripts, work.base, Path(tmp), blocked=blocked)
        changed = {e.script.name: sorted(e.tensors) for e in result.edits}
    print(json.dumps({"weightsHash": result.weights_hash, "byteIdenticalTwice": args.twice or None, "edits": changed}, indent=2))
    return 0


def cmd_gate(work: Work, args: argparse.Namespace) -> int:
    from .gate import Gate, GateRefused, printable
    from .replay import EditFailed, ReplayMismatch

    try:
        outcome = Gate(work, device=args.device, batch_size=args.batch_size, trim=args.trim).run(Path(args.script))
    except GateRefused as refused:
        print(f"gate: REFUSED: {refused}")
        return 2
    except EditFailed as failed:
        print(f"gate: REJECTED: the edit {'was refused' if failed.refused else 'failed'}: {failed.message}")
        return 1
    except ReplayMismatch:
        print("gate: ERROR: the replay did not reproduce the weights byte for byte.")
        return 3
    except Exception as error:  # noqa: BLE001 -- never print a message that could carry a sealed path
        print(f"gate: ERROR ({type(error).__name__}). The lead can read the gate log.")
        return 3
    print(printable(outcome))
    return 0 if outcome["verdict"] == "accepted" else 1


def cmd_audit(work: Work, args: argparse.Namespace) -> int:
    from .audit import audit

    result = audit(Path(args.transcript), work)
    print(result.printable())
    return 0 if result.clean else 1


def cmd_session_start(work: Work, args: argparse.Namespace) -> int:
    from .gate import GateRefused, start_session

    try:
        session = start_session(work, args.name)
    except GateRefused as refused:
        print(f"session: REFUSED: {refused}")
        return 2
    print(f"session {session['name']} open: {session['submissions']} of 5 gate submissions used.")
    return 0


def cmd_session_end(work: Work, _args: argparse.Namespace) -> int:
    from .gate import GateRefused, end_session

    try:
        session = end_session(work)
    except GateRefused as refused:
        print(f"session: REFUSED: {refused}")
        return 2
    print(f"session {session['name']} closed after {session['submissions']} gate submissions.")
    return 0


def cmd_editor_settings(work: Work, args: argparse.Namespace) -> int:
    from .settings import render_settings

    out = Path(args.out).expanduser()
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(render_settings(work))
    print(f"wrote {out}")
    return 0


def parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(prog="harness", description="Laya's gradient-free editing harness.")
    p.add_argument("--work", help="the work directory (LAYA_WORK, default ~/laya-work)")
    p.add_argument("--repo", help="the GridCue checkout (LAYA_REPO)")
    sub = p.add_subparsers(dest="command", required=True)

    q = sub.add_parser("questions", help="label a split's cases for scoring")
    q.add_argument("--cases", required=True)
    q.add_argument("--out", required=True)
    q.add_argument("--trim", action="store_true")
    q.set_defaults(run=cmd_questions)

    s = sub.add_parser("score", help="score a weight state on a practice or dev split")
    s.add_argument("--questions", required=True)
    s.add_argument("--edit", action="append", default=[], help="a candidate edit script, after the accepted stack")
    s.add_argument("--no-stack", action="store_true", help="score the base, without the accepted edits")
    s.add_argument("--device", default=None, help="mps or cpu (default: mps when there, else cpu)")
    s.add_argument("--batch-size", type=int, default=64)
    s.add_argument("--correct-out", help="write each question's right or wrong, for mcnemar")
    s.add_argument("--answers-out", help="write the answers, one JSON line per case")
    s.set_defaults(run=cmd_score)

    m = sub.add_parser("mcnemar", help="paired test between two scored states")
    m.add_argument("a")
    m.add_argument("b")
    m.set_defaults(run=cmd_mcnemar)

    r = sub.add_parser("replay", help="replay the accepted stack plus scripts")
    r.add_argument("scripts", nargs="*")
    r.add_argument("--twice", action="store_true")
    r.set_defaults(run=cmd_replay)

    g = sub.add_parser("gate", help="submit an edit to the gate")
    g.add_argument("script")
    g.add_argument("--device", default=None)
    g.add_argument("--batch-size", type=int, default=64)
    g.add_argument("--trim", action="store_true", help="score trimmed questions, if the pilot turned trimming on")
    g.set_defaults(run=cmd_gate)

    a = sub.add_parser("audit", help="search a session transcript for sealed data")
    a.add_argument("transcript")
    a.set_defaults(run=cmd_audit)

    ss = sub.add_parser("session-start", help="open a session's gate count (the lead only)")
    ss.add_argument("name")
    ss.set_defaults(run=cmd_session_start)
    se = sub.add_parser("session-end", help="close the open session (the lead only)")
    se.set_defaults(run=cmd_session_end)

    es = sub.add_parser("editor-settings", help="write the editor's Claude Code settings")
    es.add_argument("--out", required=True)
    es.set_defaults(run=cmd_editor_settings)
    return p


def main(argv: list[str] | None = None) -> int:
    args = parser().parse_args(argv)
    work = Work.from_env(args.work, args.repo)
    return int(args.run(work, args))


if __name__ == "__main__":
    sys.exit(main())
