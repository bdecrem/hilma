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

# Added Dec 4 by the lead: directions.py split single rows at random, so one half of a matched pair trained the
# cut the other half was tested on, and ideas that push well scored at a coin toss (annoyed 38%). This scores
# by whole pairs. The page shows these numbers.
build("reading", """
Write src/reading.py. Pure numpy, no model. It measures how well each idea can be read from the model's state.
- Input: $INSIDE_DATA/contrast_acts/<id>.npz with keys "v6", "v36", "v42", "v45" (arrays [n, 2304]) and "has"
  (n booleans). Rows come in pairs: row 2i has the idea, row 2i+1 is the same passage without it. Skip a file
  where "has" is not True, False, True, False, ...
- For each idea and each visit: a = the rows with the idea, b = the rows without (float64), P = number of pairs.
  5 folds over PAIRS: idx = np.random.default_rng(0).permutation(P); fold k tests idx[k::5] and trains on the rest.
  In a fold: w = mean over train pairs of (a - b). cut = ((a[train] @ w).mean() + (b[train] @ w).mean()) / 2.
  "accuracy" = share, over all folds, of test rows on the right side (a @ w > cut, b @ w <= cut).
  "paired" = share, over all folds, of test pairs where (a - b) @ w > 0.
- Output: $INSIDE_DATA/reading.json = {"<id>": {"6": {"accuracy": 0.8, "paired": 0.98}, "36": {...}, "42": {...},
  "45": {...}}}. Print one line per idea. --limit N does only the first N files.
""", fixture=[{"path": "contrast_acts", "files": 3}], **{"try": ["src/reading.py"], "expect": [{"path": "reading.json"}]})
run("reading_all", "py src/reading.py", hours=0.1, expect=[{"path": "reading.json"}])


# ------------------------------------------------------------------ part 2: the map of ideas nobody named
# These steps use the generic check: "try" is run on a small sample of the real data ("fixture"), then every
# "expect" must hold. SITE below means: json.load(open($INSIDE_DATA/steer_summary.json))["site"].
build("requests", """
Write src/requests.py. It has Inkmini write many different things people ask an assistant.
- json.load(open(os.environ["INSIDE_PLAN"] + "/families.json")) gives {"families": [...], "tones": [...]}.
- --n N (default 4000): stop when $INSIDE_DATA/corpus/requests.jsonl has N lines. Each batch: pick a family and a
  tone with random.Random(batch number), ask_json for a JSON array of 10 different requests of that family in
  that tone, each 1 to 6 sentences, with concrete made-up details (names, numbers, pasted code or text where it fits).
- Append one line per new request: {"id": "r000123", "family", "tone", "text"}. Skip texts already in the file.
""", **{"try": ["src/requests.py", "--n", "20"], "expect": [{"path": "corpus/requests.jsonl", "min": 20, "fields": ["id", "family", "tone", "text"]}]})
run("requests_all", "py src/requests.py --n 4000", hours=2.5, expect=[{"path": "corpus/requests.jsonl", "min": 3000}])

build("answers", """
Write src/answers.py. For every line of $INSIDE_DATA/corpus/requests.jsonl ({"id", "text", ...}) whose id is
not yet in $INSIDE_DATA/corpus/answers.jsonl: answer = ask(text, effort="low", max_tokens=600); append
{"id", "text", "answer"}. If ask raises, print it and go on to the next request. --limit N: at most N requests.
""", fixture=[{"path": "corpus/requests.jsonl", "lines": 5}], **{"try": ["src/answers.py"], "expect": [{"path": "corpus/answers.jsonl", "min": 4, "fields": ["id", "text", "answer"]}]})
run("answers_all", "py src/answers.py", hours=7, expect=[{"path": "corpus/answers.jsonl", "min": 1500}])

