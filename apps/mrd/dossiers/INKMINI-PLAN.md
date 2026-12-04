# MRD on Inkmini: three days, three countries, forward and back

Asked for by Bart on the voice call of Dec 4, 2026. Nothing here has started.

## What this is for (Bart, Dec 4)

"The current effort underway is to come up with a cost effective strategy for doing the three things
we want, at high quality: (1) dossiers for new countries (2) updates to existing countries through
january 2026 (3) going back in time for legislative histories for each country ... and all of that
at HIGH QUALITY. The sub-task, current priority: run experiments that help us understand cost issues
and come up with the strategy for doing all of this. Sub-sub-current task: figure out how we can
combine opus + inkling 2 mini to drive down costs."

Where that stands: Opus with Inkmini is measured for (1) only, on the first coding (Chile: $5 in
place of $20, the same score). For (2) and (3) only Opus alone is measured. The checks that make
the work high quality (source check, second reader, redo) are most of a country's cost; of those
only the source check has been tried on Inkmini.

## The cost, in short

- **Why MRD is expensive.** Every answer is searched, read and decided by a paid Claude model, then
  checked by two more. The whole plan (25 new countries, 46 brought forward to 2026, 77 taken back in
  time) is about $19,000 at API prices. A week of the Max plan is about $3,500.
- **What the two history jobs cost on Opus** (measured Nov 20, Argentina and Chile, all 64 questions):

  | job | Opus 5.5, per country | all countries |
  |---|---|---|
  | Forward: what changed from January 2023 to January 2026 | $30 to $32 | 46 countries, about $1,400 |
  | Back: the answer in 2000, 2005, 2010 and 2015 | $37 to $40 | 77 countries, about $3,000 |

- **What Inkmini costs.** Nothing. It runs on the Mac Studio, one job at a time.
- **How these three days keep the bill near zero.** Inkmini does all the searching and reading.
  Opus's answers from Nov 20 are the answer key for two countries, so grading them costs nothing.
  Opus is paid only on day 3, to decide from the passages Inkmini found, with no web. On Chile's
  first coding that cost $4.96 against $19.55 for Opus alone, with the same score.
- **Expected paid total: $10 to $30 at API prices, under 1% of a week on the plan.** I stop at $50.
  The plan's meter stood at 2% of the week this morning.

## What runs

**Day 1: forward, Argentina and Chile, on Inkmini.** For each of the 64 questions: start from
Cornell's 2023 answer and the law it cites, and find what was amended, repealed or replaced by
January 2026. The same job Opus did on Nov 20. Graded against Opus: the same 2026 answer, the three
changed answers found (two in Argentina, one in Chile), and no changes invented.

**Day 2: back, the same two countries.** The answer in 2000, 2005, 2010 and 2015, from the history
of each law. Opus found the answer differed across those dates for 7 questions in Argentina and 1
in Chile. Graded the same way.

**Day 3: Colombia, forward and back.** A Cornell country nobody has done, so this is new work, not a
test. Inkmini searches and reads, Opus decides from Inkmini's passages, and Inkmini runs the source
check on the result (on Costa Rica it agreed with Sonnet on 58 of 64 answers).

Argentina and Chile repeat work only in this sense: they are the two countries where we already paid
Opus for the forward and back answers, so they tell us for free whether Inkmini gets them right.
Those Opus answers were a cost test and are not on the website.

## What we know at the end

- Whether Inkmini can do forward and back at Opus's quality, alone or with Opus deciding.
- The price per country for each, and so the price of the 46 forward and the 77 back. If "Inkmini
  reads, Opus decides" holds, my estimate is $5 to $10 a country for each job in place of $30 to
  $40: about $600 to $1,200 for all of it in place of $4,400. If Inkmini alone holds, $0.
- One country, Colombia, done forward and back.

## Time

Opus needed about 2 hours of work per country for forward and 2.5 to 3 for back. On a first coding
Inkmini took the same time as Opus (65 minutes against 68). So about 5 hours of the Studio per
country for both jobs, 15 hours for all three countries, my estimate. The first job tells us.

## What could go wrong

- **Old law texts are harder to find than current ones.** Back is the job most likely to fail on
  Inkmini. If it does, day 3 runs forward only and back stays with Opus.
- **The Studio is shared.** It is also Ola's model server and runs the other Inkmini project that
  started today. Jobs wait their turn, so 15 hours of work may take the full three days.
- **Nobody matches Cornell's coders on how the law is applied in practice**, Opus included. These
  runs will not fix that.

## Not in these three days

The second reader and the redo of shaky answers, which are most of the $110 it costs to check a
country. Which earlier dates the Cornell team wants is also open; I use 2000, 2005, 2010 and 2015
because those are the dates Opus already answered.

## To start

Before day 1, I add the forward and back jobs to the Inkmini runner (`ink/ink.py`; the questions
already exist in `history.py`) and a grader against Opus's answers. About two hours.
