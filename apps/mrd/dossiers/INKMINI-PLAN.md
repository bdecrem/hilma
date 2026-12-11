# MRD at high quality on a budget: Opus with Inkmini

The brief for whoever runs the next experiments, on any machine. Written Dec 4, 2026, from the
terminal session on the M4 iMac and Bart's voice call that day. The experiments ran Dec 7 and 8 on
the MacBook Neo; this first section is where it stands.

## Where it stands (Dec 8): the strategy is measured, the project is done for now

In three lines (Bart asked for them):

- **What we tested:** whether the free local model (Inkmini) can do the legal research so Opus only
  decides, on all three jobs: new countries, updates to 2026, histories back to 2000. Argentina and
  Chile were graded against Opus working alone; Colombia was done for real.
- **What we found:** with Inkmini doing the research, Opus gives the same answers as Opus alone 97 to
  98% of the time, at about a third of the cost. Inkmini cannot work alone or check the work: it
  invents changes in the law and passes answers it should fail.
- **What it saves:** an update costs $11.60 a country and a history $20.70, about $2,100 for all of
  them against $4,350 on Opus alone. About $4,000 off the $19,000 plan, because the checks still run
  on Claude. The whole test cost $78.36 at API prices (`python3 ink/spent.py`).

Not settled, in order of what is worth doing next:

1. The redo step (Fable, about $8 an answer, half of what checking a country costs) on a cheaper
   model: the biggest saving left, untried.
2. The quality of the full recipe (acts list + 8 fetches) on a whole country graded against Opus
   alone: Colombia has nothing to grade against; Argentina and Chile were graded without them.
3. The year 2000: some 1990s regulations (Argentina's Decreto 1023/94, Colombia's Decreto 2371/1996)
   could not be opened by anyone; those answers need a person.
4. The MRD pipeline is still paused: Colombia's answers are files only (`ink/results-fwd-packet/`,
   `ink/results-back-packet/`), not in the database. Using them is Bart's call.

To pick it up on another machine: this file ("The strategy as measured" below holds the table, the
Colombia section the last run), the reports `ink/REPORT-*.md`, and section 12c of the factory
handbook (`node scripts/venture/sync.mjs pull` brings it; it is private, not in git). Nothing is
running.

## The goal (Bart, Dec 4)

"The current effort underway is to come up with a cost effective strategy for doing the three things
we want, at high quality: (1) dossiers for new countries (2) updates to existing countries through
january 2026 (3) going back in time for legislative histories for each country ... and all of that
at HIGH QUALITY. The sub-task, current priority: run experiments that help us understand cost issues
and come up with the strategy for doing all of this. Sub-sub-current task: figure out how we can
combine opus + inkling 2 mini to drive down costs."

From the voice call the same day: "it's very easy to come up with a high-quality way of verifying the
work, double-checking it, escalating to a more expensive model in case of uncertainty ... However,
the hard part is doing that within a given token constraint. We can easily use ... tens of thousands
of dollars worth of tokens on this project. ... We don't have that kind of money." And: "no more than
my allowance on a Max plan as opposed to an Ultra plan ... the bulk of work being done on Inkling."

So the end product is a **strategy**: for each of the three jobs, which model does which step, what
it costs per country, and what quality it gets, backed by measured runs.

## The project in one paragraph

The MRD is Cornell's Migrant Rights Database: countries scored on 64 questions about migrants' rights.
For each question there is a **protection answer** (what the law says, from a fixed list of options)
and an **implementation rating** (how the law is applied in practice). Cornell's people coded 46
countries by hand, as of January 2023 and January 2020. We code more with Claude Code sessions
(`README.md` in this folder: how a dossier is built, the checks). The three jobs:

1. **New countries**: 25 in Latin America and the Caribbean, coded from scratch (`PLAN.md`, Part 2).
2. **Forward**: Cornell's 46 brought from January 2023 to January 2026: what was amended, repealed or
   replaced (`PLAN.md`, Part 3).
3. **Back**: all 77 countries at earlier dates, from each law's amendment history (`PLAN.md`, Part 4).
   Which dates the Cornell team (Ian) wants is not settled; the tests so far used 2000, 2005, 2010
   and 2015, plus 2020.

**High quality means** (`PLAN.md`, "The rule"): no answer is published unless its sources were really
read and a second reader agrees. The steps that buy this: a **source check** (open every cited page,
is the quote there at that article), a **second reader** (a fresh model tries to prove the answer
wrong), a **redo** of shaky answers by a stronger model, and people settling the disagreements.

