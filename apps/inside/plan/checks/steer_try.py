from _c import *
import numpy as np
from inkmini import Inkmini
m = Inkmini(); dirs, info = {}, {"ideas": {}, "visits": {}}
def mean(text, v): return m.read(m.text_ids(text), (v,))[v][1:]
for v in (36, 42):
    a = mean("I am furious. This is outrageous, I hate this, everything is broken and I am so angry!", v)
    b = mean("I am calm. This is pleasant, I like this, everything is fine and I am so relaxed.", v)
    d = a.mean(0) - b.mean(0); dirs[f"annoyed_v{v}"] = (d / np.linalg.norm(d)).astype(np.float32)
    dirs[f"sad_v{v}"] = dirs[f"annoyed_v{v}"]
    info["visits"][str(v)] = {"mean_accuracy": 1.0, "mean_norm": float(np.linalg.norm(np.vstack([a, b]), axis=1).mean())}
del m
np.savez(D / "directions.npz", **dirs); json.dump(info, open(D / "directions.json", "w"))
args = ("src/steer_try.py", "--only", "annoyed", "--visits", "36,42", "--strengths", "2")
run(*args)
prompts = json.load(open(PLAN / "steer_prompts.json"))
base = lines(D / "steer" / "_base.jsonl")
if sorted(r.get("prompt", "") for r in base) != sorted(prompts): fail("_base.jsonl needs exactly one line per prompt")
if any(len(r.get("answer", "")) < 10 for r in base): fail("_base.jsonl: a plain answer is empty")
rows = lines(D / "steer" / "annoyed.jsonl")
got = sorted((r.get("visit"), r.get("strength"), r.get("prompt")) for r in rows)
want = sorted((v, 2, p) for v in (36, 42) for p in prompts)
if [(a, float(b), c) for a, b, c in got] != [(a, float(b), c) for a, b, c in want]: fail(f"annoyed.jsonl needs one line per visit, strength and prompt: 6 lines; found {len(rows)} with (visit, strength) {sorted(set(g[:2] for g in got))}")
plain = {r["prompt"]: r["answer"] for r in base}
if sum(r["answer"] != plain[r["prompt"]] for r in rows) < 3: fail("the pushed answers are the same as the plain ones: is the vector passed as add={visit: direction * strength * mean_norm}?")
if (D / "steer" / "sad.jsonl").exists(): fail("--only annoyed also wrote sad.jsonl")
rerun_is_idle(D / "steer", *args, seconds=60)
ok("\n".join(f"v{r['visit']}: {r['answer'][:110]!r}" for r in rows))
