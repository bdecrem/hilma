# GAMI — the adaptation literature corpus

The Global Adaptation Mapping Initiative database (`GAMI_Database_FINAL.xlsx`, 1,682 coded studies of human
adaptation to climate change: region, sector, hazards, response type, summaries) plus the full text of as many
of those studies as we could get. Started 2026-10-13. Since 2026-10-14 it is all in one SQLite database,
`~/GAMI/gami.db` on the mini: coded fields, full text, keyword search, and bucket sorting with Claude (`db/`,
its README has the tables and examples). Next: a summary web page built from it.

## Where the data lives

**On the Mac mini**, `admin@171.66.240.175:~/GAMI/` (not in git; ~1.6 GB):

| Path | What |
|---|---|
| `papers/<Article.ID>.pdf` | the PDFs, named by the database's Article.ID; every one passed a title check |
| `manifest.csv` | one row per paper: n, article_id, doi, status, source, file, note, title |
| `gami.db` | the database (see `db/README.md`) |
| `years.json` | publication year per DOI, from Crossref |
| `.venv/`, `code/` | the Python env and a copy of `db/` that build the database |
| `papers.json`, `papers.csv` | the catalog: database fields + DOI, publisher, status, PDF path, pages — for the web page |
| `log.md` | one readable line per paper, with totals at the top |
| `needs-you.md` | what is still missing and why |
| `debug/` | attempt logs, screenshots, candidates.json (open-access URLs and PIIs per paper) |

Status on 2026-10-21: 1,372 of 1,682 downloaded; 158 have no DOI anywhere, 122 no PDF found, 28 outside Stanford's
subscription (Inderscience, IWA, a few others), 2 Elsevier (Rangeland Ecology & Management) the API won't serve.
The 32 Elsevier papers added on 2026-10-21 came through the Article Retrieval API (see `fetch/README.md`).

Second sweep, 2026-11-16 (Fran asked for a last go before fetching by hand): 1,549 of 1,682; 133 missing (43 no DOI,
78 no PDF found, 12 behind a bot check). `fetch/sweep.py` (DOIs from the GAMI Zotero group's public metadata, open
copies) then `fetch/sweep-browser.mjs` on the mini (visible Chrome, Stanford IP, web search by title) — see
`fetch/README.md`. The Zotero group (zotero.org/groups/5943294) lists 1,684 attachments but only 4 were ever
uploaded to Zotero's servers; the PDFs are on the owner's (Siders) own disk, so ask for her `storage` folder.

By hand, 2026-12-08: Fran Moore and her postdoc Kevin found 72 of the missing PDFs themselves (a Google Drive
folder; Bart put them in `misc/Missing Studies/`). 69 were added: 1,618 of 1,682 now have full text; 64 are still
missing (24 no DOI, 26 no PDF found, 9 behind a bot check, 5 paywalled). Each file was matched to its Article.ID by
the title in its first pages (pdftotext), by DOI, or by reading it; manifest `source` is `fran-moore/drive-2026-12`
and `note` keeps her filename. Seven had no readable text (six Livestock Research for Rural Development pages printed
from a browser with a broken font, one with outlined text) and went through `ocrmypdf --force-ocr` on the mini
(`+ocr` in `source`; Spanish tessdata was added there). Her originals are in `~/GAMI/debug/fran-2026-12/` with
`map.csv`; the manifest and database before the change are `manifest.before-fran-2026-12.csv` and
`gami.before-fran-2026-12.db`. Three files were left out: one is a paper we already had (6714421), and two are not
the GAMI study (`A_GIS-based_climate_change_adaptation_strategy_too.pdf` is De Li Liu 2011, where the database has a
Taiwan highway paper, 6713756; `Understanding_farmers_adaptation_to_climate_chang.pdf` is a 2023 paper). To add more
by hand: copy to `papers/<Article.ID>.pdf`, set the manifest row to `downloaded`, then `years.py`, `build.py`,
`catalog.py` (catalog.py reads the spreadsheet from `~/GAMI/GAMI_Database_FINAL.xlsx`). Do not run `verify.py` over
OCR'd files without looking: it moves a file whose title it cannot read.

Coding pilot, 2026-12-15 (for Fran Moore's typology of adaptation decisions): 20 random studies coded into her data
sheet, 114 decisions, every quote checked against the page text. On the mini in `~/GAMI/coding-pilot-2026-12-15/`:
`BRIEF.md` (the coding rules), `pull.py` (the draw, seed 20261215), `check.py` (fields and quotes), `out/<id>.json`,
`build.py` (the spreadsheet). Found on the way: the extracted text of 6713859 has no minus signs (read its tables from
the PDF), and our PDF of 6713776 lacks Tables 5-19.

Full run for Fran, started 2026-12-17 with her new workbook (V3: screening first, loss function in three parts, evidence
and confidence columns): 290 of 1,609 studies coded that day, then handed to another machine. State, where the files
are and what is next: **`coding/NEXT-STEPS.md`**; the scripts are `coding/run.py` and `coding/build.py`. The work
folder is on the mini, `~/GAMI/coding-full-2026-12-17/`, and never in this repository.

Reach it from the iMac with `ssh admin@171.66.240.175` (key auth). The mini has `python3` but no `uv`.

## How the PDFs were fetched

`fetch/` holds the pipeline; its README has the details. Every script reads `GAMI_DIR` (default `~/Desktop/GAMI`).
Fetching runs on the **iMac**, because Stanford's library access is by its IP (171.66.240.144): pull the data
down (`rsync -a admin@171.66.240.175:GAMI/ ~/Desktop/GAMI/`), fetch, `verify.py`, `catalog.py`, rsync it back,
delete the local copy (keep `~/Desktop/GAMI/.chrome-profile`). The iMac's disk is nearly full.

Saving from Bart's own Chrome (needed for Elsevier and for sites that challenge the automated browser) needs
the `mcp__claude-in-chrome__javascript_tool` allow rule (added 2026-10-14) and a receiver the page can reach
over HTTPS: run `fetch/receiver.mjs` with `GAMI_TOKEN` and `GAMI_DIR`, expose it with
`node ../tunn3l/cli/bore.js http 4789 --subdomain gami-recv`, POST to `https://gami-recv.tunn3l.sh/?id=<id>&k=<token>`.
Chrome blocks posts from publisher pages to `127.0.0.1`. Bodies over ~1.2 MB fail at the tunnel; send them in chunks.
Stop the tunnel when done.
