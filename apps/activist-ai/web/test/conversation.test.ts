// Replays recorded opencode 2.3.0 events (scripts/record-events.mjs) through the drawer's
// reducer and checks what a person would read. Run: npm test (Node 23.6+ strips the types).
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { applyEvent, emptyConversation, LOST_IN_RESTART, mergeResync, runSummary, startTurn, switchOf, turnsFromMessages } from '../src/lib/conversation.ts'
import { describeCommand, describeTool, handoffPrompt, nudgeOf, precheck, quotaProblem, runProblem, stepProblem, shortPath, STRETCH_CHECKS, STRETCH_WHY, testOutcome } from '../src/lib/steps.ts'

function replay(file: string) {
  const lines = readFileSync(new URL(`./fixtures/${file}`, import.meta.url), 'utf8').trim().split('\n').map((l) => JSON.parse(l))
  const created = lines.find((e) => e.type === 'session.created')
  const state = emptyConversation()
  state.sessionID = created.data.sessionID
  const request = lines.find((e) => e.type === '(message.list)').data.data.find((m: any) => m.type === 'user').text
  startTurn(state, request, created.created)
  const approvals: string[] = []
  for (const ev of lines) {
    applyEvent(state, ev)
    if (ev.type === 'permission.asked') approvals.push(state.approval!.title)
  }
  return { state, approvals, messages: lines.find((e) => e.type === '(message.list)').data.data }
}

test('a scripted run reads as plain steps, with two approvals and an answer', () => {
  const { state, approvals } = replay('fake-ask.jsonl')
  const turn = state.turns[0]
  assert.equal(turn.status, 'done')
  assert.deepEqual(
    turn.steps.map((s) => `${s.verb}${s.object ? ` ${s.object}` : ''}`),
    ['Looked through the project folder', 'Read survey.csv', 'Ran a short program', 'Wrote rows.md'],
  )
  assert.ok(turn.steps.every((s) => s.status === 'done'))
  assert.equal(turn.steps[2].result, 'printed 56')
  assert.match(turn.steps[2].detail.input, /python3 -c/)
  assert.deepEqual(approvals, ['Ola wants to run code on its computer', 'Ola wants to write a file'])
  assert.equal(state.approval, null)
  assert.match(turn.answer, /there are 56/)
  assert.match(runSummary(turn), /^Worked for \d+ s · 4 steps · changed 1 file$/)
})

test('a real GLM run on Together: absolute paths become file names', () => {
  const { state } = replay('glm-ask.jsonl')
  const turn = state.turns[0]
  assert.equal(turn.status, 'done')
  const said = turn.steps.map((s) => `${s.verb}${s.object ? ` ${s.object}` : ''}`)
  assert.deepEqual(said, ['Looked for survey.csv', 'Ran a short program', 'Wrote rows.md', 'Read survey.csv'])
  assert.ok(!said.join(' ').includes('/var/'), 'no machine paths in the words')
  assert.match(turn.answer, /56/)
})

test('the stored history rebuilds the same turn', () => {
  const { messages } = replay('glm-ask.jsonl')
  const turns = turnsFromMessages(messages, null)
  assert.equal(turns.length, 1)
  assert.equal(turns[0].status, 'done')
  assert.equal(turns[0].steps.length, 4)
  assert.equal(turns[0].steps[1].verb, 'Ran a short program')
  assert.match(turns[0].answer, /56/)
})

test('a tab that watched the run and one that loaded it later say the same "Worked for" (OLA-87)', () => {
  for (const file of ['fake-ask.jsonl', 'glm-ask.jsonl']) {
    const { state, messages } = replay(file)
    // The page that sent it started its clock earlier than Ola's computer received it.
    const live = state.turns[0]
    const loaded = turnsFromMessages(messages, null)[0]
    assert.equal(live.at, loaded.at, file)
    assert.equal(live.ended, loaded.ended, file)
    assert.equal(runSummary(live), runSummary(loaded), file)
  }
})

