#!/usr/bin/env node
// A night build (OLA-558): one instruction from Bart, and a lead model that decides everything from there.
// This script is only the plumbing: it shows the lead the instruction, the facts of this machine and what it
// has done so far, asks "what next?", carries out the one thing it asks for, and writes everything down.
// It holds no plan of its own: research, ideas, choices, the spec, the jobs and their tests are the lead's.
//
//   node apps/city-build/night.mjs run --name <name> --ask "<Bart's instruction>" [--lead inkmini|qwen] [--effort medium]
//                                      [--planner small|inkmini] [--until 07:00] [--turns 400]
//   node apps/city-build/night.mjs status --name <name>      node apps/city-build/night.mjs stop --name <name>
//
// Everything is kept in ~/city-build/<name>/: notebook/ (the lead's own notes), spec.md, jobs.md, game/,
// night.log (every turn), report.md (the lead's own report at the end).
import { readFileSync, writeFileSync, appendFileSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { homedir } from 'node:os'
import path from 'node:path'
import * as tools from './tools.mjs'

const here = path.dirname(fileURLToPath(import.meta.url)), repo = path.resolve(here, '../..')
const [cmd, ...rest] = process.argv.slice(2)
const args = Object.fromEntries(rest.reduce((a, x, i, all) => { if (x.startsWith('--')) a.push([x.slice(2), all[i + 1] && !all[i + 1].startsWith('--') ? all[i + 1] : true]); return a }, []))
const NAME = String(args.name || 'night'), BASE = process.env.CITY_BUILD_DIR || path.join(homedir(), 'city-build'), ROOT = path.join(BASE, NAME)
const NOTES = path.join(ROOT, 'notebook'), GAME = path.join(ROOT, 'game'), PLAN_HOME = path.join(BASE, 'plans'), PLAN_DIR = path.join(PLAN_HOME, NAME)
const LOG = path.join(ROOT, 'night.log'), TURNS = path.join(ROOT, 'turns.jsonl'), PIDF = path.join(ROOT, 'night.pid'), STOP = path.join(ROOT, 'STOP')
const LEAD = args.lead === 'qwen' ? 'qwen' : 'inkmini'
// --planner small: the Master Planner (Inkling 2 Small, on this machine, thinking medium) writes the master plan
// once, from the owner's instruction and the lead's research notes. Until it exists the lead may only research.
const PLANNER = args.planner === 'small' ? 'small' : args.planner === 'inkmini' ? 'inkmini' : null, MASTER = path.join(ROOT, 'master-plan.md')
// Job size (Nov 29, the A/B test Bart asked for): --job-steps "20 to 60" --steps 80 --time 1500 is the pushed setting.
const SIZE = typeof args['job-steps'] === 'string' ? args['job-steps'] : '10 to 25', STEPS = Number(args.steps || 50), TIME = Number(args.time || 900), BIG = STEPS > 50
const ROUND = Number(args['round-jobs'] || 0)   // at most this many unbuilt jobs at a time: the lead cuts fewer, bigger jobs (Nov 29: telling it a size changed nothing)
const RESEARCH_TURNS = Number(args['research-turns'] || 30), RESEARCH_MIN = Number(args['research-minutes'] || 40)
const BUILD = path.join(here, 'build.mjs'), BM = path.join(repo, 'apps/activist-ai/ops/studio/big-model.sh')
const now = () => new Date().toLocaleString('sv-SE', { timeZone: 'America/Los_Angeles' })
const log = (s) => { const line = `${now()} ${s}`; console.log(line); appendFileSync(LOG, line + '\n') }
const cap = (s, n) => { s = String(s ?? ''); return s.length > n ? `${s.slice(0, n)}\n[... cut here: ${s.length - n} more characters]` : s }
const safe = (s) => String(s || '').trim().toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60)
const node = (argv, env = {}, timeout = 0) => spawnSync(process.execPath, argv, { encoding: 'utf8', env: { ...process.env, CITY_PLAN_DIR: PLAN_HOME, ...env }, timeout: timeout || undefined, maxBuffer: 64 * 1024 * 1024 })

// ---------------------------------------------------------------- the lead model
let qwenUp = false
const bm = (...a) => spawnSync(BM, a, { encoding: 'utf8' })
function leadUp() { if (LEAD === 'qwen' && !qwenUp) { if (bm('start', 'qwen').status !== 0) throw new Error('the big model did not start'); qwenUp = true } }
function leadDown() { if (qwenUp) { bm('back'); qwenUp = false } }   // Ola's own model must be loaded again before a build
async function askLead(messages) {
  leadUp()
  const mini = LEAD === 'inkmini', key = readFileSync(path.join(homedir(), mini ? '.ola/model-key' : '.ola/bigmodel.key'), 'utf8').trim()
  const res = await fetch(`http://127.0.0.1:${mini ? 8080 : 8090}/v1/chat/completions`, { method: 'POST', headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    body: JSON.stringify({ model: mini ? 'inkling' : 'big', messages, max_tokens: 20000, ...(typeof args.effort === 'string' ? { reasoning_effort: args.effort } : {}) }), signal: AbortSignal.timeout(45 * 60000) })
  const j = await res.json(); if (!res.ok) throw new Error(`the lead answered ${res.status}: ${JSON.stringify(j).slice(0, 200)}`)
  const m = j.choices?.[0]?.message || {}
  return { text: m.content || '', think: String(m.reasoning_content || m.reasoning || ''), tokens: j.usage?.completion_tokens || 0 }
}

