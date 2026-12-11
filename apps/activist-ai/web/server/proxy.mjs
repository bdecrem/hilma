// The door from the page to the workspace's opencode server. The one allowlist of opencode routes:
// the dev server (dev.mjs) and the front desk (../../frontdesk/server.mjs) both use this file.
//
// The browser talks to /oc/api/... on our own origin. This module forwards a short list of
// routes to `opencode serve` with the workspace's Basic-auth password, which the browser never
// sees, and refuses everything else (providers, credentials, shells, ptys, MCP, config...).
// Creating a session is rewritten: the folder and the permission rules are decided here, from
// the autonomy the page asked for, never taken from the browser.
import http from 'node:http'
import { closeAfter, readUpTo } from './linger.mjs'
import { webRules } from './webask.mjs'
import { publishRules } from './publishask.mjs'
import { buildRules } from './buildask.mjs'

/**
 * Routes the page may use, and what each needs: `read` (any member, viewers included) or `run`
 * (owners and members: it starts, steers or answers the agent). Anything else answers 403.
 */
export const ALLOWED = [
  ['GET', /^\/api\/event$/, 'read'],
  ['GET', /^\/api\/session$/, 'read'],
  ['POST', /^\/api\/session$/, 'run'],
  ['GET', /^\/api\/session\/[A-Za-z0-9_-]{1,80}$/, 'read'],
  ['PATCH', /^\/api\/session\/[A-Za-z0-9_-]{1,80}$/, 'run'],
  ['POST', /^\/api\/session\/[A-Za-z0-9_-]{1,80}\/prompt$/, 'run'],
  ['POST', /^\/api\/session\/[A-Za-z0-9_-]{1,80}\/interrupt$/, 'run'],
  ['GET', /^\/api\/session\/[A-Za-z0-9_-]{1,80}\/message$/, 'read'],
  ['GET', /^\/api\/session\/[A-Za-z0-9_-]{1,80}\/context$/, 'read'],
  ['GET', /^\/api\/session\/[A-Za-z0-9_-]{1,80}\/permission$/, 'read'],
  ['POST', /^\/api\/session\/[A-Za-z0-9_-]{1,80}\/permission\/[A-Za-z0-9_-]{1,80}\/reply$/, 'run'],
  // Ola's questions to the person (opencode's `question` tool raises a form): list and answer.
  ['GET', /^\/api\/session\/[A-Za-z0-9_-]{1,80}\/form$/, 'read'],
  ['POST', /^\/api\/session\/[A-Za-z0-9_-]{1,80}\/form\/frm_[A-Za-z0-9_-]{1,80}\/reply$/, 'run'],
]

/** What a route needs ('read' or 'run'), or null when the page may not use it. */
export function routeNeed(method, pathname) {
  return ALLOWED.find(([m, re]) => m === method && re.test(pathname))?.[2] ?? null
}
export function allowed(method, pathname) {
  return routeNeed(method, pathname) !== null
}

// Never allowed in a workspace, whatever the autonomy: these would reach outside it.
const ALWAYS_DENY = ['webfetch', 'websearch', 'external_directory', 'browser']
// What "Ask me first" stops for: changing files and running code.
const ASK_FIRST = ['shell', 'bash', 'edit', 'write', 'apply_patch', 'patch']

/**
 * opencode permission rules for an autonomy choice and the project's web choice. Later rules win,
 * so the denials go last. `ola-search` and `ola-fetch` ask (the approval says what would be
 * searched or downloaded) unless the project said "Always in this project" and the person did not
 * choose "Ask before each step". Under "Lots of permissions" (autonomy `go`, OLA-139) without
 * "Always" they still ask opencode, but the front desk answers that
 * question itself with a one-time grant for exactly that search (workspaces.mjs, the event
 * watcher), so the person sees no question and the gateway still sees a grant. These rules only
 * carry the question: the gateway is what refuses a web request the project did not approve
 * (gateway/web.mjs).
 */
export function permissionsFor(autonomy, web = 'ask') {
  const rules = [{ action: '*', resource: '*', effect: 'allow' }]
  if (autonomy === 'ask') for (const action of ASK_FIRST) rules.push({ action, resource: '*', effect: 'ask' })
  // Reading the record of who made a file only reads names and times (OLA-224): never asked, the
  // same rules as the Mac's and the mini's (the model often adds "|| true"; true does nothing).
  if (autonomy === 'ask') rules.push(...MADE_BY_READ)
  rules.push(...webRules(web === 'always' && autonomy !== 'ask' ? 'allow' : 'ask'))
  // Publishing from the conversation (OLA-230): always asked of opencode, in both modes; under Lots
  // the front desk answers it itself, as for a web search (server.mjs onPublishAsk), so no one is asked.
  rules.push(...publishRules())
  // The big build (OLA-575): its start is always the person's yes, in both modes; its other commands never asked.
  rules.push(...buildRules())
  for (const action of ALWAYS_DENY) rules.push({ action, resource: '*', effect: 'deny' })
  // Ola's own skills are files in the image, read-only, outside the project folder: a skill tells the
  // agent to read its references (designer: references/brief.md), and the denial above refused
  // every read, so "make it look better" stopped at once (first-user pass, 2026-11-17). Reading them
  // gives nothing new: the agent can already print them with the shell. Last, so it wins.
  rules.push(SKILLS_READ)
  return rules
}
export const MADE_BY_READ = ['shell', 'bash'].flatMap((action) => ['ola-made-by', 'ola-made-by *', 'true'].map((resource) => ({ action, resource, effect: 'allow' })))
export const SKILLS_READ = { action: 'external_directory', resource: '/opt/ola/skills/*', effect: 'allow' }

