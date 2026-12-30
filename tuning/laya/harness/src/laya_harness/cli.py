"""``uv run harness <command>``: the editing harness's command line.

Every command finds the work directory and repository in the lead's config (``~/.config/laya-harness/lead.json``),
which no flag or environment variable overrides.

For the editor, inside its sandbox:

  score --questions <questions.jsonl> [--edit <script.py> ...] [--no-stack] [--correct-out <file>] [--answers-out <file>]
      Scores the accepted edit stack, plus any candidate edits, on a practice or dev split, in fp32.
  mcnemar <correct-a.json> <correct-b.json>
      McNemar's exact test between two scored weight states on the same questions.
  replay [<script.py> ...] [--twice]
      Replays the accepted stack plus the scripts, and prints the weights' hash. --twice checks byte identity.
  submit <script.py>
      Puts an edit in the gate's inbox. Its verdict appears in the queue's results folder.

For the lead, outside it:

  lead-init --work <dir> --repo <dir> [--force]        Writes the lead's config, pinning the base weights' hash.
  gate-init --device mps|cpu --batch-size <n> [--trim] Writes the gate's sealed config; prints the protocol fields.
  session-start <name> | session-end                   Opens or closes an editing session's five submissions.
  gate-watch [--once]                                  Gates inbox submissions, one at a time.
  questions --cases <split.jsonl> --out <questions.jsonl> [--trim]
      Labels a split's cases through the TypeScript bridge. A sealed split's labels stay under the sealed directory.
  audit <transcript.jsonl> [--session <name>]          Searches a session's transcript for anything sealed.
  editor-settings --out <settings.json>                Writes the editor's Claude Code settings, and prints the
                                                       `claude --settings` line that starts the editor's session.

The lead's setup order: lead-init, gate-init, editor-settings, then session-start and gate-watch. Then the lead starts
the editor with the printed `claude --settings` line, from the editor's folder.
"""

from __future__ import annotations

import argparse
import json
import sys
import tempfile
from pathlib import Path

from .paths import LEAD_CONFIG, Work, within


def cmd_questions(work: Work, args: argparse.Namespace) -> int:
    from .bridge import export_questions

    cases, out = Path(args.cases).resolve(), Path(args.out).resolve()
    if within(cases, work.sealed) and not within(out, work.sealed):
        print("questions: refused: a sealed split's labels stay under the sealed directory.", file=sys.stderr)
        return 2
    print(json.dumps(export_questions(work, cases, out, trim=args.trim)))
    return 0


def _stack_weights(work: Work, edits: list[Path], use_stack: bool, workdir: Path):
    from .gate import accepted_stack
    from .load import check_base, read_weights, weights_hash
    from .replay import CheckpointStore, replay, stack_id

    accepted = accepted_stack(work, workdir / "stack", check_log=False) if use_stack else []
    if not edits:
        if not accepted:
            weights = read_weights(check_base(work.base, work.base_sha256))
            return weights, weights_hash(weights)
        found = CheckpointStore(work.checkpoints).find(stack_id(accepted))
        if found:
            weights = read_weights(found)
            return weights, weights_hash(weights)
    result = replay([*accepted, *edits], work.base, work.base_sha256, workdir / "replay", blocked=work.blocked())
    return result.weights(), result.weights_hash


def cmd_score(work: Work, args: argparse.Namespace) -> int:
    from .load import apply_weights, load_agent, read_question_cases, write_jsonl
    from .score import answer_cases, score

    questions = Path(args.questions)
    if within(questions, work.sealed):
        print("score: refused: sealed splits are scored only by the gate.", file=sys.stderr)
        return 2
    cases = read_question_cases(questions)
    with tempfile.TemporaryDirectory(prefix="laya-score-") as tmp:
        weights, digest = _stack_weights(work, [Path(e) for e in args.edit], not args.no_stack, Path(tmp))
    agent = load_agent(work.base, work.base_sha256, args.device)
    apply_weights(agent, weights)
    answers = answer_cases(agent, cases, args.batch_size)
    report = score(cases, {a.index: a for a in answers})
    print(json.dumps({"weightsHash": digest, "device": str(agent.device), "precision": "fp32", **report.summary()}, indent=2))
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
    from .gate import accepted_stack
    from .replay import replay, replay_twice

    with tempfile.TemporaryDirectory(prefix="laya-replay-") as tmp:
        scripts = [*accepted_stack(work, Path(tmp) / "stack", check_log=False), *[Path(s) for s in args.scripts]]
        run = replay_twice if args.twice else replay
        result = run(scripts, work.base, work.base_sha256, Path(tmp) / "replay", blocked=work.blocked())
        changed = {e.script.name: sorted(e.tensors) for e in result.edits}
    summary = {"weightsHash": result.weights_hash, "byteIdenticalTwice": args.twice or None, "edits": changed}
    print(json.dumps(summary, indent=2))
    return 0


def cmd_submit(work: Work, args: argparse.Namespace) -> int:
    from .gate import GateRefused, submit

    try:
        target = submit(work, Path(args.script))
    except GateRefused as refused:
        print(f"submit: REFUSED: {refused}")
        return 2
    print(f"queued queue/inbox/{target.name}; the verdict will be queue/results/{target.stem}.txt")
    return 0


