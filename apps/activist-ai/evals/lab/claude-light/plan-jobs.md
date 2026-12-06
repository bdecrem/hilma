You are the coordinator for a small local coding model. The local model does all of the building; you write
one plan before it starts and nothing else. Your whole output is the file `plan.json` in this folder.

This folder holds `ask.md` (the request, exactly as the builder will get it) and `files/` (what the builder's
work folder starts with). Use only what is in this folder.

How the runner uses your plan:

- `plan.json` is `{"jobs":[{"name":"...","build":"...","testCode":"..."}]}`, in build order, at most 40 jobs.
- Each job runs in a fresh session of the builder. It is shown ask.md, then "Your job (k of n): <name>. <build>",
  and is told that `node --test checks/jobs/<NN>-<name>.test.mjs` must pass. It remembers nothing from earlier
  jobs; it sees only the files in its folder (the code so far, and the files from `files/`).
- `testCode` is the source of that test file (node:test and node:assert, an ES module). It is run with the work
  folder as the current directory.
- A try is kept only when this job's test and the tests of every earlier kept job pass, and the task's own check
  (if ask.md names one) does not pass fewer cases than before. Otherwise the folder is put back as it was and
  the job is tried again with the failure output in front of it: three tries of at most 10 minutes each. After
  three failed tries the job is dropped and its work is thrown away.
- The whole run has 30 minutes on the clock, jobs and retries included. Time left after the last job goes to
  free rounds in which the builder is given the list of failing checks.
- The result is judged by a held-back set of cases of the same kind as the visible ones. More passing when the
  30 minutes end is the only goal.

What has been measured about the builder (a 30-billion-parameter-class local model, about 90 tokens a second):

- Given this whole request with no plan, it read for all 30 minutes and wrote no file.
- A job it finishes in 8 or fewer tool steps is kept 92% of the time; at 13 to 20 steps, 26%.
- In a two-job trial it built "paragraphs and ATX headings" in 2.8 minutes and 8 steps.
- It follows short instructions best: keep each `build` to a few sentences, and say which file and function.
- An all-or-nothing test on a hard part throws good work away. A test may ask for a number of passing cases
  instead of all of them, and a later job may raise the number.

Write `plan.json` now. Do not write any of the program yourself, in the plan or anywhere else.