test('events for another session change nothing', () => {
  const state = emptyConversation()
  state.sessionID = 'ses_a'
  startTurn(state, 'hello')
  assert.equal(applyEvent(state, { type: 'session.execution.succeeded', data: { sessionID: 'ses_b' } }), false)
  assert.equal(state.turns[0].status, 'sending')
})

test('a failed run and a rejected approval are said out loud', () => {
  const state = emptyConversation()
  state.sessionID = 's'
  startTurn(state, 'x', 0)
  applyEvent(state, { type: 'session.tool.input.started', created: 1, data: { sessionID: 's', id: 't1', name: 'shell' } })
  applyEvent(state, { type: 'session.tool.called', created: 2, data: { sessionID: 's', id: 't1', input: { command: 'rm -rf data' } } })
  applyEvent(state, { type: 'permission.asked', created: 3, data: { sessionID: 's', id: 'p1', action: 'shell', resources: ['rm -rf data'], source: { id: 't1' } } })
  assert.equal(state.turns[0].steps[0].status, 'waiting')
  applyEvent(state, { type: 'permission.replied', created: 4, data: { sessionID: 's', requestID: 'p1', reply: 'reject' } })
  assert.equal(state.turns[0].steps[0].status, 'failed')
  assert.match(state.turns[0].steps[0].error!, /You said no/)
  applyEvent(state, { type: 'session.execution.failed', created: 5, data: { sessionID: 's', error: { type: 'provider', message: 'upstream 400', status: 400 } } })
  assert.equal(state.turns[0].status, 'failed')
  assert.match(state.turns[0].error!.text, /could not take this request/)
})

test('a question from Ola (opencode raises a form) waits on its step, and the answer lets the run go on', () => {
  const state = emptyConversation()
  state.sessionID = 's'
  startTurn(state, 'Make a page, ask me which one', 1)
  applyEvent(state, { type: 'session.tool.input.started', created: 2, data: { sessionID: 's', id: 'call_q', name: 'question' } })
  applyEvent(state, { type: 'session.tool.called', created: 3, data: { sessionID: 's', id: 'call_q', input: { questions: [{ question: 'Which town?', header: 'Town', options: [{ label: 'A', description: 'a' }] }] } } })
  // The form carries its session inside it, not at the top of the event.
  applyEvent(state, { type: 'form.created', created: 4, data: { form: { id: 'frm_1', sessionID: 's', title: 'Questions', metadata: { kind: 'question', tool: { id: 'call_q' } }, fields: [{ key: 'q0', title: 'Town', description: 'Which town?', type: 'string', options: [{ value: 'A', label: 'A', description: 'a' }], custom: true }] } } })
  assert.equal(state.question?.id, 'frm_1')
  assert.equal(state.question?.fields[0].text, 'Which town?')
  assert.deepEqual(state.question?.fields[0].options.map((o) => o.label), ['A'])
  assert.equal(state.turns[0].steps[0].status, 'waiting')
  assert.equal(`${state.turns[0].steps[0].verb} ${state.turns[0].steps[0].object}`, 'Asked you Which town?')
  // Another session's form is not ours.
  applyEvent(state, { type: 'form.created', created: 5, data: { form: { id: 'frm_2', sessionID: 'other', fields: [{ key: 'q0', type: 'string' }] } } })
  assert.equal(state.question?.id, 'frm_1')
  applyEvent(state, { type: 'form.replied', created: 6, data: { id: 'frm_1', sessionID: 's', answer: { q0: 'A' } } })
  assert.equal(state.question, null)
  assert.equal(state.turns[0].steps[0].status, 'running')
})

