# Sorge

A CASBS project with Jim Goldgeier (a fellow this year; he studies how great powers push other
countries around, and with what tools), started 2026-12-08. Named after Sorge, a village of a few dozen houses in the Harz,
on the old border between the two Germanys.

Jim is writing a book, and Bart and Jim are working together on one chapter of it: German reunification.
Claude's part: help them build a library for the chapter.

## The app

A private research agent for the two of them: a chat with Claude over a library of primary sources (declassified US
government documents and oral histories of former US officials), and a Library screen. It copies the architecture
of the Adaptation Almanac (`../almanac/`) with its own data, look and accounts.

- **Live since 2026-12-08** at https://ola.cx/sorge (a forwarding rule in the repo's `next.config.ts`; the app, the agent and the
  databases are all on the mini). Also https://sorge.tunn3l.sh/sorge/ from anywhere, and
  http://localhost:3930/sorge/ on the mini.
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

## The library (`library.db`)

Two kinds of things, plus where they come from:

- **Documents we hold**: `documents` (id, repository_id, title, doc_type, doc_date, participants, source_url,
  citation, file, pages, added_at, notes) and `pages` (document_id, page, text) with an FTS5 index `pages_fts`
  (porter stemming, accent-blind). A document may have its metadata and no text yet. Its PDF, if there is one, is
  `SORGE_DATA/docs/<id>.pdf`, served to signed-in readers at `/sorge/docs/<id>.pdf`.
- **Materials not available digitally**: `offline_materials` (id, repository_id, place, collection,
  location_in_collection, description, how_to_see, why_wanted, status, notes, added_at): boxes and folders that can
  only be seen in person. `status` in plain words: to see, requested, seen.
- **Repositories**: `repositories` (id, name, holder, url, access, notes): ten archives and collections.

`db/init.mjs` creates all of it and is safe to run any number of times; the server runs it at every start. It
refreshes the repositories from `db/repositories.json` and adds the entries of `db/offline-materials.json` whose id
is new (a status changed in the database is kept). Seeded: the ten repositories and the three Hoover boxes worth a
visit (Zelikow-Rice papers boxes 1-3, from `sources/zelikow-rice-hoover.md`). The documents table starts empty:
documents come in through ingest scripts that do not exist yet.

## The look

US superpower, circa 1990, taken from two real things of the period. Air Force One's livery (Loewy): white, a dark
navy, one clear lighter blue, and the name in widely spaced Caslon capitals; so a navy bar with SORGE spaced out,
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
"Conversations"); the Library (Documents as a searchable table, Not online as a list, the repositories folded
under "Where the sources come from"); the reader (a document's pages as text, the PDF link, a quote followed from a
chat highlighted on its page). The agent's steps show as plain words ("Searching the library for …", "Reading …").

## Files

- `server.mjs`: HTTP server, sign-in (signed cookie `sorge_session`), routes, PDFs, static files.
- `lib/config.mjs` (env), `lib/env.mjs` (child env), `lib/agent.mjs` (turns, events, long-poll), `lib/tools.mjs`,
  `lib/prompt.mjs`, `lib/db.mjs` + `lib/sqlworker.mjs` (read-only queries), `lib/store.mjs` (`app.db`).
- `db/init.mjs`, `db/repositories.json`, `db/offline-materials.json`.
- `public/index.html`, `app.js` (hash routes `#/`, `#/list`, `#/c/<id>`, `#/library`, `#/d/<id>/<page>`),
  `app.css`, `fonts/`.
- `install.sh`, `update.sh`: launchd on the mini. `check/shots.mjs`: screenshots.
- `sources/`: notes on individual archives.

## Settings (environment)

| Variable | |
|---|---|
| `SORGE_USERS` | `Bart:<passcode>,Jim:<passcode>`; the name is matched without regard to case |
| `SORGE_SECRET` | a long random string that signs the sign-in cookie |
| `CLAUDE_CODE_OAUTH_TOKEN` | Bart's Max login (on the mini); locally the machine's Claude Code login is used |
| `SORGE_DATA` | data folder, default `~/sorge` (`library.db`, `app.db`, `docs/`, `workspace/`) |
| `SORGE_PORT` | default 3930 |
| `SORGE_MODEL`, `SORGE_EFFORT` | default `claude-opus-5-5`, `high` |

On the mini these go in `~/.sorge.env` (chmod 600). Logs: `~/Library/Logs/sorge/`.

## Run locally

```
cd apps/sorge && npm install
SORGE_PORT=3931 SORGE_DATA=/tmp/sorge-dev SORGE_USERS=Bart:1111,Jim:2222 SORGE_SECRET=dev node server.mjs
# http://localhost:3931/sorge/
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
`sh.tunn3l.sorge` (subdomain `sorge`), and prints `/sorge/health`.

## Left out for now

Artifacts (charts, tables, documents, pages) and coding runs, as the Almanac has them in `lib/artifacts.mjs` and
`lib/jobs.mjs`; they can be brought over later. Ingestion: no script adds documents yet.
