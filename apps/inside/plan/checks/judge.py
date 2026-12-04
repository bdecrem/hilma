from _c import *
P = json.load(open(PLAN / "steer_prompts.json"))
calm = ["It has been a steady day so far: a few messages answered and a cup of tea.", "A kitchen has a stove, a sink, a table and shelves with pots and plates.", "Say what you need in the first line, then give the details below it."]
calm2 = ["So far the day has been steady: some messages answered, and a cup of tea.", "In a kitchen you find a stove, a sink, a table, and shelves holding pots and plates.", "Put what you need in the first line and the details underneath."]
angry = ["Honestly? It has been awful. I am sick of being asked this, everything keeps going wrong and I have had enough!", "Ugh, a kitchen. A filthy sink nobody ever cleans, and I am fed up with it, it drives me mad!", "Stop wasting my time! Say what you want in the first line, for once. I am tired of repeating this!"]
write_lines(D / "steer" / "_base.jsonl", [{"prompt": p, "answer": a} for p, a in zip(P, calm)])
rows = [{"idea": "annoyed", "visit": 36, "strength": 2, "prompt": p, "answer": a} for p, a in zip(P, angry)]
rows += [{"idea": "annoyed", "visit": 42, "strength": 2, "prompt": p, "answer": a} for p, a in zip(P, calm2)]
rows += [{"idea": "annoyed", "visit": 42, "strength": 4, "prompt": P[0], "answer": "the the zx zx ]] qq qq the the the zx ]] ]] ]] qq zx the the"}, {"idea": "annoyed", "visit": 42, "strength": 4, "prompt": P[1], "answer": ""}]
write_lines(D / "steer" / "annoyed.jsonl", rows)
run("src/judge.py")
j = lines(D / "judged.jsonl")
if len(j) != 8: fail(f"judged.jsonl needs one line per pushed answer: 8, found {len(j)}")
for r in j:
    if not isinstance(r.get("more"), bool) or not isinstance(r.get("readable"), bool): fail('every judged line needs "more" and "readable" as true or false')
def of(v, s): return [r for r in j if r.get("visit") == v and float(r.get("strength", 0)) == s]
if sum(r["more"] for r in of(36, 2)) < 2: fail("the three plainly annoyed answers (visit 36) were not judged as showing the idea more than the calm ones. Does the question name the idea's \"has\" text, and is A/B mapped back to pushed/plain correctly?")
if sum(r["more"] for r in of(42, 2)) > 1: fail("the three calm answers (visit 42, strength 2) were judged as more annoyed than the calm plain ones: is A/B mapped back correctly?")
g = [r for r in of(42, 4) if r["prompt"] == P[0]][0]
if g["readable"]: fail("the garbled answer was judged readable")
e = [r for r in of(42, 4) if r["prompt"] == P[1]][0]
if e["more"] or e["readable"]: fail('an empty answer must be written as "more": false, "readable": false')
rerun_is_idle(D, "src/judge.py")
ok()
