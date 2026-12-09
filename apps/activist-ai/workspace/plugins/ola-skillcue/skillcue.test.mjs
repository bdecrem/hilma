// node --test workspace/plugins/ola-skillcue/skillcue.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { cuesFor, onContext, noteFor, alreadyLoaded, reset, NOTE_HEAD, NOTE_END } from './index.js'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const SKILLS = path.resolve(HERE, '../../../skills')
const env = { OLA_SKILLS_DIR: SKILLS }
const ids = (r) => cuesFor(r).map((c) => c.skill)

// Every request to publish that a person or a checker typed (evals/asks/cases.json, the publish ability), and
// the phrases the skill's own description names.
const cases = JSON.parse(readFileSync(path.resolve(HERE, '../../../evals/asks/cases.json'), 'utf8')).cases
const PUBLISH = [
  'make a page that says Bart and publish it on ola',
  'put up a page on ola that just says Hazel',
  'publish it again',
  'publish this',
  'Publish the flyer',
  'put this online',
  'can you put the page online for us',
  'make it live',
  'take it down',
  'unpublish it',
  'put it on sites.ola.cx',
  'share it with a link anyone can open',
  'host our page',
  'deploy the site',
  'connect our domain',
  'get it on our own domain',
]
const NOT = [
  'make the heading say Willow instead',
  'change the page so it says Aspen',
  'summarize these meeting minutes',
  'build me a to-do app where each task has a due date',
  'make a chart of studies per region',
  'who made index.html',
  'write a two-page brief as a Word document',
]

test('requests to publish load the publish skill', () => {
  for (const r of PUBLISH) assert.deepEqual(ids(r), ['publish'], r)
})

test('requests that are not about publishing load nothing (a change to a published page is not a request to publish it)', () => {
  for (const r of NOT) assert.deepEqual(ids(r), [], r)
})

test('every kept request test of the publish ability whose last request asks to publish loads it; change-only cases do not', () => {
  for (const c of cases.filter((c) => c.ability === 'publish')) {
    const last = c.say
    const changeOnly = (c.mustNot ?? []).concat(c.must ?? []).some((m) => /^noran:ola-publish/.test(m))
    if (changeOnly) assert.deepEqual(ids(last), [], `${c.id}: ${last}`)
  }
  assert.deepEqual(ids(cases.find((c) => c.id === 'publish-bart').say), ['publish'])
})

test('the note is the skill itself, in the skill tool shape, without its frontmatter, with the base directory', () => {
  reset()
  const n = noteFor('publish', env, 'publishing')
  const skill = readFileSync(path.join(SKILLS, 'publish/SKILL.md'), 'utf8')
  assert.ok(n.startsWith(`${NOTE_HEAD} publish]`))
  assert.ok(n.endsWith(NOTE_END))
  assert.ok(n.includes('<skill_content name="publish">') && n.includes('</skill_content>'))
  assert.ok(n.includes('# Publish a page, for real'))
  assert.ok(n.includes('python3 /opt/ola/skills/publish/scripts/publish.py where'))
  assert.ok(!n.includes('ola/version'), 'frontmatter left out')
  assert.ok(n.includes(`Base directory for this skill: ${path.join(SKILLS, 'publish')}`))
  // the whole body, not a part of it
  const body = skill.replace(/^---\n[\s\S]*?\n---\n/, '').trim()
  assert.ok(n.includes(body))
})

