// Bart, Dec 9: "i have Lots of permissions toggled on but each time i say publish it, i'm asked to
// give permission again - fix that (on all 3 apps)". A fake opencode on the desk socket asks an
// `ola-publish` in a conversation whose switch it holds (metadata.autonomy, as the apps and the
// website write it); the front desk's watcher hands it on with the person whose request runs when
// the conversation is under Lots, and with nobody under "Ask before each step". Then the go-ahead
// itself (chatpublish.mjs goAhead): published as on the person's yes, opencode told "once", no card.
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import http from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { makeChatPublish } from '../chatpublish.mjs'

const home = mkdtempSync(path.join(tmpdir(), 'ola-publish-lots-'))
process.env.OLA_HOME = path.join(home, 'ola')
after(() => setTimeout(() => process.exit(), 100))

const PUBLISH = 'ola-publish site --files index.html'

async function watch(autonomy, command = PUBLISH) {
  const tmp = mkdtempSync(path.join(home, `fd-${autonomy}-`))
  const slug = `pl-${autonomy}`
  const dir = path.join(process.env.OLA_HOME, 'ws', slug)
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  writeFileSync(path.join(dir, 'secrets.env'), 'OPENCODE_PASSWORD=made-up\n', { mode: 0o600 })
  const fake = http.createServer((req, res) => {
    if (req.url.startsWith('/api/event')) {
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      setTimeout(() => res.write(`data: ${JSON.stringify({ type: 'permission.asked', data: { id: 'per_pub', sessionID: 'ses_one', action: 'shell', resources: [command] } })}\n\n`), 200)
      return
    }
    req.resume()
    if (req.method === 'GET' && req.url.startsWith('/api/session/ses_one')) return res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ data: { id: 'ses_one', metadata: { autonomy } } }))
    res.writeHead(200, { 'content-type': 'application/json' }).end('{}')
  })
  await new Promise((r) => fake.listen(path.join(dir, 'opencode.sock'), r))
  const { openDb, loadKeys } = await import('../db.mjs')
  const { makeWorkspaces } = await import('../workspaces.mjs')
  const db = openDb(path.join(tmp, 'fd'))
  const keys = loadKeys(path.join(tmp, 'fd'))
  db.prepare("INSERT INTO teams (slug, name, created_at) VALUES ('pl-team', 'Team', 0)").run()
  db.prepare("INSERT INTO people (handle, display_name, status, webauthn_user_id, created_at) VALUES ('pl-person', 'Person P.', 'active', x'01', 0)").run()
  const wsId = Number(db.prepare("INSERT INTO workspaces (slug, name, team_id, status, created_at) VALUES (?, 'Publish lots', 1, 'active', 0)").run(slug).lastInsertRowid)
  const asked = []
  const workspaces = makeWorkspaces({ db, keys, log: () => {}, onPublishAsk: async (_s, _w, sessionID, requestID, _a, _r, goBy) => asked.push({ ask: `${sessionID} ${requestID}`, goBy }) })
  const front = http.createServer((req, res) => workspaces.forward(slug, wsId, 1, req, res, new URL(req.url, 'http://x').pathname, ''))
  await new Promise((r) => front.listen(0, '127.0.0.1', r))
  await (await fetch(`http://127.0.0.1:${front.address().port}/api/session/ses_one/prompt`, { method: 'POST', body: '{}', headers: { 'content-type': 'application/json' } })).text()
  await new Promise((r) => setTimeout(r, 1500))
  workspaces.close()
  front.close()
  fake.close()
  return asked
}

test('Lots of permissions: a publish ask is handed on with the person whose request runs, so it goes ahead with no question', async () => {
  assert.deepEqual(await watch('go'), [{ ask: 'ses_one per_pub', goBy: 1 }])
})

test('Ask before each step: a publish ask is handed on with nobody, so the person is asked as before', async () => {
  assert.deepEqual(await watch('ask'), [{ ask: 'ses_one per_pub', goBy: null }])
})

function goAhead(command, role = 'owner') {
  const outcomes = []
  const published = []
  const replies = []
  const sites = {
    configured: () => true,
    status: () => (command.includes('unpublish') ? { folder: 'site' } : null),
    preview: async () => ({ status: 200, body: { items: [{ as: 'index.html', path: 'site/index.html', size: 10 }], fingerprint: 'f'.repeat(64), url: 'https://sites.ola.cx/made-up/' } }),
    publish: async (_ctx, sel, fp) => (published.push({ sel, fp }), { status: 200, body: { url: 'https://sites.ola.cx/made-up/', files: 1, live: true, again: false, total: 10, fingerprint: fp } }),
    unpublish: async () => ({ status: 200, body: { url: 'https://sites.ola.cx/made-up/', gone: true } }),
  }
  let audited = 0
  const cp = makeChatPublish({ sites, siteCtx: () => ({}), heldByPerson: () => false, publishResult: async (_s, o) => (outcomes.push(o), true), audited: () => audited++ })
  const oc = async (m, p, b) => {
    if (m === 'GET') return { json: [{ id: 'per_pub', action: 'shell', resources: [command] }] }
    replies.push({ p, ...b })
    return { status: 200 }
  }
  return { run: () => cp.goAhead({ slug: 'made-up', id: 1, role }, { personId: 1 }, 'ses_one', 'per_pub', oc), outcomes, published, replies, audited: () => audited }
}

test('Lots of permissions: the publish goes ahead (no question), opencode hears once, the address reaches the command, the audit row is kept', async () => {
  const g = goAhead(PUBLISH)
  const pub = await g.run()
  await pub.done
  assert.deepEqual(g.replies, [{ p: '/api/session/ses_one/permission/per_pub/reply', decision: 'once' }])
  assert.equal(g.published.length, 1)
  assert.equal(g.outcomes.at(-1).state, 'done')
  assert.equal(g.outcomes.at(-1).url, 'https://sites.ola.cx/made-up/')
  assert.equal(g.audited(), 1)
})

test('Lots of permissions: a take-down goes ahead too; a member gets the owner-only sentence, nothing published', async () => {
  const down = goAhead('ola-publish unpublish')
  await (await down.run()).done
  assert.equal(down.replies[0].decision, 'once')
  assert.equal(down.outcomes.at(-1).unpublished, true)
  const member = goAhead(PUBLISH, 'member')
  await (await member.run()).done
  assert.equal(member.published.length, 0)
  assert.equal(member.outcomes.at(-1).state, 'failed')
})

test('a command that is not a publish is not ours under Lots either: null, nothing answered', async () => {
  const g = goAhead('ls site')
  assert.equal(await g.run(), null)
  assert.deepEqual(g.replies, [])
})
