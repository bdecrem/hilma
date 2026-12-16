# Hannelore (was Sorge)

A CASBS project with Jim Goldgeier (a fellow this year; he studies how great powers push other
countries around, and with what tools), started 2026-12-08. First named after Sorge, a village of a few dozen houses
in the Harz, on the old border between the two Germanys; renamed Hannelore the same evening, after Hannelore Kohl
(Bart: "Rename the site to Hannelore"). Everything a person sees says Hannelore. Internal names stay Sorge and are not
renamed: the folder `apps/sorge`, the launchd jobs `sh.sorge.server` and `sh.tunn3l.sorge`, the data folder `~/sorge/`,
`~/.sorge.env` and the `SORGE_*` variables, the tunnel `sorge.tunn3l.sh`, the cookie `sorge_session`, the databases.

Jim is writing a book on US foreign policy at about five moments, one chapter each; Bart works with him on it. The
first chapter is German reunification, the next PEPFAR (see "The whole book, by chapter"). Claude's part: help them
build a library of primary sources, chapter by chapter.

## The app

A private research agent for the two of them: a chat with Claude over a library of primary sources (declassified US
government documents and oral histories of former US officials), and a Library screen. It copies the architecture
of the Adaptation Almanac (`../almanac/`) with its own data, look and accounts.

- **Live since 2026-12-08** at https://ola.cx/hannelore (a forwarding rule in the repo's `next.config.ts`; the app, the
  agent and the databases are all on the mini). Also https://sorge.tunn3l.sh/hannelore/ from anywhere, and
  http://localhost:3930/hannelore/ on the mini.
- **The address** is `BASE` in `lib/config.mjs`, one constant: the server's routes use it, and every HTML page it serves
  has `{{BASE}}` filled in (the front end reads it from `<html data-base>`). The old address redirects permanently,
  deep links and the `#` part included: Vercel sends `/sorge` and `/sorge/*` to `/hannelore...` (`redirects()` in
  `next.config.ts`), and the server itself answers any `/sorge...` request with a 301 to the same path under `BASE`
  (`OLD_BASES`). The sign-in cookie's path moved with it, so everyone signed in once more on 2026-12-08.
- **Accounts**: one per person, Bart and Jim, each with a passcode, set in `SORGE_USERS`. Both see every conversation;
  a conversation records who started it.
- **The agent** is Claude Code through the Agent SDK on Bart's Max login (`CLAUDE_CODE_OAUTH_TOKEN`;
  `ANTHROPIC_API_KEY` is removed from the child env), Opus 5.5 at high effort (`SORGE_MODEL`, `SORGE_EFFORT`). It
  has no built-in tools (`tools: []`, `settingSources: []`), only the in-process MCP server in `lib/tools.mjs`:
  `sql`, `search` (full text over the pages, with snippets) and `read_document`. Each user message is one `query()`
  resuming the conversation's session.
- **The system prompt** (`lib/prompt.mjs`): the two readers and the chapter, the schema, the repositories, what the
  library holds (documents and the materials not online, read from the database, refreshed every five minutes), and
  the rules: anything from the library carries title, date, page and an exact quote; when the library has nothing,
  it says so; anything from the model's own knowledge is marked as not from the library and to be checked; never an
  invented document, quote, date or box number; for things held only offline, where they are and how to see them.
- **Reads, never writes, the library.** Every query runs in a short-lived child process (`lib/sqlworker.mjs`) that
  opens `library.db` read-only, one statement, killed after 30 s.
- **Live updates** by long-poll (`/api/chats/:id/events?after=…&wait=25`), because tunn3l holds a streamed response
  until it ends. Conversations and their events are in `app.db`.

## The whole book, by chapter (decided 2026-12-11; built the same day)

Jim's book is about US foreign policy at key moments between the fall of the Berlin Wall and about the end of
the Obama years: about five moments, one chapter each. German reunification is one; the next is PEPFAR. The
moments are Jim's alone to choose: nobody here, and no agent, proposes or ranks them.

Decided by Bart (by voice, Dec 11; the terminal conversation before it):

- One data store; every document is marked with its chapter. The Library and Sources pages show materials by chapter.
- **Jim's agent in the app does all of it**: set up a chapter, propose sources for it, and collect them
  ("We have a general plan. It's that we're gonna do two, three, and four."). His reason: to Jim, setting up a
  chapter is a higher step than fetching, so an agent that can find a hundred items at an archive and cannot
  fetch them, or a chapter Jim can create and cannot fill, is broken.