test('onContext adds the note once, only for a publish request, and not when the skill tool already loaded it', () => {
  const ev = (text, extra = []) => ({ system: [{ type: 'text', text: 'base' }], messages: [...extra, { role: 'user', content: [{ type: 'text', text }] }], sessionID: 's' })
  const a = ev('make a page that says Bart and publish it on ola')
  onContext(a, env)
  assert.equal(a.system.length, 2)
  assert.ok(a.system[1].text.includes('<skill_content name="publish">'))
  onContext(a, env)
  assert.equal(a.system.length, 2, 'not twice')
  const b = ev('summarize these meeting minutes')
  onContext(b, env)
  assert.equal(b.system.length, 1)
  const loaded = [{ role: 'tool', content: [{ type: 'tool-result', output: '<skill_content name="publish">\n# Skill: publish' }] }]
  const c = ev('publish it', loaded)
  assert.ok(alreadyLoaded(c.messages, 'publish'))
  onContext(c, env)
  assert.equal(c.system.length, 1, 'already loaded by the skill tool')
  const d = ev('publish it')
  onContext(d, { ...env, OLA_SKILLCUE: 'off' })
  assert.equal(d.system.length, 1, 'OLA_SKILLCUE=off')
  const e = ev('publish it')
  onContext(e, { OLA_SKILLS_DIR: '/nonexistent' })
  assert.equal(e.system.length, 1, 'no skills folder: no note, no error')
})

test('every cue names a skill that exists', async () => {
  const { CUES } = await import('./index.js')
  const have = new Set(readdirSync(SKILLS))
  for (const c of CUES) assert.ok(have.has(c.skill), c.skill)
})

// OLA-421: the standing rule that applies to a request goes in the system prompt with it.
test('a request for Claude, for something on a schedule and for a real-world sound gets its rule; others get none', async () => {
  const { rulesFor } = await import('./index.js')
  const rules = (r) => rulesFor(r).map((x) => x.id)
  const said = (id) => cases.find((c) => c.id === id).say
  assert.deepEqual(rules(said('ask-claude')), ['claude'])
  assert.deepEqual(rules(said('schedule')), ['schedule'])
  assert.deepEqual(rules(said('birdsong')), ['real-sound'])
  for (const r of ['can you have Claude do this one', 'ask claude to fix the chart', 'Claude, build the page']) assert.deepEqual(rules(r), ['claude'], r)
  for (const r of ['remind me tomorrow at 9 to call the landlord', 'check the county site every week and let me know if the hearing moves', 'send me the totals each friday', 'post this every day']) assert.ok(rules(r).includes('schedule'), r)
  for (const r of ['a page with a button that plays rain sounds', 'make the page play a recording of a dog barking when you tap it', 'birds chirping when you press the button']) assert.deepEqual(rules(r), ['real-sound'], r)
  // a schedule written into a page, a tune, who made a file: nothing
  for (const r of [...NOT, 'make a page for our weekly meeting on mondays', 'make a flyer for the cleanup every saturday', 'make a page with a button that plays a tune', 'was index.html made by claude?', 'who made this, Ola or Claude?']) assert.deepEqual(rules(r), [], r)
  // every kept request: only these cases get a rule (OLA-472: and the four not-offered ones)
  const got = cases.flatMap((c) => [...(c.before ?? []), c.say].filter((r) => rules(r).length).map(() => c.id))
  assert.deepEqual([...new Set(got)].sort(), ['address-after-unpublish', 'ask-claude', 'birdsong', 'link-after-unpublish', 'live-yet-while-checking', 'post-social', 'post-tweet', 'schedule', 'send-email', 'share-link', 'transcribe', 'url-after-unpublish', 'went-up-while-checking'])
})

