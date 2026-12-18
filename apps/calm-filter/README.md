# Calm Filter 2

Bart's fork (2026-12-14) of [Calm Filter](https://github.com/charlottezhu1/calm_filter) by Charlotte Zhu,
a browser extension for X and Bluesky. The original scores each post with a word list (SentiStrength).
This one has a model read each post instead: Haiku 5.5 says what the post's tone is and whether it is
written to make you angry, and the extension folds those posts away; it also marks news claims that
reliable sources contradict or have not reported.
For Bart's own use. The original, untouched, is in `~/Documents/coding2025/calm_filter`.

## What changed from the original

- **No word list.** `sentistrength.js` and its 800 KB of data are gone (their licence is academic,
  non-commercial only, and this repo is public). Every verdict comes from the model.
- **Two answers per post**: one affect category (HAN, LAN, NEU, LAP, HAP: exactly one, where the word
  list could give two) and `inflammatory`, true or false. They are independent: a disaster reported
  plainly is negative and not inflammatory; a polite sneer is calm in tone and inflammatory.
- **What the reader sees** (since 2026-12-18, version 3.0, built from the design Bart approved at
  ola.cx/design/calm-filter, `src/app/design/calm-filter/`): a muted post folds into one quiet line,
  "Muted @handle · <reason>" and Show, in X's "This post is unavailable" shape. Show opens it in place
  with why it was muted and three choices: show posts like this (turns off Mute inflammatory posts, or
  takes the topic off the list), always show this author (adds them to People I trust), mute a topic
  (a box to type one; adds it to Topics that upset me). How muted posts appear is the reader's: one
  line (default), dimmed, or gone. A post is muted when it is inflammatory (and that switch is on) or
  about one of the reader's topics, unless its own author is trusted. Bart: "don't special-treat
  COMMENTS or quote tweets about matty: those are often inflammatory", so trust goes by the author of
  the post itself, never by who is quoted or replied to. Changing the topics reads what is on screen again.
- **News claims**: the scorer also gives each post's checkable claim (`claim`, a sentence or null).
  For a post with one, once it is on screen (or within 400px of it), the extension asks the check
  server and shows a line above the post's actions: "Checking this claim…" while it waits, nothing
  at all when the claim is supported, or Contradicted / Unconfirmed / Missing context with a few
  words. Clicking the label opens the claim, the summary, the sources (linked), "Checked N minutes
  ago" and "Wrong? Tell us" (a note to the check server). The words "fake" and "false" never appear.
- **The toolbar popup**: Check news claims, Mute inflammatory posts, today's count ("12 muted,
  2 flagged today", X and Bluesky together), Muted posts appear as, Topics that upset me, People I
  trust, and at the bottom **Show how posts were read** (off by default): every scored post gets a
  colored outline in its tone's color and the model's reason in its top right corner. Bart used
  those to see the model's logic ("it's important that i see the logic"); they are no longer on by
  default. The distribution box and its export are gone.
- **The model reads more than the post's text**: the post it quotes, the author, the descriptions of
  the pictures and the link card (`extract` in `extension/sites/*.js`).
- The look takes the site's own font and colors (read from a post: text, background, the color of
  its time), so it sits right in X's light, dim and dark themes and in Bluesky's.