- **No translation or English summaries for new chapters.** Bart does that separately and stays in control of it
  ("I don't think I wanna do any translation work for following chapters ... I sit in control of that").
- Jim just chats; the agent works out the chapter and labels the conversation. Approval before cost (below).

### How it works

- **Tables.** `library.db`: `chapters` (id, title, description, position, translate, created_at, created_by);
  `chapter_id` on `documents`, `offline_materials` and `repositories` (a repository's home chapter; it also shows
  under any chapter it holds documents for); `leads` (per chapter; what was `public/leads.json` is `db/leads.json`,
  seeded under German reunification). `app.db`: `chats.chapters` (a JSON array of chapter ids, set by the agent) and
  `jobs` (one row per collection). `db/init.mjs` adds all of it to an existing database in place: when a
  `chapter_id` column is new, every row already there becomes German reunification's; it can run any number of times.
- **Translation per chapter.** `chapters.translate` is 1 only for German reunification. `summarize.mjs` and the
  reader's English button (the document's `language` comes back only in such a chapter) work nowhere else. There is
  no screen for it: Bart turns it on by hand (`UPDATE chapters SET translate = 1 WHERE id = '…'` on the mini).
- **The chat agent's tools** (`lib/tools.mjs`), beside the read-only `sql`, `search` and `read_document`:
  `create_chapter`, `save_leads`, `start_collection`, `list_collections`, `cancel_collection`,
  `label_conversation`. They write through `lib/libwrite.mjs`, `lib/jobs.mjs` and `lib/store.mjs`, never by SQL. The
  prompt (`lib/prompt.mjs`) has the book, the chapters from the database, the rule that it never proposes or ranks a
  chapter or the argument, how collecting and approval work in words it says to Jim, and no translation for new chapters.
- **A collection** (`lib/jobs.mjs`): waiting (for Bart) → queued → collecting → adding → done, or failed / cancelled.
  At most two run at once. *Collecting*: a second Claude Code (Opus 5.5, same login) works in `~/sorge/jobs/<id>/`
  with Bash, the file tools, WebSearch and WebFetch, under the brief `lib/collector-brief.md` (robots and crawl
  delays, 3 s between requests, stop at 429/503 or a challenge, never invent, never translate or summarize, a
  dated source note). The server gives it `job.json` (the request, its limit, the ids already in the chapter, the
  repositories) and copies of three builders and sample manifest entries into `examples/`. It writes `files/`,
  `status.json` (its count, shown as progress), `manifest.json` (repositories, documents, `more`, `not_got`) and
  `source-note.md`. *Adding*: the server checks the manifest (ids, files inside the folder, sources), adds new
  repositories, takes at most the approved number, and runs `ingest/ingest.mjs --clean` on it, so documents land one
  by one and each download is deleted once in. At the end everything else in the folder goes; it keeps `job.json`, `manifest.json`, `approved.json` and the note.
  A restart resumes: collecting starts again in the same folder, adding counts what is already in.
- **The collector's confinement** (`lib/confine.mjs`): Bash runs in Claude Code's own sandbox (macOS seatbelt) with
  `denyRead` on the whole home folder except the job folder, `allowWrite` only for the job folder, no unsandboxed
  commands, `CLAUDE_CODE_OAUTH_TOKEN` removed from the commands' environment, network open; Read/Write/Edit/Glob/Grep
  are refused outside the folder twice (`blockReads/WritesOutsideWorkingDirectories`, and a permission callback on
  the real path); its environment holds PATH, HOME, LANG, TMPDIR and the login token only (no `SORGE_*`). If the
  sandbox cannot start, nothing starts. `check/confine.mjs` proves it on the mini (2026-12-11: reading
  `~/.sorge.env`, `~/.ssh` and `~/.claude.json` by shell, writing to `~` by shell, Read of `~/.sorge.env` and
  Write to `~` all refused; writing inside the folder and reaching govinfo.gov worked).