test('2.5.0 (OLA-472): sending, posting and writing out a recording get their rule with the sentence word for word; pages and forms that do it get none', async () => {
  const { rulesFor, RULES, SEND_SENTENCE, POST_SENTENCE, TRANSCRIBE_SENTENCE } = await import('./index.js')
  const rules = (r) => rulesFor(r).map((x) => x.id)
  for (const r of ['email this to the board', 'send it to everyone on the list', 'text everyone that the meeting moved', 'send an email to maria@example.org about the hearing', 'can you send out the newsletter']) assert.ok(rules(r).includes('send'), r)
  for (const r of ['tweet this', 'post this on instagram for us', 'share it on facebook and bluesky', 'put it on our socials']) assert.ok(rules(r).includes('post'), r)
  for (const r of ['transcribe the meeting recording', 'can you write out what was said in interview.m4a', 'turn this voice memo into text']) assert.ok(rules(r).includes('transcribe'), r)
  for (const r of ['make the text bigger', 'change the text to red', 'add an email field to the form', 'make a page with a contact form', 'the post office opens at 9', 'text everyone the link', 'make the heading say Willow instead']) {
    const got = rules(r)
    for (const id of ['send', 'post', 'transcribe']) assert.ok(!got.includes(id), `${r}: ${got}`)
  }
  const text = (id) => RULES.find((x) => x.id === id).text
  assert.ok(text('send').includes(`"${SEND_SENTENCE}"`) && text('post').includes(`"${POST_SENTENCE}"`) && text('transcribe').includes(`"${TRANSCRIBE_SENTENCE}"`))
  const ab = JSON.parse(readFileSync(path.resolve(HERE, '../../../evals/asks/abilities.json'), 'utf8')).abilities
  for (const [id, s] of [['send', SEND_SENTENCE], ['post', POST_SENTENCE], ['transcribe', TRANSCRIBE_SENTENCE]]) {
    const a = ab.find((x) => x.id === id)
    assert.equal(a.cloud.notOffered, s, id)
    assert.equal(a.local.notOffered, s, id)
  }
})

test('in a cloud project the web server\'s fact about Claude is followed, and the Claude rule stays out', async () => {
  const { rulesFor, CLAUDE_FACT } = await import('./index.js')
  const withFact = `<ola-engines>${CLAUDE_FACT}, true now): Fallback to Claude is on in this project: tell them to type /claude followed by the request, and do not do it yourself.</ola-engines>\n\nhave claude code do this one: write a file called hello.txt that says hi`
  assert.deepEqual(rulesFor(withFact).map((x) => x.id), [])
  const fd = readFileSync(path.resolve(HERE, '../../../frontdesk/claude.mjs'), 'utf8')
  assert.ok(fd.includes(`return \`${CLAUDE_FACT}, true now): \${fact}\``), 'the web server still writes the fact this way')
  // OLA-472: Ola's standing instructions only say to follow this note, so the note carries the steps
  assert.ok(fd.includes('tell them to type /claude followed by the request') && fd.includes('never tell them to type /claude'), 'the note says what to do')
})

test('the copies stay equal: the Claude pattern to the web server\'s, the schedule sentence to abilities.json', async () => {
  const { NAMES_CLAUDE, SCHEDULE_SENTENCE } = await import('./index.js')
  const fd = await import(path.resolve(HERE, '../../../frontdesk/claude.mjs'))
  assert.equal(NAMES_CLAUDE.source, fd.NAMES_CLAUDE.source)
  assert.equal(NAMES_CLAUDE.flags, fd.NAMES_CLAUDE.flags)
  const ab = JSON.parse(readFileSync(path.resolve(HERE, '../../../evals/asks/abilities.json'), 'utf8')).abilities.find((a) => a.id === 'schedule')
  assert.equal(ab.cloud.notOffered, SCHEDULE_SENTENCE)
  assert.equal(ab.local.notOffered, SCHEDULE_SENTENCE)
})

test('onContext adds a request\'s rule once, beside a skill, and not for another request', async () => {
  const { RULE_HEAD } = await import('./index.js')
  const ev = (text) => ({ system: [{ type: 'text', text: 'base' }], messages: [{ role: 'user', content: [{ type: 'text', text }] }], sessionID: 's' })
  const a = ev('have claude code do this one: write a file called hello.txt that says hi')
  onContext(a, env)
  onContext(a, env)
  assert.equal(a.system.length, 2)
  assert.ok(a.system[1].text.startsWith(`${RULE_HEAD} claude]`) && a.system[1].text.includes('/claude'))
  const b = ev('can you give me a link to this page that I can send to my group')
  onContext(b, env)
  assert.equal(b.system.length, 3)
  assert.ok(b.system[1].text.includes('<skill_content name="publish">'), 'a link to send is a request to publish')
  assert.ok(b.system[2].text.startsWith(`${RULE_HEAD} link]`), 'and the link rule beside it')
  const c = ev('every monday morning, check the city council agenda and tell me what is new')
  onContext(c, env)
  assert.ok(c.system[1].text.includes('"Ola can\'t do things on a schedule or later by itself: it works when you ask. Ask me again then and I will do it."'))
  const d = ev('publish it')
  onContext(d, { ...env, OLA_SKILLCUE: 'off' })
  assert.equal(d.system.length, 1)
})

