# Ola: the web app

**The project page (2026-11-17, OLA-128).** The top says which project you are in ("Your projects"
to leave it, the word Project over its name). On a phone the project opens on its **conversation**,
laid in the page under three tabs: Conversation, Made by Ola, and Sources (what Ola downloaded from
the web into `sources/`, each with the address it came from, never shown as something Ola made).
Everything else (What Ola has of yours, Data, Jobs, Settings, Quality, On this machine, your
projects, your account, Sign out) is in one Menu; a laptop shows them as one quiet row of links
under the name and keeps the things with the bar at the bottom. "Lots of permissions" is one switch, and the choice stays with the project in that browser (a new conversation and a reload start from it; OLA-142).
There is no page listing the projects (since Dec 4, see "The shell" below): the column on the left
is the list, and an admin makes a new project with its "+" (POST /api/projects, the same code as
`admin.mjs create-workspace`). Screens: `node scripts/project-shots.mjs <dir>`.

**Also yours (2026-11-20, OLA-103).** A project can link to what its people already use elsewhere:
the Adaptation Almanac in Frances's project, the MRD law library in Ian's. The admin sets them
(`node frontdesk/admin.mjs link <project> --label "…" --url https://… [--note "…"]`, `links`,
`unlink`; at most six, https only, audited); the home shows them in the laptop's row of links, as
an "Also yours" list under what Ola made (on a phone, in the Made by Ola tab) and in the Menu, each
opening in a new tab. The front desk only shows them; Ola does not fetch them. Look at them with
`OLA_DEV_LINKS=1 node scripts/project-shots.mjs <dir>`.