- **Bart's OK** is a fail-safe against accidents, for large requests only (his numbers of 2026-12-15, "over $200 or 500
  documents"; enforced in `lib/jobs.mjs`, `RULES`). Up to 500 documents, about $200 at 40 cents each, starts at once.
  More waits and texts Bart: who asks, the source, the chapter, the count, the cost in plan usage, "Reply yes or no."
  On yes it starts; on no it is cancelled and the conversation line says so. One collecting run never spends more than
  $200 (`maxBudgetUsd`) unless he approved more. What the collector found beyond its run is collected next by itself,
  until the source passes 500 in all (or what he approved); then it waits for him. A run that added nothing is not
  followed by another. Signed in as Bart, the Library shows "Collect" / "Don't collect" beside a waiting request.
- **A collector that hangs**: silent for 20 minutes, it is stopped and started again in the same folder, at most twice.
  Only the server runs collections; one marked as collecting that the server is not running is started again within ten
  seconds (two approved from the command line on 2026-12-14 ran inside that command, died with it and stood still for a day).
- **The iMessage route.** Out: `lib/notify.mjs` posts to `https://ola.cx/api/hannelore/imsg` with
  `SORGE_BRIDGE_SECRET` (on Vercel `HANNELORE_BRIDGE_SECRET`, the same value); that route sends through the same
  bridge as Venture's texts, to Bart's phone, every text starting "Hannelore:" (the webhook drops those echoes). In:
  `dispatchInbound` (`src/lib/imessage/dispatch.ts`) passes a text from Bart's own handle that is exactly yes or no
  (any case, a trailing period allowed) to `https://sorge.tunn3l.sh/hannelore/api/approvals/reply` first; that answers
  the most recently asked waiting request and the dispatcher texts back "Started." or "Cancelled.". With nothing
  waiting, or the mini unreachable, the text is dispatched exactly as before.
- **On screen.** The conversation list shows each conversation's chapter. In a conversation, a collection's step
  becomes one line that updates ("Collecting Bush's public papers on PEPFAR: 34 of about 120 documents found"), and at
  the end says how many came in, with what could not be got under it. Library, Sources and Leads show one chapter at a
  time (`#/library/<chapter>`, `#/sources/<chapter>`, `#/leads/<chapter>`), the chapters as a line under the heading;
  the Library lists the chapter's collections (waiting, running, ended in the last week) above the documents and
  refreshes the documents while one runs.

### By hand, on the mini

```
ssh admin@171.66.240.175
cd ~/hilma-deploy/apps/sorge
run() { bash -c 'set -a; . ~/.sorge.env; set +a; unset ANTHROPIC_API_KEY; exec /opt/homebrew/bin/node --no-warnings jobs-cli.mjs "$@"' _ "$@"; }
run chapters
run chapter "PEPFAR" "US global AIDS relief from 2003"            # start a chapter (prefer Jim doing it in the app)
run start --chapter pepfar --title "Bush's public papers on PEPFAR" \
  --what "From govinfo.gov, Public Papers of George W. Bush: every item on PEPFAR, 2003-2008; PDFs" \
  --estimate 120 --by bart --approved                             # Bart's OK given here; the server starts it in 10 s
run list --chapter pepfar
run approve <id> | refuse <id> | cancel <id>                      # cancel: waiting or queued ones; a running one in the app
run text-preview <id> [local|remote]                              # the text a waiting request sends, stopped before it leaves
run remove-chapter <id>                                           # a check chapter less than a day old, and all it holds
```

Logs: the collector's steps and the adding in `~/Library/Logs/sorge/jobs/<id>.log`; the server's lines (`collect …`,
`text from Bart: …`) in `~/Library/Logs/sorge/server.out.log`; each collection's folder `~/sorge/jobs/<id>/` keeps
`job.json`, `manifest.json`, `approved.json` and `source-note.md`. Copy a source note into `sources/` when it is worth
keeping in the repo.

What the reunification chapter cost, from the session records (API list prices; it ran on Bart's plan, Ultra (Claude Code reports it as "max_20x"), so
no money was paid): about $790 in all. Collecting the 1,280 documents the agents brought in $490 (about 40 cents
a document: first batch $73, batches two to four $148, the fifth $18, eight scouts for the Leads $104, the sixth
$150), building the app $77, the English summaries and the English button $56 ($31 to build, about $25 for
Sonnet to read 24 million characters), the directing session on Fable $156. 83 web searches and 32 page
fetches by the model; everything else was scripts. 1.3 million tokens written, 450 million read from cache.

## How it works (`#/how`)