test('words for common commands and tools', () => {
  assert.equal(describeCommand('python3 clean.py --in survey.csv').object, 'clean.py')
  assert.equal(describeCommand("python3 -c 'print(1)'").verb, 'Ran a short program')
  assert.equal(describeCommand('wc -l survey.csv').verb, 'Counted the lines in')
  // Ola's own commands are said as what they do, never by name (first-user pass: "Ran ola-page").
  assert.deepEqual(describeCommand('ola-page index.html --width 390 --out shot.png'), { icon: 'check', verb: 'Looked at how the page shows', object: 'index.html' })
  // OLA-474: the agent's own checks of its code.
  assert.deepEqual(describeCommand('ola-test calc.js calc.test.js'), { icon: 'check', verb: 'Tested', object: 'calc.js' })
  assert.deepEqual(describeCommand('ola-test --all'), { icon: 'check', verb: 'Tested', object: 'its work' }, 'no file named')
  // The checker's real shapes on the live server (chk479-b): a test after cd, after a heredoc, in a chain.
  const heredoc = `cd /work && cat > dbg3.test.js <<'EOF'\nconst g = evaluateGrid([['=IF(1>0,"yes","no")']]);\nconsole.log('grid:', JSON.stringify(g[0][0]));\nEOF\nola-test sheet.js dbg3.test.js 2>&1 | tail -10`
  assert.deepEqual(describeCommand(heredoc), { icon: 'check', verb: 'Tested', object: 'sheet.js' })
  assert.deepEqual(describeCommand(`cd /work && cat > /tmp/opencode/dbg.test.js <<'EOF'\nconsole.log('x; y');\nEOF\nmkdir -p /tmp/opencode && cp /tmp/opencode/dbg.test.js ./dbg.test.js && ola-test sheet.js dbg.test.js 2>&1 | tail -10`).verb, 'Tested')
  assert.deepEqual(describeCommand('cd /work; ola-test'), { icon: 'check', verb: 'Tested', object: 'its work' })
  assert.deepEqual(describeCommand('cd /work && sed -n 268,285p sheet.js'), { icon: 'run', verb: 'Ran a short program', object: '' }, 'cd and one command reads as the command')
  assert.equal(describeCommand('cd /work && cat fonts/fonts.css && head -60 base.css').verb, 'Ran', 'cd and two commands stays as it was')
  assert.equal(describeCommand('/opt/ola/bin/ola-ocr --pages 2 scans/study-3.pdf').object, 'study-3.pdf')
  assert.equal(describeCommand('ola-translate ley.md --to en').verb, 'Translated')
  assert.equal(describeCommand('ola-something-new x').verb, 'Used one of Ola’s tools')
  assert.equal(describeCommand('ola-batch propose spec.json').verb, 'Wrote down a job')
  assert.equal(describeCommand('ola-batch status').verb, 'Checked on the job')
  assert.equal(describeCommand('sleep 20').verb, 'Waited')
  for (const c of ['ola-page a.html --out s.png', 'ola-see chart.png', 'ola-draw "a cat"', 'ola-batch start', 'ola-unzip lib.zip'])
    assert.ok(!/ola-/.test(`${describeCommand(c).verb} ${describeCommand(c).object}`), c)
  assert.equal(describeCommand("awk 'END{print NR}' survey.csv").verb, 'Ran a short program')
  assert.equal(describeCommand('sort -u names.txt').object, 'sort')
  assert.equal(describeTool('grep', { pattern: 'eviction' }, null).object, '“eviction”')
  assert.equal(describeTool('mystery', {}, null).verb, 'Used')
  assert.equal(shortPath('/w/x/notes/a.md', '/w/x'), 'notes/a.md')
  // The allowance used up, in plain words with the day it starts again (OLA-205).
  const quota = runProblem({ status: 429, message: 'insufficient_quota' }).text
  assert.match(quota, /^Your weekly allowance of Ola's model is used up\. It starts again (on|at the start of) [A-Z][a-z]+day, [A-Z][a-z]+ \d{1,2}/)
  assert.doesNotMatch(quota, /gateway|setting|raise|Bart|token|share/i)
  const proj = runProblem({ status: 429, message: "This project's weekly allowance of Ola's model is used up. It starts again on Sunday, November 22, at 4 pm Pacific time." }).text
  assert.match(proj, /^This project's weekly allowance/)
  const old = quotaProblem("this week's quota of 100 tokens is used up; it resets at 2026-11-23T00:00:00.000Z")
  const local = new Date('2026-11-23T00:00:00.000Z')
  assert.match(old, /^This project's weekly allowance of Ola's model is used up\. It starts again (on|at the start of) /)
  assert.ok(old.includes(local.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })), old)
  // No instant in the message: the next Monday 00:00 UTC after now.
  assert.ok(quotaProblem('insufficient_quota', Date.parse('2026-11-19T12:00:00Z')).includes(new Date('2026-11-23T00:00:00Z').toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })))
})