**The simple confidence check (2026-11-18, OLA-144).** Before a run, `precheck` (`src/lib/steps.ts`,
ported in `apple/OlaKit/.../Fallbacks.swift`) offers the "this may be a stretch" card when the
request is big (it names 8 or more of the project's files, or asks for all of them in a project
with 20 or more documents; files far past the model's context; a long build in 8 or more parts) or
is design work (a landing page, website, poster, logo to be made, or "design a..."). During a run
the stuck signals are unchanged. Every threshold is in `STRETCH_CHECKS`. Bart: "a simple heuristic
and then we'll see if in practice that's useful": watch how often "Not now" is the answer.

The only client customers get. A project opens on its **things** (documents, tables, charts,
small sites, a dashboard Bart built with them); **Ask Ola** is a bar at the bottom that opens
into a drawer with the conversation; **What Ola has of yours** is one click from the header.
The look is "the desk in daylight" (OLA-312, Nov 30, replacing look A, "paper under the lamp"):
ola.cx is the room at night, the app is the same desk by day. A warm white page, white cards with a
hairline and no shadow, one family (Bricolage Grotesque), the brand's evening blue only as the accent
(primary button, links in prose, the selected tab, the focus ring), vermilion only for "needs you",
lamp yellow only for what is running. The sign-in and setup pages stay the blue room (the door). Ola's
own prose is `--font-read` (Bricolage; Literata is the other choice); document previews keep Literata
(`--font-doc`). `scripts/project-shots.mjs` and `scripts/screen-shots.mjs` shoot every screen at 390
and 1280. The document editor is milestone 2's neighbor, not part of this one.

Vite + Solid + TypeScript, on `@opencode/client` 2.3.0. No fork of opencode's UI. No CDN, no
analytics, no third-party request of any kind; the page's CSP says `default-src 'self'` and
`check.mjs` proves it.

## The look (OLA-604, 2026-12-03)

Bart picked the "Workspace" mockup (ola.cx/design/ola-app/a.html, source `public/design/ola-app/a.html`
in the hilma repo). On a laptop: the projects in a left column (`.rail`, from 1100 px), the project's
one conversation in the middle, and a panel always open on the right with three tabs, **Artifacts**
(what Ola made), **Data** (your files, the web pages Ola saved, the database) and **Activity** (jobs
still running, then everything done in the project). Settings and Quality open in that panel in place
of the tabs; Escape goes back to Artifacts. On a phone: a slim header (back, name, a gear for the
sheet with Settings and the rest) and a bottom bar Chat / Artifacts / Data / Activity. A finished run
folds into one line; its steps open from it. Inter for the interface, neutral grays, the vermilion
mark; Light / Dark / Match this device / Ola blue in Settings as well as Your account. Layout rules are in
`src/styles/workspace.css`, loaded last. Look at it with
`node ../../../scripts/design/ola-web-walk.mjs <dir>` against `node dev.mjs --fake-model`.

## The shell: the column, On, sign-in, Ola blue (2026-12-04)

Bart, Dec 4: the sign-in and projects pages were still the old design; "if i am logged into
app.ola.cx already, i'm not sure that projects listings screen needs to exist AT ALL"; show that a
project's computer is on "with a little orange dot" and "let me turn it off from the project page";
and "a non-default theme that is 'ola blue'".

- **The column is the list of projects** (`src/components/Rail.tsx`), beside every signed-in page:
  pinned from 1100 px in a project you can work in, and slid in from "Your projects" (the three
  lines on a phone) everywhere else. A project whose computer is on has an orange dot that breathes,
  faster while Ola works in it. "…" on a row: Turn off, Rename, Delete (owner). "+" by Projects: a new
  project (admins). The "Your projects" page is gone: with no project in the address the one used
  last in this browser opens (`localStorage ola.last`, else the first), and an old `#/projects` link
  opens it with the column slid in. Gate.tsx asks `/api/projects/on` every 4 s for the dots.
- **"On" by the project's name** (`PowerPill`): pressed, it says what that means and turns the
  project off. The app is taken off the page first (every request it makes would turn the project on
  again), then `/api/projects/off`; the page then says the project is off, with "Turn on".
- **Pages that are not a project** (Your account, Admin, a project that is off, no project yet) sit
  beside the same column (`Shell` in Gate.tsx).
- **The door** (sign-in, invitation, new password, a Mac asking to be let in; `Door` in Gate.tsx) is
  the app's own page and type, with the study at night as a framed picture beside the form.
- **Ola blue** is a fourth Appearance (Settings and Your account): ola.cx's colors as tokens under
  `:root[data-theme='blue']` in `tokens.css` (its ground, cream, mist, the orange comma, the lamp's
  yellow for links and focus, the cream button that turns orange under the pointer).
- Styles: `src/styles/shell.css`, loaded last. Look at all of it against
  `OLA_DEV_PROJECTS=1 node dev.mjs --fake-model`: `node ../../../scripts/design/ola-shell-shots.mjs <dir>`
  (every screen, the three looks, laptop and phone; sign-in is shown by answering `/api/me` with 401)
  and `node ../../../scripts/design/ola-shell-walk.mjs <dir>` (On, Turn off, Turn on, "…", the column
  on a phone, an old `#/projects` link).
- On the live Ola, as a made-up person with one made-up project (both removed at the end):
  `node web/shell-walk.mjs` (the invitation, On, Turn off from the page and the computer off on the
  server, Turn on, sign out, sign in on the new page). 8 of 8 on Dec 4.

**A project opens with its computer off (2026-12-04).** Bart: "let a user jump into any project on their
project list, and view the chat, but when they try to chat, THEN it turns on the virtual machine". Just
before a project's computer stops, the app server keeps what the page shows when it opens (the things
and files, the newest page of the conversation, its Claude turns) in `look.json` in the project's state
folder; it is dropped when the computer next starts. The page marks the reads it makes only to show the
project with the header `x-ola-look: 1` (`LOOK` in `src/lib/api.ts`: `/api/project`, `/api/files`, every
opencode read, Claude's turns, the cards' small pictures); with the computer off those are answered from the file
and nothing starts. A request sent, a file opened, or `POST /api/project/wake` ("Turn on now") turns it
on. The pill by the name says "Off" in gray, "Turning on", or "On" in orange, and the page that said
"This project is off" is gone. A project with nothing kept (never stopped by the app server) starts when
opened, as before; the Mac and iPhone apps send no mark and are unchanged. `shell-walk.mjs` tries all of
it on the live Ola as a made-up person.

## Run it

```bash
cd apps/activist-ai/web
npm ci
node dev.mjs                 # http://127.0.0.1:4620/ with hot reload, a live model (Together)
node dev.mjs --fake-model    # a scripted model: no model calls, same opencode, same gateway
npm run build && node dev.mjs --dist   # the built page, served as production will serve it
npm test                     # unit tests (Node 23.6+ runs the .ts directly)
npm run typecheck
node check.mjs               # everything below, in Chromium, plus ONE real request (about a cent)
node check.mjs --no-live     # the same without the real request
```

