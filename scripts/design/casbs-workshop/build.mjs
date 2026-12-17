// Builds public/design/casbs-agents/workshop/index.html: the colour schemes (looks.json, pictures from render.mjs),
// the helpers' icons and the names for shared parts.   node scripts/design/casbs-workshop/build.mjs
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const HERE = path.dirname(fileURLToPath(import.meta.url))
const OUT = path.resolve(HERE, '../../../public/design/casbs-agents/workshop')
const looks = JSON.parse(fs.readFileSync(path.join(HERE, 'looks.json')))
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;')

// ---- icons: a 16 grid, one line of 1.1, no fill, as the sidebar's project icons are drawn (TYPE_ICONS, lib/views.mjs)
const ICONS = [
  { helper: 'Researcher', does: 'Answers from your own sources.', options: [
    { name: 'Open book', now: true, d: '<path d="M8 4.4C6.8 3.5 5 3.1 2.2 3.2v8.9c2.8-.1 4.6.3 5.8 1.2 1.2-.9 3-1.3 5.8-1.2V3.2C11 3.1 9.2 3.5 8 4.4zM8 4.4v8.9"/>' },
    { name: 'Lamp', d: '<path d="M5 7.600 6.500 2.800h3L11 7.600zM8 7.600v5.600M5.400 13.200h5.200"/>' },
  ] },
  { helper: 'Fact Checker', does: 'Holds a claim against its source.', options: [
    { name: 'Lens and tick', now: true, d: '<circle cx="7" cy="7" r="4.7"/><path d="m10.4 10.4 3.3 3.3M5 7.1l1.400 1.400 2.600-2.900"/>' },
    { name: 'Balance', d: '<path d="M8 2.600v10.600M5.300 13.200h5.400M3.200 4.400h9.600M3.200 4.400 1.500 9h3.400zM1.500 9a1.700 1.700 0 0 0 3.400 0M12.800 4.400 11.100 9h3.400zM11.100 9a1.700 1.700 0 0 0 3.400 0"/>' },
  ] },
  { helper: 'Reporter', does: 'Writes the newsletter.', options: [
    { name: 'Newspaper', now: true, d: '<path d="M2.3 3.2h9v8.300a1.400 1.400 0 0 0 1.400 1.400H3.700a1.400 1.400 0 0 1-1.400-1.400zM11.300 6h2.500v5.500a1.200 1.200 0 0 1-2.500 0M4.700 6.300h4.200M4.700 9h2.600"/>' },
    { name: 'Megaphone', d: '<path d="M2.400 6.700v2.600h2.200l5.800 3.200V3.500L4.600 6.700zM4.600 6.700v2.600M5.300 9.700l.9 3.300h1.700l-.8-2.400M12.600 6.400a2.500 2.500 0 0 1 0 3.200"/>' },
  ] },
  { helper: 'Fideaux', does: 'Fetches the papers.', options: [
    { name: 'The dog', d: '<path d="M5 4.300C3.600 3.500 2 4.300 1.900 6.200c-.1 1.700.6 3.200 1.700 3.500.6.100 1-.2 1.100-.8M11 4.300c1.400-.8 3 0 3.100 1.900.1 1.700-.6 3.200-1.700 3.500-.6.100-1-.2-1.100-.8M5 4.300c.8-.8 1.800-1.200 3-1.200s2.200.4 3 1.200c.5 1.300.6 2.700.3 4.400-.4 2.400-1.600 4.200-3.300 4.200s-2.900-1.800-3.300-4.200c-.3-1.700-.2-3.100.3-4.400zM6.300 7.200h.01M9.700 7.200h.01M7.200 9.800h1.600L8 10.700zM8 10.700v.9"/>' },
    { name: 'A bone', d: '<g transform="rotate(-32 8 8)"><path d="M5.300 6.900h5.400a1.600 1.600 0 1 1 2.600 1.100 1.600 1.600 0 1 1-2.600 1.100H5.300a1.600 1.600 0 1 1-2.600-1.100 1.600 1.600 0 1 1 2.600-1.100z"/></g>' },
    { name: 'A paw', d: '<ellipse cx="3.500" cy="7.700" rx="1.100" ry="1.500" transform="rotate(-18 3.500 7.700)"/><ellipse cx="6.200" cy="4.600" rx="1.100" ry="1.600" transform="rotate(-6 6.200 4.600)"/><ellipse cx="9.800" cy="4.600" rx="1.100" ry="1.600" transform="rotate(6 9.800 4.600)"/><ellipse cx="12.500" cy="7.700" rx="1.100" ry="1.500" transform="rotate(18 12.500 7.700)"/><path d="M8 8.400c-1.900 0-3.400 1.700-3.400 3.200 0 1.200 1 1.800 2 1.500.5-.1.900-.3 1.400-.3s.9.200 1.400.3c1 .3 2-.3 2-1.500 0-1.500-1.500-3.200-3.400-3.200z"/>' },
  ] },
  { helper: 'Paper Spider', does: 'Follows a paper’s citations and checks each one.', options: [
    { name: 'On its thread', d: '<path d="M8 1.600v4.400"/><circle cx="8" cy="8.300" r="2.300"/><path d="M6.100 7 4.200 5.300 2.500 6M5.700 8.300 3.500 8 2.100 9.300M6 9.500l-2 1.100-.8 1.800M6.900 10.300l-1.200 1.700.1 1.800M9.900 7l1.900-1.700 1.700.7M10.300 8.300l2.200-.3 1.400 1.300M10 9.500l2 1.100.8 1.800M9.100 10.300l1.200 1.700-.1 1.800"/>' },
  ] },
]

