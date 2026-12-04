# Ola, the landing page

The front door of Ola: a private AI agent for activists and academics, on one computer Bart owns.
The page is a letter from Bart's office beside a drawing of the study where the computer sits.
It is a static page with no JavaScript, no cookies, no analytics, and no request to any other origin.
The fonts are self-hosted, and the only links off the page are the `mailto:` and, since 2026-12-04, a quiet
"Sign in" in the top right corner to app.ola.cx for people who already have an account (one link, no
bar: the page is a letter).

**Under Ask to join, three small links (2026-11-30, OLA-572):** "On the web", "for Mac" and "for iPhone"
each open a screenshot of that front end on the page's blue with a Back button. Those three pages are
written by hand, not by `build.mjs`: `public/ola-site/web/index.html` + `olaweb.png`,
`mac/index.html` + `olamac.png` and `iphone/index.html` + `olaios2.png` (Bart's screenshots, as he took
them). They are linked by full file name, because a folder address answers 404 on ola.cx.

The design is Ola identity 7b2 ("the letter and the desk", evening, lamp on), approved
2026-11-15. The drawing code in `src/drawing.mjs` is ported verbatim from that design's generator,
so the art, the wordmark and the mark match it. At 1280×800 and 390×844 the page matches the approved
screenshots to about 0.1% of pixels; what differs is anti-aliasing.

**The drawing since 2026-11-17: the datacenter with its own power and water.** The caption says "Our
datacenter.", and Bart asked for the joke to be drawn: a small wind turbine in front of the computer
(power), and a stone-and-bamboo fountain where the plant and its books stood (water).
It is an alternate of the first drawing, `src/alt/datacenter-engineer.mjs`, with a tour on top
(`src/alt/datacenter-tour.mjs`), which `build.mjs` imports as `HERO` for the page, the 404 and the share card: `scene(T, alt)` leaves things out and adds layers,
and with no alternate it is still the approved first drawing. The rotor turns once every 12 seconds in
CSS (no script), and every 24 with Reduce Motion on. **The tour:** point at the window, the books,
the fountain, the computer, the turbine, the mug, the desk drawer or the wastebasket (or tap it, or tab to it) and the
caption under the drawing says what it does for the datacenter; the lines are in the tour file. It is
CSS only (`:has` on the figure swaps the caption; the targets are transparent rects over the scene),
checked by hover, keyboard and tap in Chromium and WebKit. `/ola-site/alt/index.html` shows the first
drawing and both alternates side by side (not indexed).

## Where things are

| Path | What |
|---|---|
| `build.mjs` | Writes the deployable files to **`public/ola-site/`** at the repo root. `SITE_URL` (`https://ola.cx`) and `BASE` (`/ola-site/`) are the only places the address lives. |
| `src/drawing.mjs`, `src/geom.mjs` | The brush pen: the wordmark "Ola,", the mark (the room: a brushed O with a vermilion dot), the painted button and the study. |
| `signature.svg` | **The signature slot.** For now it holds a drawn placeholder "Bart". Replace it with a trace of Bart's real signature: `viewBox="0 0 160 70"`, ink baseline at y≈60, one color (any fill becomes `currentColor`). Then run `node build.mjs`. It is shown 116 px wide on a desk and 92 px on a phone. |
| `src/fonts.py` | Cuts the fonts to Latin and to the axis ranges the page uses (Bricolage Grotesque wght 650–720 and opsz 12–72; Literata roman and italic at 400, opsz 12–24). Sources are the variable TTFs from github.com/google/fonts, cached in `scripts/fonts/.cache/`. Run it with `scripts/fonts/.venv/bin/python apps/activist-ai/site/src/fonts.py`. Both families are OFL, and the license files ship next to the fonts. |
| `src/architecture.mjs` | **How Ola works** (OLA-219, 2026-11-19): the architecture page at `ola.cx/architecture`, linked from the letter's third paragraph. The words, the request-path diagram (inline SVG) and its styles; `build.mjs` writes `architecture.html` and, with `--images`, its share card `architecture-og.png`. Every claim must stay true of the running system (checked against `../OVERVIEW.md`); what is not live is labeled Planned. It is public: no addresses, ports, paths, internal service names, account names or people's names. |
| `check.mjs` | The proof (see below). |

How it is served: ola.cx is the hilma Next.js app on Vercel. A host rewrite sends `/` to
`/ola-site/index.html` (and `/architecture` to `/ola-site/architecture.html`), which is why every asset URL is absolute under `/ola-site/`. A relative URL
would break when the page is served at `/`. `404.html` is written for the rewrite to use for
unknown paths on ola.cx.

## Build, preview, check

```bash
node apps/activist-ai/site/build.mjs            # the pages, manifest and favicon.svg (fast)
node apps/activist-ai/site/build.mjs --images   # also the PNG icons and og.png (Playwright)

# preview: serve the repo's public/ and open the page where the rewrite would put it
cd public && python3 -m http.server 8472        # then http://localhost:8472/ola-site/index.html
#   (or: npx serve public, then /ola-site/)

node apps/activist-ai/site/check.mjs            # serves public/ the way ola.cx will and checks it
node apps/activist-ai/site/check.mjs https://ola.cx/   # the same checks against the live site
```

`check.mjs` loads the page at 1280×800, 390×844, 768×1024, 1440×900 and 1920×1080 in a fresh
browser. It scrolls, hovers and tabs to the button, and records every request. It **fails on any
request to an origin other than the page's own**. It also fails on a cookie or storage write, a
script element, sideways scroll, a font that did not load, more or fewer than one `h1`, a broken
icon, manifest or share-card link, and a missing page that does not answer 404. It prints the bytes
transferred on a first visit.

Measured 2026-11-15, gzip on: **168 KB in 4 requests** (the page 49 KB, Literata 31, Literata
italic 32, Bricolage Grotesque 57). Uncompressed, the HTML is 139 KB, most of it the drawing's
paths. The share card, `og.png`, is fetched only by link previews.

Screenshots of design work: `node scripts/ola-brand/shot.mjs <url-or-file> <png> <w> <h>`.

## Before it goes live

1. **The ola.cx move.** ola.cx still serves other projects (Dolly's universal links, among others,
   in `next.config.ts`). The rewrite of `/` to `/ola-site/index.html` and the 404 handling are set
   up in hilma's `next.config.ts`, not here.
2. **bart@ola.cx must receive mail** (any address at ola.cx does, through SendGrid Inbound Parse, since 2026-11-15). The button and the link both write to it, and today the
   address may not exist. Set up receiving (forwarding to Bart is enough) and send a test message.
3. **The real signature** in `signature.svg`, then rebuild.
4. Run `check.mjs https://ola.cx/` against the live site, and preview the share card in a
   link-preview debugger.