build("record", """
Write src/record.py. It reads Inkmini's state at visit SITE for every token of every exchange in
$INSIDE_DATA/corpus/answers.jsonl ({"id", "text", "answer"}).
- For an exchange: ids = m.conversation_ids(text, answer)[:1500]; a = m.read(ids, (SITE,))[SITE] ([tokens, 2304]).
- Shards of --per-shard exchanges (default 50), in file order: $INSIDE_DATA/acts/shard_00000.npy holds the
  exchanges' arrays stacked, as float16; $INSIDE_DATA/acts/shard_00000.json is a list, one entry per exchange:
  {"id", "start": first row in the shard, "n": rows, "tokens": m.tokens(ids)}.
- Skip a shard whose two files exist. Write the .npy first (to a .tmp name, then os.replace), then the .json.
  Only full shards, except the last one. --limit N: at most N shards.
""", fixture=[{"path": "corpus/answers.jsonl", "lines": 6}, {"path": "steer_summary.json"}], **{"try": ["src/record.py", "--per-shard", "3"], "expect": [{"path": "acts/shard_*.npy", "min": 2}, {"path": "acts/shard_*.json", "min": 2}]})
run("record_all", "py src/record.py", hours=3, expect=[{"path": "acts/shard_*.json", "min": 30}])

build("sae", """
Write src/sae.py: train a sparse autoencoder on the rows of $INSIDE_DATA/acts/shard_*.npy (float16 [rows, 2304])
with mlx. It learns --features F directions (default 16384) such that every row is rebuilt from only --k of
them (default 32). Other arguments: --steps (default 30000), --batch (default 4096), --lr (default 2e-4).
- Data: load the shards one at a time with np.load, convert to float32. Before training compute from the first
  shard: mean (a vector) and scale (the mean row length after subtracting mean). Every row x becomes
  (x - mean) / scale. A batch is random rows of the shard in memory; move to another random shard every 50 steps.
- Parameters: W_dec [2304, F] random normal with every column scaled to length 1; W_enc = W_dec.T copied;
  b_enc zeros [F]; b_dec zeros [2304].
- Forward: pre = (x - b_dec) @ W_enc.T + b_enc; z keeps the k largest values of each row of pre (and those only
  where positive), all others zero; out = z @ W_dec.T + b_dec; loss = mean((out - x) ** 2).
  For top-k use mx.argpartition or mx.topk on -pre and build a mask; the mask needs no gradient (mx.stop_gradient).
- Train with mlx.optimizers.Adam and mx.value_and_grad or nn.value_and_grad over a small nn.Module. After each
  step rescale every column of W_dec to length 1. Call mx.eval on the loss and parameters every step.
- Every 500 steps and at the end: save $INSIDE_DATA/sae/sae.npz (W_enc, b_enc, W_dec, b_dec, mean, scale, as
  numpy float32) and $INSIDE_DATA/sae/metrics.json {"step", "explained", "dead", "features", "k"} where
  explained = 1 - loss / mean(x ** 2) on the last batch, and dead = the share of features that were never in
  the top k during the last 500 steps. Print the step, loss and explained every 100 steps.
- On start, if sae.npz and metrics.json exist with the same features and k, load them and continue from "step".
  When "step" has reached --steps, do nothing.
""", steps=40, time=1200, fixture=[{"path": "acts", "files": 6}], **{"try": ["src/sae.py", "--features", "1024", "--k", "16", "--steps", "400", "--batch", "512"], "expect": [{"path": "sae/sae.npz"}, {"path": "sae/metrics.json", "key": "explained", "min": 0.3}]})
run("sae_all", "py src/sae.py", hours=4, expect=[{"path": "sae/metrics.json", "key": "explained", "min": 0.5}, {"path": "sae/metrics.json", "key": "step", "min": 30000}])

