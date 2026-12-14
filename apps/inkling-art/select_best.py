"""Pick the best tries of one or more scored runs: the top N per prompt with score >= floor.

python select_best.py --dirs /work/runs/r0 --out /work/data/train_r0.jsonl
python select_best.py --dirs /work/runs/r0,/work/runs/r1 --out /work/data/train_r1.jsonl
"""
import argparse, json, os
from collections import defaultdict
from common import load_prompts, messages

ap = argparse.ArgumentParser()
ap.add_argument("--dirs", required=True)
ap.add_argument("--out", required=True)
ap.add_argument("--top", type=int, default=2)
ap.add_argument("--floor", type=float, default=6)
ap.add_argument("--min-examples", type=int, default=30)
a = ap.parse_args()

P = {p["id"]: p for p in load_prompts()}
rows = []
for d in a.dirs.split(","):
    for l in open(os.path.join(d, "scores.jsonl")):
        r = json.loads(l)
        r["dir"] = d
        rows.append(r)
by = defaultdict(list)
for r in rows:
    if P[r["id"]]["held_out"]:
        continue
    by[r["id"]].append(r)
os.makedirs(os.path.dirname(a.out), exist_ok=True)
# lower the floor one point at a time (not below 4) until there are enough examples to train on
floor = a.floor
while floor > 4 and sum(min(a.top, sum(r["score"] >= floor for r in rs)) for rs in by.values()) < a.min_examples:
    floor -= 1
a.floor = floor
n = 0
with open(a.out, "w") as f:
    for pid, rs in sorted(by.items()):
        rs.sort(key=lambda r: (-r["score"], r["tokens"] or 0))
        for r in rs[: a.top]:
            if r["score"] < a.floor:
                continue
            svg = open(os.path.join(r["dir"], r["name"] + ".svg")).read()
            msgs = messages(P[pid]) + [{"role": "assistant", "content": svg}]
            f.write(json.dumps({"messages": msgs, "score": r["score"], "src": r["dir"] + "/" + r["name"]}) + "\n")
            n += 1
print(f"floor {a.floor}: selected {n} examples from {len(by)} prompts into {a.out}", flush=True)