/** The body opencode gets for PATCH /api/session/:id: a title and the autonomy, nothing else. */
export function rewriteSessionUpdate(raw, web = 'ask') {
  let sent = {}
  try {
    sent = raw.length ? JSON.parse(raw) : {}
  } catch {
    return null
  }
  const out = {}
  if (typeof sent?.title === 'string') out.title = sent.title.slice(0, 200)
  const autonomy = sent?.metadata?.autonomy
  if (autonomy === 'ask' || autonomy === 'go') {
    out.metadata = { autonomy }
    out.permissions = permissionsFor(autonomy, web)
  }
  return out
}

/** The body opencode gets for POST /api/session, built from what the page sent. */
export function rewriteSessionCreate(raw, work, web = 'ask') {
  let sent = {}
  try {
    sent = raw.length ? JSON.parse(raw) : {}
  } catch {
    return null
  }
  const autonomy = sent?.metadata?.autonomy === 'ask' ? 'ask' : 'go'
  const title = typeof sent?.title === 'string' ? sent.title.slice(0, 200) : undefined
  return {
    ...(title ? { title } : {}),
    location: { directory: work },
    metadata: { autonomy },
    permissions: permissionsFor(autonomy, web),
  }
}

// opencode picks its project instance from `?directory=` (and `?workspace=`): a viewer's GET
// with `?directory=/opt/ola` made it open an instance there (review of 2026-11-16, M5). The
// folder is decided here, so those never pass; the rest of the query does.
const NEVER_FORWARDED = ['directory', 'workspace']
export function forwardedQuery(search) {
  const q = new URLSearchParams(search ?? '')
  for (const k of [...q.keys()]) if (NEVER_FORWARDED.includes(k.toLowerCase())) q.delete(k)
  const s = q.toString()
  return s ? `?${s}` : ''
}

const MAX_BODY = 256 * 1024
// What comes back from opencode is the workspace's word (the agent can replace opencode on its
// own loopback): its type is forced to JSON or an event stream, and a plain reply is capped.
const MAX_REPLY = 32 * 1024 * 1024

/**
 * One proxy to one workspace's opencode. `target` is a URL (the dev server's local opencode) or
 * `socketPath` a unix socket (a sealed workspace's desk); `agent` is an optional http.Agent.
 * `onForward({ method, pathname })` is told about each request that reached opencode with a 2xx.
 * `webMode()` says the project's web choice ('ask' or 'always') for new or changed sessions.
 * `onPrompt(sessionID, text)` (the front desk, OLA-224) is awaited before a person's prompt goes on:
 * the turn is noted in the VM, and what it resolves is the text opencode gets (the person's own
 * text, with a note of what other engines did in the conversation in front of it).
 */