`TOGETHER_API_KEY` comes from the environment or the repo's `.env.local`; it is handed to the
gateway's environment and never printed. Made-up data only: the workspace is the survey from
`../spike/make-survey.py`, and the project's other things are a fixture
(`server/fixture.mjs`, the eviction-report project from the mocks).

Useful addresses: `#/files` (What Ola has of yours), `#/?ask=<session id>` (the drawer on that
conversation), `?still` (no live stream: for screenshots with `scripts/ola-brand/shot.mjs`,
whose `networkidle` wait never ends while the event stream is open).

## Architecture in a page

```
browser ──── same origin only ────► front desk (dev.mjs today)
  src/App.tsx                          /api/project   project + things   server/project.mjs
  src/lib/api.ts      ───────────────► /api/files     list/upload/       server/files.mjs
                                                      download/delete
  src/lib/ola.ts      ───────────────► /oc/api/*      a short allowlist  server/proxy.mjs ──► opencode serve
  (@opencode/client)                                  + Basic auth added                     (temp folder)
                                                      server-side                              │
                                                                                               ▼
                                                                                  ../gateway/server.mjs ──► Together
                                                                                  (or server/fake-model.mjs)
```

- **The seam is HTTP, not code.** The page knows three things: `/api/project`, `/api/files`
  and `/oc/api/*`. The real front desk (sign-in, accounts, the platform database, one workspace
  VM per person via `../workspace/ws.mjs`) replaces `dev.mjs` and keeps those paths, adding a
  session cookie. Nothing in `src/` changes.
- **The door to opencode** (`server/proxy.mjs`) forwards thirteen routes (events, sessions, prompt,
  interrupt, messages, permissions, and Ola's questions: opencode's `question` tool raises a form,
  which the drawer shows as a card of choices plus the person's own words, and answers) and refuses the rest with 403 (providers, credentials,
  shells, ptys, MCP, config). It rewrites session creation and updates: the folder and the
  permission rules are decided server-side from the autonomy the page asked for ("Lots of
  permissions", `go`, or "Ask before each step", `ask`; the names Bart's apps use, OLA-139);
  `webfetch`, `websearch` and `external_directory` are always denied, last, so they win. Under
  Lots the front desk also answers a web search or download itself, with a one-time grant for
  exactly it (README, "Web search and downloads"), so nothing asks. The opencode password never
  reaches the browser.
- **Plain words** (`src/lib/steps.ts`) is the one place that knows opencode's tool names
  (`glob`, `read`, `write`, `edit`, `shell`, …) and turns a call into a sentence from the
  design's verb table, with a short result on the right ("printed 56", "57 lines"). Unknown
  tools fall through to "Used <name>", never hidden.
- **The conversation** (`src/lib/conversation.ts`) folds opencode's V2 events into turns and
  steps as pure functions, so the tests replay recorded event streams
  (`test/fixtures/*.jsonl`, from `scripts/record-events.mjs`). `turnsFromMessages` rebuilds the
  same view from opencode's stored history: used to open earlier conversations and to resync
  after a lost connection.
- **Out loud, never silent** (`src/lib/ola.ts`): a lost stream (error, `offline`, or a minute
  without keepalives) shows a banner, retries with backoff, and resyncs from the history; a
  failed request, a failed step, a refused approval and a retrying model each get a sentence,
  with the raw detail behind "Show details". Approvals are a native modal `<dialog>`; Escape
  does not answer for the person.
- **Design tokens** are CSS variables in `src/styles/tokens.css`, from the spec, with sizes
  raised so no content is under 15 px. Fonts are this app's own cut
  (`scripts/fonts.py`: Bricolage Grotesque 400–760, Literata 400–700 and italic), self-hosted in
  `public/fonts/` with their OFL licenses.

## A full machine (`full-machine.mjs`, OLA-299)

The machine runs at most four projects at once (`workspace/ws.mjs` MACHINE_FULL; the front desk
answers `503 machine_busy`). The page treats that as a wait, not an error: in place of "Opening your
project…" it says the machine is running as many projects as it can, that the project opens by
itself when one closes, and that a project nobody has used for 30 minutes closes (the front desk's
idle stop); it asks again every 10 s and opens without a reload. The drawer and the bar under the
page say the same instead of "Lost the connection", and a request typed meanwhile goes into its
turn and waits there with "so this waits here", then goes by itself once a place frees (OLA-489; it
used to stay in the box with Send dimmed and never go). Any other failure to load the project shows its problem box: the loader never
leaves the resource errored, because Solid throws an errored resource on every read, which froze
the page. `node full-machine.mjs [shots-dir]` proves it at 390 px in WebKit and Chromium against
the dev server playing a full machine (`OLA_DEV_FULL=1`, `POST /__dev/full?on=0|1`), about a minute.

**A machine that fills after the page opened** (OLA-489): the event stream is already open, so the
composer sends, and the new conversation or the request hears 503 (the front desk could not start
the project). The opencode client hides the reply's body, so the page asks `/api/project` why; on
`machine_busy` the request waits in its turn ("so this waits here"), asks again every 10 s (each ask
lets the front desk close a project idle 5 minutes to make room, OLA-412) and goes by itself; Stop
takes it back; after 15 minutes it says the machine stayed full. Never "did not reach Ola's
computer", which is for a connection that is really gone. `full-machine.mjs` plays it with
`POST /__dev/full-sends?on=0|1` after `/new`, so the request is a conversation's first.

**The "+" under the message box.** One button, the plus alone (named "Add"), opens a menu built on
`MenuButton` in `src/components/AskMenu.tsx` (the same pattern and look as "Ask another model"):
Add files, the eight skills (`/design`, `/app`, `/sound`, `/chart`, `/excel`, `/report`, `/quotes`,
`/publish`), then the commands. The rules are in `../README.md`, "Slash commands and reactions (all
surfaces)"; the words are `COMMANDS` and `SKILLS` in `src/lib/commands.ts`.

