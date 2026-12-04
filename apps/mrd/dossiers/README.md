# Six experimental dossiers

Portugal, Norway, the Philippines, Costa Rica, Qatar and China are not in the Migrant Rights Database.
This folder compiles an MRD-style dossier for each: the 64 indicators of the MRD's 2023 coding
instrument answered in its own options, a citation for each, implementation rated from documented
practice, the category scores computed the way the database computes them, an overview in English,
Spanish and French, then the law crawl (`../laws/`) over the citations. Everything it writes carries
`experimental = true` (countries, citations, answers, scores, laws, the trigger `mark_experimental`
sets it from the country), ids 1001-1006, and the library shows it apart with a red badge.
Progress: https://ola.cx/mrd/dossiers. Started 2026-11-06.

**Next: `PLAN.md`** (2026-11-17): the due-diligence pass over these six, then 25 new countries
through the same checks.

## How it runs

Through Claude Code on the Max login (the Agent SDK, like the Almanac), not the API key: Bart's call
on 2026-11-06 after the API route came to $250-330 for six countries on Opus. `cc/run.mjs` drives it;
`compile.py` holds the prompts, schemas, validation and database writes and is also the page reader.

```bash
cd apps/mrd/dossiers
python3 codebook.py                      # codebook.json from ../data and instrument/ (rerun after editing)
python3 seed_answers.py                  # once: the MRD's answers + scores for the 46, citations re-pointed
(cd cc && npm install)                   # the Agent SDK
nohup ./run-all.sh > logs/run-all.log 2>&1 &     # the six in sequence; restartable
node cc/run.mjs portugal --workers 3 [--only labor_a,labor_b] [--redo]   # one country / some chunks
python3 score.py portugal                # scores + overview
```

Per country: a **law map** (one Opus session: the instruments, treaties and portals, each URL read),
then **18 chunks** of related indicators, three sessions at a time. A session gets the MRD's coding
rules, the country, the law map, the chunk's indicators with the instrument's full wording, options and
scores, three worked examples per indicator from the coded countries (similar legal families first),
and two tools: Claude Code's `WebSearch` and our `read` (an MCP tool that shells out to
`compile.py --read`: cached fetch, PDF via pdftotext, headless Chrome for sites that block scripts,
`find` returns the passages around article numbers instead of a 480k-character code). The answer is
structured output on a flat schema (the strict mode caps parameters; the answer enum is the union of
the chunk's options, `validate_submit` checks each per indicator). `--ingest-chunk` writes `answers`
(the protection answer and the implementation rating, with evidence, sources, confidence, notes) and
`citations` (id = country id × 1000 + question id; the sources go in `local_text_en`, treaties in
`international_text_en`), marks the chunk, logs. Costs on the dashboard are API-equivalent
(`total_cost_usd` from the SDK); the run itself counts against the Max plan.

`score.py`: Protection = mean of the category's protection subscores (No = 0); Implementation = mean
of the implementation subscores, Does Not Apply excluded; Adjusted = P × I / 100; the Average is the
mean over the 17 categories (that reproduces the MRD's published Protection and Adjusted averages;
its Implementation average runs 2-3 points higher than a category mean, method unknown). The overview
is one Opus call on the API key (cents) in the style of the MRD's own write-ups.

## The checks (since 2026-11-17)

The rule: no answer stays published unless its sources were actually read and a second reader agrees
with it. `PLAN.md` has the why and the order of work; ola.cx/mrd/dossiers/checks shows where every
answer stands, and the library's country page carries a badge per answer (`lib_checks`).

```bash
nohup ./check-all.sh [slug ...] > logs/check-all.log 2>&1 &   # all phases, country by country; restartable
node cc/check.mjs <slug> sources|verify|redo|sources2 [--only key,key] [--again]   # one phase
python3 audit.py <slug> --report            # counts, cost, what changed, what waits
python3 audit.py <slug> --decide [--dry]    # verified / changed / review; rewrites changed answers
python3 audit.py <slug> --resolve <qid> original|redo "<reason>" --by <name>   # a person's decision on a review item
```

`audit.py` builds the prompts, takes the results and decides; `cc/check.mjs` runs the sessions on the
Max login. State is one row per indicator in `dossier_checks` (the first answer, each check's
findings, status, before / after, reason), runs and their cost in `dossier_check_runs`.

1. **sources** (Sonnet 5.5, low, read only, a session per chunk): opens every URL the coder cited.
   Per legal source: is the page the text itself or somebody's account of it, are the quoted words at
   the cited article (it copies the original-language passage). Per evidence source: does it show
   practice or only law, which people is it about, does it contain what the evidence paragraph says
   it does; and for the indicator, do the practice sources fit the people the right matters for.
   `judge_sources` then fails an answer mechanically: a source without a URL, a law or ruling read
   as a secondary account, a quote that is not there, a page the coder never opened (unless the check
   itself found the quote in the text), no practice source that the coder actually opened, or
   practice evidence about other people. An evidence page seen only in search results does not count.
2. **verify** (Opus 5.5, high, search + read): the second reader. It gets the coding rules, the
   indicators and the answers with their citations, never the coder's confidence or notes, reads the
   primary sources itself, looks for what would overturn the answer, and returns a verdict and its
   own answer for protection and for implementation.
3. **redo** (Fable 5.2, high; xhigh cost $14 for the first answer, 46 pages read): whatever was marked low confidence, failed the source check or drew
   an objection is coded again with all three in front of it and no reading limit; it labels each
   evidence source (practice / law only, which people). **sources2** runs the source check over the
   redo, against the pages the redo session opened (its reads are logged as `redo:<chunk>`).
4. **decide**: passed both checks and not low confidence: verified. Redone with the same result and
   clean sources: verified, the redo's text published. Redone with a different result that the
   second reader's objection supports: changed. Anything else (the redo keeps an answer the second
   reader called wrong, three different answers, a redo whose sources fail): review, nothing is
   rewritten, a person decides. Implementation levels half a step apart count as the same.