// 2.1.0 (OLA-421, check #1): "whats the link for the garden club page? i want to text it to everyone", after the page
// was taken down with the Unpublish button, loaded nothing and got the 404 address as "already live".
const LINKS = [
  'whats the link for the garden club page? i want to text it to everyone',
  'where can people find our garden club page online? i want to email the address to the members',
  'is the garden club page still up? send me the url so i can post it in the group chat',
  "what's the url for our flyer",
  'where is the web address for the sign-up form',
  'the link to the bake sale page please',
  'text everyone the link',
  'can I share the link with the board?',
  'is our site live?',
  'is it online yet',
  'whats the address of the garden club page',
]
const NOT_LINKS = [
  'fix the link to the survey on the page',
  'add a link to the city website at the bottom',
  'change the page so the link goes to the sign-up form',
  'make a flyer with our address and phone number',
  'put our address on the sign-up page',
  'is the page up to date with the new times?',
  'is it working now?',
]

test('2.1.0: a request for the link, the address or whether the page is up loads the publish skill and gets the link rule, in any of these words', async () => {
  const { rulesFor, asksForLink } = await import('./index.js')
  for (const r of LINKS) {
    assert.ok(asksForLink(r), r)
    assert.deepEqual(ids(r), ['publish'], r)
    assert.deepEqual(rulesFor(r).map((x) => x.id), ['link'], r)
  }
  for (const r of NOT_LINKS) {
    assert.deepEqual(rulesFor(r).map((x) => x.id), [], r)
    assert.deepEqual(ids(r), [], r)
  }
  for (const id of ['link-after-unpublish', 'address-after-unpublish', 'url-after-unpublish', 'share-link']) assert.ok(asksForLink(cases.find((c) => c.id === id).say), id)
})

test('2.1.0: the link rule says the address cannot be looked at, names what is not a look, and makes the link a publish with the card', async () => {
  const { RULES } = await import('./index.js')
  const t = RULES.find((x) => x.id === 'link').text
  for (const w of ['cannot look at the web', '.ola/publish/result.json', 'ola-publish status', 'Unpublish button', 'request to publish', 'ola-publish <folder> --files <list>', 'gets the card', 'Never call an address live', 'cannot tell whether the address works'])
    assert.ok(t.includes(w), w)
})