test('before a run, the stretch checks fire only on far-too-large named files and long multi-part builds', () => {
  const files = [{ path: 'survey.csv', size: 40_000 }, { path: 'archive/minutes-2019-2026.txt', size: 3 * 1024 * 1024 }, { path: 'scan.pdf', size: 90 * 1024 * 1024 }]
  assert.equal(precheck('How many people answered survey.csv?', files), null)
  assert.equal(precheck('Summarize minutes-2019-2026.txt by year', files), 'big_files', 'a 3 MiB text file is ~6 contexts')
  assert.equal(precheck('What is in scan.pdf?', files), null, 'a PDF’s bytes are not its words')
  assert.equal(precheck('Summarize minutes-2019-2026.txt', [{ path: 'archive/minutes-2019-2026.txt', size: 1024 * 1024 }]), null, 'one MiB is two contexts: not "far larger"')
  const parts = Array.from({ length: 8 }, (_, i) => `${i + 1}. a page about part ${i + 1} of our campaign, with its own photo, sources and a short summary`).join('\n')
  const long = `Build a website for the campaign with:\n${parts}\nMake it readable on a phone, with large type, and write the words in a plain, warm voice for new members.`
  assert.ok(long.length >= STRETCH_CHECKS.buildMinChars)
  assert.equal(precheck(long, []), 'long_build')
  assert.equal(precheck(parts.split('\n').slice(0, 7).join('\n') + '\n' + 'x'.repeat(900) + ' build it', []), null, 'seven parts are not many')
})

test('the simple confidence check: many documents, or design, before a run (OLA-144)', () => {
  const docs = Array.from({ length: 24 }, (_, i) => ({ path: `reports/report-${i + 1}.pdf`, size: 200_000 }))
  assert.equal(precheck('Go through every report and list the landlords named in each', docs), 'many_files')
  assert.equal(precheck('Summarize all the PDFs', docs), 'many_files')
  assert.equal(precheck('Summarize all the PDFs', docs.slice(0, 19)), null, 'nineteen documents are not many')
  assert.equal(precheck('Tell me about the reports from every landlord meeting we held this year, in order, please', docs.slice(0, 5)), null)
  const eight = docs.slice(0, 8).map((f) => f.path.split('/').pop()).join(', ')
  assert.equal(precheck(`Compare ${eight}`, docs.slice(0, 8)), 'many_files', 'eight files named')
  assert.equal(precheck('Compare report-1.pdf and report-2.pdf', docs), null, 'two files named')
  // OLA-168: design goes to the design model, so no card before a design run; the check stays, switched off.
  assert.equal(precheck('Design a landing page for the tenants’ union', []), null)
  assert.equal(precheck('Design a landing page for the tenants’ union', [], { ...STRETCH_CHECKS, designBeforeRun: true }), 'design')
  assert.equal(precheck('Make a poster for the block party on Saturday', []), null)
  assert.equal(precheck('Build me a personal homepage', []), null)
  assert.equal(precheck('What does the design of this survey miss?', []), null, 'asked about, not asked to make')
  assert.equal(precheck('Count the rows in survey.csv', []), null)
  assert.equal(precheck('Make a chart of answers by city', []), null)
  assert.match(STRETCH_WHY.many_files, /many documents/)
  assert.match(STRETCH_WHY.design, /Design/)
})

