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