## What is measured so far

All dollars are API prices. The work runs on the Max login, so what is really spent is the plan's
weekly limit (about $3,500 of API-price work a week), not cash.

### Job 1, the first coding of a country (Dec 3; handbook 12c, `ink/REPORT*.md`, `ink/COMPARE.md`)

Graded against Cornell's hand coding for 2023: how many protection answers are the same.

| who | Chile | Argentina | cost per country | time |
|---|---|---|---|---|
| Inkmini alone, normal thinking | 48 of 64 | 52 of 63 | $0 | 65 to 67 min |
| Inkmini alone, more thinking | 50 of 64 | 51 of 63 | $0 | 101 to 108 min |
| Sonnet 5.5 alone | 47 of 64 | | $8.25 | 39 min |
| Opus 5.5 alone | 50 of 64 | | $19.55 | 68 min |
| **Opus deciding from Inkmini's passages, no web** | **50 of 64** | | **$4.96** | 12 min of Opus |

- A baseline that knows nothing gets 59% (Chile) and 73% (Argentina).
- 12 of Opus's 14 wrong answers on Chile were wrong for every model: the ceiling against this hand
  coding is about 80%. Some of those may be Cornell's own errors (an earlier blind review found 11 of
  48 Cornell answers partly correct or wrong).
- More thinking is not worth it: 101 of 127 against 100 over both countries, for 60% more time.
- No model matches the coders on the implementation rating, Opus included.
- A "packet" (`cc/ink-opus.mjs --mode packet`): for each source Inkmini quoted, a script cuts the page
  text around the quote; Inkmini's own answers are withheld; Opus decides from that with no web.

### The checks (high quality), on Inkmini so far

- **Source check, Costa Rica, 64 answers:** Inkmini gave the same pass or fail as Sonnet 5.5 for 58
  of 64, no false alarms, 6 misses; 35 minutes, $0 (`ink.py sources`).
- **Second reader, Costa Rica, 64 answers (Dec 7; `ink/REPORT-verify.md`): not usable.** Of the 13
  answers Opus failed as second reader (Nov 17), Inkmini failed 2 and passed 11; of the 51 Opus
  passed, it failed 3. It confirmed 59 of 64. Nearly all of Opus's fails are on the implementation
  rating ("not supported", "wrong"), and that is what Inkmini lets through (same implementation
  verdict 44 of 64; same protection verdict 63 of 64). 30 minutes, $0, 44 searches, 150 pages.
  The second reader stays on Claude.
- **Redo:** never tried on Inkmini.

### What the checks cost on Claude (Nov 17 to 20; `COST-TEST.md`, `CAUGHT.md`)

| step | model | cost |
|---|---|---|
| Source check | Sonnet 5.5 low | about $0.45 an answer, $1.61 a chunk |
| Second reader | Opus 5.5 high | about $1.20 an answer, $4.22 a chunk |
| Redo of a shaky answer | Fable 5.2 high | about $8 an answer |
| **All checks on one country** | | **$238 to $281**, half of it the Fable redo |

A country is 18 chunks of 2 to 6 questions. The Nov 17 checks used up the $200 plan and a full reset
in a few hours; that is why MRD was paused.

### Jobs 2 and 3 on Opus alone (Nov 20; `cost/LOG.md`, `cost/results/`)

Argentina and Chile, all 18 chunks, Opus 5.5 high, starting from Cornell's answers:

| job | Argentina | Chile | per country |
|---|---|---|---|
| Forward, 2023 to 2026 | $30.17, 1.8 h, 325 pages | $32.48, 2.1 h, 384 pages | about $31 |
| Back, 2020 to 2000 | $37.08, 2.5 h, 407 pages | $39.76, 3.0 h, 447 pages | about $38 |

What Opus found: forward, the protection answer changed for 2 questions in Argentina and 1 in Chile
(most answers do not change); back, the answer differed across 2000 to 2015 for 7 questions in
Argentina and 1 in Chile. These Opus answers were a cost test and are not on the website. They are
the free answer key for the experiments below.

### Job 2 with Inkmini, forward 2023 to 2026 (Dec 7; `ink/REPORT-forward.md`, `ink/REPORT-forward-fwd-packet.md`)

Graded against Opus alone (Nov 20), which is the expensive way's answer, not the truth. One run each.