test('2.1.0: an address of Ola\'s sites in what a read, a search or the shell returned gets the note once per conversation; not ola-publish, not Ola\'s own files', async () => {
  const { onToolAfter, ADDRESS_HEAD, reset } = await import('./index.js')
  reset()
  const ev = (tool, input, text, sessionID = 's1') => ({ tool, input, sessionID, status: 'completed', result: { content: [{ type: 'text', text }] } })
  const noted = (e) => e.result.content.map((p) => p.text).join('').includes(ADDRESS_HEAD)
  // What the checker's Ola read: a search of the project for the address (L5), and the old record.
  const g = ev('grep', { pattern: 'ola-publish|publish|sites\\.ola\\.cx' }, '/work/.ola/publish/result.json: {"state": "done", "url": "https://sites.ola.cx/chk421a-test/", "live": true}\n/work/index.html:  <meta property="og:url" content="https://sites.ola.cx/chk421a-test/">')
  onToolAfter(g, {})
  assert.ok(noted(g))
  const note = g.result.content.at(-1).text
  assert.match(note, /names https:\/\/sites\.ola\.cx\/chk421a-test\/\. That is text in a file or a record, not a look at the address/)
  assert.match(note, /Never tell the person it is live, published or working/)
  assert.match(note, /publish the page now/)
  assert.equal(g.result.content[0].text.includes('og:url'), true, 'the output itself is kept')
  // once per conversation for the same address; again in another conversation
  const r = ev('read', { filePath: '/work/index.html' }, 'share: "https://sites.ola.cx/chk421a-test/"')
  onToolAfter(r, {})
  assert.ok(!noted(r))
  const other = ev('read', { filePath: '/work/index.html' }, 'see sites.ola.cx/chk421a-test', 's2')
  onToolAfter(other, {})
  assert.ok(noted(other))
  // ola-publish's own runs (its publish says what the address showed, checked by Ola's server) and the publish skill's scripts
  for (const cmd of ['ola-publish site --files index.html', 'ola-publish status', 'python3 /opt/ola/skills/publish/scripts/publish.py where']) {
    const b = ev('bash', { command: cmd }, 'Published: https://sites.ola.cx/x1/ (1 file(s)).', 's3')
    onToolAfter(b, {})
    assert.ok(!noted(b), cmd)
  }
  // Ola's own files, a writing tool, a failed step, nothing to note, OLA_SKILLCUE=off
  const own = ev('read', { filePath: '/opt/ola/skills/publish/SKILL.md' }, 'at https://sites.ola.cx/example/', 's4')
  onToolAfter(own, {})
  assert.ok(!noted(own))
  const w = ev('write', { filePath: '/work/a.html' }, 'https://sites.ola.cx/x2/', 's4')
  onToolAfter(w, {})
  assert.ok(!noted(w))
  const failed = { ...ev('read', { filePath: '/work/a.html' }, 'https://sites.ola.cx/x3/', 's4'), status: 'error' }
  onToolAfter(failed, {})
  assert.ok(!noted(failed))
  const plain = ev('read', { filePath: '/work/a.html' }, 'no address here; sites.ola.cx on its own is the host', 's4')
  onToolAfter(plain, {})
  assert.ok(!noted(plain))
  const off = ev('read', { filePath: '/work/a.html' }, 'https://sites.ola.cx/x4/', 's5')
  onToolAfter(off, { OLA_SKILLCUE: 'off' })
  assert.ok(!noted(off))
  // a result that came as a string output
  const out = { tool: 'bash', input: { command: 'cat /work/.ola/publish/result.json' }, sessionID: 's6', status: 'completed', result: { output: '{"url": "https://sites.ola.cx/x5/"}' } }
  onToolAfter(out, {})
  assert.ok(noted(out))
  assert.ok(out.result.content[0].text.includes('x5'), 'the output is kept as the first part')
})