test('a step by the hosted open model marks the turn; so does its stored message', () => {
  const state = emptyConversation()
  state.sessionID = 'ses_1'
  const turn = startTurn(state, 'hi', 1)
  applyEvent(state, { type: 'session.step.started', data: { sessionID: 'ses_1', model: { id: 'general', providerID: 'ola' } } })
  assert.equal(turn.engine, undefined)
  applyEvent(state, { type: 'session.step.started', data: { sessionID: 'ses_1', model: { id: 'hosted', providerID: 'ola' } } })
  assert.equal(state.turns[0].engine, 'hosted')
  const turns = turnsFromMessages([{ type: 'user', id: 'u1', text: 'hi', time: { created: 1 } }, { type: 'assistant', model: { id: 'hosted', providerID: 'ola' }, content: [{ type: 'text', text: 'hello' }], time: { created: 2 } }], null)
  assert.equal(turns[0].engine, 'hosted')
})

test('a failed step is said in plain words; the machine’s message stays under Show details', () => {
  const p = stepProblem({ message: 'ripgrep execution failed' })
  assert.equal(p.text, 'This step did not work. Ola can try another way.')
  assert.equal(p.detail, 'ripgrep execution failed')
})

test('OLA-489: a request that waited for a place is judged from when it went, not when it was typed', () => {
  const s = emptyConversation()
  const t0 = 1_800_000_000_000
  startTurn(s, 'Say hello', t0)
  // Still waiting for a place 6 min later (the note is up): a resync as the project opens keeps it.
  s.turns[0].notice = 'Ola’s computer is running as many projects as it can just now, so this waits here.'
  assert.equal(mergeResync(s.turns, [], t0 + 6 * 60_000)[0].status, 'sending')
  // It went at 6 min: a resync 3 s later keeps it; the computer's copy 1 s after it went wins.
  s.turns[0].notice = null
  s.turns[0].sent = t0 + 6 * 60_000
  assert.equal(mergeResync(s.turns, [], t0 + 6 * 60_000 + 3000)[0].status, 'sending')
  const server = [{ ...s.turns[0], id: 'msg_1', status: 'working' as const, at: t0 + 6 * 60_000 + 1000, sent: undefined }]
  const merged = mergeResync(s.turns, server, t0 + 6 * 60_000 + 30_000)
  assert.deepEqual(merged.map((t) => [t.id, t.status]), [['msg_1', 'working']])
})

test('a request the computer lost in a restart stays on the page, said plainly (first-user pass, B12)', () => {
  const s = emptyConversation()
  const t0 = 1_800_000_000_000
  startTurn(s, 'How many households came?', t0)
  // The computer has nothing of it after the reconnect: kept, failed, with the sentence.
  const merged = mergeResync(s.turns, [], t0 + 30_000)
  assert.equal(merged.length, 1)
  assert.equal(merged[0].status, 'failed')
  assert.equal(merged[0].error?.text, LOST_IN_RESTART)
  // Sent a moment ago: kept as it is, not failed yet.
  assert.equal(mergeResync(s.turns, [], t0 + 3000)[0].status, 'sending')
  // The computer has it: its version wins, nothing doubled.
  const server = [{ ...s.turns[0], id: 'msg_1', status: 'working' as const, at: t0 + 400 }]
  const both = mergeResync(s.turns, server, t0 + 30_000)
  assert.equal(both.length, 1)
  assert.equal(both[0].id, 'msg_1')
  // Only requests newer than the last one the computer has are carried over.
  const old = { ...s.turns[0], request: 'Older question', at: t0 - 60_000, status: 'done' as const }
  assert.equal(mergeResync([old], server, t0 + 30_000).length, 1)
})