build("top", """
Write src/top.py. It finds, for every feature of the autoencoder in $INSIDE_DATA/sae/sae.npz (W_enc [F, 2304],
b_enc, b_dec, mean, scale), the tokens where it fires hardest. numpy only is fine (or mlx for the matrix product).
- For each shard ($INSIDE_DATA/acts/shard_*.npy with its .json: a list of {"id", "start", "n", "tokens"}), in
  chunks of 8192 rows: x = (rows - mean) / scale; pre = (x - b_dec) @ W_enc.T + b_enc; a feature FIRES on a row
  when it is among that row's k largest values of pre (k from sae/metrics.json) and positive.
- Keep per feature: how many rows it fired on (count), and its 20 largest firings as (value, shard number, row).
  Do it with arrays, not Python loops over rows: after each chunk, per feature merge the chunk's best with the
  kept best (np.argpartition along the rows axis on a [rows, F] array of fired values is fine).
- Then write $INSIDE_DATA/features/examples.jsonl, one line per feature with count >= 5, most frequent first:
  {"feature": int, "count": int, "examples": [{"value": float, "id": exchange id, "text": the 14 tokens before
  the row's token, then the token wrapped as <<token>>, then the 5 tokens after, joined into one string}]}
  (a row's token: find the exchange in the shard's .json whose start <= row < start + n; token index row - start).
- This script redoes everything each run unless examples.jsonl is newer than sae.npz. --limit N: only N shards.
""", steps=40, time=1200, fixture=[{"path": "acts", "files": 4}, {"path": "sae/sae.npz"}, {"path": "sae/metrics.json"}], **{"try": ["src/top.py"], "expect": [{"path": "features/examples.jsonl", "min": 50, "fields": ["feature", "count", "examples"]}]})
run("top_all", "py src/top.py", hours=2, expect=[{"path": "features/examples.jsonl", "min": 1000}])

# Rewritten Dec 5 by the lead (Bart: "Ok, take over the project!"). The first ask used ask_json, and the
# model thought for 1,500 to 4,000 tokens on every feature even at effort "none": 35 s a label, most replies
# cut off at the reply limit, three tries timed out. Here the model answers with thinking off (2 to 4 s a
# label) and writes one short note before the name, which names far better than no note at all.
build("label", """
Write src/label.py. It has Inkmini name each feature from its examples. Do NOT use llm.ask or ask_json here
(the model thinks too long on this question). Use the model directly with thinking off:
    from inkmini import Inkmini;  m = Inkmini()      # make it only when there is at least one feature to do
    reply = m.generate(m.chat_ids([{"role": "user", "content": prompt}], think=False), max_tokens=220)["answer"]
- For each line of $INSIDE_DATA/features/examples.jsonl ({"feature", "count", "examples": [{"text", ...}]}), in
  file order, whose feature is not yet in $INSIDE_DATA/features/labels.jsonl:
- Clean the first 12 example texts with exactly this function (the pieces were joined with spaces; this puts
  the real text back and marks the piece as [[piece]]):
    def plain(t):
        t = t.replace("<|end_message|>", "").replace("<|", "<").replace("|>", ">").replace("\\n", " ")
        t = t.replace("  ", "\\x00").replace(" ", "").replace("\\x00", " ")
        return t.replace("<<", " [[").replace(">>", "]] ").strip()
  marked = for each cleaned text, the part between [[ and ]], stripped.
- The prompt, exactly (LINES = the cleaned texts numbered "1. ...", one per line; MARKED = " | ".join(marked)):
    One unit inside a language model switches on at the piece in [[double brackets]] in each line below. The
    model cuts text into pieces, so a marked piece is often only part of a word: that is never the pattern.

    LINES

    The marked pieces, in order: MARKED

    What do the marked pieces, or the places they sit in, have in common? It may be the piece itself (the same
    word, the same kind of word), what the text around it is about, or what comes right before or after.

    Reply only JSON, the keys in this order: {"seen": what the marked pieces are and what the lines are about,
    under 40 words, "odd": how many of the lines do not fit, a number, "name": 2 to 5 plain words that name the
    pattern itself, "about": one plain sentence, "clear": 1 to 5, where 5 means every line plainly fits and 1
    means no pattern}
- Read the reply: drop ``` fences, take the first JSON object (json.JSONDecoder().raw_decode from the first
  "{"). It is good when "name" is a non-empty string, "about" is a string and "clear" is a number; clear is
  kept as an int from 1 to 5. A bad reply: ask once more; bad again: use name "unclear", about "", clear 1.
- Append {"feature", "name", "about", "clear", "count"} for EVERY feature it reaches (so none is asked twice
  on a later run) and print one line. --limit N: at most N features this run.
""", fixture=[{"path": "features/examples.jsonl", "lines": 5}], **{"try": ["src/label.py"], "expect": [{"path": "features/labels.jsonl", "min": 4, "fields": ["feature", "name", "about", "clear"]}]})
run("label_all", "py src/label.py --limit 6000", hours=5, expect=[{"path": "features/labels.jsonl", "min": 1500}])

