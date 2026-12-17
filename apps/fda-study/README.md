# FDA study

Started 2026-12-11 by Bart, with Robert. A peer of Hannelore (`../sorge/`) in how it is set up: its own data on the
Mac mini, its own small server there, an address under ola.cx.

**The question**: have FDA's standards for approving new drugs become more lax, starting in 2016? And second, if
so, are there consequences for public health?

## Where it is

- **https://ola.cx/fda-study** (a forwarding rule in the repo's `next.config.ts` to
  https://fda-study.tunn3l.sh/fda-study/; on the mini http://localhost:3940/fda-study/).
- **Accounts**: `FDA_STUDY_USERS` in `~/.fda-study.env` on the mini, `Bart:<code>,Robert:`. A name with nothing
  after the colon has no code yet: that person picks one the first time they sign in (stored hashed in `app.db`).
  To let someone pick again: `sqlite3 ~/fda-study/app.db "DELETE FROM codes WHERE name = 'Robert'"`.
  Twenty wrong tries in ten minutes lock sign-in for ten minutes.
- **Data**: `~/fda-study/` on the mini (`FDA_STUDY_DATA`): `study.db` (everything), `app.db` (picked access codes),
  `incoming/` (the spreadsheet as handed over), `cache/` (FDA's two downloaded files).
- **Deploy**: push, then `ssh admin@171.66.240.175 'bash ~/hilma-deploy/apps/fda-study/update.sh'`.
  First time: `install.sh` (launchd `sh.fda-study.server` on 3940 and the tunnel `sh.tunn3l.fda-study`).

The spreadsheet itself is not in this repo (the repo is public and the sheet is somebody's unpublished work): it
lives in `~/fda-study/incoming/` on the mini, and on Bart's iMac in `misc/`.

## The site (`server.mjs`, `public/index.html`)

No dependencies: Node's own `node:sqlite` and `node:http`. It reads `study.db` and never writes it.

- **Sheets**: every table as a grid. Click a column to sort, a cell to read all of it, type to filter the rows.
  Drugs, Trials, Trials by drug (each trial timed against its drug's approval), FDA documents, All FDA approvals
  since 1985, Submissions, the spreadsheet as received, Sources. A table with no rows is left out.
- **A page per drug** (click its name): the facts, the advisory committee vote, FDA's documents on it, every
  trial registered with it (grey = primary completion after the approval), and what changed after approval.
- **A reader** for each document, page by page, with a link to the same page of the PDF on FDA's site.
- **Search** (the box at the top): full text over every page of the documents, filtered by kind of document.

## The database (`db/schema.sql`)

One SQLite file. The schema file is the reference, with a comment on every column that needs one.

| Table | What | From |
|---|---|---|
| `drugs` | one row per novel drug approved 2016-2024 (419) | the sheet, then FDA's records |
| `sheet_rows` | the spreadsheet exactly as handed over, every column, as JSON | the sheet |
| `fda_approvals` | every new molecular entity and new biologic since 1985 (1,236, to the end of 2022): receipt date, priority review, orphan, accelerated approval, breakthrough, fast track. **The years before 2016 are the baseline.** | FDA's own list |
| `applications`, `submissions`, `application_docs` | each drug's FDA application, everything approved under it since (new uses, label changes) and links to the documents FDA posted | openFDA drugs@FDA |
| `trials`, `trial_records`, `trial_results` | every trial registered with a drug: main fields, the whole record, posted results | clinicaltrials.gov |
| `drug_trials`, view `drug_trial_timing` | which trial goes with which drug, and whether it started / finished / posted results before the approval | |
| `documents`, `pages`, `pages_fts` | FDA's approval letter, label and reviews for each original approval, page by page, with a full-text index | Drugs@FDA |
| `sources` | where each of the above came from and when it was loaded | |

## The loaders (`ingest/`, Python, run on the mini)

Run in this order; each is safe to run again and says what it did. `sheet.py` and `fda.py` need `openpyxl`
(`python3 -m venv ~/fda-study/venv && ~/fda-study/venv/bin/pip install openpyxl`); the others use only
what Python ships with, plus `curl`, `pdftotext` and (for scanned pages) `tesseract`.

1. `sheet.py`: the spreadsheet into `sheet_rows` and `drugs`. Cleans names (no-break spaces, "External Link
   Disclaimer" stuck to a name); a drug listed on two rows becomes one drug.
2. `fda.py`: FDA's list since 1985 and openFDA's drugs@FDA file; finds each drug's application by brand name and
   approval date. Where the sheet's date and FDA's differ, `approval_date` is FDA's and `sheet_approval_date`
   keeps the sheet's; `fda_match` says how each drug was matched or why not.
3. `ac_votes.py`: the advisory committee tally split into `ac_for`, `ac_against`, `ac_abstain`, `ac_vote_on`.
   Which number is on the drug's side depends on how the question was put, so the split was made by reading each
   note and is written out in the script; the script checks each tally against its note. One vote per drug, the
   one Favor / Opposed rests on; a meeting's other votes stay in `ac_notes`.
4. `trials.py`: for each drug, every trial on clinicaltrials.gov whose interventions name the active ingredient
   or the brand name, and the trials the sheet names. That is every trial that used the drug, for any use, before
   or after approval; which of them FDA relied on is in the review documents.
5. `documents.py`: for each original approval, the approval letter, the label and the review package (summary,
   clinical, statistical, multi-discipline, cross-discipline team leader, office director memo, clinical
   pharmacology, microbiology, risk, other reviews, earlier action letters; chemistry, animal studies and
   paperwork only with `--all`). Text from the PDF's text layer, OCR for pages without one. The PDFs are not kept
   (the mini's disk is small): `source_url` is the file at FDA. About four hours for everything; run it detached:
   `cd ~/hilma-deploy/apps/fda-study && nohup python3 ingest/documents.py > ~/fda-study/documents.log 2>&1 &`.

## 2026 (`ingest/year2026/`, added 2026-12-14)

The 59 drugs on FDA's Novel Drug Approvals for 2026 page, each with its studies on clinicaltrials.gov, collected the
way Bart briefed it: one search per drug, Condition = the condition read out of FDA's approved use, Other terms =
the active ingredient. 837 studies. The report is at **https://ola.cx/fda-study/reports/2026/** (signed in; the
page and its spreadsheet are files in `~/fda-study/reports/2026/` on the mini, served by `server.mjs`).

- `conditions.json`: for every drug, the condition and the drug name searched, written by reading each approved-use
  sentence (never by a rule or a small model), a `why` where the choice was not obvious, and `also`: the other names
  the drug is registered under (company code names, earlier names). A third of the trials are found only by those:
  icotrokinra's phase 3 trials are all registered as JNJ-77242113. Each name was checked by reading what it returned
  (`names_check.py` prints that); a name that brought in another drug's trials was left out.
- `search.py` runs the searches and keeps, per drug, the query, the site's own CSV of the result list and the
  records; `download.py` fetches every study's full record; `report.py` checks each CSV row against the full record
  and writes the spreadsheet and the page (`report.html` is the page, `method.json` its "How this was made" notes,
  written by Opus); `load.py` puts the drugs and studies into `study.db`.
- **The dossier** (source material for quality control) is `~/fda-study/2026/dossier/` on the mini, and
  `~/fda-study-2026/dossier/` on Bart's iMac where it was collected: FDA's page as downloaded, `searches/<no>-<drug>/`
  (query.json, results.csv, results.json), `studies/<NCT>.json`, `checks.json`, `report/`.
- The search is by condition, so it leaves out a drug's trials in other diseases and most healthy-volunteer trials.
  That is the 2016-2024 sheet's method. `trials.py` (name only, any condition) was not run for the 2026 drugs: their
  `trial_search` column says which search they got.
- **FDA's own records for the 2026 drugs were added on 2026-12-15** with the same loaders as the other years:
  `fda.py` (58 of 59 matched to an application; Kindosys, approved Dec 11, was not in drugs@FDA yet), `documents.py`
  (approval letter, label, and the review package where FDA has posted it: it posts reviews weeks to months after an
  approval, so the latest drugs have a letter and a label only) and `boxed.py`. A drug that is not in the sheet is
  matched on `listed_approval_date`, the date on FDA's Novel Drug Approvals page, which `load.py` writes. To pick up
  what FDA has posted since: delete `~/fda-study/cache/openfda-drugsfda.json.zip`, then `fda.py`, `documents.py
  --year 2026` (without `--year` it first asks FDA for every older drug's review page again, over an hour) and
  `boxed.py` again (`fda.py` runs with `~/fda-study/venv/bin/python`).
- The 2026 drugs have no rows in the sheet's columns: no committee vote, withdrawal or "trials in approval".
- Run order, from `ingest/year2026/`: `search.py`, `download.py`, `~/fda-study-2026/venv/bin/python report.py`
  (openpyxl), copy the dossier to the mini, then there `FDA_2026_WORK=~/fda-study/2026 python3 ingest/year2026/load.py`
  and copy `dossier/report/index.html` and the `.xlsx` into `~/fda-study/reports/2026/`. Then, there, `FDA_2026_WORK=~/fda-study/2026
  ~/fda-study/venv/bin/python ingest/year2026/classic_sheet.py` writes the second download, "FDA novel drugs 2026, Robert's
  layout.xlsx": the 2016-2024 sheet's 75 columns, a tab with one row per study and a tab with one row per drug (that
  drug's first study in the clinicaltrials.gov download on its row). `work.py` holds the paths and
  writes the progress page's `status.json` (a throwaway page served from the iMac while the run was watched).

6. `boxed.py`: `boxed_at_approval` and `boxed_warning_about`, read from each drug's approved label in the library.
   Run it after `documents.py`.

## What the first load found (2026-12-11)

- **The sheet**: 424 rows, 419 drugs. Five drugs are on two rows (Spinraza, Giapreza, Lutathera, Jeuveau, Adbry).
  One row has no name (pretomanid, 2019; it goes by its ingredient). "Amondys 46" and "Amondys 47" look like a
  spreadsheet fill-down of Amondys 45 (casimersen appears three times). FDA's own counts by year are 22, 46, 59,
  48, 53, 50, 37, 55, 50.
- **The sheet's boxed warning and withdrawn columns are shifted.** That block has its own drug-name column, and
  from sheet row 159 down it sits one row above the drug it belongs to. Read across the row, 59 drugs get the
  wrong boxed warning or withdrawal. `sheet.py` takes the two values by the block's own name; the eight withdrawn
  drugs then come out as Zinbryta, Lartruvo, Oxbryta, Ukoniq, Pepaxto, Aduhelm, Exkivity and Relyvrio.
- **The sheet's boxed warning column is not the label at approval** (found 2026-12-15). Against the 406 approved
  labels in the library it says no for 50 drugs whose label has one (Hemlibra, Enhertu, Kisunla, Zurzuvae) and yes
  for 7 whose warning FDA added later (Zepatier, Epclusa, Ocaliva, Padcev). By year the gap grows: 2023 has 18 labels
  with a boxed warning and the sheet says 8; 2024 has 13 and the sheet says 2. `boxed_at_approval` is from the label;
  the sheet's `boxed_warning` is kept as it came.
- **The sheet's trial per drug is often not a trial behind the approval**: it is the first search result on
  clinicaltrials.gov, and many started after the drug was approved (Spinraza, approved 2016, has a 2023 trial).
  The sheet's before / after counts are kept as `sheet_*` columns; the trials table is built fresh.
- **Dates**: nine drugs have a sheet date that differs from FDA's record: four by whole years (Austedo, Fasenra,
  Zemdri, Vyleesi), ExEM Foam by a month, Attruby by twenty days, three by a day; FDA's is used.
- **410 of 419 drugs matched to an FDA application.** Not matched: Epidioloex (spelled Epidiolex at FDA), the two
  gallium imaging agents (no brand name), Blenrep (withdrawn, re-approved 2025 under a new application), Amondys
  46 and 47, Pepaxto (withdrawn), Krazati (sheet date 2022-01-12, FDA 2022-12-12), Nemluvio (no date in the sheet).
- **Until 2026-12-15 the library held FDA's reviews for one drug a year from 2021 on.** FDA's Drug Approval Package
  page changed format about then (it builds its links in the browser) and `documents.py` read the link templates as
  file names, got 404s and recorded the reviews as not on FDA's site. Fixed, the wrong marks removed, and the
  reviews for 2021-2024 and 2026 loaded: the library went from 1,774 documents to 2,782 (202,643 pages), with
  reviews for every matched drug of 2016-2024 but four (Xenleta, Rozlytrek and Vyndaqel of 2019, Ojemda of 2024)
  and for 49 of the 58 of 2026.
- **FDA's list of designations ends in 2022**, so orphan / accelerated approval / breakthrough / fast track are
  empty for 2023 and 2024 approvals; priority review (from openFDA) covers every year.
- **Advisory committees**: 45 of 419 drugs went to one; 39 Favor, 5 Opposed (Exondys 51, Xpovio, Olinvyk,
  Aduhelm, Exxua: all five approved), 1 with no vote.