test('OLA-94: a request sent as the front desk restarts is not failed by the reconnect that crossed it', () => {
  const s = emptyConversation()
  const t0 = 1_800_000_000_000
  // The stream reopened and asked for the list at t0; the request went 40 ms later, and its events
  // made the turn working before the list (taken without it) came back.
  startTurn(s, 'In one line: how long should a first meeting last?', t0 + 40)
  s.turns[0].status = 'working'
  const merged = mergeResync(s.turns, [], t0 + 900, t0)
  assert.equal(merged.length, 1)
  assert.equal(merged[0].status, 'working')
  assert.equal(merged[0].error, null)
  // Working a moment ago, list asked for after it went: still kept.
  assert.equal(mergeResync(s.turns, [], t0 + 5000, t0 + 3000)[0].status, 'working')
  // Long after, the computer still without it: said plainly, as before.
  assert.equal(mergeResync(s.turns, [], t0 + 60_000, t0 + 59_000)[0].error?.text, LOST_IN_RESTART)
})

test('a switch (OLA-157): a fallback right after a cheaper engine had the last turn, with that turn’s message id when the page has one', () => {
  const t = (id: string, engine?: 'claude' | 'hosted') => ({ id, request: 'r', at: 0, status: 'done', steps: [], answer: '', notes: [], error: null, notice: null, ended: 1, ...(engine ? { engine } : {}) }) as any
  assert.equal(switchOf([], 'claude'), null, 'nothing before it')
  assert.deepEqual(switchOf([t('msg_a1')], 'claude'), { switchedFrom: 'ola', fromMessage: 'msg_a1' })
  assert.deepEqual(switchOf([t('msg_a1')], 'hosted'), { switchedFrom: 'ola', fromMessage: 'msg_a1' })
  assert.deepEqual(switchOf([t('msg_a1'), t('local-1763600000', 'hosted')], 'claude'), { switchedFrom: 'hosted' }, 'a turn the page has no id for: no id')
  assert.deepEqual(switchOf([t('local-1763600000')], 'claude'), { switchedFrom: 'ola' })
  assert.equal(switchOf([t('claude-1', 'claude')], 'claude'), null, 'Claude again')
  assert.equal(switchOf([t('claude-1', 'claude')], 'hosted'), null, 'down the ladder')
  assert.equal(switchOf([t('x', 'hosted')], 'hosted'), null, 'the same engine')
})

// OLA-250, Nov 22 (the Mac app, the same fold as here): a question for a step that had already run
// came up as a card, the step was shown as "did not finish", and the card could not be answered.
test('a question for a step that ended is no card, and a card goes when its step or the run ends', () => {
  const live = 'python3 /opt/ola/skills/publish/scripts/publish.py live https://sites.ola.cx/bart/ --expect site 2>&1'
  const s = 's'
  const state = emptyConversation()
  state.sessionID = s
  // Read through a function: assert.equal narrows a property it was given to null for the type checker.
  const card = () => state.approval
  startTurn(state, 'publish it again', 1)
  applyEvent(state, { type: 'session.execution.started', created: 2, data: { sessionID: s } })
  applyEvent(state, { type: 'session.tool.input.started', created: 3, data: { sessionID: s, id: 't1', name: 'shell' } })
  applyEvent(state, { type: 'session.tool.called', created: 3, data: { sessionID: s, id: 't1', input: { command: live } } })
  applyEvent(state, { type: 'session.tool.success', created: 4, data: { sessionID: s, id: 't1', content: [{ type: 'text', text: 'live' }], metadata: { exit: 0 } } })
  // The late copy of its question.
  applyEvent(state, { type: 'permission.asked', created: 5, data: { sessionID: s, id: 'p1', action: 'shell', resources: [live], source: { id: 't1' } } })
  assert.equal(card(), null, 'a card for a step that already ran')
  assert.equal(state.turns[0].steps[0].status, 'done')

  // A card in its time goes when its step ends.
  applyEvent(state, { type: 'session.tool.input.started', created: 6, data: { sessionID: s, id: 't2', name: 'shell' } })
  applyEvent(state, { type: 'session.tool.called', created: 6, data: { sessionID: s, id: 't2', input: { command: 'ls' } } })
  applyEvent(state, { type: 'permission.asked', created: 7, data: { sessionID: s, id: 'p2', action: 'shell', resources: ['ls'], source: { id: 't2' } } })
  assert.equal(card()?.id, 'p2')
  applyEvent(state, { type: 'session.tool.success', created: 8, data: { sessionID: s, id: 't2', content: [], metadata: { exit: 0 } } })
  assert.equal(card(), null, 'the step ran: its card is over')

  // One still up when the run ends goes with it.
  applyEvent(state, { type: 'session.tool.input.started', created: 9, data: { sessionID: s, id: 't3', name: 'shell' } })
  applyEvent(state, { type: 'permission.asked', created: 9, data: { sessionID: s, id: 'p3', action: 'shell', resources: ['ls'], source: { id: 't3' } } })
  applyEvent(state, { type: 'session.execution.succeeded', created: 10, data: { sessionID: s } })
  assert.equal(card(), null, 'the run ended with a card still up')
  assert.equal(state.turns[0].status, 'done')
  assert.equal(state.turns[0].steps[0].status, 'done', 'a step that ran is shown as "did not finish"')
})