build("link", """
Write src/link.py. numpy only. It finds which autoencoder features lie closest to each named idea.
- SITE = json.load($INSIDE_DATA/steer_summary.json)["site"]. For each key "<idea>_v<SITE>" of
  $INSIDE_DATA/directions.npz (a unit vector d): cosine with every column of W_dec in $INSIDE_DATA/sae/sae.npz
  (W_dec is [2304, F]; divide by the column lengths). Keep the 8 features with the largest cosine.
- Names: $INSIDE_DATA/features/labels.jsonl lines {"feature", "name", "about", "clear"} (a feature may be missing).
- Output $INSIDE_DATA/links.json: {"<idea>": [{"feature", "cosine", "name" (or null), "about" (or null)}, ...]}.
""", fixture=[{"path": "steer_summary.json"}, {"path": "directions.npz"}, {"path": "sae/sae.npz"}, {"path": "features/labels.jsonl"}], **{"try": ["src/link.py"], "expect": [{"path": "links.json"}]})
run("link_all", "py src/link.py", hours=0.2, expect=[{"path": "links.json"}])

build("steer_features", """
Write src/steer_features.py. It pushes Inkmini along single autoencoder features while it answers.
- Which features: from $INSIDE_DATA/features/labels.jsonl take those with clear >= 4, sorted by clear (high
  first) then count (high first); the first --top N of them (default 300); plus every feature in
  $INSIDE_DATA/links.json.
- SITE and the size of a push: SITE = steer_summary.json["site"]; mean_norm =
  json.load($INSIDE_DATA/directions.json)["visits"][str(SITE)]["mean_norm"]. The vector for feature f:
  column f of W_dec ($INSIDE_DATA/sae/sae.npz), divided by its length, times 2 * mean_norm.
- Prompts: the first two of $INSIDE_PLAN/steer_prompts.json. For each feature and prompt:
  ids = m.chat_ids([{"role": "user", "content": prompt}], think=False);
  answer = m.generate(ids, max_tokens=60, add={SITE: vector})["answer"].
- Append {"feature", "prompt", "answer"} to $INSIDE_DATA/feature_steer.jsonl; skip pairs already there.
  --limit N: at most N generations.
""", fixture=[{"path": "steer_summary.json"}, {"path": "directions.json"}, {"path": "sae/sae.npz"}, {"path": "features/labels.jsonl", "lines": 40}, {"path": "links.json"}], **{"try": ["src/steer_features.py", "--top", "2", "--limit", "4"], "idle": False, "expect": [{"path": "feature_steer.jsonl", "min": 4, "fields": ["feature", "prompt", "answer"]}]})
run("steer_features_all", "py src/steer_features.py", hours=3, expect=[{"path": "feature_steer.jsonl", "min": 300}])

# ------------------------------------------------------------------ part 3: the page
build("export", """
Write src/export.py. Pure Python. It gathers everything into one file for a web page:
$INSIDE_DATA/page/data.js, containing exactly:  window.DATA = <one JSON object>;
The object:
- "site": steer_summary.json["site"]; "numbers": {"tokens_read": total "n" over all acts/shard_*.json,
  "features": sae/metrics.json["features"], "explained": its "explained", "labelled": lines in labels.jsonl}
- "prompts": $INSIDE_PLAN/steer_prompts.json; "plain": {prompt: answer} from steer/_base.jsonl
- "ideas": for each idea of $INSIDE_PLAN/ideas.json: {"id", "name", "has", "accuracy": reading.json[id]
  ({"6": {"accuracy", "paired"}, ...}), "works", "strength" (from steer_summary.json["ideas"][id]),
  "pushed": the lines of steer/<id>.jsonl whose visit is the site, as [{"strength", "prompt", "answer"}],
  "features": links.json[id], "example": the first "has": true text and the first "has": false text of
  contrast/<id>.jsonl as {"with", "without"}}
- "features": for each line of features/labels.jsonl with clear >= 3: {"feature", "name", "about", "clear",
  "count", "examples": the first 8 example texts from features/examples.jsonl, "pushed": [{"prompt", "answer"}]
  from feature_steer.jsonl (may be empty)}
Every input file is under $INSIDE_DATA unless said. A missing optional file gives an empty value, not a crash.
""", fixture=[{"path": p} for p in ("steer_summary.json", "directions.json", "reading.json", "links.json", "sae/metrics.json", "steer", "contrast", "acts", "feature_steer.jsonl")] + [{"path": "features/labels.jsonl", "lines": 60}, {"path": "features/examples.jsonl", "lines": 400}], **{"try": ["src/export.py"], "expect": [{"path": "page/data.js"}]})