A page for the people who use it, in the top menu (2026-12-15): where answers come from,
what the search finds and misses, and questions to ask. The text is `public/how-it-works.md`; `/api/how` fills in the
counts from the library. Change the text when the agent's tools, its rules (`lib/prompt.mjs`) or the models change.

## The page about Hannelore Kohl

`public/hannelore.html` (served at `/hannelore/static/hannelore.html`, linked as "Hannelore Kohl" at the foot of the
conversation list): five short paragraphs on her life and where it meets the subject, every sentence sourced in
`sources/hannelore-kohl.md` (what was looked for and left out is listed there too), and one photograph:
`public/hannelore-kohl.jpg`, Bundesarchiv Bild 183-1990-1003-010, Peer Grimm (ADN-Zentralbild), Hannelore and Helmut
Kohl outside the Reichstag on 3 October 1990, CC BY-SA 3.0 DE, from Wikimedia Commons, unaltered, credited under it as
the license asks. The village page (`public/about.html`, built by `about/build.py`) stays at
`/hannelore/static/about.html`, linked from the foot of the new page. Written by hand; the share image is the app's.
The share image `public/og.png` (HANNELORE beside the map of the two Germanys) is built by `about/build.py` with a
second argument and `about/og.mjs`.

## The library (`library.db`)

Two kinds of things, plus where they come from:

- **Documents we hold**: `documents` (id, repository_id, title, doc_type, doc_date, participants, source_url,
  citation, file, pages, added_at, notes, collected, request_note) and `pages` (document_id, page, text) with an FTS5 index `pages_fts`
  (porter stemming, accent-blind). A document may have its metadata and no text yet. Its PDF, if there is one, is
  `SORGE_DATA/docs/<id>.pdf`, served to signed-in readers at `/hannelore/docs/<id>.pdf`.
- **Materials not available digitally**: `offline_materials` (id, repository_id, place, collection,
  location_in_collection, description, how_to_see, why_wanted, status, notes, added_at, collected, request_note):
  boxes and folders that can only be seen in person. `status` in plain words: to see, requested, seen.
- **How each item got here** (both tables, since 2026-12-08, Bart's rule): `collected` is `agent` (found by the
  research agent on its own), `jim` or `bart` (that person asked for it), and `request_note` is what they asked for,
  in their words. The Library screen shows it as plain text ("Collected by the agent", "Requested by Jim") with a
  filter on the documents once there is more than one kind; the reader shows it under ADDED. `db/init.mjs` adds the
  two columns to an older database and takes the existing offline rows' values from `offline-materials.json`.
- **Repositories**: `repositories` (id, name, holder, url, access, notes, and the Sources view's description, relevant,
  holding, missing, completeness, last_checked): twenty-two archives and collections (eleven more since the sixth batch).

`db/init.mjs` creates all of it and is safe to run any number of times; the server runs it at every start. It
refreshes the repositories from `db/repositories.json` and adds the entries of `db/offline-materials.json` whose id
is new (a status changed in the database is kept). Seeded: the repositories, the three Hoover boxes worth a
visit (Zelikow-Rice papers boxes 1-3, from `sources/zelikow-rice-hoover.md`, asked for by Bart) and the Bush
Library folders and Baker papers listed as not online. Documents come in through `ingest/`.

## English for the documents not in English (2026-12-09)

Bart: "yes", to "a short English summary of each of the roughly 550 non-English documents, so they can be found in
English" and "an English button on each page when it's opened, saved once translated".

- **Which documents**: `lib/language.mjs`, read from the notes (`In German…`, `In Russian…`, `In French`): 547
  documents with text (549 in all: German 539, Russian 8, French 2, the NATO texts NATO gives only in French).
- **Summaries**: `summaries` (document_id, language, text, model, made_at) with the FTS index `summaries_fts`, in
  `library.db`, written by `ingest/summarize.mjs` (Sonnet 5.5 through the Agent SDK on the Max login, the whole text
  of the document in one call, 3 to 6 sentences with key German terms in parentheses; skips documents already done,
  so a stopped run resumes; how to run it detached is at the top of the file). The chat's `search` tool lists
  matching summaries after the pages and `read_document` shows a document's summary; the prompt says they are
  machine summaries and never a source of quotes. The Library's search matches them too. The reader shows the
  summary above the pages as "Summary in English". After ingesting new German or Russian documents, run it again.
