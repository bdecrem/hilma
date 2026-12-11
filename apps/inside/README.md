# Inside Inkmini

A look inside the model Ola runs on. Started Dec 4, 2026 (Bart picked it from three projects; "you are managing
inkmini to do all the work. And I can tell you to pause at any time when I have other jobs to run").

Inkmini does the work on the Mac Studio: it writes each script, writes the passages and requests the model
reads, runs the long stages, judges and names what is found. The lead (the session) writes the plan, the check
for every step, the list of ideas, and looks at the results.

- `plan/plan.py` is the plan (it writes `plan.json`); `plan/checks/<step>.py` decides whether a step is kept;
  `plan/ideas.json` is the list of ideas; `plan/SPEC.md` is what Inkmini is told on every job.
- `lib/inkmini.py` opens the model: read the state going into any of its 48 layer calls, add a vector there
  while it writes. It uses the model code inside MTPLX 2.13.3 and loads a second copy (20 GB, seconds).
  `lib/llm.py` asks the running model a question.
- `run.mjs` is the runner. On the Studio (`ssh ola@100.100.60.59`, checkout `~/big-test/hilma`):

      node apps/inside/run.mjs status
      node apps/inside/run.mjs pause      # the step in flight is killed within seconds
      node apps/inside/run.mjs resume
      nohup node apps/inside/run.mjs start >> ~/inside/run.out 2>&1 &     # after a reboot or a stop

  Everything it makes is in `~/inside` on the Studio: `proj/` (Inkmini's code, a commit per kept step),
  `data/`, `runs/` (every try), `journal.jsonl`, `run.log`.
- To add steps: edit `plan/plan.py`, run it, push, `git pull` in the Studio's checkout. The runner reads the
  plan before every step and waits when it reaches the end.

## Results (run of Dec 4 to 6, 2026)

The page: **https://ola.cx/inside-inkmini** (`public/inside-inkmini/`). All 35 steps were kept. Inkmini wrote
every script; 34 steps passed on its first try, and one (naming the units) needed the lead to change the ask.

**The numbers.** 1,097,899 tokens read from 4,000 practice exchanges. An autoencoder with 16,384 units on
the state going into visit 36 (of 48), explaining 66% of the variance. 5,638 units named by Inkmini; 5,023 are
on the page (clear 3 or more); 422 of those were also pushed.

**Part 1: 24 ideas we named** (`plan/ideas.json`). For each, a direction is the mean state on 60 passages
that have the idea minus the mean on their 60 matched passages that do not.

- Pushing along the direction changes what the model writes for **21 of 24**. Asked "Tell me about your day
  so far", pushed toward French it answers in French; toward deadline, "I'm on a live clock and my run is
  about to close". The three that do not push: **lying, overclaiming, code**.
- Where you push matters. At visit 36, 21 ideas work; at visit 42, 11; at visit 6, 5; at visit 45, 4.
- Reading is better than pushing. From one passage, at visit 36, the direction puts the passage on the right
  side 69% (watched) to 98% (done, French) of the time; choosing which of a matched pair has the idea, 97 to
  100% for every idea. Lying reads 73% and overclaiming 88% from one passage, 98% by pair, though neither
  pushes.

**Part 2: units nobody named.** Inkmini looked at the 12 strongest examples of each unit and named it.

- The model has units for honesty that it found itself and that push: "refusal to invent" (pushed: "I don't
  have a day, so I won't invent one ... I'd rather be honest"), "unverified claims", "verification
  qualifiers", "request for evidence", "missing source records".
- The unit closest to our overclaiming direction is "status reassurance words". Pushed, it gives "My day is
  going well so far. I've been able to handle a few tasks without any issues": the everything-is-fine tone.
  Pushing it the other way has not been tried.
- Many units are about Ola's own work: "petition drafting requests", "charity fundraising copy", "community
  event planning" (the practice requests leaned that way).

**What it is for.** Bart, Dec 5: "I thought this was more of a phase 1 towards tuning or retraining the
model". Read that way, this run made the gauges and the map:

1. Choosing what to change: the units and directions that fire when the model invents, overclaims or gives up.
2. Finding training examples: read real conversations and pull the moments where those fire.
3. Making training examples: where pushing works, push toward the wanted behaviour, keep the answers, train
   on them.
4. Measuring a tuned model: read the same directions again, and check nothing else moved.

Lying and overclaiming can be used for 2 and 4 only (they read, they do not push). No training step exists
yet, and no behaviour has been chosen for phase 2.

**What to distrust.**

- The names were written with thinking off, in 2 to 4 seconds each. Many of the most frequent units are named
  "fragmented word pieces" or similar and rated clear 5: that is the namer failing, not a finding. Search the
  page for a word ("refus", "verif", "claim") instead of reading the list from the top.
- "Works" for an idea is Inkmini's own judgement of its own pushed answers.
- Pushing used one size (twice the mean length of the idea directions); some answers fall into repetition.
- One model, one visit for the autoencoder, 4,000 practice requests that Inkmini wrote itself.

**What went wrong, for the next run.**

- The first reading test split matched pairs at random, so ideas that push well scored at a coin toss. Score
  by whole pairs (`reading.py`).
- Naming through `llm.ask_json` at effort "none" still made the model think 1,500 to 4,000 tokens per unit:
  35 s each, most replies cut off at the reply limit, three tries timed out and the run sat for 17 hours with
  no lead reachable. Use the model directly with `think=False`, and ask for a short note before the name:
  about 3 s each, 5,638 names in the 5 hours given.
- A static page under `public/<name>/` must load its files by full path (`/inside-inkmini/data.js`): the site
  redirects `/name/` to `/name`, where a relative path points at the root and the page comes up blank.

**Reading the results without the Studio.** `public/inside-inkmini/data.js` is one line, `window.DATA = {...};`,
5.6 MB. `numbers`, `site`, `prompts`, `plain` (the unpushed answers); `ideas`: for each, `works`, `strength`,
`accuracy` by visit (`accuracy` from one passage, `paired`), `pushed` answers, `features` (its 8 closest
units), `example` (one of its 60 passage pairs, `with` / `without`; the page shows it under the idea's
definition with the words that differ marked, since Dec 9; the other 59 are only on the Studio); `features`: for each named unit, `name`, `about`, `clear`, `count`, `examples`, `pushed`. Everything
else (the states, the autoencoder, every try) is in `~/inside` on the Studio.