## What `check.mjs` proves (21 checks)

The home renders its five kinds of things; both typefaces load from our origin; a request runs
end to end in the drawer with its steps in plain words and the raw command behind "Show
details"; what Ola wrote appears among the things; an approval is answered yes and then no;
a failed request is said out loud; a lost network and a stopped workspace are said out loud and
the page recovers; Escape closes the drawer and focus returns; upload, list, download (same
bytes) and delete with confirmation; a bad file name is refused with a reason; the door refuses
routes the page does not use and the page carries its CSP; a skip link and a visible focus ring;
no text under 15 px and AA contrast in the home, the drawer and the files view; no sideways
scroll at 390 px; reduced motion stops the lamp and the slides; one real request through
Together; and, across all of it, no request to another origin.

## The first-user check (`first-user.mjs`)

The suites prove each piece with a scripted model. This one uses the app as a new person would,
on a fresh copy of everything with the **real everyday model**, and is what the lead runs before
telling the owner something is ready:

```bash
# on the Mac mini, from apps/activist-ai, under the suite lock (it starts two small projects)
node web/first-user.mjs --shots ~/first-user-shots          # A, B and D in WebKit at 1280 and Chromium at 390
node web/first-user.mjs --only A --runs webkit@390            # one journey, one browser and width
OLA_FU_MODEL=<model id> node web/first-user.mjs               # another everyday model (default: Nemotron 3.5 Super VL)
```

- **A**: an invitation link, a passkey, the empty project, "a hello-world page", Open.
- **B**: a messy spreadsheet uploaded, a question whose honest answer needs a caveat, a chart and an
  Excel file under the reply, both opened, both on the project home after a reload.
- **D**: a request that needs the web: the search card and the download card (Allow once), the
  saved PDF in Files and in Data.

