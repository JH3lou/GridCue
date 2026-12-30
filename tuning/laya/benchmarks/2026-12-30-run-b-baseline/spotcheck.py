"""Run B: draw 100 labelled dev questions for the owner's spot-check (spec 9), stratified by type and label.

Writes a Markdown sheet and a JSON of the draw. Paths in the question text are replaced with what they point at.
Usage: python3 -I spotcheck.py <oracle-labels.jsonl> <out.md> <out.json>
"""
import json, random, re, sys
from collections import defaultdict

src, out_md, out_json = sys.argv[1:4]
rng = random.Random(20261230)
pool = defaultdict(list)
for line in open(src):
    r = json.loads(line)
    st = r["state"]
    for q in r["questions"]:
        if q.get("label") is None:
            continue
        side = str(q["label"]) if q["form"] == "noul" else ("none" if q["label"] == "none" else "a value")
        pool[(q["type"], side)].append((r, q))

types = sorted({t for t, _ in pool})
# Each type gets an equal share, split across its label values; leftovers go to the largest strata.
picked = []
per_type = 100 // len(types)
for t in types:
    strata = [k for k in pool if k[0] == t]
    share = max(1, per_type // len(strata))
    got = []
    for k in strata:
        got += rng.sample(pool[k], min(share, len(pool[k])))
    picked += got[:per_type]
rest = [x for k in sorted(pool, key=lambda k: -len(pool[k])) for x in pool[k] if x not in picked]
rng.shuffle(rest)
picked += rest[: 100 - len(picked)]
picked = picked[:100]
rng.shuffle(picked)


def readable(text, st):
    text = re.sub(r"`clauses\[(\d+)\]\.text`", lambda m: "“" + st["clauses"][int(m.group(1))]["text"] + "”", text)
    text = re.sub(r"`clauses\[(\d+)\]\.literals\[(\d+)\]`",
                  lambda m: "the literal " + json.dumps(st["clauses"][int(m.group(1))]["literals"][int(m.group(2))]), text)
    text = re.sub(r"`columns\[(\d+)\]` \(“[^”]*”\)", lambda m: "“" + st["columns"][int(m.group(1))]["label"] + "”", text)
    text = re.sub(r"`columns\[(\d+)\]`", lambda m: "“" + st["columns"][int(m.group(1))]["label"] + "”", text)
    text = text.replace("the grid column “", "“").replace("the column “", "“")
    return re.sub(r"\bThe request step", "the request step", text).replace("Does the request step", "Does the request step")


rows = []
md = ["# Label spot-check: 100 dev questions", "",
      "Spec 9: the owner checks 100 labels, and 0 may be wrong. Drawn with seed 20261230 from the oracle's dev labels "
      "(seed 0, 400 cases), stratified so every question type appears. For each row, is the label what the request means?",
      "", "| # | Request | Question | Label | Wrong? |", "| --- | --- | --- | --- | --- |"]
for n, (r, q) in enumerate(picked, 1):
    st = r["state"]
    label = q["label"]
    labels = {c["id"]: c["label"] for c in st["columns"]}
    shown = ("yes" if label else "no") if q["form"] == "noul" else (f"“{labels[label]}”" if label in labels else f"`{label}`")
    question = readable(q["text"], st).replace("|", "\\|")
    md.append(f"| {n} | {r['utterance'].replace('|', '/')} | {question} | {shown} | |")
    rows.append({"n": n, "case": r["id"], "id": q["id"], "type": q["type"], "label": label})
open(out_md, "w").write("\n".join(md) + "\n")
json.dump(rows, open(out_json, "w"), indent=1)
print({t: sum(1 for x in rows if x["type"] == t) for t in types})