- **Translation of a page**: on a page of such a document the reader has "English" at the right of the page number;
  `POST /api/documents/:id/pages/:page/english` has Sonnet 5.5 (`SORGE_TRANSLATE_MODEL`) translate the whole page,
  keeps it in `app.db` (`translations`, keyed by document and page, with who asked), and a second request for the
  same page while the first is being made waits for it. "Original" switches back; the pages a reader left in
  English stay in English on that device (localStorage). A first translation takes about 15 s for a Volkskammer
  page; after that it is instant. The model also untangles the two-column OCR of the Volkskammer pages.
- Check: `SORGE_PASS=… node check/english.mjs <dir> <base> <doc id> <page> <english term>` (phone and desktop).

## The Sources view (`#/sources`)

One entry per repository, the ones we hold documents from first: what it is, what it has on unification, what we
hold (counted from `documents` and `pages` at request time: documents, pages, date range, who brought them in, a
link to the Library filtered to that source), what we could not get and why (with a link to its items on the Not
online list), how complete our holding is, and when it was last checked. The prose lives in `db/repositories.json`
(`description`, `relevant`, `holding`, `missing`, `completeness`, `last_checked`); `db/init.mjs` writes it into
the `repositories` table on every start, so revising the JSON and running `update.sh` is all it takes. Every
sentence there must be backed by a note in `sources/`, a manifest or `offline-materials.json`; where the notes do
not say, it says "not checked". Revise the entry the same day a source is fetched again. The chat agent reads the
same columns through `sql`. The Library takes a source in its address (`#/library/<id>`, `#/library/<id>/offline`).

## Ingestion (`ingest/`)

`ingest/ingest.mjs` adds the documents of a manifest to the library. A manifest (`ingest/manifests/*.json`,
committed, so the library can be rebuilt) is a list of entries with id, repository_id, title, doc_type, doc_date,
participants, source_url, file_url, format (`pdf` or `html`), citation, notes, collected, request_note. For each entry
it downloads the file (one request at a time, 3 s apart, a plain User-Agent, and the run stops at the first 429 or
503), takes the PDF's own text layer page by page (`pdftotext -layout`), runs OCR (`pdftoppm` 300 dpi +
`tesseract`) only on a page with fewer than 25 real words and keeps the OCR when it reads more, stores the PDF as
`~/sorge/docs/<id>.pdf` and writes `documents` and `pages` (the FTS index follows by trigger). OCR'd pages are named in
the document's notes. A document already in with its pages is skipped; downloads are cached in `~/sorge/cache/files/`.
`--meta` rewrites the catalogue entries of documents already in from the manifest without touching their text;
`--only <id>`, `--dry-run`, `--pause <s>`. An entry may also give `file_pages` (`"94-114"`: only those pages of the
downloaded file, cut with qpdf, for one document out of a compendium; entries sharing a file give the same
`file_key`) or `local_file` (a path under the data folder, for files handed over by hand, copied to the mini into
`~/sorge/incoming/<folder>/` and never committed).

It runs on the mini, which has poppler, tesseract and ocrmypdf:

```
ssh admin@171.66.240.175
cd ~/hilma-deploy/apps/sorge && node ingest/ingest.mjs ingest/manifests/<name>.json --chapter german-reunification
```