// ---- names for the parts more than one helper uses
const NAMES = [
  { group: 'Getting the sources', rows: [
    ['Fideaux', 'Fetches the paper for each study on a list, checks that it is the right paper, and reports on every row.', 'Built. Luke’s name.'],
    ['Nets', 'What Fideaux casts to widen a search, one at a time: <b>Backtrack</b> (everything a paper cites), <b>Wake</b> (everything that has cited it since), <b>Kin</b> (the same authors’ other papers), <b>Dragnet</b> (a keyword search in Google Scholar). Each comes back with a list of likely matches for a person to approve.', 'Not built. Luke’s “search expansion nets”.'],
    ['Porter', 'Keeps a project’s publisher keys, shows only their last four characters, and never hands one to a model.', 'Built.'],
  ] },
  { group: 'Reading them', rows: [
    ['Folio', 'Turns any file into numbered pages of text, so every quote has a page.', 'Built.'],
    ['Squint', 'Reads scanned pages that have no text in them.', 'Not built. A scan comes in unreadable today.'],
    ['Bookworm', 'Reads every source from first page to last with the same questions, and fills in one row per source.', 'Built, as reading jobs.'],
    ['Pointer', 'Finds every sentence in a paper that cites a given work, with its page.', 'Not built. The Paper Spider needs it.'],
  ] },
  { group: 'Checking', rows: [
    ['Stickler', 'Looks for each quote in its source, word for word, and marks any it cannot find.', 'Built.'],
    ['Referee', 'Given a claim and the work it cites, says whether the work supports it: supported, partly, not, says something else, or could not check. Always with the quote.', 'Not built. The Paper Spider and the Fact Checker would share it.'],
    ['Shadow', 'Puts the same questions to a second model, so the two sets of answers can be compared.', 'In the lab: Shadow Frances is the first.'],
  ] },
  { group: 'Keeping order', rows: [
    ['Registrar', 'Gives every paper one record and one id, and merges references that point to the same work.', 'Not built. The Paper Spider’s first step.'],
    ['Tally', 'Counts. Every number in a table or a chart comes from a query on the data, never from the model.', 'Built.'],
    ['Foreman', 'Hands out the long jobs one at a time, and picks up where it stopped after a restart.', 'Built.'],
    ['Bursar', 'Keeps the account of what each project has used, and stops work at the limit.', 'Built.'],
  ] },
]