- **Post text leaves the browser**: it goes to our server, and from there to Anthropic.
- Chrome only (the background worker is Chrome's kind). Firefox support was dropped.

## How it works

1. `extension/content.js` finds the posts on the page. A post with no saved verdict is queued; a post
   with one gets its line, its mute and its claim line. Until the answer comes a post is left as it is.
2. Every 150 ms the queue is sent, at most 20 posts a request, through `extension/background.js`
   (a page script cannot call another site itself) to `POST https://ola.cx/api/calm/score` with the
   key in the `x-calm-key` header.
3. `src/app/api/calm/score/route.ts` checks the key (`CALM_FILTER_KEY`) and calls `scorePosts` in
   `src/lib/calm/score.ts`: one Haiku 5.5 call per batch. The prompt that defines "inflammatory"
   and "claim" is the `SYSTEM` constant there: change the definitions there and nowhere else.
4. If the model declines a batch, the batch is halved and tried again; a post it declines on its own
   gets no verdict and is left alone.
5. Verdicts are saved in the browser (`verdicts3:<site>`, the newest 4,000), so a post is read once.
6. Claims go to the check server, `CALM_CHECK` in `extension/config.js` (https://calm-mini.tunn3l.sh),
   same key: `POST /check {claim, post}`, then `GET /check/:id` every 3 seconds until done, giving up
   quietly after 90 seconds; at most four at a time. Finished checks are saved per post (`checks:<site>`);
   an unconfirmed one more than 10 minutes old is asked again when the post is seen again.
7. If the scorer or the check server cannot be reached, nothing is hidden and no claim line is
   shown; the popup says in one line what is not working. The scorer is tried again after 30 seconds.
8. X's markup (read from x.com/home on 2026-12-18): a post is a plain `article`, its parts marked by
   id suffixes (`-author`, `-time`, `-text`, `-attachments`), a quoted post a
   `[data-slot="embedded-tweet-frame"]`. `sites/x.js` reads those, with the older `data-testid`
   names as a second try. When X changes its markup again, that file is the one to fix.

## Install

1. `node scripts/calm-filter/setup.mjs` writes `extension/key.local.js` (not in the repo) from
   `CALM_FILTER_KEY` in `.env.local`, pointing at the real servers. On a machine whose `.env.local`
   lacks the key, copy the line from this iMac first: a new key would not match the one on Vercel.
2. `chrome://extensions`, Developer mode on, **Load unpacked**, pick `apps/calm-filter/extension`.
   Turn the original Calm Filter off there, or both will run.
3. After changing the extension's files: reload it on that page and refresh the X or Bluesky tab.

## Checks

- `npx tsx --env-file=.env.local scripts/calm-filter/try-score.ts`: one real call with sample posts.
- `node scripts/calm-filter/try-extension.mjs <dir> --stub [--dark]`: loads the real extension in a
  headless browser on Bluesky's public feed against `stub.mjs` (fixed answers: one muted post, one
  contradicted claim, one unconfirmed, one checking for 5 seconds then missing context), opens the
  muted post and the panel, sends a note, and photographs each: `1-folded.png`, `2-opened.png`,
  `2b-choices.png`, `3a-checking.png`, `3-claims.png`, `4-panel.png`, `5-popup.png`. It points the
  extension at the stub for the run only and puts `key.local.js` back after.
- `node scripts/calm-filter/try-extension.mjs <dir> [url]`: the same browser against the real
  servers; prints what it muted and checked, with a screenshot.
- To run against a local dev server: `node scripts/calm-filter/setup.mjs http://localhost:3288
  [check url]`, and plain `setup.mjs` after to point the extension back at the real servers.

X needs a sign-in, so the X side (`sites/x.js`) is only checked by using it.

## Check server

`server/` on the Mac mini (`admin@171.66.240.175`, or `100.95.51.98` on Tailscale): launchd `sh.calm.server` on :3950
behind `https://calm-mini.tunn3l.sh` (tunnel `sh.tunn3l.calm`), data in `~/calm-filter/claims.db`, model calls through
the Agent SDK on Bart's Claude login (`CLAUDE_CODE_OAUTH_TOKEN`), never an API key. Secrets in `~/.calm-filter.env`.

The extension's contract (header `x-calm-key` = `CALM_FILTER_KEY`, except `/health`):
- `POST /check {claim, post}` → a stored record `{id, status, claim, verdict, summary, sources, checked_at}` or
  `{id, status: 'checking'}`; `GET /check/:id` until `status` is `done`; `POST /feedback {id, note}`; `GET /stats`.
- A claim is answered, in order: an exact repeat; a stored claim Haiku says is the same (`sameClaim`); a brief on one of
  the day's trending stories that settles it (`fromBrief`, Haiku, a few seconds); else the web check (`checkClaim`,
  Sonnet 5.5 with WebSearch and WebFetch, about 15 s), with the brief as its starting point when there is one.