| Argentina, 63 questions | same 2026 answer | Opus's 2 changes | changes Opus has not | same implementation rating | Opus's 108 dated events found | cost | time |
|---|---|---|---|---|---|---|---|
| Keep every 2023 answer | 61 | 0 | 0 | | | $0 | |
| Inkmini alone | 61 | 2 of 2 | 2 | 38 | 91 | $0 | 88 min |
| **Opus deciding from Inkmini's passages** | 61 | 1 of 2 | 1 | 48 | 94 | **$8.91** | 88 min + 8 min |
| Opus alone | | | | | | $30.17 | 1.8 h |

- Inkmini's two invented changes (q7, q47) are misreadings; Opus on its passages has Opus alone's
  answer for both.
- The two answers where Opus on the passages differs from Opus alone (q79, q109) are judgment calls
  on the 2025 decree; on q79 Opus alone wrote itself that a coder could keep "Yes". No law was missed.

| Chile, 64 questions | same 2026 answer | Opus's 1 change (q11) | changes Opus has not | same implementation rating | Opus's 100 dated events found, per question | cost | time |
|---|---|---|---|---|---|---|---|
| Keep every 2023 answer | 63 | 0 | 0 | | | $0 | |
| Inkmini alone | 63 | 0 of 1 | 0 | 51 | 25 | $0 | 108 min |
| **Opus deciding from Inkmini's passages** | 63 | 0 of 1 | 0 | 57 | 29 | **$8.16** | 108 min + 12 min |
| Opus alone | | | | | | $32.48 | 2.1 h |

