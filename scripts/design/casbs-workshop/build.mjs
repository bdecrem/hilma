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
  { helper: 'Reviewer', does: 'Reviews a paper, starting with whether the works it cites say what it says they do.', options: [
    { name: 'Page and lens', now: true, d: '<path d="M3.200 1.800h6.300l3.300 3.300v4.400M9.500 1.800v3.300h3.300M3.200 1.800v12.400h4.800M5.200 6.300h4.300M5.200 8.700h2.600"/><circle cx="11.200" cy="11.700" r="2.300"/><path d="m12.900 13.400 1.600 1.600"/>' },
    { name: 'Pencil', d: '<path d="M2.600 13.400l.8-3.300 7.400-7.400a1.200 1.200 0 0 1 1.700 0l.8.8a1.200 1.200 0 0 1 0 1.700l-7.400 7.400zM9.600 3.900l2.500 2.500M3.400 10.100l2.500 2.500"/>' },
  ] },
  { helper: 'Builder', does: 'Writes and runs its own code, in a sealed computer of the project’s own. A proposal: the name is Bart’s to decide.', options: [
    { name: 'Bricks', d: '<path d="M2.200 3.400h11.600v9.200H2.200zM2.200 6.500h11.600M2.200 9.500h11.600M8 3.400v3.100M5.100 6.500v3M10.900 6.500v3M8 9.500v3.100"/>' },
    { name: 'Hammer', d: '<path d="M3.400 2.800h6.400c1.600 0 2.800.9 3.200 2.600h-2.500v.4H3.400zM6.200 5.800v7.600h2.200V5.800"/>' },
    { name: 'Brackets', d: '<path d="M5.300 4.600 2.100 8l3.200 3.400M10.700 4.600 13.900 8l-3.200 3.400M9.300 3.200 6.700 12.800"/>' },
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

// ---- the parts a project is put together from (docs/CODER.md in the site's repo, Dec 17): `beside` is the word the small one sits next to
const PARTS = [
  { helper: 'Coding documents', does: 'Reads many documents with the same questions and gives each a code, with the quote it rests on.', beside: 'Coding documents', options: [
    { name: 'Tag', d: '<path d="M2.400 2.400h5.300l6 6-5.300 5.300-6-6zM5.300 5.300h.01"/>' },
    { name: 'Page with a mark on each line', d: '<path d="M3.400 1.800h6.100l3.100 3.100v9.300H3.400zM9.500 1.800v3.100h3.100M5.400 7.400h.01M7.200 7.400h3.400M5.400 9.600h.01M7.200 9.600h3.400M5.400 11.800h.01M7.200 11.800h2.200"/>' },
  ] },
  { helper: 'Validation', does: 'Holds the machine’s codes against the codes people gave the same documents, and shows what happened at every point.', beside: 'Validation', options: [
    { name: 'Two circles: found by people, by the machine, by both', d: '<circle cx="5.900" cy="8" r="4.100"/><circle cx="10.100" cy="8" r="4.100"/>' },
    { name: 'Row by row: agree, agree, differ', d: '<path d="M2.400 3.900l1.200 1.200 2-2.300M8 4h5.600M2.400 7.900l1.200 1.200 2-2.300M8 8h5.600M2.700 11l2.400 2.400M5.100 11l-2.400 2.400M8 12.200h5.600"/>' },
    { name: 'Equal or not', d: '<path d="M3.400 6h9.200M3.400 10h9.200M10.300 3.200 5.700 12.800"/>' },
  ] },
  { helper: 'Fetching from a list of sites', does: 'A third job for Fideaux: it brings in every address on an approved list and says what happened to each.', beside: 'Fetch from sites', options: [
    { name: 'A ball', d: '<circle cx="8" cy="8" r="5.600"/><path d="M3.700 4.400c2.200 1.800 2.200 5.400 0 7.200M12.300 4.400c-2.200 1.800-2.200 5.400 0 7.200"/>' },
    { name: 'A list, brought in', d: '<path d="M2.200 3.400h5.600M2.200 6.400h5.600M2.200 9.400h3.400M11.400 2.600v7M8.900 7.200l2.500 2.500 2.500-2.500M2.200 13.200h11.600"/>' },
  ] },
  { helper: 'The sealed computer', does: 'Where a Builder project’s code runs: no network, and nothing in reach but its own folder.', beside: 'Computer', options: [
    { name: 'Padlock with a prompt', d: '<path d="M3.400 7.200h9.200v6.400H3.400zM5.400 7.200V5.300a2.600 2.600 0 0 1 5.200 0v1.900M5.900 9.300l1.500 1.100-1.500 1.100M8.500 11.600h1.700"/>' },
    { name: 'A screen with a prompt', d: '<path d="M2.200 3h11.600v10H2.200zM4.600 6.200 6.800 8l-2.200 1.800M8.200 10h3"/>' },
  ] },
  { helper: 'Files', does: 'The page that shows the computer’s folder, newest first, with what made each file.', beside: 'Files', options: [
    { name: 'Folder', d: '<path d="M2.200 3.800h4.100l1.300 1.700h6.200v7.300H2.200z"/>' },
  ] },
  { helper: 'Runs', does: 'The page that shows every command the agent ran, and lets anyone run it again.', beside: 'Runs', options: [
    { name: 'Play, and the record of it', d: '<path d="M2.600 3.600v8.800L7 8zM9.200 5h4.600M9.200 8h4.600M9.200 11h4.600"/>' },
    { name: 'Run again', d: '<path d="M12.900 5.100A5.600 5.600 0 1 0 13.600 8M13.200 2.300v2.900h-2.900M6.700 5.900v4.200L10 8z"/>' },
  ] },
]

// ---- names for the parts more than one helper uses
const NAMES = [
  { group: 'Getting the sources', rows: [
    ['Fideaux', 'Fetches the paper for each study on a list, checks that it is the right paper, and reports on every row.', 'Built. Luke’s name. Fetching from a list of sites would be its third job.'],
    ['Nets', 'What Fideaux casts to widen a search, one at a time: <b>Backtrack</b> (everything a paper cites), <b>Wake</b> (everything that has cited it since), <b>Kin</b> (the same authors’ other papers), <b>Dragnet</b> (a keyword search in Google Scholar). Each comes back with a list of likely matches for a person to approve.', 'Not built. Luke’s “search expansion nets”.'],
    ['Porter', 'Keeps a project’s publisher keys, shows only their last four characters, and never hands one to a model.', 'Built.'],
  ] },
  { group: 'Reading them', rows: [
    ['Folio', 'Turns any file into numbered pages of text, so every quote has a page.', 'Built.'],
    ['Squint', 'Reads scanned pages that have no text in them.', 'Not built. A scan comes in unreadable today.'],
    ['Bookworm', 'Reads every source from first page to last with the same questions, and fills in one row per source.', 'Built, as reading jobs. “Coding documents” in the Builder proposal is this part.'],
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
const icons = list => list.map(h => `
  <div class="helper">
    <div class="who"><h3>${esc(h.helper)}</h3><p class="line">${esc(h.does)}</p></div>
    <div class="options">${h.options.map(o => `
      <figure class="ico">${svg(o.d, 72)}<span class="side">${svg(o.d, 17)}<span>${esc(h.beside || 'Dock labour')}</span></span><figcaption>${esc(o.name)}${o.now ? ', in use now' : ''}</figcaption></figure>`).join('')}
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
<meta property="og:description" content="Four colour schemes, icons for the helpers and the parts, and names for the parts they share.">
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
  <p>Four colour schemes to choose from, icons for the helpers and for the parts of a project, and names for the parts the helpers share. None of it is on the site yet.</p>
</header>

<section>
  <h2>Colour schemes</h2>
  <p class="line wide-line">The pictures are the site itself, with only its colours changed. A scheme that is picked goes in as one more look beside House, Light and Dark. Tap a picture for full size.</p>
  ${Object.entries(looks).map(([id, l]) => scheme(id, l)).join('')}
  ${scheme('house', HOUSE)}
</section>

<section>
  <h2>Icons for the helpers</h2>
  <p class="line wide-line">Drawn like the four in the sidebar now: one thin line, no fill. Each is shown large, and at the size it has beside a project’s name.</p>
  ${icons(ICONS)}
</section>

<section>
  <h2>Icons for the parts</h2>
  <p class="line wide-line">The Builder proposal is written as separate parts, and three of them also work in a Researcher project. An icon each, so a part looks the same wherever it shows. The small one sits beside the part’s own name.</p>
  ${icons(PARTS)}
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