test('OLA-474: what counts as a test run, and whether it passed', () => {
  const sh = (command: string, status = 'done', output = '') => ({ tool: 'shell', status, detail: { input: command, output } })
  assert.equal(testOutcome(sh('ola-test calc.js calc.test.js')), 'passed')
  assert.equal(testOutcome(sh('ola-test calc.js calc.test.js', 'failed')), 'failed')
  assert.equal(testOutcome(sh('/opt/ola/bin/ola-test index.html t.js')), 'passed')
  assert.equal(testOutcome(sh('cat calc.test.js')), null, 'reading a test file is not a test')
  assert.equal(testOutcome(sh('ola-page index.html --out .shots/a.png')), null, 'looking at a page is not a test')
  assert.equal(testOutcome(sh('ls -la /work && which ola-test ola-page')), null, 'naming ola-test is not running it (chk479-b)')
  assert.equal(testOutcome(sh('cat /opt/ola/bin/ola-test')), null)
  assert.equal(testOutcome(sh(`cat > t.py <<'EOF'\nimport unittest\nEOF`)), null, 'the words of a heredoc are not a command')
  // chk479-b: the exit code of `ola-test … | tail` is tail's, so the summary line decides.
  const piped = `cd /work && cat > t.test.js <<'EOF'\ncheck('a', 1, 1)\nEOF\nola-test sheet.js t.test.js 2>&1 | tail -10`
  assert.equal(testOutcome(sh(piped, 'done', '3 passed, 0 failed\n')), 'passed')
  assert.equal(testOutcome(sh(piped, 'done', 'ola-test: ran sheet.js\n  ERROR: sheet.js line 482\n0 passed, 0 failed, 1 error\n')), 'failed')
  assert.equal(testOutcome(sh(piped, 'done', '  no check ran\n0 passed, 0 failed\n')), 'failed', 'no check ran')
})

test('OLA-504: an older conversation with OLA-479\'s nudge and finish turns opens with them as Ola\'s lines, no marker shown', () => {
  const nudge = '<ola-nudge>From Ola, not the person: this request computes, and no test of its logic has run. Write 8 to 10 cases with the answers you expect to a test file, run them with ola-test, fix what fails (at most three rounds), then hand it over and say how many cases passed.'
  const finish = '<ola-nudge>From Ola, not the person: the person chose not to hand this request to a bigger model. Finish it as well as you can, then say plainly in your answer what does not work or was not tested.'
  assert.deepEqual(nudgeOf('make a calculator'), { request: 'make a calculator', nudge: false })
  const turns = turnsFromMessages([
    { id: 'u1', type: 'user', text: 'make a tip calculator', time: { created: 1 } },
    { id: 'a1', type: 'assistant', finish: 'length', content: [], time: { created: 2 } },
    { id: 'u2', type: 'user', text: nudge, time: { created: 3 } },
    { id: 'u3', type: 'user', text: finish, time: { created: 4 } },
  ], null)
  assert.equal(turns[0].nudge, undefined)
  assert.deepEqual([turns[1].nudge, turns[1].request], [true, 'Ola asked its model to run a test of the logic before handing it over.'])
  assert.deepEqual([turns[2].nudge, turns[2].request], [true, 'Ola asked its model to finish as well as it can and to say plainly what it could not check.'])
  for (const t of turns) assert.ok(!t.request.includes('<ola-'), t.request)
})