- When an editor has set a story's rating, `verdict` and `summary` are the editor's (the AI's re-checks no longer change
  them, and an unconfirmed story an editor rated is not re-checked). Browsers that already saved a check keep it until
  they ask again (an unconfirmed one after 10 minutes).
- `/stats` counts `calls.from_knowledge` (answered from a brief), `new_checks_with_brief`, and `knowledge_seconds`.

## Web pages: https://ola.cx/calm-filter

Served by the same server under `/calm-filter/` (`server/lib/web.mjs`, `server/public/style.css`, fonts from
`src/fonts/`), forwarded from ola.cx by two rewrites in `next.config.ts`, like Hannelore. Plain HTML; the only script
reloads a story while it is being checked. The look follows the approved design (`src/app/design/calm-filter/calm.css`).

- **Landing page** (no sign-in): what it does, how it works, the first test's numbers, how to install. Its share image
  is `server/public/og.png`, rendered from the page's own CSS.
- **Accounts**: sign up with name, email, password (10+ characters) and the invite code `CALM_INVITE_CODE`; scrypt hashes;
  a signed cookie (`CALM_SESSION_SECRET`, HttpOnly, Secure, SameSite=Lax, path `/calm-filter`). Five wrong passwords
  lock the account for 15 minutes. An email in `CALM_ADMIN_EMAILS` is an admin from sign-up.
- **Roles**: a user adds stories (a claim and an optional post link; the AI checks it as usual) and reviews (a proposed
  rating, a note, an optional link). An editor can also change a story's rating with a one-line reason (kept in
  `rating_changes`, shown as the story's history) and correct a brief. An admin can also change roles on People.
- **Stories** are the `claims` table. The AI's check is the first review (`reviews.by_kind = 'ai'`, updated by a
  re-check); "Wrong? Tell us" notes are reviews by "A reader" with no rating.
- **Download**: `/calm-filter/download`, signed-in only: a zip of `extension/` at its manifest version with a
  `key.local.js` holding the mini's `CALM_FILTER_KEY`, built by `server/release.mjs` (run by `update.sh` and
  `install.sh`) into `~/calm-filter/release/`. It holds the key: never in the repo.

## Known Knowledge: the daily trending job

`server/trending.mjs`, launchd `sh.calm.trending` at 6:10 AM Pacific (log `~/Library/Logs/calm-filter/trending.log`).
Sonnet 5.5 with WebSearch and WebFetch only reads public trend pages (trends24.in, getdaytrends.com for the US), skips
trends that are not news, and names ten stories, saying which current brief each one refreshes; then one agent per story
(three at a time) writes a brief into `knowledge`: names people use, 5 to 10 dated facts with source links, what is
unknown, and the false or misleading versions with what reliable sources say. Sources the tools never showed are
dropped. Briefs are kept 14 days; a story that trends again is refreshed in place. Each run is logged in `trend_runs`.
By hand on the mini: `set -a; . ~/.calm-filter.env; set +a; node --no-warnings ~/hilma-deploy/apps/calm-filter/server/trending.mjs`.
A claim finds its brief by full-text search on the brief's names, topic and facts, kept only when one of the brief's
names is in the claim or two of the claim's words are in its names (`store.briefFor`).
First run, 2026-12-18: ten briefs in 159 s, none failed. Measured once on a claim about that day's Glossip story:
answered from the brief in 4.9 s, the plain web check of the same claim 14.1 s, same verdict (Supported).

## Deploy

Push, then `ssh admin@171.66.240.175 'bash ~/hilma-deploy/apps/calm-filter/server/update.sh'` (pulls, installs, rebuilds
the download, restarts the server). `install.sh` once per new launchd job or setting: it writes the three jobs, adds
missing web settings to `~/.calm-filter.env` (generated with openssl, never printed) and builds the download.
Over ssh, `launchctl bootstrap` right after a `bootout` can fail with "5: Input/output error" and leave a job unloaded:
check `launchctl list | grep calm` and bootstrap the missing plist again.
Back up `~/calm-filter/claims.db` (`sqlite3 … ".backup …"`) before a schema change; the server adds new columns itself.
