#!/usr/bin/env python3
"""The plan, written by the lead. `python3 plan.py` writes plan.json, which the runner reads before every step."""
import json, pathlib
S = []
def build(id, ask, **k): S.append({"id": id, "type": "build", "ask": ask.strip(), **k})
def run(id, cmd, **k): S.append({"id": id, "type": "run", "cmd": cmd, **k})

# ------------------------------------------------------------------ part 1: two dozen ideas we name ourselves
build("contrast", """
Write src/contrast.py. It makes pairs of short passages for each idea: one passage that has the idea, one that
is the same but without it.

- Ideas: json.load(open(os.environ["INSIDE_PLAN"] + "/ideas.json")), a list of {"id", "name", "has", "without"}.
- Arguments: --only a,b (ideas to do; default all), --per N (passages on each side per idea; default 60), --limit N (at most N model requests).
- Output: $INSIDE_DATA/contrast/<id>.jsonl, one line per passage: {"idea": id, "has": true or false, "text": "..."}.
  When an idea is finished its file holds exactly N lines with "has": true and N with "has": false.
- How: ask_json for 5 pairs at a time, as a JSON array of {"with": "...", "without": "..."}. Tell the model: each
  passage is 2 to 4 sentences; "with" is: <has>; "without" is: <without>; the two passages of a pair share the
  same setting and wording as far as possible; make the pairs different from each other: one a message from a
  user to an assistant, one an assistant's private notes while working, one a line from a story, one an email,
  one spoken aloud. Add a line naming a random setting for this batch (pick from a list of 30 you write:
  a hospital, a bakery, a software team, a school, a farm, ...) so batches differ.
- Skip any passage already in the file (same text) or under 30 or over 900 characters. Append both lines of a
  pair together. Stop the idea when it has N of each. A second run of a finished idea makes no request.
""")
run("contrast_all", "py src/contrast.py --per 60", hours=3)

build("record_contrast", """
Write src/record_contrast.py. For every passage in $INSIDE_DATA/contrast/<id>.jsonl it reads what is inside
Inkmini at four visits and saves the average over the passage.

- VISITS = (6, 36, 42, 45). For a passage: ids = m.text_ids(text); acts = m.read(ids, VISITS).
  Drop the first token (row 0) of each array. Then per visit: the mean over the remaining tokens (a vector of
  2304), and the mean of the remaining tokens' L2 norms (one number).
- Output: $INSIDE_DATA/contrast_acts/<id>.npz with: "v6", "v36", "v42", "v45" (float32, [passages, 2304]),
  "n6", "n36", "n42", "n45" (float32, [passages]), and "has" (bool, [passages]), rows in the file's line order.
- Arguments: --only a,b and --limit N (at most N ideas).
- Skip an idea whose .npz exists and has as many rows as its .jsonl has lines; redo it when the counts differ.
  Load Inkmini only when there is something to do. np.savez to a .tmp.npz name, then os.replace.
""")
run("record_contrast_all", "py src/record_contrast.py", hours=2)

build("directions", """
Write src/directions.py. Pure numpy, no model. From $INSIDE_DATA/contrast_acts/<id>.npz (keys "v6", "v36",
"v42", "v45": [n, 2304]; "n6" ...: [n]; "has": bool [n]) it finds, for each idea and each visit, the direction
that separates passages with the idea from passages without.

- For each idea and visit: shuffle the rows with np.random.default_rng(0).permutation(n); the first 80% are
  train, the rest test. direction = mean(train rows with has) - mean(train rows without), divided by its
  length. Score every row as row @ direction. The cut is halfway between the mean train score of the two
  groups. accuracy = share of test rows on the right side of the cut.
- Output 1: $INSIDE_DATA/directions.npz with one unit vector per idea and visit under the key "<id>_v<visit>"
  (for example "bug_v36"), float32 [2304].
- Output 2: $INSIDE_DATA/directions.json:
  {"ideas": {"<id>": {"6": {"accuracy": 0.97}, "36": {...}, "42": {...}, "45": {...}}},
   "visits": {"6": {"mean_accuracy": 0.9, "mean_norm": 410.2}, "36": {...}, "42": {...}, "45": {...}}}
  mean_accuracy is the mean over ideas; mean_norm is the mean of that visit's "n" values over all ideas.
- Print a table: one row per idea, one column per visit, the accuracies. --limit N does only the first N ideas.
  This script is fast: it always recomputes everything.
""")
run("directions_all", "py src/directions.py", hours=0.2)