test('OLA-488: a test run whose own last line fails reads as a failed step, though the command exited 0', () => {
  const s = 'ses_488'
  const state = emptyConversation()
  state.sessionID = s
  startTurn(state, 'Build a tiny spreadsheet', 1)
  const run = (id: string, output: string, at: number) => {
    applyEvent(state, { type: 'session.tool.input.started', created: at, data: { sessionID: s, id, name: 'shell' } })
    applyEvent(state, { type: 'session.tool.called', created: at, data: { sessionID: s, id, input: { command: 'cd /work && ola-test calc.js calc.test.js 2>&1 | tail -5' } } })
    applyEvent(state, { type: 'session.tool.success', created: at + 1, data: { sessionID: s, id, content: [{ type: 'text', text: output }], metadata: { exit: 0 } } })
  }
  run('t1', 'ola-test: ran calc.js\n  ERROR: calc.js line 12\n0 passed, 0 failed, 1 error\n', 2)
  run('t2', '8 passed, 0 failed\n', 4)
  const [bad, good] = state.turns[0].steps
  assert.equal(`${bad.verb} ${bad.object}`, 'Tested calc.js')
  assert.equal(bad.status, 'failed', 'a test that printed an error shows a check mark')
  assert.match(bad.error!, /did not pass/)
  assert.equal(good.status, 'done')
})

test('OLA-486: a hand-off without asking is Ola\'s turn with the sentence of why, and gives the larger model the request', () => {
  const p = handoffPrompt('Ola’s own model did the same step 3 times without getting further. This project hands such requests to the hosted open model, so it is working on it.', 'build a budget page')
  assert.deepEqual(nudgeOf(p), { request: 'Ola’s own model did the same step 3 times without getting further. This project hands such requests to the hosted open model, so it is working on it.', nudge: true })
  assert.ok(p.endsWith('Their request: build a budget page') && /do not ask the person what they want/.test(p))
})

test('OLA-598: opencode shortening a long conversation (a compaction message) is no turn, no bubble and no error, and splits nothing', () => {
  const msgs = [
    { type: 'user', id: 'u1', text: 'Count the rows', time: { created: 10 } },
    { type: 'assistant', id: 'a1', content: [{ type: 'text', text: 'There are 56.' }], time: { created: 11 } },
    { type: 'idle', id: 'i1', outcome: 'succeeded', time: { created: 12 } },
    // Between two turns: the summary opencode keeps for the model.
    { type: 'compaction', id: 'c1', status: 'completed', reason: 'auto', summary: 'The person asked to count rows; 56.', time: { created: 13 } },
    { type: 'user', id: 'u2', text: 'Now chart them', time: { created: 20 } },
    // Inside a turn, before its answer: one that ran, and one that failed.
    { type: 'compaction', id: 'c2', status: 'running', reason: 'auto', summary: '', time: { created: 21 } },
    { type: 'compaction', id: 'c3', status: 'failed', reason: 'auto', error: { type: 'unknown', message: 'too long' }, time: { created: 22 } },
    { type: 'assistant', id: 'a2', content: [{ type: 'text', text: 'Here is the chart.' }], time: { created: 23 } },
    { type: 'idle', id: 'i2', outcome: 'succeeded', time: { created: 24 } },
  ]
  // opencode lists newest first; the order it comes in changes nothing.
  for (const list of [msgs, [...msgs].reverse()]) {
    const turns = turnsFromMessages(list, null)
    assert.deepEqual(turns.map((t) => [t.id, t.request, t.answer, t.status, t.error, t.notes.length]), [
      ['u1', 'Count the rows', 'There are 56.', 'done', null, 0],
      ['u2', 'Now chart them', 'Here is the chart.', 'done', null, 0],
    ])
  }
})