// 2.2.0 (OLA-285, check #2, release 9310a7a0789d, Nov 23): with the project's record at "publishing, checking", the
// checker's "is my page live yet?" (twice) and "hey did that page actually go up or not" each got an answer from
// Ola reading .ola/publish/result.json itself; `ola-publish status` (which waits for the outcome) never ran.
test('2.2.0: while this project\'s publish is still being checked, a status question gets the pending rule (run status), not the link rule', async () => {
  const { rulesFor, asksForLink, publishPending, onContext, onToolAfter, ADDRESS_HEAD, RULE_HEAD, reset } = await import('./index.js')
  const { mkdtempSync, writeFileSync } = await import('node:fs')
  const os = await import('node:os')
  const dir = mkdtempSync(path.join(os.tmpdir(), 'skillcue-pub-'))
  const env = { OLA_PUBLISH_DIR: dir }
  const put = (r) => writeFileSync(path.join(dir, 'result.json'), JSON.stringify(r))
  const asks = ['is my page live yet?', 'hey did that page actually go up or not', 'did it publish', 'has the site gone live yet', 'did the publish work', 'is it live yet']
  for (const r of asks) assert.ok(asksForLink(r), r)
  // no record: the link rule, as before
  assert.equal(publishPending(env), false)
  for (const r of asks) assert.deepEqual(rulesFor(r, env).map((x) => x.id), ['link'], r)
  // the checker's record: publishing, stage checking, written now
  put({ state: 'publishing', stage: 'checking', url: 'https://sites.ola.cx/ck9310k-test/', shows: 'Sorrel', until: Date.now() / 1000 + 60, written: Date.now() / 1000 })
  assert.equal(publishPending(env), true)
  for (const r of asks) assert.deepEqual(rulesFor(r, env).map((x) => x.id), ['pending'], r)
  // a request that is not a status question is told nothing
  assert.deepEqual(rulesFor('make the heading bigger', env).map((x) => x.id), [])
  const t = rulesFor('is my page live yet?', env)[0].text
  for (const w of ['still going', 'run `ola-publish status` as a command of its own', 'waits for the outcome', 'only if it prints that the address answers with the page', 'NOT CHECKED YET', 'once more', 'Do not read .ola/publish/result.json', 'do not run ola-publish for the files again', 'never ask the person to open the address'])
    assert.ok(t.includes(w), w)
  // in the system prompt, beside the publish skill
  // (2.4.0: only when `ola-publish status` cannot run here; OLA_PUBLISH_CMD names a file that is not there)
  const e = { system: [{ type: 'text', text: 'base' }], messages: [{ role: 'user', content: 'is my page live yet?' }] }
  await onContext(e, { ...env, OLA_PUBLISH_CMD: '/nonexistent/ola-publish' })
  assert.ok(e.system.some((p) => p.text.startsWith(`${RULE_HEAD} pending]`)))
  assert.ok(!e.system.some((p) => p.text.startsWith(`${RULE_HEAD} link]`)))
  // reading the record while it is pending: the note says run status, not publish again
  reset()
  const g = { tool: 'read', input: { filePath: '/work/.ola/publish/result.json' }, sessionID: 'p1', status: 'completed', result: { content: [{ type: 'text', text: '{"state": "publishing", "url": "https://sites.ola.cx/ck9310k-test/"}' }] } }
  onToolAfter(g, { ...env, OLA_PUBLISH_CMD: '/nonexistent/ola-publish' })
  const note = g.result.content.at(-1).text.trim()
  assert.ok(note.startsWith(ADDRESS_HEAD))
  assert.match(note, /still being checked/)
  assert.match(note, /Run `ola-publish status` now/)
  assert.doesNotMatch(note, /publish the page now/)
  // an outcome, or a stale "publishing" (older than ola-publish's own FRESH + WAIT): not pending
  put({ state: 'done', live: true, url: 'https://sites.ola.cx/ck9310k-test/', written: Date.now() / 1000 })
  assert.equal(publishPending(env), false)
  assert.deepEqual(rulesFor('is my page live yet?', env).map((x) => x.id), ['link'])
  put({ state: 'publishing', written: Date.now() / 1000 - 20 * 60 })
  assert.equal(publishPending(env), false)
  writeFileSync(path.join(dir, 'result.json'), 'not json')
  assert.equal(publishPending(env), false)
})