Every document needs a chapter (an entry's `chapter_id`, or `--chapter`); the manifests made before 2026-12-11 are
all German reunification's.

Manifests are written by hand or by a builder that reads the source's own listing:

- `build-bush-memcons.py`: the Bush Library's memcon/telcon index + NARA's open dataset (`scan-nara.sh` reads the
  dataset's GB-NSC files from s3://nara-national-archives-catalog first) → `bush-memcons.json`.
- `build-bush-foia.py`: a Bush Library FOIA finding aid; its "Online" folders become documents, its "On Site"
  folders are printed for the list of materials not online → `bush-foia-2001-1166.json`.
- `build-nsarchive.py`: National Security Archive briefing books on nsarchive.gwu.edu, documents of US origin only
  → `nsarchive-germany.json`.
- `adst-germany.json` and `miller-center-bush41.json` were made from the sources' pages (see `sources/`).

Second batch (2026-12-08): `cia-at-cold-wars-end.json` (page ranges of the CIA's book), `nsarchive-batch2.json`
(old briefing books 293, 296, 298 written from their pages, plus "The Last Superpower Summits" from the builder),
`adst-batch2.json`, `bush-foia-batch2.json` (seven FOIA finding aids through the builder, then chosen by hand), and
the two sets Bart handed over: `state-foia-bart.json` and `cia-foia-bart.json`, built from the index that came with
each (`local_file`). Third batch: `bush-foia-batch3.json` (the NSC chronological files and the Washington summit
folders, about 16,000 pages, run on the mini one folder at a time with the download cache emptied after each,
because the mini's disk is small). Fourth batch: `bush-foia-batch4.json` (the November 1990 trip book, the CFE files,
the CSCE Paris books, Rice's subject files; about 10,000 pages, same way). Fifth batch (2026-12-09):
`nsarchive-foreign.json`, the Soviet, British and West German records of 1989-90 in the same six National Security
Archive books (`build-nsarchive.py --foreign` for the three new ones, the 2009 books from their pages). Sixth batch
(2026-12-09, the Leads Bart approved: "the new Leads for sources are approved - please add all those to the library"),
scouted first in `~/sorge-scout/` on the iMac (one report per source): `ifz-editions.json` (`build-ifz.py`: the West
German editions cut by page from the four free books, `file_key` + `file_pages`), `soviet.json`, `public-papers.json`
(`build-public-papers.py`), `east-german.json` and `ddr-im-blick.json` (`build-east-german.py` writes both as one; the
Stasi reports are split off and run with `--pause 30`, the crawl delay that site asks), `nato.json` and `british.json`
(`build-nato-british.py`). German and Russian scans are read with an entry's `ocr_lang` (`deu`, `rus`), whose models
are in `~/sorge/tessdata/` on the mini (tessdata_fast files, eng copied in).

Bush Library PDFs are fetched through the library's own viewer on bush41library.gov; catalog.archives.gov asks
robots not to read it. Each repository has a dated note in `sources/` on what was fetched, how, under what terms,
and what could not be got.

To add documents: write or build a manifest, commit it, pull on the mini, run `ingest.mjs` with it, then
`launchctl kickstart -k gui/$(id -u)/sh.sorge.server` so the agent's start-up counts refresh (they also refresh
every five minutes).

## Holdings (2026-12-09, after the sixth batch)

1,425 documents, 43,557 pages, every one with its text (509 with some or all pages read by OCR), about 15 GB of PDFs.
1,280 collected by the agent, 145 handed over by Bart (State and CIA reading-room documents a friend of his found by
hand). Since the sixth batch the library holds German and Russian texts as they are: the language is in each
document's notes.

| Repository | Type | Documents | Pages |
|---|---|---:|---:|
| Bush Library | memcon | 52 | 389 |
| Bush Library | telcon | 39 | 167 |
| Bush Library | file folder: the NSC European directorate's chronological file, Sep 1989-Dec 1990 | 80 | 9,691 |
| Bush Library | file folder: Blackwill's chronological files, Jan 1989-Mar 1990 | 55 | 5,982 |
| Bush Library | file folder: Condoleezza Rice's subject files, 1989-90 | 107 | 8,467 |
| Bush Library | file folder: other FOIA releases (2001-1166-F and eleven more; the November 1990 trip book, CFE, CSCE Paris among them) | 113 | 7,840 |
| State Department FOIA (Bart) | cable 98, memo 6, letter 2, paper, speech, telex | 109 | 768 |
| CIA reading room (Bart) | National Intelligence Daily 31, NIE, letter, clipping, untyped 2 | 36 | 881 |
| CIA, "At Cold War's End" | estimate 6, NIC memorandum 4, assessment 1 | 11 | 187 |
| National Security Archive, US records | memo 12, cable 6, memcon 6, letter 3, other 5, untyped 11 | 43 | 372 |
| National Security Archive, Soviet, British and West German records | record of conversation 7, diary 3, notes 3, memcon 2, telcon 2, memo 2, transcript 2, cable, draft, untyped 15 | 38 | 331 |
| Miller Center | oral history | 8 | 638 |
| ADST | oral history | 14 | 1,935 |
| IfZ editions (AAPD 1989, 1990; Die Einheit; Diplomatie für die deutsche Einheit), German | memo 147, cable 122, record of conversation 114, letter, telcon, untyped 20 | 416 | 2,340 |
| National Security Archive, Chernyaev's diaries 1989 and 1990 (English) and four Soviet records of 1989 (Russian) | diary 2, record of conversation 3, telcon | 6 | 154 |
| Gorbachev Foundation, Russian | Politburo notes 3, preface | 4 | 24 |
| Public Papers of President Bush | remarks 21, statement 17, news conference 15, interview 7, exchange with reporters 7, other 11 | 78 | 303 |
| Volkskammer, 10th term, German | transcript | 38 | 1,875 |
| Chronik der Mauer, German | records of Nov 1989-Oct 1990 | 61 | 225 |
| Stasi reports (DDR im Blick), German | report | 25 | 75 |
| GHDI, English | treaty 2, government statement 3, speech 4, other 22 | 31 | 113 |
| NATO | speech 10, communiqué 4, declaration 2, verbatim record 2 | 18 | 152 |
| Hansard | oral answers 21, debate 11, statement 7, written answers 2 | 41 | 468 |
| ICBH and Windsor Park witness seminars | witness seminar | 2 | 180 |

The chronological files are the NSC's whole European traffic; about 7% of their subject lines concern Germany
(`sources/bush-library.md`, "Third batch"); of Rice's subject files about 8% of pages (most of her Germany
folders were already in from FOIA 2001-1166-F).

Documents dated 1989 to April 1991, most from November 1989 to December 1990; oral histories recorded
1997-2011, witness seminars 2000 and 2009. Thirty-four materials not online: twelve documents the held papers cite
that are withheld or unreleased (State cables such as STATE 068751 and USBERLIN 00789, NSC papers on the Bush
Library's withdrawal sheets), and Zelikow-Rice boxes 1-3 at Hoover (Bart), thirteen groups of Bush Library
folders marked On Site (among them FOIA 2009-0788-F, 1,269 Germany folders, and Hutchings' Germany files), six boxes
and series of the Baker papers at Princeton.

Left out, with the reasons in `sources/`: memcons the Bush Library denied or never made, Gulf-only calls with
Thatcher and Mitterrand after August 1990, the National Security Archive books' foreign records of 1984-88 and 1991,
scripted reads of the State Department and CIA reading rooms (robots.txt refuses; Access Denied, again on 2026-12-09
for the CIA's "Collapse of Communism" collection), FRUS (the 1989-92 Germany volume is not published), Princeton's
finding aids (challenge page, again on 2026-12-09, so no digitized Baker folder; Digital PUL has no Baker
collection), the Wilson Center Digital Archive (its address did not resolve on 2026-12-08 or 2026-12-09), four
off-subject items in Bart's CIA set. From the sixth batch: www.margaretthatcher.org (challenge page; its ten No. 10
records stay on the Leads page), the Archive of European Integration (rejected our request for Baker's Berlin
speech, which stays on Leads), stasi-mediathek.de and the Bundesarchiv catalogue (refused), the Chancellery edition
Deutsche Einheit and the Galkin/Chernyaev volume (print only), the AAPD documents on other subjects.

Next: the Bush Library's online folders on Germany and Europe for 1989-90 have now been taken as far as the 34
finding aids read show them; what is left there is on site. The Wilson Center Digital Archive, once its address
resolves; the CIA collection and the Baker papers' digitized folders, if those sites open to plain requests.

## The look

US superpower, circa 1990, taken from two real things of the period. Air Force One's livery (Loewy): white, a dark
navy, one clear lighter blue, and the name in widely spaced Caslon capitals; so a navy bar with HANNELORE spaced out,
and Libre Caslon Text for every heading and line of text. The documents themselves: memoranda of conversation and
cables were typed, so what is quoted from a document and the reader are set in Courier Prime, with the memo's own
PARTICIPANTS / DATE blocks and wide margins. The clear blue, as a highlighter, sits behind words quoted from a
document; red only for an error.

The rules (from `docs/no-ai-slop-design.md`): no seals, eagles, insignia, flags or classification stamps; no small
uppercase labels above headings, no badges or pulsing dots, no gradients or glows, no cards, no colored edge bars,
no explaining hints, no copy about how it works. Structure comes from spacing and type size. Fonts are bundled in
`public/fonts/` with their OFL licenses; the page makes no third-party requests.

Screens: sign-in (the name, name, passcode, one button); the main screen (conversations in a left column, the open
conversation in the wide one, the question box at the bottom; on a phone the list is its own view behind
"Conversations"); the Library (Documents as a searchable table with a source filter, Not online as a list, a link to Sources); Sources (one
entry per repository, above); the reader (a document's pages as text, the PDF link, a quote followed from a
chat highlighted on its page). The agent's steps show as plain words ("Searching the library for …", "Reading …").

## Files

- `server.mjs`: HTTP server, sign-in (signed cookie `sorge_session`), routes, PDFs, static files.
- `lib/config.mjs` (env), `lib/env.mjs` (child env), `lib/agent.mjs` (turns, events, long-poll), `lib/tools.mjs`,
  `lib/prompt.mjs`, `lib/db.mjs` + `lib/sqlworker.mjs` (read-only queries), `lib/store.mjs` (`app.db`).
- `db/init.mjs`, `db/repositories.json`, `db/offline-materials.json`.
- `public/index.html`, `app.js` (hash routes `#/`, `#/list`, `#/c/<id>`, `#/library[/<chapter>[/<repo>]]`,
  `#/sources[/<chapter>]`, `#/leads[/<chapter>]`, `#/d/<id>/<page>`), `app.css`, `fonts/`.
- `lib/jobs.mjs` (collections and their approval), `lib/confine.mjs` (the collector's confinement),
  `lib/collector-brief.md`, `lib/notify.mjs` (texts to Bart), `lib/libwrite.mjs` (chapters, leads, repositories),
  `jobs-cli.mjs`; `check/confine.mjs`, `check/look.mjs` (screenshots of any addresses, signed in as a name).
- `db/leads.json`: the first chapter's leads, seeded into the `leads` table.
- `install.sh`, `update.sh`: launchd on the mini. `check/shots.mjs`: screenshots.
- `ingest/`: `ingest.mjs`, the manifest builders and `manifests/`; `summarize.mjs` (the English summaries).
- `lib/language.mjs` (which documents are not in English), `lib/model.mjs` (one model call, no tools).
- `sources/`: a dated note per repository: what was fetched, how, the terms, and what could not be got.

## Settings (environment)

| Variable | |
|---|---|
| `SORGE_USERS` | `Bart:<passcode>,Jim:<passcode>`; the name is matched without regard to case |
| `SORGE_SECRET` | a long random string that signs the sign-in cookie |
| `CLAUDE_CODE_OAUTH_TOKEN` | Bart's Max login (on the mini); locally the machine's Claude Code login is used |
| `SORGE_DATA` | data folder, default `~/sorge` (`library.db`, `app.db`, `docs/`, `workspace/`) |
| `SORGE_PORT` | default 3930 |
| `SORGE_MODEL`, `SORGE_EFFORT` | default `claude-opus-5-5`, `high` (the chat and the collectors) |
| `SORGE_BRIDGE_SECRET` | shared with ola.cx (`HANNELORE_BRIDGE_SECRET` on Vercel): texts to Bart, and his yes or no coming back |
| `SORGE_IMSG_URL` | where texts to Bart are posted, default `https://ola.cx/api/hannelore/imsg` |

On the mini these go in `~/.sorge.env` (chmod 600). Logs: `~/Library/Logs/sorge/`.

## Run locally

```
cd apps/sorge && npm install
SORGE_PORT=3931 SORGE_DATA=/tmp/sorge-dev SORGE_USERS=Bart:1111,Jim:2222 SORGE_SECRET=dev node server.mjs
# http://localhost:3931/hannelore/
node check/shots.mjs <out-dir> http://localhost:3931 1111 ["a question to ask"]   # from the repo root's node_modules
```

To look at the document table and reader with content, use a separate throwaway data folder with made-up rows,
never the real library.

## Deploy

Push, then:

```
ssh admin@171.66.240.175 'bash ~/hilma-deploy/apps/sorge/update.sh'
```

First time on the mini: write `~/.sorge.env` (the variables above, chmod 600), then
`bash ~/hilma-deploy/apps/sorge/install.sh`. It installs two launchd jobs, `sh.sorge.server` (port 3930) and
`sh.tunn3l.sorge` (subdomain `sorge`), and prints `/hannelore/health`.

## Left out for now

Artifacts (charts, tables, documents, pages) and coding runs, as the Almanac has them in `lib/artifacts.mjs` and
`lib/jobs.mjs`; they can be brought over later. (Collections, since 2026-12-11, are Hannelore's own `lib/jobs.mjs`.)