It fails when a step fails, when a step takes longer than its limit (`OLA_FU_SLOW=2` doubles them
on a busy machine), or when a forbidden word is on the screen (`FORBIDDEN` in the script:
workspace, gateway, VM, sandbox, front desk, opencode, token, session, container, API, exit code
and the like). The person's own requests are not scanned; Ola's replies are, and a hit there is
named "in Ola's reply". Every step leaves a screenshot and the words on the screen in `--shots`.
Its own ports (4891, 4893), state in `~/.ola-first-user`, the made-up search provider, a scripted
Claude, one real download (the made-up search's UN PDF); everything is destroyed at the end. A run
used 0.8 million tokens of the everyday model (12 cents on Together) and about 5 minutes.
The model's quality is printed, not failed on (did it name the duplicate row, did it quote Article 1).

`--only J` (OLA-87) walks the four things a first person runs into that the other journeys only
looked at, and fails on each when the person would be left wondering: **Compare with Claude** under
a finished reply, through the made-up copy (read, then sent) to the side-by-side and the verdict
left under the reply; **two tabs**, the second showing the run going on and both ending on the same
reply; **a moment offline**, said at once ("Lost the connection to Ola's computer"), gone when the
network is back, and a request then run to its end; **a 60 MB scan** (a real one-page PDF), sent in
pieces with its progress and then in Files at its size. `node web/first-user.mjs --only A,J` runs it
in both browsers in about ten minutes.

`--only C,E,F,G,H,I` adds the longer walk in `first-user-more.mjs` (six studies and a job, a
site made to look better, a drawing and a translation, every switch in Settings and every `/`
command, a second member removed mid-visit, a reload mid-run, the back button, a weird file name,
a passkey this machine does not know, a sleeping project with `OLA_FU_IDLE_MIN=1`); `OLA_FU_SPECIALISTS=<model>` and `OLA_FU_HOSTED=<model>`
turn on the specialists and the hosted open model on Together for it. What the first pass found
is in `FIRST-USER-NOTES.md`.

## Real and stubbed

| Real | Stubbed |
|---|---|
| opencode serve, the gateway, the model (Together GLM-5.3-Flash as the stand-in) | The project and its fixture things (`server/fixture.mjs`) |
| The conversation, steps, approvals, stop, errors, reconnect, earlier conversations | "3 people working on the machine" (fixture number) |
| Files: list, upload, download, delete, with the uploaded/made distinction | The "On this machine" page (static text; no outbound list, no capture report yet) |
| Things Ola makes: a `.csv` it writes becomes a table, a `.md` a document | Sign-in, accounts, teams, quotas (not in this milestone) |
| The CSP, the door's allowlist, server-side permissions | The Activity view's log (`/api/activity` in `dev.mjs` is made up from the files; the front desk serves its real audit log) |
| Open on every kind of thing (`desk.openUrl`, the front desk's sandboxed wrapper) | |
| Activity (`#/activity`, OLA-102): the project's log by day, from `GET /api/activity`; sentences in `src/lib/activity.ts` | |

## Where opencode 2.3.0 differed from the interface study

- The shell tool is **`shell`**, not `bash`; its permission action is `shell`. Writes ask as
  **`edit`** (with a unified diff in `metadata.files`), even from the `write` tool.
- `read` and `write` take **`path`**, not `filePath`; a real model passes absolute paths, so
  the page shortens them against the session's folder.
- Permissions are **per session** (`session.create({ permissions })`, `PATCH` to change), not
  only in the config, so autonomy is a session setting the front desk controls.
- `session.tool.called` carries no tool name; the name comes earlier, in
  `session.tool.input.started`. A shell step "succeeds" even when the program exits non-zero
  (`metadata.exit`); the page treats that as failed.
- Text arrives per assistant message; narration before a tool call is a separate message, so the
  page keeps the last one as the answer and the earlier ones as notes.
- `@opencode/client`'s `event.subscribe({ signal, onActivity })` takes options only, and
  keepalives reach `onActivity`. The `./solid` stores were not needed.

## Milestone 2

1. **The front desk for real**: passkey sign-in and invitations, the platform database, one
   workspace per person through `ws.mjs`, the same three paths; the `?still` mode replaced by a
   proper print view.
2. **Open a thing**: table viewer (sort, search, Excel/CSV), document view, chart view, the
   preview frame for sites ("Only you can open this").
3. **The document editor** (document-first mode with sources in the margin), sharing one
   history with the drawer.
4. **Checks after a run** ("6 of 7 passed") and the forecast slip, once the evaluation suite
   measures task kinds; feedback buttons with the record shown.
5. Upload by drag and drop and from the drawer; folders; a size limit stated up front; "replace"
   in our own dialog instead of the browser's confirm.
6. A contract test that replays `scripts/record-events.mjs` against each opencode upgrade on the
   mini before it reaches the Studio.