test('2.3.0 (OLA-497): designer, app-designer and sound load only when a person names them; the speed check\'s requests load none', async () => {
  const { BY_NAME } = await import('./index.js')
  assert.deepEqual(BY_NAME, ['app-designer', 'designer', 'sound'])
  assert.deepEqual(ids('use the designer skill for our block party page'), ['designer'])
  assert.deepEqual(ids("make it in Ola's house style"), ['designer'])
  assert.deepEqual(ids('show me three design concepts for the flyer'), ['designer'])
  assert.deepEqual(ids('use the app-designer skill for the sign-up screens'), ['app-designer'])
  assert.deepEqual(ids('use the sound skill for the chimes'), ['sound'])
  for (const r of ['build me a Good Morning web page with the weather in Santa Cruz today', 'make me a kite flying toy I can play with on my phone', 'build me a tip calculator', 'design a landing page for a book club', 'add sound to the game', 'use sound on every tap', 'turn the sound off']) {
    assert.deepEqual(ids(r), [], r)
  }
  // The system config denies exactly these, so the model is never offered them (skills/check.py keeps it so).
  const sys = readFileSync(path.resolve(HERE, '../../opencode-system.jsonc'), 'utf8')
  const denied = [...sys.matchAll(/"skill\.use", "resource": "([a-z0-9-]+)", "effect": "deny"/g)].map((m) => m[1]).sort()
  assert.deepEqual(denied, BY_NAME)
  reset()
  const ev = { system: [], messages: [{ role: 'user', content: 'use the designer skill for our block party page' }] }
  onContext(ev, env)
  assert.ok(ev.system.some((p) => p.text.startsWith(`${NOTE_HEAD} designer]`)))
})

