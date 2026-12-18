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
