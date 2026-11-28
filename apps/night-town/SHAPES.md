# Shapes of night jobs (OLA-540)

Bart, Nov 27: "If we can find specific shapes of tickets and tests and types of problems, then can we create issues
and select issues to match." The plan: (1) every night job gets a shape beside its result; (2) a first table from the
night town's first night; (3) a grid night, one thing about the shape changed at a time; (4) the same labels on Ola's
real tickets, a prediction written before a real-work night, then compared; (5) if it holds, a fit score to pick
tickets, a template to write them, and splitting of tickets that do not fit.

## The labels (`shapes.mjs`)

Known before a job is built (these can pick jobs): new file or edit; other parts named in the ask and check; what the
check reads (another part, events, people, buildings, only its own part); how long the check waits (town hours); how
exact the ask is (numbers and code names in it: loose under 4, specific 4 to 9, exact 10 and up).
Known after: lines changed, files touched, other parts the code actually reads.

## First table: the night of Nov 27 to 28, kept jobs only

Source: the town's own history (162 commits, rounds 1 to 45, 7:12 pm to 6:34 am), read from the town's web address on
Nov 28 at 6:50 am. The journal with the rejected jobs is on the Studio, which the Mac mini cannot sign in to, so this
table shows the shapes that landed, not rates. The rates: `node apps/night-town/shapes.mjs table` on the Studio.

