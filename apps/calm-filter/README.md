# Calm Filter 2

Bart's fork (2026-12-14) of [Calm Filter](https://github.com/charlottezhu1/calm_filter) by Charlotte Zhu,
a browser extension for X and Bluesky. The original scores each post with a word list (SentiStrength).
This one has a model read each post instead: Haiku 5.5 says what the post's tone is and whether it is
written to make you angry, and the extension hides those posts and shows the mix of what you have seen.
For Bart's own use. The original, untouched, is in `~/Documents/coding2025/calm_filter`.

## What changed from the original

- **No word list.** `sentistrength.js` and its 800 KB of data are gone (their licence is academic,
  non-commercial only, and this repo is public). Every verdict comes from the model.
- **Two answers per post**: one affect category (HAN, LAN, NEU, LAP, HAP: exactly one, where the word
  list could give two) and `inflammatory`, true or false. They are independent: a disaster reported
  plainly is negative and not inflammatory; a polite sneer is calm in tone and inflammatory.
- **What is hidden is the flagged posts**: inflammatory ones, and any post about a topic on the
  reader's own list. The popup's choice is Hide (the default), Dim (faded, full on hover) or Show.
- **Two lists of Bart's own in the popup** (2026-12-14): *Topics that upset me* (e.g. Trump: a post
  about one is flagged whatever its tone; the model also catches nicknames and indirect references)
  and *People I trust* (handles whose own posts are never hidden or dimmed, colors and reason still
  shown). Bart: "don't special-treat COMMENTS or quote tweets about matty: those are often
  inflammatory", so trust goes by the author of the post itself, never by who is quoted or replied to.
  Changing the topics scores what is on screen again.
- **Every scored post says why**, in one line in its top right corner (Bart: "it's important that i
  see the logic"): "Inflammatory: mocks a quoted post", "Trump: plain report of a tariff order",
  "Trusted @mattyglesias · Inflammatory: ...", "calm: thanks a colleague". Red background when flagged.
- **The model reads more than the post's text**: the post it quotes, the author, the descriptions of
  the pictures and the link card (`extract` in `extension/sites/*.js`).
- **Colored borders show its work** (popup: Color post borders, on by default): every scored post
  gets a border in its category's color, the colors of the bar, and an inflammatory one a red
  "inflammatory" tag in its top right corner. A post with no border has not been scored yet.
  Bart, 2026-12-14, after a first version without them: "i want to see its work in action. the
  color boxes do that." Keep them.
- The distribution box is as before, with one line under the bar: "9 of 120 inflammatory". The
  export has the same number.
- **Post text leaves the browser**: it goes to our server, and from there to Anthropic.
- Chrome only (the background worker is Chrome's kind). Firefox support was dropped.

## How it works

1. `extension/content.js` finds the posts on the page. A post with no saved verdict is queued; a post
   with one is marked and counted. Until the answer comes a post is left as it is.
2. Every 150 ms the queue is sent, at most 20 posts a request, through `extension/background.js`
   (a page script cannot call another site itself) to `POST https://ola.cx/api/calm/score` with the
   key in the `x-calm-key` header.
3. `src/app/api/calm/score/route.ts` checks the key (`CALM_FILTER_KEY`) and calls `scorePosts` in
   `src/lib/calm/score.ts`: one Haiku 5.5 call per batch, low effort, the answer forced into a JSON
   shape. The prompt that defines "inflammatory" is the `SYSTEM` constant there: change the
   definition there and nowhere else.
4. If the model declines a batch (one ugly post can do it), the batch is halved and tried again; a
   post it declines on its own gets no verdict and is left alone, uncounted.
5. Verdicts are saved in the browser (the newest 4,000 per site), so a post is scored once.
6. If the scorer cannot be reached, the box says so ("Posts are not being scored: ...") and the
   extension tries again after 30 seconds. Nothing is hidden meanwhile.

Eight sample posts take about 2 seconds (measured 2026-12-14).

## Install

1. `node scripts/calm-filter/setup.mjs` writes `extension/key.local.js` (not in the repo) from
   `CALM_FILTER_KEY` in `.env.local`. On a machine whose `.env.local` lacks the key, copy the line
   from this iMac first: a new key would not match the one on Vercel.
2. `chrome://extensions`, Developer mode on, **Load unpacked**, pick `apps/calm-filter/extension`.
   Turn the original Calm Filter off there, or both will run.
3. After changing the extension's files: reload it on that page and refresh the X or Bluesky tab.

## Checks

- `npx tsx --env-file=.env.local scripts/calm-filter/try-score.ts`: one real call with eight made-up
  posts; prints the verdicts and the time.
- `node scripts/calm-filter/try-extension.mjs <dir> [url] [hide|dim|show]`: loads the real extension
  in a headless browser on Bluesky's public feed, scrolls, and prints the counters, the box's text
  and the marked posts, with a screenshot. To run it against a local server:
  `node scripts/calm-filter/setup.mjs http://localhost:3288` first, and plain `setup.mjs` after to
  point the extension back at ola.cx.

X needs a sign-in, so the X side (`sites/x.js`, the quoted-post rule) is only checked by using it.