// ---------------------------------------------------------------- what the lead is told (facts, no plan)
// Kept short on purpose (Nov 28): the model's own release notes name "many constraints at once" as its weak
// point, and with the first, twice as long sheet about half its turns came back without an action.
const FACTS = () => `You lead an overnight software build on one Mac. Nobody is awake. You decide; a small builder model writes
the code from jobs you write; a script does what you ask and tells you what happened. In the morning the owner
opens the result in Safari and uses it.

THE OWNER'S INSTRUCTION

${readFileSync(path.join(ROOT, 'ask.txt'), 'utf8').trim()}

${PLANNER ? (existsSync(MASTER) ? `THE MASTER PLAN below is the direction: the owner's Master Planner wrote it. You turn it into the spec and jobs
and get it built. Change it only where the builder's limits force you to.` : `FIRST, RESEARCH. The owner's Master Planner will write the master plan. It cannot search and reads only your
notebook (14,000 characters). So: search, read, and save what it needs as notes. Then answer "DO: masterplan".`) + '\n\n' : ''}FACTS

- The builder sees the spec, one job, the files and the tests. Never your notebook.
- Job size: ${SIZE} builder steps (a step is one read, edit or command), none ${BIG ? 'small' : 'tiny'}, one feature a job${BIG ? ', whole: its server route, its data, its part of the page' : ''}.
  A try is cut off at ${STEPS} steps${BIG ? ` and ${Math.round(TIME / 60)} minutes. Never put two features in one job to make it bigger.` : ', and no try over 40 has ever been kept.'}
- A job is kept when its test passes and all earlier tests still pass. Tests must use the page as a person
  does. A test that disagrees with the spec loses the job.
- Plain HTML, CSS, JavaScript and Node 26 built-ins (node:http, node:crypto, node:sqlite). No libraries.
- A server is server.js at the root: listens on process.env.PORT, keeps its files under process.env.DATA_DIR,
  serves the page at /. A talking character: server.js posts { system, messages } to process.env.TALK_URL
  and gets { reply }.
- Art, the owner's rules (from his own comparison, Nov 29): the map's land and every building are PAINTED
  ("DO: picture"; add the word cutout for a building, so it has no background). Roads, and the small figures
  that walk on the map, are DRAWN in code ("DO: draw"), because they must join and move exactly. Each
  character has a large painted portrait for talks and a small drawn figure for the map. The growth stages
  of one building are name-1.png, name-2.png, name-3.png: same words, same angle, only the stage changes.
  The empty-plot picture must not name the building at all, or the painter paints the building anyway.
  No emoji anywhere as art.
- "look" gives you the game as words. "see" shows a screenshot to your eyes and answers one question about
  how it looks. Both sign up by themselves first, so you get the game and not the sign-in page.${ROUND ? `
- At most ${ROUND} jobs may wait to be built at a time. Write a round of ${ROUND} or fewer, each a whole feature,
  build it, look, then write the next round.` : ''}
- A job takes ${BIG ? 'five to twenty' : 'two to ten'} minutes, so the night holds dozens. Last night's 16-job game was thin.
  A working game is the start: keep making it deeper, round after round. "done" is refused until the end.
- Now: ${now()} Pacific. The night ends ${UNTIL_TEXT}.

A JOB LOOKS LIKE THIS

### Job 7 — short name
- **File:** files this job creates or changes
- **Depends on:** job numbers, or none
- **Build:** what to build, exact names and numbers
- **Test (node, test/name.test.js):**
\`\`\`js
// node:test and node:assert; appended to that file
\`\`\`
- **Test (page):**
\`\`\`js
(async () => { await user.click('#start'); await user.wait(1200); if (!document.querySelector('#clock').textContent.includes('2')) throw new Error('the clock did not move') })()
\`\`\`
A page test is one expression run in the loaded page, in Safari's engine and Chrome's; it fails by throwing.
It has user.click(selector), user.type(selector, text), user.drag(fromSelector, toSelector),
user.hover(selector), user.wait(ms), user.restartServer(). One kind of
test or both. Job numbers go up and never repeat.

YOUR ANSWER: the first line is "DO: <action>". Text the action takes goes on the lines below it.

DO: search <words>          DO: read <web address, or a file of the game such as server.js>
DO: note <name>             save the text below in your notebook (your only memory)
DO: picture <file.png> <width>x<height> [cutout]     painted; the description goes below; lands as art/<file.png>
DO: draw <file.svg> <width>x<height>        drawn in code; the description goes below. Ask for several
                            (stages, walk frames) in one description and they come as file-1.svg, file-2.svg ...
DO: spec                    the text below becomes the spec
DO: jobs                    add the jobs below to the list
DO: rewrite <job number>    replace a job that is not built
DO: drop <job number>
DO: build                   build the jobs not built yet
DO: look                    the game as a person sees it, in words; a page test below it runs first
DO: see <question>          a screenshot of the game, and the answer to your question about how it looks
                            (overlap, covered buttons, sizes, is it pretty); a page test below it runs first
DO: try                     run the page test below against the game
DO: done                    your report to the owner goes below`

// ---------------------------------------------------------------- state the lead is shown each turn
const read = (f) => existsSync(f) ? readFileSync(f, 'utf8') : ''
const turns = () => read(TURNS).split('\n').filter(Boolean).map((l) => JSON.parse(l))
const jobsText = () => read(path.join(ROOT, 'jobs.md'))
const jobBlocks = () => jobsText().split(/\n(?=### Job )/).map((b) => b.trim()).filter((b) => /^### Job /.test(b)).map((text) => ({ n: (text.match(/^### Job ([\d.]+)/) || [])[1], name: (text.match(/^### Job [\d.]+\s*[—–-]\s*(.+)/) || [])[1] || '', text }))
const writePlan = () => { mkdirSync(PLAN_DIR, { recursive: true }); writeFileSync(path.join(PLAN_DIR, 'plan.md'), `${read(path.join(ROOT, 'spec.md')).trim() || '# SPEC\n\n(no spec yet)'}\n\n# JOBS\n\n${jobBlocks().map((j) => j.text).join('\n\n')}\n`) }
const kept = () => new Set(read(path.join(ROOT, 'journal.jsonl')).split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l) } catch { return {} } }).filter((j) => j.verdict === 'kept').map((j) => String(j.job)))
function state() {
  const notes = existsSync(NOTES) ? readdirSync(NOTES).filter((f) => f.endsWith('.md')).map((f) => `- ${f.replace(/\.md$/, '')} (${statSync(path.join(NOTES, f)).size} characters): ${read(path.join(NOTES, f)).replace(/\s+/g, ' ').slice(0, 140)}`) : []
  const k = kept(), jobs = jobBlocks(), art = existsSync(path.join(GAME, 'art')) ? readdirSync(path.join(GAME, 'art')) : []
  const spec = read(path.join(ROOT, 'spec.md'))
  return `WHERE THINGS STAND

${PLANNER && existsSync(MASTER) ? `THE MASTER PLAN (from the Master Planner)\n${cap(read(MASTER).trim(), 20000)}\n\n` : ''}Your notebook, in full (you do not need to open these):
${existsSync(NOTES) && readdirSync(NOTES).length ? cap(readdirSync(NOTES).filter((f) => f.endsWith('.md')).map((f) => `--- note "${f.replace(/\.md$/, '')}" ---\n${read(path.join(NOTES, f)).trim()}`).join('\n\n'), 24000) : '(empty)'}

THE SPEC AS IT STANDS (the builder sees this with every job)
${spec ? cap(spec.trim(), 16000) : '(none yet)'}

The job list: ${jobs.length ? jobs.map((j) => `${j.n} ${j.name} [${k.has(j.n) ? 'KEPT' : [...k].some((x) => x.startsWith(j.n + '.')) ? 'cut into parts by the build, some kept: see the last build' : 'not built'}]`).join(' · ') : 'no jobs yet'}
Pictures in the game: ${art.join(', ') || 'none'}
Files of the game: ${existsSync(GAME) ? readdirSync(GAME).filter((f) => !f.startsWith('.')).join(', ') || 'none' : 'none'}

THE JOBS NOT BUILT YET, IN FULL
${cap(jobs.filter((j) => !k.has(j.n)).map((j) => j.text).join('\n\n'), 30000) || '(none)'}`
}