Kept per round, if every round built six jobs (the night's setting; the clock can cut the last round short):
rounds 1 to 15: 71 of 90 (79%); 16 to 30: 44 of 90 (49%); 31 to 45: 44 of 90 (49%, round 36 kept none). The mayor's
boldness dial pushes harder after a round with 80% or more kept, so the drop after round 15 is partly by design.

What the kept jobs look like, by thirds of the night:

| rounds | kept | edits | avg lines changed | other parts named in the ask | details in the ask |
|---|---|---|---|---|---|
| 1-15 | 71 | 7 | 58 | 1.0 | 7.4 |
| 16-30 | 44 | 27 | 47 | 0.7 | 3.9 |
| 31-45 | 44 | 7 | 41 | 0.8 | 5.8 |

(21 of the 27 edits in rounds 16 to 30 are redesigns for Bart's "every building unique", which reached the mayor from round 12, 9:45 pm.)

159 kept jobs from the town's history. Rejected jobs are not in the history, so these are the shapes that landed, not rates: the rates need the journal.

### new file or edit

| shape | kept jobs | share of kept | avg lines |
|---|---|---|---|
| edit | 41 | 26% | 48 |
| new | 118 | 74% | 51 |

### other parts named in the ask and check (before building)

| shape | kept jobs | share of kept | avg lines |
|---|---|---|---|
| 0 | 72 | 45% | 44 |
| 1 | 61 | 38% | 55 |
| 2 | 15 | 9% | 59 |
| 3+ | 11 | 7% | 54 |

### what the check reads

| shape | kept jobs | share of kept | avg lines |
|---|---|---|---|
| another part | 2 | 1% | 42 |
| buildings | 33 | 21% | 55 |
| events | 50 | 31% | 57 |
| own part only | 69 | 43% | 44 |
| people | 5 | 3% | 43 |

### how long the check waits

| shape | kept jobs | share of kept | avg lines |
|---|---|---|---|
| 13-30 h | 88 | 55% | 50 |
| no wait | 6 | 4% | 59 |
| over 30 h | 19 | 12% | 65 |
| up to 12 h | 46 | 29% | 44 |

### how exact the ask is

| shape | kept jobs | share of kept | avg lines |
|---|---|---|---|
| exact | 22 | 14% | 53 |
| loose | 43 | 27% | 47 |
| specific | 94 | 59% | 51 |

### lines changed (after)

| shape | kept jobs | share of kept | avg lines |
|---|---|---|---|
| ≤20 | 6 | 4% | 12 |
| 21-50 | 89 | 56% | 36 |
| 51-100 | 59 | 37% | 70 |
| over 100 | 5 | 3% | 112 |

### other parts the code reads (after)

| shape | kept jobs | share of kept | avg lines |
|---|---|---|---|
| 0 | 110 | 69% | 46 |
| 1 | 34 | 21% | 54 |
| 2 | 9 | 6% | 79 |
| 3+ | 6 | 4% | 65 |

What this can and cannot say yet: kept jobs are mostly new files of 21 to 100 lines whose check reads only their own
part or events; a check that reads another part's data is almost absent (2 of 159), and so are changes over 100 lines
(5). Whether that is because such jobs fail or because the mayor rarely asks for them needs the rejected rows.

## Night 1 rates: all 270 jobs, kept and rejected (Nov 28, 7:07 am, from the journal on the Studio)

162 of 270 kept (60%).

| label (before or after building) | kept share |
|---|---|
| builder steps: 8 or fewer / 9-12 / 13-20 / over 20 | 92% (2.6 min) / 69% / 26% / 10% |
| length of the check: 90 characters or less / 91-130 / over 180 | 35% / 73% / 83% |
| ask names the exact state field to set: yes / no | 73% / 56% |
| ask has a time window (hours of the day): yes / no | 54% / 70% |
| must read another part's state: yes / no | 45% / 62% |
| lines changed: up to 60 / 61-100 / over 100 | 68% / 58% / 42% |
| new file / edit | 61% / 59% (no signal) |
| length of the ask | no signal |

By kind: sky 17/17, interaction 16/19, visual 74/95, system 5/10, people 9/20, behavior 34/88, building 7/21.

A flaw in the judge, not the builder: 33 of the 108 rejections were one old check (market-fish) that counted
`fish-sold` in `town.state.events`, which keeps only the last 300 events; any new part that fired events pushed them
out, and the job was rejected with its own check true. 22 of those were behavior jobs, so behavior is nearer 64% than
39%. The mayor also redrew the same buildings five or six times each and added no new building after round 20.

### What changed in the town for the next night (Nov 28)

- The town keeps a count of every event by kind that never drops (`town.eventCount(kind)`, `seed/core.js`); TOWN.md
  and the mayor's rules say a check uses it and never searches or counts `town.state.events`; a job whose check does
  anyway is dropped before it is built (`dropped` in rounds.jsonl).
- The builder gets 16 steps and 6 minutes (was 40 and 8): past 12 steps a job was mostly lost, and the minutes go to
  more jobs.
- The mayor is told that a longer, exact check (the field and the number) is kept far more often, and sees every part
  already edited all night; a part edited in the last 10 rounds is not edited again.

## Step 4, first comparison: Ola's real tickets (Nov 28, morning, before any real-work night)

`node apps/night-town/shapes.mjs fit OLA-n …` reads a tracker ticket's title and description and gives it the same
labels (files and code names it names, how many places of Ola it involves, timing or time zone, cause not known, a
quote of what was seen) and a fit score with weights from night 1 and the Nov 21-22 trial. Run on the 33 tickets the
Studio's batches have been given (batches 1, M, H, N), against what is known of them:

- The five the Studio's builder fixed (OLA-385, 387, 407, 426, 521, reviewed patches in `patches/ready/`) score 0.40
  to 0.65: four "maybe", one "split it first". Twelve score "fits" (0.73 and up), among them four rated hard
  (OLA-363, 364, 466, 489). Scoring the whole thread instead of the description is no better (OLA-407 0.22, OLA-363
  0.82).
- So a bug ticket's own words do not carry the shape that decides. What the builder landed in batch N was not the
  ticket but the job written from it: Qwen's shown test and held-back test, and a six-rule brief. That is the town's
  lesson again (the length and exactness of the check mattered most), one level up.

The prediction for the first real-work night is therefore made on the written jobs, not on tickets: after
`batch.mjs run` writes the tests and before any Inkmini try, label each bug's shown test (length, the exact values it
checks, how many files it imports, whether it waits on time) and write the predicted fixed ones here; the morning's
results are compared against it.

## Next

- Tonight, step 3: `apps/night-town/start.sh --until 07:00 --grid` (a fresh town). Each job is told its cell (the
  base shape: a new 30-line part with an exact ask, naming no other part, its check on its own data; each cell
  changes one thing: edit, leans on 1, leans on 3, check on events, check on another part, a loose ask, 100 lines).
  The morning report's "By shape" section has the kept share per cell.
- Step 4: label the written jobs of the next batch (`batch.mjs run`, after Qwen's tests exist, before the tries),
  write the prediction here, compare in the morning. Then step 5: a fit score from the grid night and that
  comparison, a template for writing jobs, and splitting of the ones that do not fit.