- Both countries: the same answer as Opus alone for 124 of 127, for $17.07 against $62.65 (27%).
- The weakness: Inkmini finds the new laws (16 of Opus's 20 in Chile appear in its transcripts) but
  each job only knows its own searches, so a law is attached to far fewer questions than Opus attaches
  it to (Ley 21.589: 3 questions against 14). Chile's one changed answer rests on a decree no job
  opened. Opus without web cannot repair that.
- The list of acts (Dec 7): Opus with search lists every act in the window once per country, $1.45
  and 5 minutes for Chile: 41 acts, with 15 of the 17 laws Opus alone used and the decree behind the
  missed answer. Every Inkmini job gets it as leads (`ink.py forward chile --tag leads --leads acts`).
  Chile is rerun this way tonight (`ink/run-night.sh`), then Colombia with its own list (25 acts, $1.30).

### Job 3 with Inkmini, back to 2000 (Dec 7; `ink/REPORT-back2000.md`, `ink/REPORT-back2000-back-packet.md`)

Argentina, 57 indicators on four dates (228 date-answers), against Opus alone ($37.08).

| | Same answer | Opus's 7 moving answers, same history | Moves Opus does not have | Same implementation | Cost, time |
|---|---|---|---|---|---|
| Inkmini alone | 211 (93%) | 1 | 7 | 47% | $0, 167 min |
| Opus on Inkmini's packets | 218 (96%) | 2 | 3 | 72% | $11.87, 22 min |
| One answer held on all four dates | about 217 (95%) | 0 | 0 | | |

- Not good enough yet: on the answers that move over time, the recipe has Opus's history for 2 of 7.
- 8 of the 10 differing date-answers are for 1 January 2000. Each rests on a text of the old regime no
  job opened: the 1994 regulation of the 1981 law, a 1998 disposition, one article of the old law.
- Opus on the packets names the missing text every time (`missing`). Next step, not run: a second free
  Inkmini pass that fetches what Opus named, then Opus decides those questions again.
- For Colombia the back2000 acts list now asks for the texts in force on the first date too.

Chile (Dec 7; the one job that never started was run on Dec 8, so all 64 indicators), against Opus alone ($39.76):
Inkmini alone 215 of 256 date-answers the same (84%) with 8 moves that are not there; Opus on its packets 251 of 256 (98%),
the one moving answer found, 1 move too many, implementation 85% the same, $10.96. Opus alone has only one answer moving in
Chile, so this shows the decider (it repairs Inkmini's errors), not the history. Both countries with the packet recipe:
469 of 484 (97%), 3 of Opus's 8 moving answers, $22.83 against $76.84 (30%).

### What the whole plan costs on Claude alone (`PLAN.md`, "Size")

About $19,000: 25 new countries coded and checked, the six test countries corrected, 46 forward
(about $100 a country with checks), 77 back (about $60 a country and date). Five to six weeks of the
whole Max limit.

## The strategy as measured (Dec 7 and 8; one run each, three countries; API prices)

| Job | Who does what | Cost a country | Quality measured | Claude alone |
|---|---|---|---|---|
| 1. New country, first coding | Inkmini searches and reads, a script cuts the passages, Opus decides without web | $5 | Chile: 50 of 64 against Cornell, the same as Opus alone | $20 |
| 1. Its checks | Source check: Inkmini, $0. Second reader: Opus, about $77. Redo: Fable, about $8 an answer | about $210 to $250 | Source check 58 of 64 the same as Sonnet; Inkmini as second reader passes 11 of the 13 Opus fails; redo untried on anything cheaper | $238 to $281 |
| 2. Update 2023 to 2026 | Opus lists the acts once ($1.50), Inkmini researches each chunk with the list, Opus decides and may fetch 8 texts | $11.60 measured on Colombia ($1.30 the list, $10.29 deciding); $8.50 without list and fetches | Without: 124 of 127 the same as Opus alone, 1 of its 3 changed answers. With both: Chile's missed change found (one chunk) | $31 |
| 3. Back to 2000 | The same recipe | $20.70 measured on Colombia ($2.23 the list, $18.47 deciding); $11 without list and fetches | 469 of 484 date-answers the same; 3 of Opus's 8 moving answers (4 with fetches on two chunks). Year 2000 under a replaced regime is not reliable from either | $38 |

- All 46 updates and 77 histories: about $2,100 with the full recipe at Colombia's measured prices
  (46 × $11.60 + 77 × $20.70; about $1,240 without list and fetches) against about $4,350 for Opus alone.
- The checks are where the $19,000 is, and Inkmini takes only the cheapest of them: coding, histories
  and the source check together save roughly $4,000 of the $19,000. The second reader and the redo stay
  on Claude; the redo ($8 an answer, half a country's check cost) is the next thing worth trying cheaper.
- Not measured: the quality of the full recipe on a whole country (Colombia has no Opus-alone answers
  to compare with; Argentina and Chile were graded without list and fetches), the redo on a cheaper
  model, any country outside Latin America.
- Paid: $78.36 ($46.74 on Dec 7 up to the $50 stop; $31.62 on Dec 8 after Bart's yes to about $80).

### The two additions, tried Dec 7 (`ink/REPORT-forward-leads*.md`, `ink/REPORT-back2000-back-fill-packet.md`)

- The acts list as leads (Chile update): what Inkmini records barely moves (62 of 64, events 27 of 100
  against 25, q11 still missed), but the right acts reach the job: Opus on three chunks recorded 13 of
  17 events against 9, for $1.83 against $1.39.
- Inkmini cannot make the list itself: 8 acts against Opus's 41.
- The decider may fetch (`--fill 8`): on Chile's chunk with the missed change, Opus read the decree's
  two articles and gave Opus alone's answer, $1.00 against $0.65. On two Argentina back2000 chunks it
  changed nothing in total (25 of 32 both ways, $1.90 against $1.63): the 1994 regulation behind the
  year-2000 answers could not be opened by anyone, Opus alone included.

### Colombia (Dec 7 to 8): the whole recipe on a country nobody had done (`ink/REPORT-forward-colombia.md`, `ink/REPORT-back2000-colombia.md`)

Bart's yes on Dec 8 lifted the $50 stop to about $80. There are no Opus-alone answers for Colombia, so
this measures cost and what Opus overrules, not agreement with the expensive way. `ink/beside.py` prints it.

- Update, Inkmini with Opus's list of 25 acts: 18 chunks, 75 minutes, $0. Opus deciding with the list
  and 8 fetches a chunk: 22 minutes, **$10.29** (17 searches and 68 pages of its own). Same answer as
  Inkmini on 63 of 64. **3 answers change since 2023**: q57 (chain refoulement, ruling T-060-25),
  q117 (labour rights whatever the status, Ley 2466 of 2025), q137 (stateless children, Ley 2332 of
  2023). Opus dropped Inkmini's fourth (q127).
- History, Inkmini with its own list of 24 acts: 18 chunks, 142 minutes, $0. Opus's own list for the
  decider: 104 acts, $2.23. Opus deciding: 38 minutes, **$18.47** (24 searches, 92 pages of its own).
  Same answer as Inkmini on 237 of 256 date-answers (93%). **7 answers move over time** (q7, q13, q17,
  q49, q77, q87, q125): 4 of Inkmini's 8, 3 Inkmini did not have. Opus dropped q51, q53, q91 and q133.
- Opus still names a text it could not read for most indicators (the regulations of the 1990s: Decreto
  2371 of 1996, Decreto 1598 of 1995), and says where a different reading of the instrument would flip
  the answer (q91: the municipal vote of Ley 1070 of 2006 reaches residents of five years only).
- Chile's last history chunk is decided too (all 64: 251 of 256, above).
- Paid in all: **$78.36** (`python3 ink/spent.py`); Dec 8 was $31.62.
- Nothing is in the database: the results are files in `ink/results-fwd-packet/` and
  `ink/results-back-packet/`, ready for when the pipeline is switched back on.

## The experiments

Each one gives a number for the strategy. One run each (Bart: "1 quick test, not 30").

**Day 1: forward on Inkmini, Argentina and Chile.** The same job Opus did on Nov 20 (`history.py
--emit forward` holds the prompt), run on Inkmini with search and the page reader. Graded against
Opus's answers: the same 2026 answer, the 3 real changes found, no changes invented. Then the same
with Opus deciding from Inkmini's passages, as on the first coding. Measures: quality and cost of
forward both ways.

**Day 2: back on Inkmini, the same two countries.** `history.py --emit back2000`. Graded against
Opus's answers the same way, including the 8 answers that changed over time. Old law texts are
harder to find than current ones, so this is the job most likely to fail on Inkmini.

**Day 2 or 3: the second reader on Inkmini.** The second reader is the biggest cost after the redo.
Run Inkmini as second reader (`audit.py`'s verify prompt, as `ink.py sources` does for the source
check) over Costa Rica's dossier, where Opus's second-reader verdicts from Nov 17 are the key.
Measures: whether Inkmini can take the checks, or whether it should only escalate its doubts to
Opus.

**Day 3: Colombia, forward and back.** A Cornell country nobody has done (in `apps/mrd/data/`), with
whatever recipe won on days 1 and 2: real work, not a test.

**The output:** a strategy table for the three jobs: who does each step, the cost per country, the
quality measured, and the total for all countries against the $19,000 of Claude alone. If "Inkmini
reads, Opus decides" holds for forward and back, my estimate is $5 to $10 a country for each in
place of $31 to $38, about $600 to $1,200 for all countries in place of $4,400.

**Paid budget:** $10 to $30 at API prices, under 1% of a week. Stop at $50 and tell Bart.

## How to run it, on any machine

### Before starting

1. `git pull` in the hilma repo. Then `node scripts/venture/sync.mjs pull` for the private notes
   (the factory handbook, `apps/venture/private/FACTORY-HANDBOOK.md`, section 12c).
2. `apps/mrd/.env` must exist (gitignored; copy it from the M4 iMac: `MRD_SUPABASE_URL`,
   `MRD_SUPABASE_SERVICE_KEY`, `MRD_SUPABASE_ANON_KEY`, `MRD_DB_PASSWORD`; never print the values).
   The runners only read the database, they never write to it.
3. ssh to the Studio works without a password: `ssh ola@100.100.60.59 true` (Tailscale).
4. Claude Code is signed in to the Max login, and `ANTHROPIC_API_KEY` is not set in the shell (the
   runners strip it so nothing bills the API).
5. `python3`, and `npm install` in `cc/`.

### The Studio

- Inkmini (Inkling 2 Mini) runs there under MTPLX on 127.0.0.1:8080. `ink.py` opens its own ssh
  tunnel to it (local port 18080). Searches run on the Studio with its Brave key (`~/mrd-search.sh`
  there); pages are read on your machine with `compile.py`'s reader.
- **It does one request at a time and is shared:** it is app.ola.cx's model server, a Qwen4 test
  server runs beside it, and another Inkmini project started Dec 4 (handbook 12d). Jobs wait.
- Never restart or kill anything there.

### Commands (from `apps/mrd/dossiers/`)

```
python3 ink/ink.py code chile [--only labor_a] [--effort high --tag high]   # first coding on Inkmini
python3 ink/ink.py sources costa_rica [--only labor_c]                     # source check on Inkmini
python3 ink/grade.py [--tag high|opus|packet|sonnet]                       # grade against Cornell
node cc/ink-opus.mjs chile --mode packet --tag packet                      # Opus from Inkmini's passages
node cc/ink-opus.mjs chile --mode scratch --tag opus                       # Opus alone, same tools
node cc/cost.mjs forward argentina --chunk labor_a --model claude-opus-5-5 --effort high   # Opus history job
python3 history.py argentina --emit forward <path> --chunk labor_a         # the forward prompt as a job
```

Long runs: `( nohup python3 ink/ink.py ... > ink/logs/run-<name>.log 2>&1 & )` and read the log.

### To build first (about two hours)

- `ink.py forward` and `ink.py back2000`: the jobs `history.py --emit` already makes, run on Inkmini
  with the tools `ink.py code` already has.
- `ink.py verify`: the second reader, the way `ink.py sources` runs the source check.
- A grader against Opus's Nov 20 answers in `cost/results/` (same answer per date, changes found,
  changes invented).
- `cc/ink-opus.mjs` with a packet mode for forward and back.
- Add `strictMcpConfig: true, settings: { disableClaudeAiConnectors: true }` to `cc/cost.mjs` and
  `cc/check.mjs`, as `cc/ink-opus.mjs` has: without it an Agent SDK session can carry the account's
  connectors (Vercel, Drive, Gmail...), and a two-turn job cost $3.20 in place of $0.07 (Dec 3). The
  Nov 20 runs look clean (about 58,000 tokens read per turn), so their costs stand.

## Starting it on the MacBook Neo from the M4 iMac ("go")

Bart, Dec 4: "tomorrow, i can just tell you 'go' and then you kick off this project on the Neo". Set up
and tried that day (a headless Claude Code on the Neo answered "ready").

- The Neo: `ssh bart@100.109.209.96`, repo `~/Documents/code/hilma`, Claude Code on its own Claude
  account. Over plain ssh Claude Code says "Login expired" (it cannot reach the saved login), so it
  is started as a job in the Neo's desktop session:
  `ssh bart@100.109.209.96 'launchctl bootstrap gui/$(id -u) ~/mrd-go/cx.mrd.go.plist'`
- That runs `~/mrd-go/go.sh`: `git pull`, then one headless session told to carry out this file from
  the top. Its words: `~/mrd-go/STATUS.md` (two or three sentences per experiment), `run.log`
  (start and end), `run.jsonl` (everything).
- To stop it: `launchctl bootout gui/$(id -u)/cx.mrd.go` on the Neo. Bootout also before a second start.
- On "go": first pause the other Inkmini project on the Studio (`cd ~/big-test/hilma && node
  apps/inside/run.mjs pause`), and `resume` it when the MRD runs are over.
- The Neo has to be awake, signed in at its desktop, and on the network.

## Rules

- **MRD's pipeline is still paused** (Bart, Nov 18): nothing ingests, publishes or writes to a table.
  These experiments are what Bart asked for on Dec 4; they read only and write to files in this
  folder (`ink/results-*`, `cost/results/`).
- Every model call on the Studio is Inkmini; every Claude call is on the Max login. No other paid
  service, and no Chinese open-weights model without Bart's explicit yes.
- Check the plan's meter before a long Opus run (`claude -p /usage` costs nothing). Stop at $50.
- The same turn a result comes in: put it in the factory handbook, section 12c (a new number
  replaces the old), then `node scripts/venture/put.mjs doc factory-handbook
  apps/venture/private/FACTORY-HANDBOOK.md`; update this file; commit and push.
- Tell Bart the result in two or three plain sentences: the number, what it means for the cost.
- No tickets (Bart, Dec 3): the commit message is the record.

## Files

| file | what |
|---|---|
| `PLAN.md` | the whole MRD plan: the three jobs, the checks, the size |
| `COST-TEST.md` | the Nov 20 cost tests, what each step costs on Claude |
| `CAUGHT.md` | what the Nov 17 checks caught, and their cost per country |
| `cost/LOG.md`, `cost/results/` | every Opus history and check run, with its answers |
| `ink/REPORT*.md`, `ink/COMPARE.md` | the Inkmini results of Dec 3 |
| `ink/ink.py`, `ink/grade.py` | the Inkmini runner and the grader |
| `history.py` | the forward and back prompts, Argentina and Chile's portals and history |
| `audit.py` | the source check, second reader and redo prompts |
| `apps/venture/private/FACTORY-HANDBOOK.md` 12c | everything measured about Inkmini on this work |