// ---------------------------------------------------------------- carrying out one action
function initGame() { if (!existsSync(GAME)) { mkdirSync(GAME, { recursive: true }); writeFileSync(path.join(GAME, '.gitignore'), 'opencode.jsonc\n'); spawnSync('sh', ['-c', 'git init -q && git add -A && git -c user.name=b -c user.email=b@l commit -qm "empty"'], { cwd: GAME }) } }
const checkJobs = (text) => { const blocks = text.split(/\n(?=### Job )/).map((b) => b.trim()).filter((b) => /^### Job /.test(b)); const bad = blocks.filter((b) => !/```js[\s\S]+?```/.test(b)).map((b) => (b.match(/^### Job ([\d.]+)/) || [])[1]); return { blocks, bad } }
// The Master Planner: one request to Inkling 2 Small on this machine. Ola's own model is unloaded meanwhile.
const PLAN_FACTS = `FACTS FOR YOUR PLAN (measured on this machine)
- You write the master plan once. After you, an Engineering Lead (a smaller model) turns it into a spec and small
  jobs with tests, and small coding agents build the jobs one at a time until ${'${UNTIL}'}. Nobody is awake.
- The coding agents are small models. A job for one of them is a piece of about ${SIZE} steps (a step is
  one read, edit or command): one screen, one rule set, one server route with its table. Bigger pieces
  are cut into jobs by the Engineering Lead.
- The result is plain HTML, CSS and JavaScript plus a Node 26 server on this machine (built-in modules only:
  node:http, node:crypto, node:sqlite for a real SQL database in one file). Nothing goes on the internet.
- Pictures can be made on this machine by an image model, a few seconds each, up to 1024x1024, no
  transparency, no readable words inside a picture. Nobody looks at them before the owner does.
- A character can talk with the player in its own words: the game's server asks a language model on this
  machine and gets up to three short sentences back in a few seconds.
- Every job is judged by tests that use the page as a person does (clicks, typing, real time) in Safari's
  engine and Chrome's. Looks are not judged by anyone.
- Building is fast: a job takes one to three minutes, so the night has room for a few hundred jobs. Last
  night's game was 16 jobs, built in 10 minutes, and the owner found it thin. Plan for the whole night:
  rounds, each one leaving a game a person can play and each one deeper than the last.
- In the morning the owner opens the game in Safari and uses it.`
async function masterPlan() {
  const notes = existsSync(NOTES) ? readdirSync(NOTES).filter((f) => f.endsWith('.md')).map((f) => `## ${f.replace(/\.md$/, '')}\n${read(path.join(NOTES, f)).trim()}`).join('\n\n') : ''
  const ask = `You are the Master Planner of an overnight software build. This is the owner's instruction, in his words:\n\n${read(path.join(ROOT, 'ask.txt')).trim()}\n\n${PLAN_FACTS.replace('${UNTIL}', UNTIL_TEXT)}\n\nRESEARCH NOTES (the Engineering Lead searched the web for you and wrote these)\n\n${cap(notes, 14000) || '(no notes were written)'}\n\nWrite the master plan now, as plain text: the ideas you weighed where the owner asks for several, your picks and why, and the plan the Engineering Lead builds from: what this is, what a person can do in it by morning, what is in and what is left out for one night, and the parts in the order to build them. No code and no tests: those are the Engineering Lead's. At most about 2,500 words.`
  writeFileSync(path.join(ROOT, 'master-ask.txt'), ask)
  // --planner inkmini (Nov 29): the same request to Ola's own model. One try gave a plan like Small's in 66 s
  // against 68 min, with nothing unloaded. Without the last line it answered with a tool call and no plan.
  if (PLANNER === 'inkmini') {
    const t0 = Date.now(); let text = ''
    try { const res = await fetch('http://127.0.0.1:8080/v1/chat/completions', { method: 'POST', headers: { authorization: `Bearer ${readFileSync(path.join(homedir(), '.ola/model-key'), 'utf8').trim()}`, 'content-type': 'application/json' }, signal: AbortSignal.timeout(30 * 60000),
        body: JSON.stringify({ model: 'inkling', max_tokens: 20000, reasoning_effort: typeof args['planner-effort'] === 'string' ? args['planner-effort'] : 'high', messages: [{ role: 'user', content: `${ask}\n\nYou have no tools here. Write the whole plan now, as plain text.` }] }) })
      text = String((await res.json()).choices?.[0]?.message?.content || '') } catch (e) { log(`the Master Planner failed: ${String(e.message).slice(0, 160)}`) }
    const sec = Math.round((Date.now() - t0) / 1000)
    if (text.trim().length < 400) { writeFileSync(MASTER, `(The Master Planner gave no usable plan. Engineering Lead: you decide the concept, the art style and the scope yourself, from the owner's instruction and your notes.)\n`); log(`the Master Planner (Inkmini) gave no usable plan (${sec} s, ${text.length} characters)`); return 'The Master Planner gave no usable plan. You decide everything yourself now.' }
    writeFileSync(MASTER, text.trim() + '\n'); log(`the master plan is written by Inkmini: ${sec} s, ${text.trim().length} characters`)
    return `The master plan is written (${sec} seconds). It is shown in full under "WHERE THINGS STAND" from now on.`
  }
  const payload = path.join(ROOT, 'master-payload.json'), stream = path.join(ROOT, 'master-stream.txt')
  writeFileSync(payload, JSON.stringify({ model: 'big', stream: true, max_tokens: 9000, reasoning_effort: typeof args['planner-effort'] === 'string' ? args['planner-effort'] : 'medium', messages: [{ role: 'user', content: ask }] }))
  log(`the Master Planner (Inkling 2 Small, thinking ${typeof args['planner-effort'] === 'string' ? args['planner-effort'] : 'medium'}) is being loaded; Ola's own model is unloaded until it is done`)
  const t0 = Date.now(); let text = '', think = 0
  try {
    if (bm('start', 'inkling2-small').status !== 0) throw new Error('Inkling 2 Small did not start')
    log('the Master Planner has the request; its words arrive in master-stream.txt')
    const { spawn } = await import('node:child_process')
    await new Promise((done) => { const hdr = path.join(ROOT, '.master-header'); writeFileSync(hdr, `Authorization: Bearer ${readFileSync(path.join(homedir(), '.ola/bigmodel.key'), 'utf8').trim()}\n`, { mode: 0o600 })   // the key goes in a file, never on a command line (ps shows command lines)
      const c = spawn('/bin/sh', ['-c', `/usr/bin/curl -sN -m 14400 -H @${JSON.stringify(hdr)} -H 'content-type: application/json' http://127.0.0.1:8090/v1/chat/completions -d @${JSON.stringify(payload)} > ${JSON.stringify(stream)}`], { stdio: 'ignore' }); c.on('exit', () => { rmSync(hdr, { force: true }); done() }) })
    for (const line of read(stream).split('\n')) { if (!line.startsWith('data: ')) continue; try { const d = JSON.parse(line.slice(6)).choices?.[0]?.delta || {}; if (d.content) text += d.content; if (d.reasoning_content || d.reasoning) think += String(d.reasoning_content || d.reasoning).length } catch {} }
  } catch (e) { log(`the Master Planner failed: ${String(e.message).slice(0, 160)}`) }
  bm('back')
  const min = Math.round((Date.now() - t0) / 60000)
  if (text.trim().length < 400) { writeFileSync(MASTER, `(The Master Planner gave no usable plan after ${min} minutes. Engineering Lead: you decide the concept, the art style and the scope yourself, from the owner's instruction and your notes.)\n`); log(`the Master Planner gave no usable plan (${min} min, ${text.length} characters written, ${think} of thinking)`); return `The Master Planner gave no usable plan after ${min} minutes. You decide everything yourself now.` }
  writeFileSync(MASTER, text.trim() + '\n'); log(`the master plan is written: ${min} min, ${text.trim().length} characters (${think} characters of thinking before it)`)
  return `The master plan is written (${min} minutes). It is shown in full under "WHERE THINGS STAND" from now on.`
}
async function act(action, arg, body) {
  if (PLANNER && !existsSync(MASTER)) { if (action === 'masterplan') { if (!existsSync(NOTES) || !readdirSync(NOTES).length) return 'Not yet: your notebook is empty, and the Master Planner reads only your notebook. Save what you found with "DO: note <name>" first.'; return await masterPlan() } if (!['search', 'read', 'note', 'open'].includes(action)) return `Not yet: until the master plan exists you can only search, read, note and open, or ask for it with "DO: masterplan".` }
  if (action === 'search') return JSON.stringify(await tools.search(arg || body), null, 1)
  if (action === 'read') { const what = (arg || body).trim().split(/\s+/)[0]; if (/^https?:/i.test(what)) return await tools.read(what)
    const f = path.resolve(GAME, what.replace(/^\/+/, '')); if (!f.startsWith(GAME + path.sep) || !existsSync(f) || !statSync(f).isFile()) return `No such file in the game: ${what}. The game's files: ${existsSync(GAME) ? readdirSync(GAME, { recursive: true }).filter((x) => !String(x).startsWith('.git') && !/\.png$/.test(String(x))).slice(0, 80).join(', ') : 'none yet'}`
    // A long file comes in parts of 16,000 characters: "read public/app.js 2" is the second part.
    const whole = read(f), parts = Math.max(1, Math.ceil(whole.length / 16000)), n = Math.min(parts, Math.max(1, parseInt((arg || body).trim().split(/\s+/)[1], 10) || 1))
    return parts === 1 ? whole : `${what}, part ${n} of ${parts} (for another part: read ${what} <number>)\n${whole.slice((n - 1) * 16000, n * 16000)}` }
  if (action === 'note') { const n = safe(arg); if (!n || !body.trim()) return 'Nothing saved: a note needs a name on the DO line and text below it.'; mkdirSync(NOTES, { recursive: true }); writeFileSync(path.join(NOTES, `${n}.md`), body.trim() + '\n'); return `Saved as "${n}" (${body.trim().length} characters).` }
  if (action === 'open') { if (/^spec\b/i.test(arg)) return read(path.join(ROOT, 'spec.md')) || 'There is no spec yet.'; const jn = (arg.match(/^jobs?\s*([\d.]+)?/i) || [])[1]; if (/^jobs?\b/i.test(arg)) return cap(jobBlocks().filter((j) => !jn || j.n === jn).map((j) => j.text).join('\n\n'), 30000) || 'No such job.'; const f = path.join(NOTES, `${safe(arg)}.md`); return existsSync(f) ? read(f) : `No note named "${safe(arg)}". ("open spec" and "open job 3" also work.)` }
  if (action === 'picture') {
    const m = arg.match(/^(\S+?\.png)\s*(?:(\d+)\s*x\s*(\d+))?/i); if (!m || !body.trim()) return 'No picture: write "DO: picture name.png 768x512" and the description on the lines below.'
    initGame(); const out = path.join(GAME, 'art', safe(m[1].replace(/\.png$/i, '').replace(/^.*\//, '')) + '.png')   // "art/house.png" and "house.png" both land as art/house.png
    // Pictures of one thing ("house-1.png", "house-2.png") start from the same seed, so growth stages stay closer.
    const stem = path.basename(out, '.png').replace(/[-_]?\d+$/, ''), seed = 1 + [...stem].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 900000, 7)
    leadDown(); const r = tools.image(out, body.trim(), m[2] || 768, m[3] || 768, seed), cut = /\bcutout\b/i.test(arg) ? tools.cutout(out) : ''
    spawnSync('sh', ['-c', 'git add -A && git -c user.name=b -c user.email=b@l commit -qm "a picture"'], { cwd: GAME })
    return `Made art/${path.basename(out)} in ${r.seconds} s${cut ? ` (${cut})` : ''}. Nobody has looked at it.`
  }
  if (action === 'draw') {
    const m = arg.match(/^(\S+?)\.svg\s*(?:(\d+)\s*x\s*(\d+))?/i); if (!m || !body.trim()) return 'No drawing: write "DO: draw name.svg 256x256" and the description on the lines below.'
    initGame(); const name = safe(m[1].replace(/^.*\//, '')), style = (read(path.join(ROOT, 'spec.md')).match(/^#+[^\n]*\b(art|style|look)\b[^\n]*\n[\s\S]*?(?=\n#+ |$)/im) || [''])[0]
    const r = await tools.draw(body.trim(), Number(m[2]) || 256, Number(m[3]) || 256, style); if (!r.svgs.length) return `No drawing came back (${r.seconds} s). Ask again, more simply.`
    const files = r.svgs.map((x, i) => { const f = `${name}${r.svgs.length > 1 ? `-${i + 1}` : ''}.svg`; mkdirSync(path.join(GAME, 'art'), { recursive: true }); writeFileSync(path.join(GAME, 'art', f), x + '\n'); return `art/${f}` })
    spawnSync('sh', ['-c', 'git add -A && git -c user.name=b -c user.email=b@l commit -qm "a drawing"'], { cwd: GAME })
    return `Drew ${files.join(', ')} in ${r.seconds} s. Nobody has looked at ${files.length > 1 ? 'them' : 'it'}.`
  }
  if (action === 'spec') { if (body.trim().length < 200) return 'Not saved: that is too short to be a spec.'; writeFileSync(path.join(ROOT, 'spec.md'), body.trim() + '\n'); writePlan(); return `The spec is saved (${body.trim().length} characters). The builder sees all of it with every job.` }
  if (action === 'jobs') {
    const { blocks, bad } = checkJobs('\n' + body); if (!blocks.length) return 'No jobs added: none of the text began with "### Job <number> — <name>".'
    if (bad.length) return `No jobs added: job ${bad.join(', ')} has no test in a \`\`\`js block. Send the jobs again, each with its test.`
    const have = new Set(jobBlocks().map((j) => j.n)), dup = blocks.map((b) => (b.match(/^### Job ([\d.]+)/) || [])[1]).filter((n) => have.has(n))
    if (dup.length) return `No jobs added: job number ${dup.join(', ')} is already in the list. Numbers never repeat; use "rewrite" to change a job that is not built.`
    const waiting = jobBlocks().filter((j) => !kept().has(j.n)).length
    if (ROUND && waiting + blocks.length > ROUND) return `No jobs added: at most ${ROUND} jobs may wait to be built at a time. ${waiting} wait now and you sent ${blocks.length}. ${waiting >= ROUND ? 'Build first.' : `Send at most ${ROUND - waiting}: make each one a whole feature (its server route, its data, its part of the page, its test), never two features in one.`}`
    writeFileSync(path.join(ROOT, 'jobs.md'), [...jobBlocks().map((j) => j.text), ...blocks].join('\n\n') + '\n'); writePlan()
    return `Added ${blocks.length} job(s). The list now has ${jobBlocks().length}.`
  }
  if (action === 'rewrite' || action === 'drop') {
    const n = (arg.match(/[\d.]+/) || [])[0], all = jobBlocks(), at = all.findIndex((j) => j.n === n)
    if (at < 0) return `There is no job ${n}.`; if (kept().has(n)) return `Job ${n} is already built and kept; it cannot be changed. Add a new job that changes what it made.`
    if (action === 'drop') all.splice(at, 1)
    else { if (!/^\s*### Job /.test(body)) body = `### Job ${n} — ${all[at].name}\n${body.trim()}`; const { blocks, bad } = checkJobs('\n' + body); if (blocks.length !== 1 || bad.length || (blocks[0].match(/^### Job ([\d.]+)/) || [])[1] !== n) return `Not changed: send exactly one job, numbered ${n}, with its test.`; all[at] = { n, text: blocks[0] } }
    writeFileSync(path.join(ROOT, 'jobs.md'), all.map((j) => j.text).join('\n\n') + '\n'); writePlan()
    for (const f of ['splits.json', 'test-fixes.json']) { const p = path.join(ROOT, f); if (existsSync(p)) { const o = JSON.parse(read(p)); delete o[n]; writeFileSync(p, JSON.stringify(o)) } }
    return action === 'drop' ? `Job ${n} is removed.` : `Job ${n} is replaced.`
  }
  if (action === 'build') {
    if (!read(path.join(ROOT, 'spec.md'))) return 'Nothing built: there is no spec yet.'
    if (!jobBlocks().length) return 'Nothing built: there are no jobs yet.'
    // A job that failed every try is not built again as it is (night1: 25 tries went into one job this way).
    const SF = path.join(ROOT, 'stuck.json'), was = existsSync(SF) ? JSON.parse(read(SF)) : null, same = was && jobBlocks().find((j) => j.n === was.job)
    if (same && same.text === was.text && !kept().has(was.job)) return `Not built: job ${was.job} failed every try last time and it has not changed. Rewrite job ${was.job} (its build text, or its test if the test is what is wrong), or drop it and add jobs that get there another way. Then build.`
    rmSync(SF, { force: true })
    writePlan(); leadDown()
    const left = Math.max(60, Math.round((UNTIL - Date.now()) / 1000))
    node([BUILD, 'run', '--plan', NAME, '--tries', '3', '--steps', String(STEPS), '--time', String(TIME), '--rulings', LEAD, ...(typeof args.effort === 'string' ? ['--effort', args.effort] : [])], {}, left * 1000)
    // Parts the build cut a job into become jobs of the list, so the lead can see, rewrite or drop each one.
    const SP = path.join(ROOT, 'splits.json'); let synced = []
    if (existsSync(SP)) { const sp = JSON.parse(read(SP)), all = jobBlocks(); for (const n of Object.keys(sp)) { const at = all.findIndex((j) => j.n === n); const { blocks } = checkJobs('\n' + sp[n]); if (at >= 0 && blocks.length) { all.splice(at, 1, ...blocks.map((text) => ({ n: (text.match(/^### Job ([\d.]+)/) || [])[1], text }))); delete sp[n]; synced.push(n) } } if (synced.length) { writeFileSync(path.join(ROOT, 'jobs.md'), all.map((j) => j.text).join('\n\n') + '\n'); writeFileSync(SP, JSON.stringify(sp)); writePlan() } }
    const status = node([BUILD, 'status', '--plan', NAME]).stdout, stuck = (read(path.join(ROOT, 'build.log')).trim().split('\n').pop().match(/build ends: job ([\d.]+) failed/) || [])[1]
    if (stuck) { const j = jobBlocks().find((x) => x.n === stuck); if (j) writeFileSync(path.join(ROOT, 'stuck.json'), JSON.stringify({ job: stuck, text: j.text })) }
    const T0 = turns(), unseen = !T0.slice(T0.map((x) => x.action).lastIndexOf('build') + 1).some((x) => x.action === 'see')
    return cap(status, 9000) + (unseen ? '\n\nNobody has seen what the game looks like since the build before this one. "DO: see <your question>" shows a screenshot to your eyes.' : '') + (synced.length ? `\n\nThe build cut job ${synced.join(', ')} into smaller parts; they are in your job list now under their own numbers.` : '') + (stuck ? `\n\nJob ${stuck} failed every try. Building again without a change will fail the same way. Read why above, then rewrite job ${stuck} (its build text, or its test if the test is what is wrong), or drop it and add jobs that get there another way.` : '')
  }
  if (action === 'look') { if (!existsSync(path.join(GAME, 'index.html')) && !existsSync(path.join(GAME, 'server.js'))) return 'There is no page in the game yet.'; leadDown(); mkdirSync(path.join(ROOT, 'looks'), { recursive: true }); const first = ((body.match(/```(?:js)?\n([\s\S]+?)```/) || [])[1] || (/\buser\.|document\./.test(body) ? body : '')).trim(); return cap(node([BUILD, 'lookpage', GAME, path.join(ROOT, 'looks', `${Date.now()}.png`), ...(first ? [first] : [])], {}, 180000).stdout, 5000) }
  if (action === 'see') {
    if (!existsSync(path.join(GAME, 'index.html')) && !existsSync(path.join(GAME, 'server.js'))) return 'There is no page in the game yet.'
    const T = turns(), n = T.slice(T.map((x) => x.action).lastIndexOf('build') + 1).filter((x) => x.action === 'see').length
    if (n >= 6) return 'Not now: six screenshots since the last build. Act on what you saw: write or rewrite jobs, then build.'
    mkdirSync(path.join(ROOT, 'looks'), { recursive: true }); const shot = path.join(ROOT, 'looks', `see-${Date.now()}.png`), code = ((body.match(/```(?:js)?\n([\s\S]+?)```/) || [])[1] || (/\buser\.|document\./.test(body) ? body : '')).trim()
    const words = node([BUILD, 'lookpage', GAME, shot, ...(code ? [code] : [])], {}, 180000).stdout; if (!existsSync(shot)) return `No screenshot could be taken. ${cap(words, 1500)}`
    const small = shot.replace(/\.png$/, '-s.png'); spawnSync('sips', ['-Z', '1100', shot, '--out', small]); const q = (arg || (code ? '' : body)).trim() || 'What is wrong with how this looks?'
    const res = await fetch('http://127.0.0.1:8080/v1/chat/completions', { method: 'POST', headers: { authorization: `Bearer ${readFileSync(path.join(homedir(), '.ola/model-key'), 'utf8').trim()}`, 'content-type': 'application/json' }, signal: AbortSignal.timeout(10 * 60000),
      body: JSON.stringify({ model: 'inkling', max_tokens: 3000, messages: [{ role: 'user', content: [{ type: 'text', text: `This is a screenshot of a game in a browser window 1280 wide and 1000 tall. Answer from what you can see in it, not from what such a game should have.\n\nQUESTION: ${q}\n\nThen, in at most six lines: anything that overlaps, a button or text that is covered or cut off, a picture that is missing or broken, and the layout from top to bottom.` }, { type: 'image_url', image_url: { url: `data:image/png;base64,${readFileSync(existsSync(small) ? small : shot).toString('base64')}` } }] }] }) })
    const seen = (await res.json()).choices?.[0]?.message?.content || '(the eyes gave no answer)'
    appendFileSync(path.join(ROOT, 'sees.jsonl'), JSON.stringify({ at: now(), shot, question: q, answer: seen }) + '\n')
    return `${(words.match(/^\(.*\)$/m) || [''])[0]}\nWHAT YOUR EYES SAY (from the screenshot):\n${cap(seen.trim(), 3500)}`
  }
  if (action === 'try') { if (!existsSync(path.join(GAME, 'index.html')) && !existsSync(path.join(GAME, 'server.js'))) return 'There is no page in the game yet.'; const code = (body.match(/```(?:js)?\n([\s\S]+?)```/) || [, body])[1].trim(); if (!code) return 'Nothing run: put the page test on the lines below "DO: try".'; leadDown(); return cap(node([BUILD, 'trypage', GAME, code], {}, 300000).stdout, 3000) }
  return `"${action}" is not one of the things you can ask for. Use one of: search, read, note, open, picture, draw, spec, jobs, rewrite, drop, build, look, see, try, done.`
}

// ---------------------------------------------------------------- the loop
let UNTIL = 0, UNTIL_TEXT = ''
function until() { const [h, m] = String(args.until || '07:00').split(':').map(Number); const d = new Date(); const t = new Date(d); t.setHours(h, m || 0, 0, 0); if (t <= d) t.setDate(t.getDate() + 1); UNTIL = t.getTime(); UNTIL_TEXT = t.toLocaleString('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit' }) }
// One action per answer. A second "DO: <action>" line ends the first one's text (Nov 29, night2: a spec swallowed the
// jobs written under it, and a rewritten job swallowed two more rewrites, so the builder was shown a job without its test).
const ACTIONS = 'search|read|note|open|picture|draw|spec|jobs|rewrite|drop|build|look|see|try|done|masterplan'
const cutAtNextDo = (lines) => { const i = lines.findIndex((l) => new RegExp(`^[\\s>*\`#_-]*DO:\\s*(${ACTIONS})\\b`, 'i').test(l) || new RegExp(`\`\`\`\\s*DO:\\s*(${ACTIONS})\\b`, 'i').test(l)); if (i < 0) return { body: lines.join('\n'), more: '' }; const tail = lines[i].match(/^(.*?```)\s*DO:/); return { body: [...lines.slice(0, i), ...(tail ? [tail[1]] : [])].join('\n'), more: lines[i].replace(/^.*?DO:\s*/, '').trim().slice(0, 60) } }
const parse = (text) => { const at = text.search(/^[\s>*`#_-]*DO:\s*/m); if (at < 0) return null; const [first, ...restLines] = text.slice(at).split('\n'); const m = first.replace(/^[\s>*`#_-]*DO:\s*/, '').replace(/[*`_]+\s*$/, '').trim().match(/^(\S+)\s*(.*)$/) || []; return { action: (m[1] || '').toLowerCase().replace(/[^a-z]/g, ''), arg: (m[2] || '').split(/DO:/)[0].trim(), ...cutAtNextDo(restLines) } }

async function run() {
  mkdirSync(ROOT, { recursive: true }); until()
  if (existsSync(PIDF)) { try { process.kill(Number(read(PIDF)), 0); console.error(`this night build is already running (pid ${read(PIDF)})`); process.exit(1) } catch {} }
  if (typeof args.ask === 'string') writeFileSync(path.join(ROOT, 'ask.txt'), args.ask + '\n')
  if (!existsSync(path.join(ROOT, 'ask.txt'))) { console.error('give the instruction with --ask "<words>"'); process.exit(2) }
  writeFileSync(PIDF, String(process.pid)); rmSync(STOP, { force: true })
  let talk = null; try { talk = tools.serveTalk(4480); talk.on('error', () => {}) } catch {}
  const end = (why) => { leadDown(); try { talk?.close() } catch {} rmSync(PIDF, { force: true }); log(`night ends: ${why}`) }
  for (const sig of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(sig, () => { end(`signal ${sig}`); process.exit(1) })
  const MAX = Number(args.turns || 400)
  log(`night starts: lead ${LEAD}${typeof args.effort === 'string' ? ` at ${args.effort}` : ''}, until ${UNTIL_TEXT}, at most ${MAX} turns; instruction: ${read(path.join(ROOT, 'ask.txt')).trim().replace(/\s+/g, ' ').slice(0, 160)}`)
  let misses = 0, empty = turns().filter((x) => x.action === '(none)').length; const START = Date.now()
  for (let t = turns().length + 1; t <= MAX; t++) {
    if (PLANNER && !existsSync(MASTER) && (t - empty > RESEARCH_TURNS || Date.now() - START > RESEARCH_MIN * 60000)) { log(`turn ${t}: research time is over; the Master Planner is asked now`); const result = await masterPlan(); appendFileSync(TURNS, JSON.stringify({ turn: t, at: now(), action: 'masterplan', arg: '(asked for you: research time was over)', result }) + '\n'); continue }
    const last = turns().slice(-6), late = Date.now() >= UNTIL || existsSync(STOP)
    // What the lead has read of the game since the last build stays in front of it, in full (night1: with only
    // six turns of memory it read the same file 256 times).
    const all = turns(), since = all.slice(all.map((x) => x.action).lastIndexOf('build') + 1), open = new Map()
    for (const x of since) if (x.action === 'read' && !/^https?:/i.test(x.arg) && !/^No such file/.test(x.result || '')) { const k = x.arg.trim().split(/\s+/).slice(0, 2).join(' '); open.delete(k); open.set(k, x) }
    const shown = [...open.entries()].slice(-4), isShown = (x) => shown.some(([, y]) => y.turn === x.turn)
    const files = shown.length ? `FILES OF THE GAME YOU HAVE READ SINCE THE LAST BUILD (in full; do not read them again)\n\n${shown.map(([k, x]) => `--- ${k} ---\n${x.result}`).join('\n\n')}\n\n` : ''
    const trail = all.length > 6 ? `YOUR LAST ${Math.min(40, all.length)} ACTIONS, IN ORDER: ${all.slice(-40).map((x) => `${x.action}${x.arg ? ' ' + x.arg.slice(0, 30) : ''}`).join(' · ')}\n\n` : ''
    const history = last.length ? `WHAT YOU DID LAST (oldest first)\n\n${last.map((x, i) => `[turn ${x.turn}] DO: ${x.action} ${x.arg}\n${isShown(x) ? '(shown above, under the files you have read)' : cap(x.result, i === last.length - 1 ? 12000 : 700)}`).join('\n\n')}` : 'This is your first turn. Nothing has been done yet.'
    const ask = `${FACTS()}\n\n${state()}\n\n${files}${trail}${history}\n\n${late ? 'TIME IS UP. Answer with "DO: done" and your report to the owner below it.' : `What do you do next? Your answer must BEGIN with the line "DO: <action>"${misses ? ' (your last answer had no DO line, so nothing happened and the turn was lost)' : ''}. Do not announce what you will do: do it. Its text goes below the DO line if it takes text.`}`
    let reply
    try { reply = await askLead([{ role: 'user', content: ask }]) } catch (e) { log(`turn ${t}: the lead did not answer (${String(e.message).slice(0, 140)})`); if (++misses >= 3) { end('the lead did not answer three times'); return } await new Promise((r) => setTimeout(r, 30000)); t--; continue }
    let p = parse(reply.text)
    // This model often writes its DO line inside its thinking and then only reports on it ("Note saved."):
    // the last DO line of the thinking, with what follows it, is then the action it meant.
    if (!p && reply.think) { const at = [...reply.think.matchAll(/^[\s>*`#_-]*DO:\s*\S/gm)].pop(); if (at) { p = parse(reply.think.slice(at.index)); if (p) log(`turn ${t}: the DO line was in the thinking, taken from there`) } }
    if (!p && !late) {   // it said what it would do and did not do it: ask once more, in the same conversation, for the DO line alone
      try { const again = await askLead([{ role: 'user', content: ask }, { role: 'assistant', content: reply.text || '(nothing)' }, { role: 'user', content: 'That answer had no "DO:" line, so nothing happened. Write it now: the first line "DO: <action>" and, if the action takes text, the full text below it. Nothing else.' }]); const q = parse(again.text); if (q) { p = q; reply = { text: again.text, tokens: reply.tokens + again.tokens } } } catch {}
    }
    if (!p) { log(`turn ${t}: no DO line in the answer (${reply.tokens} tokens): ${reply.text.replace(/\s+/g, ' ').slice(0, 300) || '(empty)'}`); appendFileSync(TURNS, JSON.stringify({ turn: t, at: now(), action: '(none)', arg: '', result: 'Your answer had no line beginning with "DO:". Nothing was done. Answer with one DO line.' }) + '\n'); misses++; empty++; if (misses >= 40) { end('forty answers in a row without a DO line'); return } continue }
    misses = 0
    if (p.action === 'done' && !late && UNTIL - Date.now() > 30 * 60000) { const left = Math.round((UNTIL - Date.now()) / 60000); appendFileSync(TURNS, JSON.stringify({ turn: t, at: now(), action: 'done', arg: '', body: cap(p.body, 20000), result: `Not yet: ${Math.floor(left / 60)} h ${left % 60} min of the night are left, and the owner wants them used. Use the game as a person would ("look", "try"), find what is missing, thin or broken, and write the next round of jobs.` }) + '\n'); log(`turn ${t}: done refused, ${left} min left`); continue }
    if (p.action === 'done' || late) { writeFileSync(path.join(ROOT, 'report.md'), `${p.body.trim() || reply.text.trim()}\n`); appendFileSync(TURNS, JSON.stringify({ turn: t, at: now(), action: 'done', arg: '', result: 'report saved' }) + '\n'); end(late ? 'time is up; the report is saved' : 'the lead said it is done; the report is saved'); return }
    const t0 = Date.now(); let result
    try { result = await act(p.action, p.arg, p.body) } catch (e) { result = `That failed: ${String(e.message).slice(0, 400)}` }
    if (p.more) result = `${result}\n\nYour answer held a second action ("DO: ${p.more}"). It was NOT done: one action per answer. Send it as your next answer.`
    appendFileSync(TURNS, JSON.stringify({ turn: t, at: now(), action: p.action, arg: p.arg.slice(0, 200), body: cap(p.body, 60000), result: cap(result, 17000), seconds: Math.round((Date.now() - t0) / 1000), tokens: reply.tokens }) + '\n')
    log(`turn ${t}: ${p.action} ${p.arg.slice(0, 80)} (${reply.tokens} tokens, ${Math.round((Date.now() - t0) / 1000)} s) -> ${String(result).replace(/\s+/g, ' ').slice(0, 160)}`)
  }
  end('the turn limit was reached')
}

function status() {
  const T = turns(), count = {}; for (const x of T) count[x.action] = (count[x.action] || 0) + 1
  let alive = false; try { process.kill(Number(read(PIDF)), 0); alive = true } catch {}
  console.log(`${alive ? 'RUNNING' : 'not running'} · ${T.length} turns · ${Object.entries(count).map(([k, v]) => `${k} ${v}`).join(', ') || 'nothing yet'}`)
  console.log(`jobs: ${jobBlocks().length} written, ${[...kept()].length} kept · notes: ${existsSync(NOTES) ? readdirSync(NOTES).length : 0} · pictures: ${existsSync(path.join(GAME, 'art')) ? readdirSync(path.join(GAME, 'art')).length : 0} · report: ${existsSync(path.join(ROOT, 'report.md')) ? 'written' : 'not yet'}`)
  for (const x of T.slice(-8)) console.log(`  [${x.turn}] ${x.at.slice(11, 16)} ${x.action} ${x.arg.slice(0, 60)} -> ${String(x.result).replace(/\s+/g, ' ').slice(0, 120)}`)
}

async function play() {   // open the game for a person: its server (when it has one) and the talk relay, until Ctrl-C
  const { spawn } = await import('node:child_process'); const port = Number(args.port || 4500)
  // The relay's port may be held by a night run that ends later: keep trying until this one has it.
  const relay = () => { try { tools.serveTalk(4480).on('error', () => setTimeout(relay, 20000)) } catch { setTimeout(relay, 20000) } }; relay()
  if (!existsSync(path.join(GAME, 'server.js'))) { console.log(`this game has no server: open ${path.join(GAME, 'index.html')}`); return }
  const data = path.join(ROOT, 'play-data'); mkdirSync(data, { recursive: true })
  spawn(process.execPath, ['server.js'], { cwd: GAME, env: { ...process.env, PORT: String(port), DATA_DIR: data, TALK_URL: 'http://127.0.0.1:4480/talk' }, stdio: 'inherit' })
  console.log(`the game is at http://127.0.0.1:${port}/ (its data is kept in ${data})`)
}
if (cmd === 'run') { await run(); process.exit(0) }
else if (cmd === 'play') await play()
else if (cmd === 'status') status()
else if (cmd === 'stop') { mkdirSync(ROOT, { recursive: true }); writeFileSync(STOP, now()); console.log('the lead will be asked for its report at its next turn') }
else { console.error('usage: night.mjs run --name <name> --ask "<instruction>" [--lead inkmini|qwen] [--effort medium] [--until 07:00] [--turns 400] | status --name <name> | stop --name <name>'); process.exit(2) }