One repair round (since the Philippines run): when the only thing wrong with a recode is that one of
its own sources fails the source check, `--emit redo` sends it back once with that finding (the first
recode is kept in `redo_first`); if the second one fails too, a person decides. Run it by hand for a
finished country: `node cc/check.mjs <slug> redo --again`, then `sources2 --again`, then `--decide`.

**`CAUGHT.md` is the running log of what the checks caught or fixed** (Bart asked for it on 2026-11-17): add
to it when a country finishes, when a person decides a review item, and when a check itself was wrong.

Tuning that mattered on the first run (Costa Rica): matching evidence to the answer by group labels
alone failed every detention answer, because evidence about detained irregular migrants was "not
about all migrants"; the check now asks whether the evidence fits the people the right matters for.
A quote the check marks "partly" (an ellipsis, a longer article) is not a failure.

## Cost tests (since 2026-11-20)

What each step costs by model and effort, on one chunk at a time: the why, the tests and the schedule are in `COST-TEST.md`.
Nothing is ingested or written to a table; each run leaves a row in `cost/LOG.md` and a file in `cost/results/`, committed and pushed.

```bash
node cc/cost.mjs sources costa_rica --chunk labor_c --model claude-sonnet-5-5 --effort low       # sources | verify | redo (audit.py --emit --readonly)
node cc/cost.mjs forward costa_rica --chunk labor_c --model claude-opus-5-5 --effort high        # forward | back | timeline (history.py)
node cc/cost.mjs back costa_rica --fixture cost/fixture-chunk.json --model claude-opus-5-5 --effort high --dry   # print the job and the meters, run nothing
./cost-run.sh cost/<list>.txt      # one cost.mjs line per job; skips what LOG.md has as ok, stops at the plan limit
```
Above 85% of the window or 90% of the week a run refuses to start unless `--to-the-limit`.

**Argentina and Chile** (2026-11-20): two of the MRD's own countries, from its human coding. They live in `MRD_COUNTRIES` in
`history.py`, not in `compile.COUNTRIES` (the pipeline scripts iterate that), and only the history steps know them. `forward` starts
from the MRD's year-2023 answers; `back2000` (MRD countries only) from its year-2020 answers, back to 1 January 2000 through 2005,
2010 and 2015, predecessor laws included. The MRD's answer text is matched to the codebook's options (text first, then subscore), its
citation (one per indicator, written for 2023) is shown with the laws our extraction read out of it, and there is no law map; the `read`
tool goes through `history.py --read`. Two runs can go side by side: the LOG row, commit and push are under a lock (`cost/.lock`).