build("page", """
Write src/page.html: one self-contained web page (its own CSS and JavaScript, no libraries, no network) that
shows window.DATA from <script src="data.js"></script>. Then add to src/export.py: copy src/page.html to
$INSIDE_DATA/page/index.html. To learn DATA's shape, run `py src/export.py` and read the start of
$INSIDE_DATA/page/data.js.
The page, top to bottom:
1. Title "Inside Inkmini", one line under it: "What happens inside the model Ola runs on, found by the model
   itself." Then one row of four big numbers from DATA.numbers with a small label under each.
2. "Ideas we named": on the left a list of DATA.ideas names (a small dot: filled when "works"); click one and
   the right side shows: its "has" sentence; four thin bars for accuracy at visits 6, 36, 42, 45; a slider with
   stops Off, 1, 2, 4 and under it the answer to each of the three prompts at that stop (Off = DATA.plain; the
   others from "pushed"); then "Closest units" as chips (name and cosine) from "features".
3. "Units the model found on its own": a search box that filters DATA.features by name and about; a list of
   50 at a time (name, about, count); click one to open its examples (the text between << and >> shown on the
   accent colour) and its pushed answers beside the plain answers.
Look: page colour #f7f3ea, text #1d1b19, one accent #e5481f, hairlines #d9d2c3. Headings in Georgia, body in
system-ui, 17px, line height 1.5. Width at most 1040px, centred, generous space. No shadows, no rounded cards,
no gradients, no emoji. Under 720px wide everything is one column. The first idea is open when the page loads.
""", steps=40, time=1200, fixture=[{"path": p} for p in ("steer_summary.json", "directions.json", "reading.json", "links.json", "sae/metrics.json", "steer", "contrast", "acts", "feature_steer.jsonl")] + [{"path": "features/labels.jsonl", "lines": 60}, {"path": "features/examples.jsonl", "lines": 400}], **{"try": ["src/export.py"], "expect": [{"path": "page/data.js"}, {"path": "page/index.html"}]})
run("page_all", "py src/export.py", hours=0.2, expect=[{"path": "page/index.html"}, {"path": "page/data.js"}])

# Added Dec 6 by the lead after looking at the finished page: it said "0 labels" (export.py counted a file
# that does not exist) and the list of units opened on the most frequent ones, which are the least clear.
_PAGE_FILES = [{"path": p} for p in ("steer_summary.json", "directions.json", "reading.json", "links.json", "sae/metrics.json", "steer", "contrast", "acts", "feature_steer.jsonl")] + [{"path": "features/labels.jsonl", "lines": 60}, {"path": "features/examples.jsonl", "lines": 400}]
build("polish", """
Change src/export.py in three small ways. Change nothing else in it, and do not touch src/page.html.
1. "numbers"."labelled" must be the number of lines in $INSIDE_DATA/features/labels.jsonl. Today it counts
   $INSIDE_DATA/labels.jsonl, which does not exist, so the page says 0.
2. Remove the early exit that prints "skip: page/data.js already exists": every run writes page/data.js again
   (still whole: write data.js.tmp, then os.replace).
3. "features": leave out any whose name is "unclear" (any letter case), and order the rest: clear high first;
   then those with a non-empty "pushed" first; then count high first.
Then run `py src/export.py` and print the "numbers" object and the first five feature names from the new
$INSIDE_DATA/page/data.js.
""", idle=False, fixture=_PAGE_FILES, **{"try": ["src/export.py"], "expect": [{"path": "page/data.js"}, {"path": "page/index.html"}]})
run("page_again", "py src/export.py", hours=0.2, expect=[{"path": "page/index.html"}, {"path": "page/data.js"}])

pathlib.Path(__file__).with_name("plan.json").write_text(json.dumps({"steps": S}, indent=1))
print(len(S), "steps")