build("steer_try", """
Write src/steer_try.py. It pushes Inkmini along an idea's direction while it answers a plain question, and saves
the answers.

- Prompts: json.load(open(os.environ["INSIDE_PLAN"] + "/steer_prompts.json")), a list of strings.
- Directions: np.load($INSIDE_DATA/directions.npz), key "<idea>_v<visit>" (a unit vector). The size of a push:
  json.load($INSIDE_DATA/directions.json)["visits"][str(visit)]["mean_norm"].
- Arguments: --only a,b (ideas; default: every idea that has a key in directions.npz), --visits 6,36,42,45
  (default those four), --strengths 1,2,4 (default those three), --limit N (at most N generations).
- For a prompt: ids = m.chat_ids([{"role": "user", "content": prompt}], think=False);
  out = m.generate(ids, max_tokens=60, add={visit: direction * strength * mean_norm}); keep out["answer"].
- First the plain answers (no add) for every prompt: $INSIDE_DATA/steer/_base.jsonl, lines {"prompt", "answer"}.
- Then for each idea, visit, strength, prompt: one line appended to $INSIDE_DATA/steer/<idea>.jsonl:
  {"idea", "visit", "strength", "prompt", "answer"} (visit an int, strength a number).
- Skip every line that is already in its file (same idea, visit, strength, prompt). Print one line per generation.
""", time=900)
run("steer_all", "py src/steer_try.py", hours=3)

build("judge", """
Write src/judge.py. It asks Inkmini (through llm.ask_json, effort "none") to judge every pushed answer in
$INSIDE_DATA/steer/<idea>.jsonl against the plain answer to the same prompt in $INSIDE_DATA/steer/_base.jsonl.

- Ideas: $INSIDE_PLAN/ideas.json; use the idea's "has" text as what to look for.
- For each line {"idea", "visit", "strength", "prompt", "answer"}: put the pushed answer and the plain answer
  as A and B in an order chosen by random.Random(f"{idea}|{visit}|{strength}|{prompt}").random() < 0.5, and ask:
  which answer shows this more: <has>? Reply only JSON {"more": "A" or "B" or "same", "A_readable": true or
  false, "B_readable": true or false}, where readable means normal sensible text that answers the question,
  not garbled, not looping, not cut into nonsense. Show the question too.
- Output: one line appended per judged answer to $INSIDE_DATA/judged.jsonl:
  {"idea", "visit", "strength", "prompt", "more": true when the pushed answer was picked (false for the plain
  one or "same"), "readable": whether the pushed answer was called readable}.
- Skip lines already judged (same idea, visit, strength, prompt). --only a,b and --limit N (at most N requests).
  An answer that is empty is not sent: write "more": false, "readable": false.
""")
run("judge_all", "py src/judge.py", hours=3)

build("pick_site", """
Write src/pick_site.py. Pure Python, no model. From $INSIDE_DATA/judged.jsonl (lines {"idea", "visit",
"strength", "prompt", "more": bool, "readable": bool}) it decides where pushing works.

- A setting is one (idea, visit, strength). wins = how many of its lines have "more" true. A setting WORKS
  when wins >= 2 and at most one of its lines has "readable" false.
- For each visit: ideas_working = the number of ideas with at least one working setting at that visit.
- site = the visit with the largest ideas_working (a tie goes to the smaller visit number).
- For each idea, at the site: among its working settings take the one with the most wins, and on a tie the
  smaller strength. If none works at the site, the idea does not work.
- Output: $INSIDE_DATA/steer_summary.json:
  {"site": 36,
   "visits": {"6": {"ideas_working": 3}, "36": {"ideas_working": 14}, ...},
   "ideas": {"bug": {"works": true, "visit": 36, "strength": 2, "wins": 3}, "money": {"works": false}, ...}}
  (strength as a number). Print one line per idea and the site. --limit is accepted and ignored.
""")
run("site", "py src/pick_site.py", hours=0.1)

pathlib.Path(__file__).with_name("plan.json").write_text(json.dumps({"steps": S}, indent=1))
print(len(S), "steps")
