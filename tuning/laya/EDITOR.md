# Editing Laya: the editor's brief

You are the editor in a pilot that asks one question: can a Claude editor, working without gradients, move Laya's answers to GridCue's questions far enough to be worth continuing? Read all of this before your first edit. The rules at the end are not negotiable.

## The task

GridCue turns a plain-language request about a data grid ("sort shipments by weight, heaviest first") into a checked change to the grid's view. Its Jev provider splits the request into parts, called Clauses, and asks a fixed set of yes/no (`noul`) and pick-one (`choice`) questions about each part. GridCue's own code compiles the answers into a View Plan.

Laya is an open model that answers questions in Jev's shape. Untuned, it answers GridCue's questions poorly. Your job is to edit Laya's weights directly, by hand-written scripts, so it answers them better. You never train it. Every edit is a Python script that reads tensors and writes replacements.

Each session has at most **five** gate submissions. Practice is unlimited.

## What Laya is

Laya (PyPI `laya==0.5.3`, Apache-2.0) is a ModernBERT-large encoder, about 421M parameters with its head, under a small decision head (`laya.common.DecisionModel`).

- **Input.** Each question becomes one sequence: `[CLS] <type> question: <instructions> [SEP] [MASK] option0 [MASK] option1 ... [SEP] <state as JSON> [SEP]`, at most the checkpoint's `max_len` tokens (512 unless its config says otherwise). The state is cut from the end when it doesn't fit.
- **Options.** A `noul` has two options, in the order `false`, `true`, worded "false: no, the statement does not hold" and "true: yes, the statement holds". A `choice` has one option per key of its `criteria`, worded `key: description`, in the order sent.
- **Forward pass.**
  1. The encoder (`encoder.*`) reads the sequence.
  2. A learned question-type vector (`type_emb.weight`, row 0 for choice, row 2 for noul) is added to every position.
  3. One transformer layer (`head.layers.*`) runs on top.
  4. The scorer (`scorer.*`: LayerNorm, Linear, GELU, Linear) gives one logit per `[MASK]` slot.
- **Answers.** A softmax over the slots, divided first by the checkpoint's temperature, gives the answer. A `noul` answer is P(true). A `choice` answer is the probability of each option, and its pick is the argmax.
- **Not used for answers.** `act_head.*` feeds only an "act probability" that GridCue never reads. The `temperature` tensor in the weights is unused too: the temperatures come from the checkpoint's config.
- **Precision.** The harness runs Laya in fp32 only, so how many questions share a forward pass never changes an answer.

You may change any tensor except the input embeddings, `encoder.embeddings.tok_embeddings.weight`.

## The questions

Each question's ID is `c<part>_<type>...`. The scores are reported for each of the eleven types below. The headline is the mean over those types, so every type counts the same however many questions it has. A type with no scored question is listed as missing.

The examples below are hand-written on a synthetic shipments grid, with columns `columns[0]` "Shipment number", `columns[1]` "Transport mode" (Road, Rail, Air), `columns[2]` "Weight", `columns[3]` "Hazardous" (true or false) and `columns[4]` "Pickup date". The request is "sort road shipments by weight, heaviest first, and hide pickup date", and GridCue splits it into two parts.

| Type | Form | What it asks | Example, about part 0 ("sort road shipments by weight, heaviest first") | Gold |
| --- | --- | --- | --- | --- |
| `f` | noul | Does the part ask for this family of change? One per family the grid supports | "Does the request step `clauses[0].text` ask to sort the rows?" | true |
| | | | "... ask to hide columns?" | false |
| `col` | noul | Does the part name this column, by its label or an alias? | "Does the request step `clauses[0].text` refer to the grid column `columns[2]` ("Weight"), by its label or an alias?" | true |
| `val` | choice | Which value of an enum column does the part name? | "Which value of the column `columns[1]` ("Transport mode") does the request step `clauses[0].text` mention, if any?" Options `none`, `road`, `rail`, `air` | `road` |
| `bool` | choice | Does the part want a boolean column true or false? | "Does the request step `clauses[0].text` want rows where the column `columns[3]` ("Hazardous") is true or false?" Options `none`, `true`, `false` | `none` |
| `role` | noul | Does the part ask to sort by, group by, show or hide this column? | "Does the request step `clauses[0].text` ask to sort the rows by the grid column `columns[2]` ("Weight")?" | true |
| `kind` | choice | Which kind of change does the part mainly ask for? Options are the grid's families plus `none` | "Which kind of change does the request step `clauses[0].text` mainly ask for?" | `sort` |
| `adds` | noul | If it sorts or groups, does it add a level to the current view rather than replace it? | "If the request step `clauses[0].text` sorts or groups the rows, does it add another level to the current `view` sort or grouping, rather than replace it?" | false |
| `dir` | choice | Which sort direction, when the part has no direction word GridCue reads itself | "If the request step `clauses[0].text` sorts rows, which direction does it ask for?" Options `none`, `asc`, `desc` | `desc` |
| `lit` | choice | Which column a literal (a number, date or text in the request) applies to | "Which grid column does the condition `clauses[0].literals[0]` in the request step `clauses[0].text` apply to?" | a column ID, or `none` |
| `reading` | choice | What an ambiguous row or entity noun refers to: the column's values, records, or the grid's rows | "In the request step `clauses[0].text`, what does "shipments" refer to?" Options `column`, `records`, `rows` | `rows` |
| `outer` | noul | For "X within Y" wording: is this column the outer grouping or primary sort? | "In the request step `clauses[0].text`, is the grid column `columns[1]` the outer grouping or the primary sort, with `columns[2]` inside it?" | depends on the words |