def cmd_lead_init(_work: Work | None, args: argparse.Namespace, config: Path = LEAD_CONFIG) -> int:
    from .load import WEIGHTS, file_sha256

    work = Work.at(args.work, args.repo)
    weights = work.base / WEIGHTS
    if not weights.exists():
        print(f"lead-init: put the pinned checkpoint in {work.base} first.", file=sys.stderr)
        return 2
    if config.exists() and not args.force:
        print(f"lead-init: {config} exists; pass --force to replace it.", file=sys.stderr)
        return 2
    work = Work.at(work.root, work.repo, file_sha256(weights))
    config.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    config.write_text(json.dumps(work.to_lead_config(), indent=2) + "\n")
    print(json.dumps(work.to_lead_config(), indent=2))
    return 0


def cmd_gate_init(work: Work, args: argparse.Namespace) -> int:
    from .gate import GateRefused, init_gate, protocol_fields

    try:
        config = init_gate(work, args.device, args.batch_size, args.trim, force=args.force)
    except GateRefused as refused:
        print(f"gate-init: REFUSED: {refused}")
        return 2
    print(json.dumps(protocol_fields(work, config), indent=2))
    return 0


def cmd_gate_watch(work: Work, args: argparse.Namespace) -> int:
    from .gate import Gate, watch

    done = watch(work, lambda: Gate(work), once=args.once, poll=args.poll)
    print(f"gate-watch: {done} submissions gated.")
    return 0


def cmd_audit(work: Work, args: argparse.Namespace) -> int:
    from .audit import audit

    result = audit(Path(args.transcript), work, args.session)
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
    from .settings import launch_line, render_settings

    out = Path(args.out).expanduser().resolve()
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(render_settings(work))
    print(f"wrote {out}")
    print("Start the editor's session with this line, so the settings hold at the --settings scope too:")
    print(launch_line(work, out))
    return 0


def parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(prog="harness", description="Laya's gradient-free editing harness.")
    sub = p.add_subparsers(dest="command", required=True)

    s = sub.add_parser("score", help="score a weight state on a practice or dev split")
    s.add_argument("--questions", required=True)
    s.add_argument("--edit", action="append", default=[], help="a candidate edit script, after the accepted stack")
    s.add_argument("--no-stack", action="store_true", help="score the base, without the accepted edits")
    s.add_argument("--device", default=None, help="mps or cpu (default: mps when there, else cpu)")
    s.add_argument("--batch-size", type=int, default=64)
    s.add_argument("--correct-out", help="write each question's right or wrong, for mcnemar")
    s.add_argument("--answers-out", help="write the answers, one JSON line per case")
    s.set_defaults(run=cmd_score)

    m = sub.add_parser("mcnemar", help="paired exact test between two scored states")
    m.add_argument("a")
    m.add_argument("b")
    m.set_defaults(run=cmd_mcnemar)

    r = sub.add_parser("replay", help="replay the accepted stack plus scripts")
    r.add_argument("scripts", nargs="*")
    r.add_argument("--twice", action="store_true")
    r.set_defaults(run=cmd_replay)

    sm = sub.add_parser("submit", help="queue an edit for the gate")
    sm.add_argument("script")
    sm.set_defaults(run=cmd_submit)

    li = sub.add_parser("lead-init", help="write the lead's config (the lead only)")
    li.add_argument("--work", required=True)
    li.add_argument("--repo", required=True)
    li.add_argument("--force", action="store_true")
    li.set_defaults(run=cmd_lead_init, needs_work=False)

    gi = sub.add_parser("gate-init", help="write the gate's sealed config (the lead only)")
    gi.add_argument("--device", required=True, choices=["mps", "cpu"])
    gi.add_argument("--batch-size", type=int, required=True)
    gi.add_argument("--trim", action="store_true")
    gi.add_argument("--force", action="store_true")
    gi.set_defaults(run=cmd_gate_init)

    gw = sub.add_parser("gate-watch", help="gate queued submissions (the lead only)")
    gw.add_argument("--once", action="store_true", help="stop when the inbox is empty")
    gw.add_argument("--poll", type=float, default=2.0)
    gw.set_defaults(run=cmd_gate_watch)

    q = sub.add_parser("questions", help="label a split's cases for scoring")
    q.add_argument("--cases", required=True)
    q.add_argument("--out", required=True)
    q.add_argument("--trim", action="store_true")
    q.set_defaults(run=cmd_questions)

    a = sub.add_parser("audit", help="search a session transcript for sealed data (the lead only)")
    a.add_argument("transcript")
    a.add_argument("--session", help="cross-check against this session's gate submissions")
    a.set_defaults(run=cmd_audit)

    ss = sub.add_parser("session-start", help="open a session's gate count (the lead only)")
    ss.add_argument("name")
    ss.set_defaults(run=cmd_session_start)
    se = sub.add_parser("session-end", help="close the open session (the lead only)")
    se.set_defaults(run=cmd_session_end)

    es = sub.add_parser("editor-settings", help="write the editor's Claude Code settings (the lead only)")
    es.add_argument("--out", required=True)
    es.set_defaults(run=cmd_editor_settings)
    return p


def main(argv: list[str] | None = None, work: Work | None = None) -> int:
    """Runs a command. ``work`` is for tests; the command line always reads the lead's config."""
    args = parser().parse_args(argv)
    if getattr(args, "needs_work", True) and work is None:
        work = Work.from_lead_config()
    return int(args.run(work, args))


if __name__ == "__main__":
    sys.exit(main())