const SWATCH = [['--bg', 'Ground'], ['--pane', 'Work area'], ['--ink', 'Text'], ['--accent', 'Accent'], ['--paper', 'Paper']]
const HOUSE = { name: 'House', line: 'The look the site has now, for comparison: charcoal that deepens toward the bottom, one copper.', vars: { '--bg': '#232427', '--pane': '#2a2b2e', '--ink': '#efeeec', '--accent': '#ee9459', '--paper': '#f5f2ec' } }
const scheme = (id, l) => `
  <h3 id="${id}">${esc(l.name)}</h3>
  <p class="line">${esc(l.line)}</p>
  <ul class="swatch" aria-label="${esc(l.name)} colours">${SWATCH.map(([k, label]) => `<li><span style="background:${l.vars[k]}"></span>${label}<small>${l.vars[k]}</small></li>`).join('')}</ul>
  <div class="row">
    <figure><a class="desk" href="shots/${id}-chat.webp"><img src="shots/${id}-chat.webp" width="1440" height="900" loading="lazy" alt="${esc(l.name)}: a conversation with a source open beside it"></a><figcaption>Conversation, with a source open</figcaption></figure>
    <figure><a class="phone" href="shots/${id}-phone.webp"><img src="shots/${id}-phone.webp" width="780" height="1688" loading="lazy" alt="${esc(l.name)}: the conversation on a phone"></a><figcaption>On a phone</figcaption></figure>
    <figure><a class="desk" href="shots/${id}-landing.webp"><img src="shots/${id}-landing.webp" width="1440" height="900" loading="lazy" alt="${esc(l.name)}: the front page"></a><figcaption>Front page</figcaption></figure>
  </div>`
const svg = (d, size) => `<svg viewBox="0 0 16 16" width="${size}" height="${size}" aria-hidden="true">${d}</svg>`
const icons = ICONS.map(h => `
  <div class="helper">
    <div class="who"><h3>${esc(h.helper)}</h3><p class="line">${esc(h.does)}</p></div>
    <div class="options">${h.options.map(o => `
      <figure class="ico">${svg(o.d, 72)}<span class="side">${svg(o.d, 17)}<span>Dock labour</span></span><figcaption>${esc(o.name)}${o.now ? ', in use now' : ''}</figcaption></figure>`).join('')}
    </div>
  </div>`).join('')
const names = NAMES.map(g => `
  <h3>${esc(g.group)}</h3>
  <table><tbody>${g.rows.map(([n, what, today]) => `<tr><th scope="row">${n}</th><td>${what}</td><td class="today">${today}</td></tr>`).join('')}</tbody></table>`).join('')

const page = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<base href="/design/casbs-agents/workshop/">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#ffffff">
<meta name="robots" content="noindex">
<title>The Workshop: colours, icons, names</title>
<meta property="og:title" content="The Workshop: colours, icons, names">
<meta property="og:description" content="Four colour schemes, icons for the helpers, and names for the parts they share.">
<meta property="og:url" content="https://ola.cx/design/casbs-agents/workshop">
<meta property="og:image" content="https://ola.cx/design/casbs-agents/workshop/og.png">
<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<link rel="stylesheet" href="../compare.css">
<link rel="stylesheet" href="workshop.css">
</head>
<body>
<header>
  <h1>The Workshop</h1>
  <p>Four colour schemes to choose from, icons for the helpers, and names for the parts they share. None of it is on the site yet.</p>
</header>

<section>
  <h2>Colour schemes</h2>
  <p class="line wide-line">The pictures are the site itself, with only its colours changed. A scheme that is picked goes in as one more look beside House, Light and Dark. Tap a picture for full size.</p>
  ${Object.entries(looks).map(([id, l]) => scheme(id, l)).join('')}
  ${scheme('house', HOUSE)}
</section>

<section>
  <h2>Icons for the helpers</h2>
  <p class="line wide-line">Drawn like the three in the sidebar now: one thin line, no fill. Each is shown large, and at the size it has beside a project’s name.</p>
  ${icons}
</section>

<section>
  <h2>Names for the shared parts</h2>
  <p class="line wide-line">Fideaux fetches. The same idea for the other parts that more than one helper uses: a name that says what the part does.</p>
  ${names}
</section>
</body>
</html>
`
fs.writeFileSync(path.join(OUT, 'index.html'), page)
console.log('wrote', path.join(OUT, 'index.html'), page.length)
