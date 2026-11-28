# The night town (OLA-527)

A little town in one web page that grows all night on the Mac Studio. Each round Qwen (Qwen3.8-Flash-Next, the
mayor, one chat call with a JSON answer) reads the town and hands out a few small, different jobs; Inkling 2 Mini
("Inkmini") builds them in opencode, three at a time, each in its own copy; a script with a headless browser and
no model judges each change (loads clean, runs two days, its check true, every earlier check still true, frame not
blank) and merges what passes into the town's git repository. Every job, kept or not, is one line in the journal.

Qwen and Inkmini do not fit in memory together, so the mayor works in turns: `big-model.sh start qwen`, one call,
`big-model.sh back`, then the builders. Qwen is used only here, behind the scenes, never in front of Ola's users.

- `seed/`: the starting town: `core.js` (map, clock, registry, helpers, test surface), `parts/` (ground, road,
  three houses, six people), `TOWN.md` (the API both models get every time), `check.js` (the checks without a
  browser, for the builders).
- `town.mjs`: the loop, the judge, status and report. `start.sh`: the night's launcher. `ATTEMPTS.md`: the trial runs
  before the first night and what each changed.

On the Studio (`ssh ola@100.100.60.59`, `export PATH=/opt/homebrew/bin:$PATH`, repo `~/big-test/hilma`;
Playwright lives in `~/night-town-tools`):

```sh
cd ~/big-test/hilma
apps/night-town/start.sh --until 07:00     # start, from a fresh seed (--resume keeps the town); output ~/night-town.out
node apps/night-town/town.mjs status      # rounds, kept / rejected, the last five jobs, running or not
node apps/night-town/town.mjs stop        # ends after the jobs in progress, Ola's own model loaded
node apps/night-town/town.mjs report      # writes ~/night-town/REPORT.md (works on a partial night)
node apps/night-town/town.mjs live        # writes town/live.html: the whole town in one file, the page to give people
                                          # (through the tunnel, index.html's 124 separate files get 429s); every kept job rewrites it
node apps/night-town/town.mjs look        # judge the town as it is and take a screenshot (no model)
```

Shapes (OLA-540: which shapes of job the Studio's models land). Every journal row carries `shape` (new or edit, lines,
files, other parts named in the ask and read by the code, what the check reads and how long it waits, how exact the
ask is; `shapes.mjs` is the labeler; SHAPES.md has the tables and what changed from them) and the report ends with the tables. `--grid` makes a measuring night: each job
is given a cell to match (`GRID` in town.mjs: one base shape, each cell changing one thing about it) and the report
shows kept share per cell.

```sh
node apps/night-town/shapes.mjs table                          # every job of the last night, by shape (the real rates)
node apps/night-town/shapes.mjs table --git ~/night-town/town  # kept jobs only, from the town's history
node apps/night-town/shapes.mjs fit OLA-385 OLA-412            # Ola's real tickets: labels and a fit score from their words (see SHAPES.md: not predictive yet)
node apps/night-town/shapes.mjs test                           # the labeler on fixed cases
apps/night-town/start.sh --until 07:00 --grid                  # a grid night (start.sh passes its flags on)
```

start.sh runs the loop under caffeinate and starts it again on the same town if it crashes. Directly:
`node apps/night-town/town.mjs night [--fresh] [--until 07:00 | --minutes 30]`; `--jobs 6` jobs per mayor visit; `NIGHT_TOWN_DIR` for another
folder. In `~/night-town`: `town/` (the town, `git log` is its growth; open `town/index.html`), `journal.jsonl` (every
job: Qwen's words and check, the builder's minutes, steps, tokens, the diff's path, the verdict, the judge's output,
the kind of failure), `rounds.jsonl`, `night.log`, `shots/` (day and night after every round), `runs/` (each job's copy).

The night stops on its own at the time given, on `stop`, after three failed mayor turns in a row, with under 20 GB
of disk free, or if Ola's own model does not come back; it always puts Ola's own model back first.