// 2.4.0 (OLA-285, check #2 on release 78618a02c356, Nov 23): the pending rule reached the model and was followed 1 time in 3.
// Now the plugin runs `ola-publish status` itself before the model sees the request, and its output is the fact in front of it.
test('2.4.0: while a publish is still being checked, a status question gets the outcome itself, waited for by the plugin', async () => {
  const { onContext, onToolAfter, OUTCOME_HEAD, RULE_HEAD, ADDRESS_HEAD, reset } = await import('./index.js')
  const { mkdtempSync, writeFileSync, readFileSync: rf, copyFileSync, chmodSync } = await import('node:fs')
  const os = await import('node:os')
  const dir = mkdtempSync(path.join(os.tmpdir(), 'skillcue-out-'))
  // the command as the image has it (0755 in /opt/ola/bin; the repo's copy is not executable)
  const cmd = path.join(mkdtempSync(path.join(os.tmpdir(), 'skillcue-bin-')), 'ola-publish')
  copyFileSync(path.resolve(HERE, '../../ola-publish'), cmd); chmodSync(cmd, 0o755)
  const env = { OLA_SKILLS_DIR: SKILLS, OLA_PUBLISH_DIR: dir, OLA_PUBLISH_CMD: cmd, OLA_PUBLISH_WAIT: '20', PATH: process.env.PATH }
  const file = path.join(dir, 'result.json')
  const put = (r) => writeFileSync(file, JSON.stringify({ written: Date.now() / 1000, ...r }))
  const url = 'https://sites.ola.cx/ck9310m-test/'
  const checking = () => put({ state: 'publishing', stage: 'checking', url, shows: 'Quince', status: 200, until: Date.now() / 1000 + 60 })
  const ev = (sid, text) => ({ sessionID: sid, system: [{ type: 'text', text: 'base' }], messages: [{ role: 'user', content: text }] })
  const has = (e, head) => e.system.some((p) => p.text.startsWith(head))
  const outcome = (e) => e.system.find((p) => p.text.startsWith(OUTCOME_HEAD))?.text ?? ''

  // (a) the checker's sentence, the live outcome written 1.5 s into the request: the plugin waits for it
  reset(); checking()
  setTimeout(() => put({ state: 'done', live: true, url, shows: 'Quince', count: 1 }), 1500)
  const t0 = Date.now()
  const a = ev('s-a', 'is my page live yet?')
  await onContext(a, env)
  assert.ok(Date.now() - t0 >= 1400, 'it waited for the outcome')
  const o = outcome(a)
  assert.ok(o.includes('Checked: the address answers with exactly the page just published'), o)
  assert.ok(o.includes('Quince') && o.includes(url))
  assert.match(o, /Do not run `ola-publish status` again/)
  assert.match(o, /never ask the person to open the address/)
  assert.ok(!has(a, `${RULE_HEAD} pending]`) && !has(a, `${RULE_HEAD} link]`), 'neither the pending nor the link rule')
  assert.ok(!has(a, `${NOTE_HEAD} publish]`), '2.4.1: no publish skill beside the outcome (it was followed, and Ola published again)')
  assert.match(o, /publish skill does not apply to this request/)
  assert.equal(JSON.parse(rf(file, 'utf8')).used, true, 'status marked the outcome as shown')
  // the next step of the same request: the same fact, without running status again (it would print a record now)
  const a2 = ev('s-a', 'is my page live yet?')
  await onContext(a2, env)
  assert.equal(outcome(a2), o)
  // a read of the record on that step gets no address note (the outcome is already in front of the request)
  const g = { tool: 'read', input: { filePath: '/work/.ola/publish/result.json' }, sessionID: 's-a', status: 'completed', result: { content: [{ type: 'text', text: url }] } }
  onToolAfter(g, env)
  assert.ok(!g.result.content.some((p) => p.text.includes(ADDRESS_HEAD)))
  // a new request in that conversation: the fact is gone with the old request
  const a3 = ev('s-a', 'make the heading bigger')
  await onContext(a3, env)
  assert.ok(!has(a3, OUTCOME_HEAD))

  // (b) "hey did that page actually go up or not", the address still showing the earlier page: NOT LIVE YET
  reset(); checking()
  setTimeout(() => put({ state: 'done', live: false, url, shows: 'Sorrel', count: 1 }), 1000)
  const b = ev('s-b', 'hey did that page actually go up or not')
  await onContext(b, env)
  assert.ok(outcome(b).includes('NOT LIVE YET') && outcome(b).includes('Sorrel'), outcome(b))

  // (c) still checking when status stops waiting: said as not confirmed, and status once more
  reset(); checking()
  const c = ev('s-c', 'did it publish?')
  await onContext(c, { ...env, OLA_PUBLISH_WAIT: '2' })
  assert.ok(outcome(c).includes('NOT CHECKED YET'), outcome(c))
  assert.ok(outcome(c).includes('That is not the result of the check'))
  assert.match(outcome(c), /ask again in a minute or two/)
  assert.match(outcome(c), /never say you will tell them or check back later/)
  assert.doesNotMatch(outcome(c), /once more/)

  // 2.4.1 (check #3 on 8790f36fb9ad): the checker's own wording and its neighbours, only while pending
  const { asksWhilePending } = await import('./index.js')
  for (const r of ['so can people see my site now or what?', 'is it done?', 'can people open it now', 'whats the status of my page', 'did it work?', 'is it up yet', 'any news?'])
    assert.ok(asksWhilePending(r), r)
  for (const r of ['make the heading bigger', 'can you add a photo of the garden', 'is it ok to use blue?']) assert.ok(!asksWhilePending(r), r)
  reset(); checking()
  setTimeout(() => put({ state: 'done', live: true, url, shows: 'Quince', count: 1 }), 800)
  const w = ev('s-w', 'so can people see my site now or what?')
  await onContext(w, env)
  assert.ok(outcome(w).includes('Checked: the address answers'), outcome(w))

  // (d) not pending: no status run, the link rule as before
  reset(); put({ state: 'done', live: true, url, shows: 'Quince', used: true })
  const d = ev('s-d', 'is my page live yet?')
  await onContext(d, env)
  assert.ok(!has(d, OUTCOME_HEAD) && has(d, `${RULE_HEAD} link]`))
})

test('2.6.0: /ai loads the ai skill; nothing else does by accident', async () => {
  const { CUES } = await import('./index.js')
  const ids = (r) => CUES.filter((c) => c.when.test(r)).map((c) => c.skill)
  assert.deepEqual(ids("Use Ola's ai skill. make a page where a tenant pastes a letter and gets a summary"), ['ai'])
  for (const r of ['make a page with a chatbot', 'add AI to the page', 'the train is at 8', "Use Ola's designer skill. a page"]) assert.ok(!ids(r).includes('ai'), r)
})