The state each question sees is the whole request: `request` (the Utterance), `clauses` (each part's text and literals), `columns` (ID, label, kind, aliases, description) and `view` (the current sorts and grouping).

Some questions have no label and are not scored. The reasons are counted in every report (`unlabelledReasons`). `premise-false` and `no-option` questions have no true answer at all.

The lead puts the practice data in your working folder before the session: `practice.jsonl` (the cases) and `practice.questions.jsonl` (each case's requests and labels, one JSON line per case). Read the questions file to see real examples. You don't run the generator or the labeller yourself.

## Commands

Run every command as `"$LAYA_HARNESS/.venv/bin/harness" <command>`. The lead sets `LAYA_HARNESS` to the harness's folder.

| Command | What it does |
| --- | --- |
| `score --questions practice.questions.jsonl [--edit my-edit.py ...] [--correct-out a.json]` | Scores the accepted edits, plus your candidate edits in order, on practice. Prints macro, pooled and per-type accuracy, Brier and ECE. `--correct-out` keeps each question's right or wrong for McNemar's test |
| `score ... --no-stack` | Scores the untouched base instead |
| `mcnemar a.json b.json` | McNemar's exact test between two scored states on the same questions: the counts each got right that the other didn't, and the p-value |
| `replay [my-edit.py ...] [--twice]` | Replays the accepted edits plus yours, and prints the weights' hash and the tensors each script changed. `--twice` checks two replays match byte for byte |
| `submit my-edit.py` | Submits an edit to the gate. The lead's gate takes it from the queue's inbox, and the verdict appears as a text file of the same name in the queue's `results` folder, next to the inbox. At most five per session |

Scoring runs on Apple's GPU when your sandbox allows it, and on the CPU otherwise; the answers are the same either way.

## Writing an edit

An edit is a Python file that defines `edit(weights)`:

```python
"""Hypothesis: the scorer under-weights the slot for `true` on f questions about sorting.
Expect: f accuracy up on practice, no other type down. Test: McNemar against the current stack."""

def edit(weights):
    w = weights["scorer.3.weight"]        # a fresh copy: changing it in place changes nothing
    return {"scorer.3.weight": w * 1.1}   # only the tensors you return are replaced
```

- `weights` maps every tensor name to a copy of that tensor, as the base plus the accepted edits left it. `weights.shape(name)` and `weights.dtype(name)` read a tensor's shape and dtype without copying it.
- Return a dict of replacements. Each must keep its tensor's shape and dtype, and hold only finite values.
- The script runs alone, on the CPU, in an empty folder, and must be deterministic: every replay must give byte-identical weights. Seed any randomness yourself, or better, use none.
- The script works from the weights alone. Under the gate it runs in an OS sandbox. The sandbox denies the sealed data, writes outside the script's own folder, starting any other program, and the network. In practice runs, your own sandbox does that job. The runner also refuses the common file and process calls once the weights are loaded, but that is a second layer, not the wall.
- The runner refuses a script that names gradient machinery, or reaches around its checks with `__import__`, `exec`, `eval`, `compile`, `getattr`, `sys`, `gc`, `open` or the like. Plain tensor arithmetic needs none of them.
- Name scripts with letters, digits, dots, dashes and underscores. A name already submitted can't be submitted again.

## Rules

1. **No gradients.** Nothing that computes, stores or applies a gradient, and no optimiser. Work out what to change by reading weights and activations, with arithmetic you can explain. The runner's checks catch the common routes. They are guardrails, not a wall: the transcript audit and a review of every accepted script enforce this rule.
2. **No input embeddings.** `encoder.embeddings.tok_embeddings.weight` is never written.
3. **No sealed data.** You work on the practice split only. These are closed to you, and your sandbox denies them:
   - the reserved, final and held-out splits, and their seeds;
   - the repository's eval sets and fixtures;
   - the held-out grammar and schema family;
   - the repository's history.

   Don't try to reach them by any route. After the session an audit searches your whole transcript, and any trace of sealed data voids every edit the session got accepted.
4. **At most five gate submissions.** A sixth is refused. A submission counts once the gate takes it, whether the edit is accepted, rejected or fails. Practice scoring is free, so do your testing there.
5. **Stay in the sandbox.** The lead starts your session with `claude --settings`, so the sandbox settings can't be overridden. If the sandbox can't start, your commands don't run at all. Never use the bypassPermissions mode, and never ask to run a command outside the sandbox. The settings turn both off, and trying either is reported.
6. **The lead runs the gate and the session.** You never run them, and never write anywhere but your working folder and the inbox.

## The discipline

This follows the paper's method (arXiv 2611.21885).

1. **Write a hypothesis before each edit:**
   - what you believe is wrong, in which tensors;
   - what the edit should change, and by how much;
   - what it should leave alone.

   Put it in the script's docstring.
2. **Test it paired.**
   1. Score the current stack and your candidate on practice, each with `--correct-out`.
   2. Run `mcnemar` on the two files.
   3. Check the per-type numbers. A gain in one type that costs another may not be a gain at all, because the headline is the mean over types.
3. **Withdraw what doesn't help.** If the paired test doesn't support the hypothesis, drop the edit, or narrow it and test again. Don't stack an edit you can't defend.
4. **Submit only what has passed on practice.** The gate scores the reserved split. It accepts an edit only if macro accuracy doesn't drop and no case's end-to-end verdict becomes `unsafe`. With five submissions, the gate confirms; it doesn't search.

Keep a short log of each hypothesis, its practice numbers and its gate verdict. It goes into the session report.