export function makeProxy({ target, socketPath, agent, authorization, work, log = () => {}, onForward = () => {}, onAutonomy = () => {}, webMode = () => 'ask', onPrompt = null }) {
  const upstream = target ? new URL(target) : null
  return async function proxy(req, res, pathname, search) {
    if (!allowed(req.method, pathname)) {
      res.writeHead(403, { 'content-type': 'application/json' }).end(JSON.stringify({ error: 'not_allowed' }))
      return
    }
    let body = null
    // The autonomy this request gave a conversation (decided here, never opencode's word), told to
    // `onAutonomy(sessionID, autonomy)` once opencode took it: the front desk's own record of which
    // conversations are under "Lots of permissions" (OLA-139).
    let autonomy = null
    if (req.method !== 'GET') {
      // Over MAX_BODY: the 413 with a lingering close, so the page reads it (./linger.mjs).
      body = await readUpTo(req, MAX_BODY)
      if (!body) {
        if (req.destroyed) return
        closeAfter(req, res)
        res.writeHead(413, { 'content-type': 'application/json' }).end(JSON.stringify({ error: 'too_large', message: 'That message is longer than Ola accepts. Send it in shorter parts.' }))
        return
      }
      if (req.method === 'POST' && pathname === '/api/session') {
        const rewritten = rewriteSessionCreate(body.toString('utf8'), work, webMode())
        if (!rewritten) {
          res.writeHead(400, { 'content-type': 'application/json' }).end(JSON.stringify({ error: 'bad_json' }))
          return
        }
        body = Buffer.from(JSON.stringify(rewritten))
        autonomy = rewritten.metadata.autonomy
      }
      if (req.method === 'PATCH') {
        const rewritten = rewriteSessionUpdate(body.toString('utf8'), webMode())
        if (!rewritten) {
          res.writeHead(400, { 'content-type': 'application/json' }).end(JSON.stringify({ error: 'bad_json' }))
          return
        }
        body = Buffer.from(JSON.stringify(rewritten))
        autonomy = rewritten.metadata?.autonomy ?? null
      }
      const prompt = req.method === 'POST' && onPrompt ? /^\/api\/session\/([A-Za-z0-9_-]{1,80})\/prompt$/.exec(pathname) : null
      if (prompt) {
        let j = null
        try {
          j = JSON.parse(body.toString('utf8'))
        } catch {}
        if (j && typeof j === 'object' && !Array.isArray(j) && typeof j.text === 'string') {
          const text = await onPrompt(prompt[1], j.text)
          if (typeof text === 'string' && text !== j.text) body = Buffer.from(JSON.stringify({ ...j, text }))
        }
      }
    }
    const headers = { authorization: typeof authorization === 'function' ? authorization() : authorization, accept: req.headers.accept ?? '*/*' }
    if (body) {
      headers['content-type'] = 'application/json'
      headers['content-length'] = String(body.length)
    }
    const where = socketPath ? { socketPath, agent } : { host: upstream.hostname, port: upstream.port, agent }
    const up = http.request({ ...where, method: req.method, path: pathname + forwardedQuery(search), headers }, (upRes) => {
      const stream = /^text\/event-stream\b/i.test(upRes.headers['content-type'] ?? '')
      const out = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'content-type': stream ? 'text/event-stream' : 'application/json; charset=utf-8' }
      const declared = Number(upRes.headers['content-length'])
      if (!stream && Number.isFinite(declared)) {
        if (declared > MAX_REPLY) {
          upRes.destroy()
          res.writeHead(502, { 'content-type': 'application/json' }).end(JSON.stringify({ error: 'reply_too_large' }))
          return
        }
        out['content-length'] = String(declared)
      }
      res.writeHead(upRes.statusCode ?? 502, out)
      if (stream) res.flushHeaders?.()
      let seen = 0
      const kept = autonomy && req.method === 'POST' ? [] : null // the new conversation's id
      upRes.on('data', (c) => {
        seen += c.length
        if (!stream && seen > MAX_REPLY) return res.destroy(), upRes.destroy()
        kept?.push(c)
        res.write(c)
      })
      upRes.on('end', () => {
        res.end()
        if ((upRes.statusCode ?? 500) >= 300) return
        onForward({ method: req.method, pathname })
        if (!autonomy) return
        let id = /^\/api\/session\/([A-Za-z0-9_-]{1,80})$/.exec(pathname)?.[1] ?? null
        if (kept) {
          try {
            const j = JSON.parse(Buffer.concat(kept).toString('utf8'))
            id = j?.data?.id ?? j?.id ?? null
          } catch {}
        }
        if (typeof id === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(id)) onAutonomy(id, autonomy)
      })
      // opencode went away mid-stream: end the page's stream too, so it notices at once.
      upRes.on('aborted', () => res.destroy())
      upRes.on('error', () => res.destroy())
      res.on('close', () => upRes.destroy())
    })
    up.on('error', (e) => {
      log(`opencode unreachable: ${e.code ?? e.message}`)
      if (!res.headersSent) res.writeHead(502, { 'content-type': 'application/json' }).end(JSON.stringify({ error: 'workspace_unreachable', message: 'Ola’s computer could not reach this project just now. Nothing was changed.' }))
      else res.destroy()
    })
    // The page went away (closed tab, lost network): stop the upstream request too.
    res.on('close', () => {
      if (!res.writableFinished) up.destroy()
    })
    up.end(body ?? undefined)
  }
}

/**
 * One request to a workspace's opencode from the front desk itself (not the page): JSON in and out,
 * capped and timed. What comes back is the workspace's word.
 */
export function opencodeCall({ target, socketPath, agent, authorization }, method, pathname, body, { ms = 10_000, max = 1024 * 1024 } = {}) {
  const upstream = target ? new URL(target) : null
  const data = body === undefined ? null : Buffer.from(JSON.stringify(body))
  return new Promise((resolve) => {
    const headers = { authorization: typeof authorization === 'function' ? authorization() : authorization, accept: 'application/json' }
    if (data) (headers['content-type'] = 'application/json'), (headers['content-length'] = String(data.length))
    const where = socketPath ? { socketPath, agent } : { host: upstream.hostname, port: upstream.port, agent }
    const req = http.request({ ...where, method, path: pathname, headers, timeout: ms }, (res) => {
      const chunks = []
      let size = 0
      res.on('data', (c) => {
        size += c.length
        if (size > max) return req.destroy()
        chunks.push(c)
      })
      res.on('end', () => {
        let json = null
        try {
          json = JSON.parse(Buffer.concat(chunks).toString('utf8'))
        } catch {}
        resolve({ status: res.statusCode ?? 502, json })
      })
      res.on('error', () => resolve({ status: 502, json: null }))
    })
    req.on('timeout', () => req.destroy())
    req.on('error', () => resolve({ status: 502, json: null }))
    req.end(data ?? undefined)
  })
}