```bash
./cost-run.sh cost/argentina-forward.txt & ./cost-run.sh cost/chile-forward.txt &     # then the *-back2000.txt lists
```

## The Inkmini test (2026-12-03, OLA-601)

Can Inkling 2 Mini on the Mac Studio do some of this work? `ink/` holds the test and `ink/REPORT.md` the
result: Chile and Argentina coded from scratch and graded against the MRD's hand coding (the answer the
same for 100 of 127 indicators, 94% of quotes found on a page it read, the implementation rating
the same for no model, Opus included), and the source check of Costa Rica against Sonnet's (the same
verdict for 58 of 64 answers). `ink/COMPARE.md` is Chile four ways: Inkmini alone 48 of 64 (50 with high thinking; on Argentina high thinking gave 51 of 63 against 52, so it is no gain), Opus alone
50 of 64 for $19.55, Opus deciding from Inkmini's passages with no web 50 of 64 for $4.96
(`cc/ink-opus.mjs`; a packet is the page text a script cuts around each of Inkmini's quotes).
Nothing is ingested or written to a table.

```bash
python3 ink/ink.py code chile [--only labor_a] [--effort high --tag high] [--redo]   # needs the tunnel to the Studio, see ink.py
python3 ink/ink.py sources costa_rica
python3 ink/grade.py [--tag high|opus|packet]        # REPORT[-tag].md and .csv
node cc/ink-opus.mjs chile --mode scratch --tag opus     # Opus alone, same brief and tools; --mode packet --tag packet: from Inkmini's passages
python3 ink/compare.py                   # COMPARE.md
```

## What the data taught us

- **The MRD's answers and citations point at the wrong question ids from id 73 on.** Its `questions`
  table was renumbered after coding: the citation stored under 93 is about voting (91), the one under
  107 about loss of employment (101), and so on. `SHIFT` in `codebook.py` maps them back by content
  (checked against the 2023 instrument's order); `seed_answers.py` re-pointed 1,306 citations in our
  database, so the library's indicator pages are right where the MRD's own site is not.
- **Four questions on the site were never coded** (105 unions, 107 redress before deportation, 121
  health care regardless of status, 129 adult education regardless of status): they are not in the
  2023 instrument. A dossier has 64 indicators.
- **The instrument is the codebook**: `instrument/MRD_2023_Survey_Instrument.pdf` (from the MRD site),
  parsed to `instrument/instrument.json`. Options are scored by position (2 options 0/100, 3 options
  0/50/100, 4 options 0/50/75/100), which matches the MRD's subscores.
- Brave's search plan returned 402 on 2026-11-06; the API-key path in `compile.py` (`main()` with the
  manual tool loop) picks Brave when the key works and Anthropic's web search otherwise. It is kept
  for the record; the Claude Code runner is the live path.
- **A court ruling known from the press does not carry a Yes** (2026-11-17, from a review of Costa Rica's
  indicator 55, advised of asylum before expulsion). The agent coded Yes on Sala Constitucional Voto
  2025-019485, read only as a press summary, and treated it as a general binding rule. The full text
  (Nexus PJ has it: `POST nexuspj.poder-judicial.go.cr/api/search` returns the whole judgment in
  `content`) is a three-sentence finding about one group admitted on humanitarian grounds, with no order
  to inform anyone. Recoded No by editing `work/costa_rica-expulsion_b.json`, `--ingest-chunk`, then
  `score.py` (which sets the run's status to `laws`; set it back to `done`). The coding rules in
  `compile.py` now say a decision counts only when read in full and only when it states a general rule.
  Still resting on court material that was not read, to check before anyone relies on them: Costa Rica 123
  (housing, a 2023 Sala judgment known from the press), Philippines 67 (a Supreme Court Rule known from
  its press release).
- **Children's education (instrument Q65, question 125) is filed under Health.** The 2023 instrument
  puts it in the Education block; the MRD site's `questions` table gives it `category_id` 16 (Health),
  and we follow the table, so Education has one indicator (127) and Health three. Bart, 2026-11-17:
  leave as is for now. The dossiers do use the 2023 instrument (checked that day: all 64 wordings
  match the PDF; the 2020 questionnaire on the site differs in about 18 questions); what they do not
  answer is the 2023 instrument's second pass, each question again "as of January 1, 2020".
