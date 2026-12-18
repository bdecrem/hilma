# Coding the GAMI studies for Fran Moore: where it stands, and what is next

Written 2026-12-17, 4:15 pm, by the session on the iMac M4, for the agent that takes this over on another computer
and another Claude account. Nothing is running anywhere: the run was stopped by hand and will not restart by itself.

## Update, 2026-12-17 5:25 pm: the run continues overnight on the MacBook Air
Bart moved the plan: the MacBook Air (its own Max plan, which ends Dec 18 at 10 am) codes as many studies as that plan
allows, started 5:22 pm with `night.py` (in this folder: it restarts `run.py` after each five-hour reset, stops at 9:45 am,
keeps a reserve for the morning, writes `~/Desktop/gami/STATUS.txt` on the Air every 10 minutes and pushes `PROGRESS.md`
here). The newest results are **on the Air in `~/gami-coding-2026-12-17/out`**, not on the mini, until someone copies
them back. Bart finishes the rest himself on Dec 18 with another model; the numbers below are as of 4:15 pm.

## The job
Fran Moore (UC Davis) and her postdoc Kevin want every GAMI study screened and its adaptation decisions coded into
their workbook "Data Collection_V3_ClaudeFinal": tab Data Sheet (37 columns, one row per decision), tab Study
Confidence (included or excluded, confidence, reason), by the recipe on the tab Code Book. Their prompt, in full, is
`fran-prompt.txt` in the work folder. Bart said go on 2026-12-17.

## State
| | |
|---|---|
| Studies in GAMI | 1,682 |
| With readable full text (to screen and code) | 1,609 |
| Done | **290**: 270 included (1,695 decisions), 20 excluded |
| Left | **1,319** |
| Failures, open check problems | 0, 0 |
| Without full text | 73; `build.py` writes them to Study Confidence as Excluded, not screened |

The order is a fixed shuffle (by hash of the id), so the 290 are a random sample of the whole.

## Where everything is
The work folder is **on the Mac mini: `~/GAMI/coding-full-2026-12-17/`** (`ssh admin@171.66.240.175`, on Tailscale
`admin@100.95.51.98`; a copy is on the iMac M4 in `~/gami-coding-2026-12-17/`). It is not in this repository and must
never be: the repository is public, the papers are copyrighted, and the workbook, the prompt, the hand-coded examples
and the coded rows are Fran's unpublished research. Only the two scripts and these notes are here.

| In the work folder | What |
|---|---|
| `papers/<id>.txt` | each study's text, page by page (`===== PDF PAGE n =====`), from `gami.db` |
| `all.json.gz` | the GAMI record and pages of every study |
| `brief.md` | the coding rules: Fran's prompt and the Code Book, restated |
| `system.md` | `brief.md` + `examples.txt` (the 74 rows Fran and Kevin coded by hand): exactly what the model is given |
| `template.xlsx` | Fran's workbook, empty |
| `out/<id>.json` | one result per study; a study with a file here is done |
| `logs/run.jsonl` | one line per study: time, included, rows, corrections, cost, share of the plan's week |
| `run.py`, `build.py` | the same two scripts as in this folder of the repository |
| `METHODS.md` | the methods memo Bart gave Fran for the lab book |
| `partial - 290 studies.xlsx` | the workbook filled with what is done, to look at |

## Next steps
1. **Get the folder onto the machine that will run it**: `rsync -a admin@171.66.240.175:GAMI/coding-full-2026-12-17/ ~/gami-coding-2026-12-17/`
   (about 150 MB). Run it on a machine where `claude` is signed in at the desktop. On the mini over ssh, `claude` is
   not signed in (the login is in the keychain), so do not run it there that way.
2. **Run the rest**, detached so it survives the session (`nohup ... & disown`, with `caffeinate -i` on a Mac):
   `python3 run.py --all -j 6 --cap 0.50`
   It skips what is in `out/`, codes six studies at a time with one `claude -p` call each (Opus 5.5, effort high, no
   tools, an empty working folder), checks each result, sends failures back for up to two corrections, and writes
   `out/<id>.json`. About 210 studies an hour, so about 6.5 hours for the rest.
   `--cap` is the share of that account's weekly plan limit at which it stops (it reads the share from each reply);
   it also stops when the plan refuses a call, and after 8 failures in a row. Run the same command again to continue.
3. **Usage**: about $0.40 a study at API prices, so about $530 for the 1,319 left. On Bart's Ultra plan the 290 took
   about 12% of a week (with other work going on beside it). Pick the cap with Bart's other work in mind.
4. **When `out/` holds 1,609 files**: look in `logs/run.jsonl` for lines with `"ok": false` (rerun picks them up) and
   for a non-empty `problems` (fix by hand or delete that `out/<id>.json` and rerun).
5. **Build the workbook**: `python3 build.py "GAMI decisions - all studies.xlsx"` (needs `openpyxl`; use a venv). It
   prints the counts and the categories the model added (written as `New: ...` in the results).
6. **Harmonise the added categories** before delivery. So far, in 290 studies: actor (Community group and variants,
   Indigenous Traditional Owner group), sector (several kinds of household livelihood, Subsistence harvesting,
   Informal retail, Telecommunications), loss function type (Location choice, Water allocation rule, two more), weather
   (Ocean currents, Solar radiation). Merge spellings of the same thing into one name, keep real new ones, and list
   them for Fran in the delivery note. Do this in `build.py` (a mapping), never by editing `out/`.
7. **Look before delivering**: read a handful of rows against their papers, and the excluded list (20 of 290 so far).
8. **Deliver to Bart**: the workbook on his Desktop with a clean name, opened; a few sentences with studies included
   and excluded, decisions, added categories, and what Fran should look at. Update `METHODS.md` with the final
   numbers and the dates and machines of the run, and give him that too.
9. **Put the results back**: rsync `out/`, `logs/` and the workbook to the mini folder; update
   `apps/gami/README.md` (one paragraph); commit and push.

## Do not change mid-run
All 290 were coded with the same `system.md` (sha256 starts `109141dc719c`), model `claude-opus-5-5`, effort `high`.
Keep all three for the rest, or the methods memo is no longer true. If Fran changes the rules, every study is run
again: say so to Bart first.

## Decisions already made (they are in `brief.md` and the memo)
- Screening: a study is in when it has at least one adaptation decision by an identifiable actor and enough to state
  or reasonably infer both the loss function and the weather variable; in doubt, in, with low confidence. Fran's
  sentence can also be read more strictly. 93% are included so far; if Fran wants it tighter, the rows carry a
  confidence and a status (Described / Partly inferred / Inferred) for each key field to filter on.
- Categories added to Fran's lists before the run: Southeast Asia, Global; Livestock, Urban Infrastructure and
  Housing; Pastoralist; Flooding, Storms and Cyclones, Snow and Ice, Salinity, Fire Weather, Humidity.
- The 14 studies Fran and Kevin coded by hand are coded too, but their rows are in the instructions, so they are
  no test of accuracy.
- Extracted text sometimes loses minus signs in tables; the model is told to follow the prose or say the sign is unclear.
- The template has formatting for about 1,000 rows; the full run will give about 9,000. `build.py` just keeps writing.

## How to talk to Bart about it
Short and plain: how many done, when it finishes, what he must decide. Fran reads the workbook, not our notes.
