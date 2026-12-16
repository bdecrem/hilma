#!/usr/bin/env node
// Ola's front desk: the one service a customer's browser talks to.
//
//   node frontdesk/server.mjs          (settings from the environment; see config below)
//
// One origin serves the built web app (web/dist) and the API. It binds loopback only: on the
// Studio, Caddy (TLS) and the relay sit in front of it. Every request is checked in this order:
//   1. Host is our origin's host (DNS rebinding), else 421.
//   2. Cross-site fetches are refused on /api and /oc (Sec-Fetch-Site), and every state-changing
//      request must carry our exact Origin.
//   3. /api/auth/*: passkey registration (by invitation) and sign-in, rate-limited.
//   4. Everything else under /api and /oc needs a live session (cookie), and a state-changing
//      request also the session's CSRF token (X-Ola-CSRF).
//   5. Workspace routes name their workspace (X-Ola-Workspace, or ?w= on a download link); the
//      person must be a member of its team, now (checked per request, so removal is immediate).
//      Viewers read; owners and members also run the agent and change files. Not a member: 404.
//   6. /oc/api/*: only the opencode routes in web/server/proxy.mjs (ALLOWED, the one list), to
//      that workspace's desk socket, with the workspace's opencode password added here.
// Pages the agent builds are never served as documents of this origin: "Open" shows them under
// /v/<grant>/ with an opaque origin, a path-limited CSP and a wrapper that holds their navigation
// (views.mjs, which says why), or with OLA_FD_APP_DOMAIN set at the project's own address on a
// second domain (appdomain.mjs).
import { createHash, randomUUID } from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { audit, nameRef, openDb, loadKeys } from './db.mjs'
import { addressKey, makeAuth, parseCookie } from './auth.mjs'
import { minLength } from './passwords.mjs'
import { makeWorkspaces } from './workspaces.mjs'
import { kindOf, makeViews } from './views.mjs'
import { appDomainConfig, makeAppDomain, slugOfHost } from './appdomain.mjs'
import { isAiPath, makePageAi, pageAiLimits, pagesToken } from './pageai.mjs'
import { isSearchPath, makePageSearch, pageSearchLimits } from './pagesearch.mjs'
import { NAMES_CLAUDE, claudeConfig, makeClaude } from './claude.mjs'
import { CONTAINER, HOME as WS_HOME } from '../workspace/ws.mjs'
import { makeWeb } from './web.mjs'
import { hostedConfig, makeHosted } from './hosted.mjs'
import { makeSecond, secondConfig } from './second.mjs'
import { jobsConfig, makeJobs } from './jobs.mjs'
import { makeEvents, makeNow } from './now.mjs'
import { compareConfig, makeCompare } from './compare.mjs'
import { makeSwitches } from './switches.mjs'
import { makeFaults } from './faults.mjs'
import { pokeLine, pokeNoteLine } from './poke.mjs'
import { ASKS_WHO, NOTE_CLOSE, NOTE_OPEN, gatewayServed, makeMadeBy } from './madeby.mjs'
import { asksAboutFile, filesFact } from './filesnote.mjs'
import { asksChangeNotPublish, publishedFact } from './publishednote.mjs'
import { devicesConfig, makeDevices } from './devices.mjs'
import { ACCEPTABLE_USE, makeSiteNames, makeSites, readSent, sentCtx, sitesConfig } from './sites.mjs'
import { makeChatPublish } from './chatpublish.mjs'
import { makeChatBuild } from './bigbuild.mjs'
import { makeExamples } from './examples.mjs'
import { publishAskOf } from '../web/server/publishask.mjs'
import { linksOf } from './links.mjs'
import { routeNeed } from '../web/server/proxy.mjs'
import { tooLargeMessage, validName } from '../web/server/files.mjs'
import { closeAfter, lingering, readUpTo } from '../web/server/linger.mjs'
import { derivedThings, isSourceFile, isThingFile, markSiteCopies, otherCount, otherFiles } from '../web/server/project.mjs'
import { skillsHash } from '../skills/version.mjs'
import { createWorkspace, deleteProject, makeVm, nameByFirstRequest, renameProject, slugFor, validProjectName, listProjects, UNNAMED } from './projects.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))

/**
 * What this release serves, for a signed-in Mac (GET /api/device/version): the commit and the
 * version of Ola's skills it installed, from the deploy's release.json (ops/ola.mjs), else the
 * skills folder beside this file. The Mac app compares its bundled skills with these.
 */
export function releaseVersion(dir = path.join(HERE, '..')) {
  try {
    const r = JSON.parse(fs.readFileSync(path.join(dir, 'release.json'), 'utf8'))
    if (r?.skills?.hash) return { commit: r.commit ?? null, skills: { hash: r.skills.hash, commit: r.skills.commit ?? r.commit ?? null } }
  } catch {}
  try {
    return { commit: null, skills: { hash: skillsHash(path.join(dir, 'skills')), commit: null } }
  } catch {
    return { commit: null, skills: null }
  }
}

// ---------------------------------------------------------------- config
export function config(env = process.env) {
  const origin = new URL(env.OLA_FD_ORIGIN ?? 'http://localhost:4700')
  if (origin.pathname !== '/' || origin.search || origin.hash || origin.username) throw new Error('OLA_FD_ORIGIN is a bare origin, like https://app.ola.cx')
  if (origin.protocol !== 'https:' && origin.hostname !== 'localhost') throw new Error('OLA_FD_ORIGIN must be https (or http://localhost for staging)')
  const host = env.OLA_FD_BIND ?? '127.0.0.1'
  if (!['127.0.0.1', '::1'].includes(host)) throw new Error('the front desk binds loopback only (OLA_FD_BIND 127.0.0.1 or ::1)')
  const num = (name, dflt, min, max) => {
    const v = env[name] === undefined ? dflt : Number(env[name])
    if (!Number.isFinite(v) || v < min || v > max) throw new Error(`${name} must be a number from ${min} to ${max}`)
    return v
  }
  return {
    origin: origin.origin,
    // Apps with their own address (appdomain.mjs, OLA-576): OLA_FD_APP_DOMAIN, e.g. ola-app.cx.
    app: appDomainConfig(env, origin.origin),
    host,
    port: num('OLA_FD_PORT', Number(origin.port || 4700), 0, 65535),
    data: env.OLA_FD_DATA ?? path.join(os.homedir(), '.ola-frontdesk'),
    dist: env.OLA_FD_DIST ?? path.join(HERE, '../web/dist'),
    maxUpload: num('OLA_FD_MAX_UPLOAD_MB', 50, 1, 1024) * 1024 * 1024,
    // A file that comes in pieces (resumable; a library zip, a large database): up to this size,
    // and never past the project's free space (2026-11-17).
    maxLibrary: num('OLA_FD_MAX_LIBRARY_MB', 4096, 1, 65_536) * 1024 * 1024,
    chunkBytes: num('OLA_FD_CHUNK_MB', 8, 1, 64) * 1024 * 1024,
    session: { absoluteMs: num('OLA_FD_SESSION_HOURS', 14 * 24, 1, 90 * 24) * 3600_000, idleMs: num('OLA_FD_IDLE_HOURS', 24, 0.01, 30 * 24) * 3600_000 },
    limits: signinLimits(num('OLA_FD_SIGNIN_BURST', 10, 1, 1000), num('OLA_FD_SIGNIN_PER_MIN', 10, 1, 1000)),
    // The client address: the socket's peer, or with the PROXY protocol (v1) the one the relay in
    // front reports. With it on, a connection that does not start with a PROXY line is refused.
    proxyProtocol: env.OLA_FD_PROXY_PROTOCOL === '1',
    connectionsPerAddress: num('OLA_FD_CONNECTIONS_PER_ADDRESS', 128, 4, 10_000),
    // Transfers that run a `container exec` (uploads, downloads, file lists, the project view),
    // in flight at once: per person, uploads per person, per workspace, and bytes in all.
    transfers: { perPerson: 6, uploadsPerPerson: 3, perWorkspace: 12, bytes: num('OLA_FD_INFLIGHT_MB', 512, 16, 16_384) * 1024 * 1024 },
    idleStopMs: num('OLA_FD_IDLE_STOP_MIN', 30, 0, 24 * 60) * 60_000, // 0: never
    // The longest one run may execute before the front desk interrupts it (and tells the page).
    runCeilingMs: num('OLA_FD_RUN_CEILING_MIN', 120, 0.1, 7 * 24 * 60) * 60_000,
    wakeWaitMs: num('OLA_FD_WAKE_WAIT_MS', 1500, 0, 30_000),
    workingWindowMs: num('OLA_FD_WORKING_WINDOW_S', 300, 2, 3600) * 1000,
    capacity: 4, // workspaces the machine runs at once (ws.mjs MAX_RUNNING)
    // Fallback to Claude (claude.mjs): the gateway's grants file, its usage token, the ceilings.
    claude: claudeConfig(env),
    // Web search and downloads: the grants file the gateway reads (GATEWAY_WEB_FILE there), and
    // the provider's name for the line under the approval ("The words of the search go to …").
    webFile: env.OLA_FD_WEB_FILE ?? path.join(WS_HOME, 'gateway-web'),
    // AI in pages Ola builds (pageai.mjs): the gateway's tokens file, where the app server keeps its
    // caller `pages` (ws.mjs keeps the entry).
    pagesTokensFile: env.OLA_FD_PAGES_TOKENS_FILE ?? path.join(WS_HOME, 'gateway-tokens'),
    pageAiLimits: pageAiLimits(env),
    pageSearchLimits: pageSearchLimits(env),
    searchProvider: env.OLA_FD_SEARCH_PROVIDER ?? 'Brave Search',
    searchProviderFixed: env.OLA_FD_SEARCH_PROVIDER !== undefined,
    // Fallback to a hosted open model (hosted.mjs): the gateway's hosted grants file, the ceiling.
    hosted: hostedConfig(env),
    // The second model on this machine (second.mjs): its name as people read it.
    second: secondConfig(env),
    // Batch jobs (jobs.mjs): the gateway's job grants file, how often jobs are looked after.
    jobs: jobsConfig(env),
    compare: compareConfig(env),
    // Devices (devices.mjs): the Mac app and the command line signed in to an account. Off unless
    // OLA_GATE_PASS_KEY is set (the same value as the TLS front's).
    devices: devicesConfig(env, { home: WS_HOME, proxyProtocol: env.OLA_FD_PROXY_PROTOCOL === '1' }),
    // Publish (sites.mjs): where published pages go, and the deploy credential's file.
    sites: sitesConfig(env),
    // Passwords (auth.mjs, passwords.mjs): the shortest allowed.
    passwordMin: minLength(env),
    // Shown in the delete confirmation. The product decision: a deleted file leaves the workspace
    // at once and stays in encrypted backups for up to 6 weeks (ops/keep.mjs).
    deleteNotice:
      env.OLA_FD_DELETE_NOTICE ??
      'It leaves Ola’s computer at once, and Ola can no longer read it. A copy stays in the machine’s encrypted backups for up to 6 weeks, then it is gone from those too. Your own copy, if you have one, is not touched.',
  }
}

/**
 * Sign-in limits (review of 2026-11-16, M3; see auth.mjs). Per address: the burst and rate given.
 * Per passkey: an assertion for a passkey we hold, 10 at once and 10 a minute, whoever sends it.
 * Global, for anonymous requests: at least 30 addresses' worth, so one caller cannot reach it.
 */
export function signinLimits(burst, perMinute) {
  const g = Math.max(600, 30 * perMinute, 30 * burst)
  return { perAddress: { capacity: burst, perMinute }, perCredential: { capacity: 10, perMinute: 10 }, global: { capacity: g, perMinute: g } }
}

// ---------------------------------------------------------------- headers
export const CSP_PAGE = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; manifest-src 'self'; frame-src 'none'; worker-src 'none'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"
const CSP_DATA = "default-src 'none'; frame-ancestors 'none'; sandbox"
function secure(res, https) {
  res.setHeader('strict-transport-security', 'max-age=63072000; includeSubDomains')
  res.setHeader('x-content-type-options', 'nosniff')
  res.setHeader('referrer-policy', 'no-referrer')
  res.setHeader('x-frame-options', 'DENY')
  res.setHeader('cross-origin-opener-policy', 'same-origin')
  res.setHeader('cross-origin-resource-policy', 'same-origin')
  res.setHeader('permissions-policy', 'camera=(), microphone=(), geolocation=(), usb=(), payment=(), interest-cohort=()')
  res.setHeader('content-security-policy', CSP_DATA + (https ? '; upgrade-insecure-requests' : ''))
}
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png', '.txt': 'text/plain; charset=utf-8', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json' }

// How often a request that stays open rechecks its session and membership (see `hold`).
const RECHECK_MS = Math.max(250, Number(process.env.OLA_FD_RECHECK_MS) || 1000)
// A reply sent before the request's body was read (a 401, a refusal, a 413) closes the
// connection: otherwise Node keeps reading a body nobody wants, and a slow sender held the socket
// for up to 15 minutes after its 401 (review of 2026-11-16, M2). It closes the lingering way
// (../web/server/linger.mjs): destroyed at once, the client often got a reset instead of the
// answer, and a person whose file was too large saw a network error (2026-11-16).
const json = (res, status, body, extra = {}) => {
  const req = res.req
  if (req && !req.complete) closeAfter(req, res)
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extra }).end(JSON.stringify(body))
}
const NOT_FOUND = { error: 'not_found', message: 'That is not here, or it is not yours to open.' }
// The apple-app-site-association file: the Ola Mac app (team 274T5WCVD2, cx.ola.mac) may use this
// site's passkeys, so it signs in and adds a passkey in its own window (devices.mjs).
export const AASA_PATH = '/.well-known/apple-app-site-association'
export const AASA = { webcredentials: { apps: ['274T5WCVD2.cx.ola.mac'] } }
const CLOSED = { error: 'closed', message: 'This project is closed for now: Ola’s computer could not finish changing its keys safely, so no one can use it until Ola’s team has checked it. Your files are kept.' }
// A workspace that could not be started: the machine is full (it starts once a slot frees, on the
// next request), it is closed, or something else failed. Each says so, with a time to try again.
// `remote` (OLA-603, only where a person opens a project): the hosted model's provider and name when
// the project may run on it now instead of waiting, in one of the machine's two extra places.
function startRefused(res, e, remote = null) {
  if (e?.code === 'CLOSED') return json(res, 423, CLOSED)
  if (e?.code === 'MACHINE_BUSY') return json(res, 503, { error: 'machine_busy', message: 'Ola’s computer is running as many projects as it can just now. Try again in a few minutes.', ...(remote ? { remote } : {}) }, { 'retry-after': '60' })
  return json(res, 503, { error: 'start_failed', message: 'Ola’s computer could not start your project just now. Nothing was changed. Try again in a minute.' }, { 'retry-after': '30' })
}

async function readJson(req, max = 64 * 1024, ms = 10_000) {
  // A small JSON body, whole within ms, or nothing: a trickled body does not hold the socket.
  // One over max is left unread (not destroyed), so the 400 that follows reaches the client.
  const timer = setTimeout(() => req.destroy(), ms)
  const got = await readUpTo(req, max).finally(() => clearTimeout(timer))
  if (!got) return null
  try {
    return JSON.parse(got.toString('utf8') || '{}')
  } catch {
    return null
  }
}

// ---------------------------------------------------------------- the server
export function makeFrontDesk(cfg = config()) {
  const db = openDb(cfg.data)
  const keys = loadKeys(cfg.data)
  const https = cfg.origin.startsWith('https:')
  const originHost = new URL(cfg.origin).host
  const release = releaseVersion()
  // The last lines logged are also kept in memory, for the admin's "right now" (now.mjs).
  const events = makeEvents()
  const log = (m) => (events.add(m), console.log(JSON.stringify({ t: new Date().toISOString(), event: 'frontdesk', msg: String(m).slice(0, 300) })))
  // A refused start of something that would leave this machine (Claude, the hosted model, Compare
  // with Claude) is logged by its status and error code only, never its words: before, a refusal
  // left no trace and "it did nothing" could not be traced (OLA-131).
  const refused = (ws, what, r) => r && r.status >= 400 && log(`${ws.slug}: ${what} refused (${r.status} ${String(r.body?.error ?? '').slice(0, 40)})`)
  let devices = null
  const auth = makeAuth({ db, keys, origin: cfg.origin, session: cfg.session, limits: cfg.limits, passwordMin: cfg.passwordMin, onAppKeysRevoked: () => devices?.sync(), log })
  const web = makeWeb({ db, file: cfg.webFile, providerName: () => cfg.searchProvider, log })
  // The search card names the provider the gateway really uses (first-user pass: it said "Brave
  // Search" on a machine set up with another). OLA_FD_SEARCH_PROVIDER, when set, still wins.
  if (!cfg.searchProviderFixed && cfg.claude.usageToken) {
    const NAMES = { brave: 'Brave Search', mock: 'a made-up search (for checks)' }
    const ask = async () => {
      try {
        const r = await fetch(`${cfg.claude.gateway}/v1/usage`, { headers: { authorization: `Bearer ${cfg.claude.usageToken}` }, signal: AbortSignal.timeout(5000) })
        const p = r.ok ? (await r.json())?.web?.provider : null
        if (typeof p === 'string' && NAMES[p]) cfg.searchProvider = NAMES[p]
      } catch {}
    }
    void ask()
    setInterval(ask, 10 * 60_000).unref()
  }
  // Under "Lots of permissions" a web search or download goes ahead without a question (OLA-139):
  // the same one-time grant for exactly that search as the person's "Allow once", then "once".
  const onGoWeb = async (slug, workspaceId, sessionID, requestID, personId) => {
    const ask = (m, pathname, b) => workspaces.ocCall(slug, m, pathname, b)
    const decision = await web.onReply({ slug, id: workspaceId }, personId, sessionID, requestID, 'once', ask, { auto: true })
    await ask('POST', `/api/session/${sessionID}/permission/${requestID}/reply`, { decision })
  }
  // Which engine made a file (madeby.mjs, OLA-224): each Ola prompt is noted as Ola's turn in the
  // VM before it goes on, with a note in front of it when Claude or the hosted model worked in that
  // conversation since Ola's last turn; its run's end records what it changed.
  let madeBy = null
  let faults = null
  let examples = null
  const onPrompt = async (slug, sessionID, text) => {
    // A project made with "+" has no name yet: its first request names it (projects.mjs nameByFirstRequest).
    try {
      const named = nameByFirstRequest(db, { slug, text })
      if (named) log(`${slug}: named by its first request`)
    } catch (e) {
      log(`${slug}: the project could not be named by its first request (${e?.message ?? e})`)
    }
    // A request that names Claude gets the fact of whether Claude can take it here (claude.mjs claudeNote, OLA-232).
    const wsRow = NAMES_CLAUDE.test(text ?? '') ? db.prepare('SELECT id, slug FROM workspaces WHERE slug = ?').get(slug) : null
    const claudeFact = wsRow && claude ? await claude.noteFor({ ...wsRow, role: null }, text) : ''
    // A request that asks who made or changed something gets the record itself (OLA-303): every
    // finished turn written first, then read here and put in front of the request, so the answer
    // comes from the record and never from the model's memory or a record read too early.
    const record = madeBy && ASKS_WHO.test(text ?? '') ? await madeBy.factsFor(slug, sessionID).catch((e) => (log(`${slug}: the record for a who-made question could not be read (${e?.message ?? e})`), '')) : ''
    // A request that points at a picture or file without naming one ("whats on this image") gets what
    // Files holds, newest first, or that it holds none (filesnote.mjs, OLA-380): on the website a file
    // is added under Files, never attached, and the model read "this image" as a missing attachment.
    const filesRow = asksAboutFile(text) ? db.prepare('SELECT id, slug FROM workspaces WHERE slug = ?').get(slug) : null
    const filesFactText = filesRow
      ? await Promise.race([fileEntries(filesRow).then((list) => filesFact(list)), new Promise((r) => setTimeout(() => r(''), 5000).unref())]).catch((e) => (log(`${slug}: the file list for a file question could not be read (${e?.message ?? e})`), ''))
      : ''
    // A request that changes something and does not ask to publish, in a project whose page is
    // published, gets that fact and the rule (publishednote.mjs, OLA-244): change the page's own
    // file, not the publish copy, do not publish, and end with the not-public sentence.
    let publishedText = ''
    if (asksChangeNotPublish(text)) {
      try {
        publishedText = publishedFact(sites.status(slug))
      } catch (e) {
        log(`${slug}: the publish status for a change request could not be read (${e?.message ?? e})`)
      }
    }
    const about = [claudeFact, record, filesFactText, publishedText].filter(Boolean).join(' ')
    // One note in front of the request (the apps strip one): the engines note with the facts added to it.
    const join = (note) => (!about ? note : note ? note.replace(NOTE_CLOSE, ` ${about}${NOTE_CLOSE}`) : `${NOTE_OPEN}${about}${NOTE_CLOSE}\n\n`)
    if (!madeBy) return join('') + text
    const note = madeBy.noteFor(slug, sessionID, 'ola')
    await madeBy.begin(slug, { engine: 'ola', session: sessionID, request: text })
    return join(note) + text
  }
  // A publish ask that would not publish (OLA-267) is answered for the person, with the reason for
  // Ola: a command in a form the front desk does not act on, or a folder whose check refuses it
  // (an old copy of the page, a key in it). So the yes card only ever shows a list that would go.
  //
  // Under Lots of permissions (`goBy`: the person whose request is running) a publish, or a take-down,
  // goes ahead with no question (Bart, Dec 9: "i have Lots of permissions toggled on but each time i
  // say publish it, i'm asked to give permission again - fix that (on all 3 apps)"): the same work as
  // the person's yes (chatpublish.mjs, the owner only, the fresh check, the audit row), and the
  // command prints the address or why nothing went public.
  const onPublishAsk = async (slug, workspaceId, sessionID, requestID, action, resources, goBy = null) => {
    const parsed = publishAskOf(action, resources)
    if (!parsed || parsed.status) return
    if (goBy && !parsed.bad) {
      const ws = membership(goBy, slug)
      if (ws && ws.status === 'active' && ws.id === workspaceId) {
        const pub = await chatPublish.goAhead(ws, { personId: goBy }, sessionID, requestID, (m, pathname, b) => workspaces.ocCall(slug, m, pathname, b))
        if (pub) return log(`${slug}: a ${parsed.unpublish ? 'take-down' : 'publish'} under Lots of permissions went ahead without a question`)
      }
    }
    if (parsed.unpublish) return
    let why = parsed.bad ?? null
    if (!why) {
      const look = await sites.preview(siteCtx({ slug, id: workspaceId }), parsed.sel, { fresh: true })
      if (look.status !== 200 && look.body?.error !== 'unreadable') why = look.body?.message ?? null
    }
    if (!why) return
    log(`${slug}: a publish ask was answered no for the person (${parsed.bad ? 'not a form we act on' : 'its check refused it'})`)
    // A status in a form we do not act on was never run: it says nothing about the page (OLA-421: Ola
    // read "Not published" for `ola-publish status 2>&1 | tail -20` as "the page was never published").
    await workspaces.ocCall(slug, 'POST', `/api/session/${sessionID}/permission/${requestID}/reply`, { decision: 'reject', message: parsed.statusBad ? `Not run: ${why}` : `Not published, and the person was not asked: ${why}` })
  }
  let look = null
  // What was asked of a project while its computer was off, said once when it starts: the way to
  // see what turned a project on (a page that only looks must not).
  const offAsks = new Map()
  // The kept view stays when the computer starts: the next stop writes a new one, and a stop that
  // wrote none (a restart, a crash, a save that ran out of time) still leaves the last one to show.
  const started = (slug) => {
    const asks = (offAsks.get(slug) ?? []).filter((a) => Date.now() - a.at < 60_000).map((a) => a.what)
    offAsks.delete(slug)
    log(`${slug}: its computer is on${asks.length ? `; asked while it was off: ${[...new Set(asks)].join(', ')}` : ''}`)
  }
  const workspaces = makeWorkspaces({ db, keys, log, beforeStop: (slug) => look?.save(slug), onStarted: started, onRemote: () => hosted.writeGrants(), comeBack: process.env.OLA_LAUNCHD === '1', idleStopMs: cfg.idleStopMs, runCeilingMs: cfg.runCeilingMs, webModeOf: (slug) => web.modeBySlug(slug), onGoWeb, onPublishAsk, onPrompt, onRunEnded: (slug, sessionID, how) => {
    madeBy?.ended(slug, sessionID, { interrupted: how !== 'succeeded' })
    // OLA-235: what went wrong in the turn, as labels (faults.mjs); never the request or the answer.
    const wsId = db.prepare('SELECT id FROM workspaces WHERE slug = ?').get(slug)?.id
    if (wsId) faults?.fromRun(slug, wsId, sessionID).catch((e) => log(`faults: not read in ${slug} (${e?.message ?? e})`))
    // OLA-181: a request that ended well becomes a worked example inside this project (examples.mjs).
    examples?.fromRun(slug, sessionID, how).catch((e) => log(`examples: not kept in ${slug} (${e?.message ?? e})`))
  } })
  faults = makeFaults({ db, workspaces, log })
  examples = makeExamples({ workspaces, log })
  // Looking at a project whose computer is off (Bart, Dec 4: "let a user jump into any project on
  // their project list, and view the chat, but when they try to chat, THEN it turns on the virtual
  // machine"). The conversation and the files live inside the project's computer, so just before a
  // stop the app server keeps what the page shows when it opens: the things and files, the list of
  // conversations, the newest page of the conversation, its Claude turns. It is one file in the
  // project's own state folder (mode 600, removed with the project), dropped when the computer next
  // starts, so it is never older than the last stop. The web page marks the reads it makes just to
  // show the project (x-ola-look); those are answered from the file while the computer is off.
  // Sending a request, opening a file, or POST /api/project/wake turns it on, as before. The Mac
  // and iPhone apps mark their reads the same way (Dec 8, OlaKit Client.swift `look`).
  const lookPath = (slug) => path.join(workspaces.stateDir(slug), 'look.json')
  look = {
    async save(slug) {
      try {
        const row = db.prepare('SELECT id, slug FROM workspaces WHERE slug = ?').get(slug)
        if (!row) return
        const entries = await fileEntries(row)
        const made = await madeThings(row, entries)
        const oc = {}
        const claudeRuns = {}
        const list = await workspaces.ocRead(slug, '/api/session?limit=100&order=desc')
        if (list.status !== 200 || !list.json) throw new Error(`the conversations were not read (${list.status})`)
        // One page of the list is all the page gets while the computer is off.
        oc['/api/session'] = { ...list.json, cursor: {} }
        const root = (list.json.data ?? []).filter((x) => !x.parentID).sort((a, b) => (b.time?.updated ?? 0) - (a.time?.updated ?? 0))[0]
        if (root && /^[A-Za-z0-9_-]{1,80}$/.test(root.id)) {
          for (const [key, q] of [['', ''], ['/message', '?limit=60&order=desc'], ['/permission', ''], ['/form', ''], ['/context', '']]) {
            const r = await workspaces.ocRead(slug, `/api/session/${root.id}${key}${q}`)
            if (r.status === 200 && r.json != null) oc[`/api/session/${root.id}${key}`] = r.json
            else if (key === '/message') throw new Error(`the conversation was not read (${r.status})`)
          }
          const t = await claude.turns(row, root.id, { wake: false }).catch(() => null)
          if (t?.status === 200) claudeRuns[root.id] = t.body
        }
        fs.writeFileSync(lookPath(slug), JSON.stringify({ at: Date.now(), project: { things: made, files: otherFiles(entries, made), otherTotal: otherCount(entries, made), filesUploaded: entries.filter((f) => f.origin === 'uploaded').length }, files: { files: entries.slice(0, MAX_LISTED), ...(entries.length > MAX_LISTED ? { more: entries.length - MAX_LISTED } : {}) }, oc, claude: claudeRuns }), { mode: 0o600 })
      } catch (e) {
        look.drop(slug)
        log(`${slug}: nothing kept to show while it is off (${e?.message ?? e})`)
      }
    },
    drop(slug) {
      try {
        fs.rmSync(lookPath(slug), { force: true })
      } catch {}
    },
    /** What was kept, when this request only looks and the project's computer is off. */
    of(req, slug) {
      if (req.method !== 'GET' || req.headers['x-ola-look'] !== '1' || !workspaces.isOff(slug)) return null
      try {
        return JSON.parse(fs.readFileSync(lookPath(slug), 'utf8'))
      } catch {
        // Nothing kept (a project stopped before Dec 4, or never started): an empty view, and the
        // computer stays off. Looking never turns it on (Bart, Dec 7: clicking from one project to
        // the next lit the dot); a request, opening a file or "Turn on" does.
        return EMPTY_LOOK
      }
    },
  }
  const EMPTY_LOOK = { at: 0, project: { things: [], files: [], otherTotal: 0, filesUploaded: 0 }, files: { files: [] }, oc: { '/api/session': { data: [], cursor: {} } }, claude: {} }
  const OFF = { error: 'off', message: 'This project’s computer is off.' }
  // Until image 2.3.2-62 one person's kept requests were copied to <ws HOME>/examples and shown in every
  // project. Examples now stay inside their own project, so that copy is removed (the kept turns stay).
  try {
    if (fs.existsSync(path.join(WS_HOME, 'examples'))) fs.rmSync(path.join(WS_HOME, 'examples'), { recursive: true, force: true }), log('examples: the old shared folder of kept examples is removed')
  } catch (e) { log(`examples: the old shared folder is not removed (${e.message})`) }
  madeBy = makeMadeBy({ exec: (slug, args) => workspaces.madeBy(slug, args), executing: (slug) => workspaces.executing(slug), served: (slug, session, since) => gatewayServed(cfg.claude, `ws-${slug}`, session, since), log })
  const clientOf = (req) => req.socket.olaClient ?? addressKey(req.socket.remoteAddress)
  // Switches to a fallback after a cheaper engine (OLA-157): labels and counts, and a test task where allowed.
  const switches = makeSwitches({ db, log })
  devices = makeDevices({ db, cfg: cfg.devices, gateway: cfg.claude.gateway, auth, clientOf, json, readJson, recheckMs: RECHECK_MS, log, switches, faults, onPeople: () => hosted.writeGrants() })

  // "People working": how many people made a request in the last whole window (5 minutes), all
  // teams together, in memory only, never who. The number changes only at a window's end, so
  // polling it shows one number per window and nothing about when within it anyone was active,
  // or on which team (review of 2026-11-16, L2).
  // The viewer always counts themself (they are on the machine as they read it): a first person
  // alone read "0 people working" before (first-user pass). Adding only the viewer tells them
  // nothing they did not know about the last window.
  let cur = { k: -1, people: new Set() }
  let prev = { k: -1, n: 0, people: new Set() }
  const roll = () => {
    const k = Math.floor(Date.now() / cfg.workingWindowMs)
    if (cur.k !== k) (prev = { k: cur.k, n: cur.people.size, people: cur.people }), (cur = { k, people: new Set() })
    return k
  }
  // When each person last made a request, in memory only: read by the admin's "right now" and by nothing else.
  const lastSeen = new Map()
  const seen = (personId) => (roll(), lastSeen.set(personId, Date.now()), cur.people.add(personId))
  const rightNow = makeNow({ db, workspaces, home: WS_HOME, capacity: cfg.capacity, events, lastSeen })
  const working = (viewer) => (prev.k === roll() - 1 ? prev.n + (prev.people.has(viewer) ? 0 : 1) : 1)

  // Transfers in flight (review of 2026-11-16, M5): each holds a host `container exec`.
  // One person may hold at most a quarter of the bytes in flight (second review, 2026-11-16: one
  // viewer's four unread downloads of a 128 MiB file held all 512 MiB, for good, and every other
  // customer's uploads and downloads were refused).
  const flights = { person: new Map(), uploads: new Map(), ws: new Map(), personBytes: new Map(), bytes: 0 }
  const T = cfg.transfers
  const bump = (m, k, d) => m.set(k, (m.get(k) ?? 0) + d)
  function takeSlot(personId, slug, { upload = false, bytes = 0 } = {}) {
    // A person's first transfer may be as large as the total allows (a big file must stay
    // downloadable); further ones must fit within their quarter.
    const mine = () => flights.personBytes.get(personId) ?? 0
    const overShare = (n) => mine() > 0 && mine() + n > T.bytes / 4
    if ((flights.person.get(personId) ?? 0) >= T.perPerson || (upload && (flights.uploads.get(personId) ?? 0) >= T.uploadsPerPerson) || (flights.ws.get(slug) ?? 0) >= T.perWorkspace || flights.bytes + bytes > T.bytes || overShare(bytes)) return null
    bump(flights.person, personId, 1)
    bump(flights.ws, slug, 1)
    if (upload) bump(flights.uploads, personId, 1)
    flights.bytes += bytes
    bump(flights.personBytes, personId, bytes)
    let held = bytes
    let done = false
    return {
      /** Adds bytes once they are known (a download's size); false if that is over the total. */
      grow(n) {
        if (flights.bytes + n > T.bytes || (held > 0 ? mine() + n > T.bytes / 4 : overShare(n))) return false
        flights.bytes += n
        bump(flights.personBytes, personId, n)
        held += n
        return true
      },
      release() {
        if (done) return
        done = true
        bump(flights.person, personId, -1)
        bump(flights.ws, slug, -1)
        if (upload) bump(flights.uploads, personId, -1)
        flights.bytes -= held
        bump(flights.personBytes, personId, -held)
        if (!flights.personBytes.get(personId)) flights.personBytes.delete(personId)
      },
    }
  }
  const tooMany = { error: 'too_many_transfers', message: 'Several transfers are already under way. Wait for one to finish, then try again.' }

  const membership = (personId, slug) =>
    typeof slug === 'string' && /^[a-z0-9][a-z0-9-]{1,30}[a-z0-9]$/.test(slug)
      ? db
          .prepare(
            `SELECT w.id, w.slug, w.name, w.status, t.name AS team, m.role FROM workspaces w JOIN teams t ON t.id = w.team_id
             JOIN memberships m ON m.team_id = w.team_id WHERE m.person_id = ? AND w.slug = ? AND w.deleted_at IS NULL`,
          )
          .get(personId, slug)
      : undefined

  // A grant answers only the addresses it knows (OLA-96): the one that opened it, and one that
  // brings the opener's own session cookie.
  // AI in pages Ola builds: one address beside every page (README "AI in pages Ola builds").
  const pageAi = makePageAi({ db, gateway: cfg.claude.gateway, tokensFile: cfg.pagesTokensFile, hashKey: keys.names, limits: cfg.pageAiLimits, log })
  // Web search in pages Ola builds (pagesearch.mjs): the same caller, the gateway's /web/search, its own caps.
  const pageSearch = makePageSearch({ db, gateway: cfg.claude.gateway, tokensFile: cfg.pagesTokensFile, hashKey: keys.names, limits: cfg.pageSearchLimits, log })
  try {
    pagesToken(cfg.pagesTokensFile)
  } catch (e) {
    log(`page ai: the gateway's tokens file could not be written (${e?.code ?? 'error'})`)
  }
  const views = makeViews({ cfg, db, keys, auth, membership, workspaces, clientOf, sessionIdOf: (req) => auth.session(req)?.id ?? null })
  // Apps with their own address (OLA-576): with the apps' domain set, Open on a page goes there.
  const appdomain = cfg.app ? makeAppDomain({ app: cfg.app, origin: cfg.origin, key: keys.app, db, keys, auth, devices, membership, workspaces, clientOf, log, pageAi, pageSearch }) : null
  const claude = makeClaude({ db, cc: cfg.claude, container: CONTAINER, workspaces, runCeilingMs: cfg.runCeilingMs, log, madeBy })
  const hosted = makeHosted({ db, hc: cfg.hosted, cc: cfg.claude, workspaces, runCeilingMs: cfg.runCeilingMs, log, madeBy })
  const second = makeSecond({ db, sc: cfg.second, cc: cfg.claude, runner: hosted.runner, log })
  // OLA-603: projects the database shows in an extra place, checked against the machine once at start.
  try {
    const n = workspaces.reconcileRemote()
    if (n) log(`${n} project${n === 1 ? '' : 's'} no longer in an extra place: the record and the hosted grant were taken back`)
  } catch (e) {
    log(`the extra places could not be checked at start (${e?.message ?? e})`)
  }
  // What a person on a full machine is offered (OLA-603): the hosted model, by its provider and its
  // name as people read it, only while an extra place is free, the machine has a hosted model, and
  // the person may ask Ola to work in the project. Null: nothing to offer, the page says "full".
  const modelName = (id) => String(id ?? '').split('/').pop().replace(/[-_]+/g, ' ').trim()
  async function remoteOffer(ws) {
    if (ws.role !== 'owner' && ws.role !== 'member') return null
    try {
      if (!workspaces.remoteFree()) return null
      const h = await hosted.info(ws)
      if (!h.configured || !h.provider) return null
      if (h.month.reported && h.month.used >= h.month.cap) return null
      return { provider: h.provider, model: modelName(h.model) || null }
    } catch {
      return null
    }
  }
  // The note at a big build's end (OLA-575): a message the model reads as the server's, not the person's (opencode's
  // synthetic input), in the conversation the yes came from; it wakes Ola there to tell the person. 'gone' when that
  // conversation no longer exists, so the note is not tried for ever.
  const buildNote = async (slug, session, text) => {
    const r = await workspaces.ocCall(slug, 'POST', `/api/session/${session}/synthetic`, { text, description: 'The big build ended', resume: true, delivery: 'queue' })
    return r.status < 300 ? true : r.status === 404 ? 'gone' : false
  }
  const jobs = makeJobs({ db, jc: cfg.jobs, cc: cfg.claude, workspaces, hostedInfo: (w) => hosted.info(w), claudeInfo: (w) => claude.info(w), otherGrants: () => (claude.writeGrants(), hosted.writeGrants()), log, noteTo: buildNote, webModeOf: (slug) => web.modeBySlug(slug) })
  // The big build's one yes in the conversation (bigbuild.mjs, OLA-575).
  const chatBuild = makeChatBuild({ buildYes: (w, personId, sessionID, id) => jobs.buildYes(w, personId, sessionID, id), log })
  const compare = makeCompare({ db, xc: cfg.compare, cc: cfg.claude, claude, hosted, workspaces, container: CONTAINER, log, switches })
  const sites = makeSites({ cfg: cfg.sites, dataDir: cfg.data, log })
  const siteNames = makeSiteNames(db, sites)
  // OLA-503: a page published here stays on the site whatever another Ola machine pushes.
  if (cfg.sites.keepMs > 0) {
    const keep = () => sites.keep().catch((e) => log(`sites: the check that this machine's pages are still on the site failed (${e.code ?? e.name}: ${String(e.message).slice(0, 160)})`))
    setTimeout(keep, 30_000).unref()
    setInterval(keep, cfg.sites.keepMs).unref()
  }
  // What a project's publish leaves in the audit log, from the Publish button or the conversation.
  const auditSitePublish = (ws, sess, sel, r, was) => {
    const ref = nameRef(keys, ws.id, sel.page ?? sel.folder ?? '')
    if (r.body?.error === 'secret') audit(db, { actor: sess.personId, action: 'site_refused', workspace: ws.id, nameRef: ref, ok: false })
    if (r.status === 200) audit(db, { actor: sess.personId, action: was ? 'site_updated' : 'site_published', workspace: ws.id, nameRef: ref, size: r.body.total, sha256: r.body.fingerprint })
  }
  // Publish from the conversation (chatpublish.mjs, OLA-230): the person's yes to `ola-publish`.
  const chatPublish = makeChatPublish({
    sites,
    siteCtx: (ws) => siteCtx(ws),
    heldByPerson: (slug) => siteNames.heldByPerson(slug),
    publishResult: (slug, outcome) => workspaces.publishResult(slug, outcome),
    holdBusy: (slug) => workspaces.holdBusy(slug),
    audited: auditSitePublish,
    unaudited: (ws, sess, m, r) => r.status === 200 && audit(db, { actor: sess.personId, action: 'site_unpublished', workspace: ws.id, nameRef: nameRef(keys, ws.id, m?.page ?? m?.folder ?? ''), size: r.body.files }),
    log,
  })

  const shas = new Map() // `${slug}\0${path}` -> sha256, as ola-files last said
  const MAX_LISTED = 1000

  /** The workspace's files as the page sees them: plain files, hidden folders left out. */
  async function fileEntries(ws) {
    const list = await workspaces.filesAsync(ws.slug)
    const up = new Map(db.prepare('SELECT name_ref, sha256, at FROM uploads WHERE workspace_id = ?').all(ws.id).map((r) => [Buffer.from(r.name_ref).toString('hex'), r]))
    const out = []
    for (const f of list) {
      if (f.type !== 'file' || f.path.split('/').some((p) => p.startsWith('.') || p === 'node_modules' || p === '__pycache__') || !workspaces.validRel(f.path)) continue
      // The project database is shown under Data, not as a file (and its -wal and -shm never).
      if (/^project\.db(-wal|-shm|-journal)?$/.test(f.path)) continue
      // Uploaded only while it is still what the person uploaded: a file Ola wrote over since is Ola's (OLA-371).
      const u = up.get(nameRef(keys, ws.id, f.path).toString('hex'))
      const at = u && (!f.sha256 || f.sha256 === u.sha256) ? u.at : null
      out.push({ path: f.path, size: f.size, modified: new Date((f.mtime ?? 0) * 1000).toISOString(), origin: at ? 'uploaded' : 'made', uploaded: at ? new Date(at).toISOString() : null })
      shas.set(`${ws.slug}\0${f.path}`, f.sha256)
      if (shas.size > 20_000) shas.clear()
    }
    out.sort((a, b) => (a.origin === b.origin ? a.path.localeCompare(b.path) : a.origin === 'uploaded' ? -1 : 1))
    // Publish copies' records (<folder>/.ola-source.json, hidden, so not in `out`): madeThings reads
    // them and folds each copy into its page (OLA-244).
    out.records = list.filter((f) => f.type === 'file' && workspaces.validRecordRel?.(f.path)).slice(0, 8).map((f) => ({ path: f.path, sha: f.sha256 }))
    return out
  }
  // The things on the project view: the 12 newest pages (.html, anywhere) and .csv/.md files Ola
  // made at the top of the folder, each at most 1 MiB, read 32 KiB each in ONE `container exec`
  // (a page for its <title>), and cached by sha256
  // so an unchanged file is not read again (review of 2026-11-16, M4: one exec per file, every
  // page load, unbounded).
  const MAX_THINGS = 12
  // A page's or a CSV's first bytes as text, by the charset it declares (a Windows-1252 or Hebrew
  // page's <title> showed as "D�cision" read as UTF-8), else UTF-8, else Windows-1252: the order
  // of workspace/lib/olatext.py, for the few bytes the home reads on the host.
  function decodeText(buf) {
    const head = buf.subarray(0, 4096).toString('latin1')
    const declared = /<meta[^>]+charset\s*=\s*["']?\s*([A-Za-z0-9_:.-]{2,40})/i.exec(head)?.[1]
    for (const enc of [declared, 'utf-8']) {
      if (!enc) continue
      try {
        return new TextDecoder(/^(iso-8859-1|latin-?1|us-ascii|ascii)$/i.test(enc) ? 'windows-1252' : enc, { fatal: true }).decode(buf, { stream: true }) // stream: a character cut at the 32 KiB end is not an error
      } catch {}
    }
    return new TextDecoder('windows-1252').decode(buf)
  }
  const texts = new Map() // `${slug}\0${path}\0${sha}` -> text
  // Which page each publish copy was made from, by its record's checksum: { folder, page } (OLA-244).
  const copyOf = new Map() // `${slug}\0${path}\0${sha}` -> { folder, page } | null
  async function siteCopies(ws, records) {
    const out = []
    for (const r of records ?? []) {
      const k = `${ws.slug}\0${r.path}\0${r.sha ?? '?'}`
      if (!copyOf.has(k) || !r.sha) {
        let rec = null
        try {
          rec = JSON.parse(String(await siteCtx(ws).read(r.path, 256 * 1024)))
        } catch {}
        if (copyOf.size > 2000) copyOf.clear()
        copyOf.set(k, rec && typeof rec.page === 'string' ? { folder: r.path.slice(0, -'/.ola-source.json'.length), page: rec.page } : null)
      }
      if (copyOf.get(k)) out.push(copyOf.get(k))
    }
    return out
  }
  async function madeThings(ws, entries) {
    if (entries.records?.length) markSiteCopies(entries, await siteCopies(ws, entries.records).catch(() => []))
    // Pictures, PDFs and Word files Ola made are things too (2026-11-17); only pages, CSVs and
    // Markdown are read (and so capped at 1 MiB).
    const needsText = (f) => /\.(html?|csv|md)$/i.test(f.path)
    const picks = entries
      .filter((f) => isThingFile(f) && (!needsText(f) || f.size <= 1024 * 1024 || isSourceFile(f)))
      .sort((a, b) => b.modified.localeCompare(a.modified) || a.path.localeCompare(b.path))
      .slice(0, MAX_THINGS)
    const key = (f) => `${ws.slug}\0${f.path}\0${shas.get(`${ws.slug}\0${f.path}`) ?? '?'}`
    const missing = picks.filter((f) => needsText(f) && f.size <= 1024 * 1024 && !texts.has(key(f)))
    if (missing.length) {
      const got = await workspaces.peek(ws.slug, missing.map((f) => f.path), 32 * 1024)
      if (texts.size > 2000) texts.clear()
      for (const f of missing) if (got.has(f.path)) texts.set(key(f), decodeText(got.get(f.path)))
    }
    return derivedThings({ list: async () => picks, readText: async (rel) => texts.get(key(picks.find((f) => f.path === rel))) ?? null })
  }

  const creating = new Set() // admins with a new project being made (one at a time each)
  const deleting = new Set() // projects being deleted now (OLA-597), by slug

  // The projects' column: "+", Turn off, Rename and Delete. One copy of the rules for the website (a
  // cookie) and the Mac and iPhone apps (a device pass, deviceCloud), so the two can never differ.
  // Each takes the signed-in person ({ personId, handle, name, isAdmin }) and the request's body, and
  // gives { status, body, headers? } for the route to send.
  const said = (status, body, headers) => ({ status, body, headers })
  const send = (res, r) => json(res, r.status, r.body, r.headers)
  // "New project": admins only (anyone else hears 404), the same code as `admin.mjs create-workspace`.
  // The project goes in the admin's own team, the one their newest project is in (a team named after
  // them when they have none), with them as owner.
  async function newProject(sess, body) {
    if (!sess.isAdmin) return said(404, NOT_FOUND)
    // No name is the usual case since Dec 7: "+" makes the project at once and its first request names it.
    body = body ?? {}
    if (body.name == null || body.name === '') body.name = UNNAMED
    if (!validProjectName(body.name)) return said(400, { error: 'bad_name', message: 'A project needs a name of one line, up to 80 characters.' })
    if (creating.has(sess.personId)) return said(429, { error: 'busy', message: 'Your last new project is still being made. Wait for it.' }, { 'retry-after': '5' })
    const own = db.prepare("SELECT t.slug, t.name FROM memberships m JOIN teams t ON t.id = m.team_id LEFT JOIN workspaces w ON w.team_id = t.id WHERE m.person_id = ? AND m.role = 'owner' ORDER BY w.created_at DESC LIMIT 1").get(sess.personId)
    const team = own ?? { slug: slugFor(sess.handle, 'team').slice(0, 32), name: sess.name }
    creating.add(sess.personId)
    try {
      const made = await createWorkspace(db, { slug: slugFor(body.name === UNNAMED ? 'project' : body.name, randomUUID().slice(0, 6)), name: body.name, team, ownerId: sess.personId, actor: { actor: sess.personId }, vm: (slug, limits) => makeVm(slug, limits, { stdio: 'ignore' }) })
      return said(200, { slug: made.slug, name: body.name.trim() })
    } catch (e) {
      return said(500, { error: 'not_made', message: 'The project could not be made. Nothing was added.', detail: String(e.message ?? e).slice(0, 300) })
    } finally {
      creating.delete(sess.personId)
    }
  }
  // OLA-589, "Turn off": the person's own project (owner or member), never another person's.
  async function turnOffProject(sess, body) {
    const w = membership(sess.personId, body?.slug)
    if (!w || w.status !== 'active') return said(404, NOT_FOUND)
    if (w.role !== 'owner' && w.role !== 'member') return said(403, { error: 'read_only', message: 'You can read this project, but not turn its computer off. Ask its owner.' })
    try {
      return said(200, { ok: true, was: (await workspaces.turnOff(w.slug)) ? 'on' : 'off' })
    } catch {
      return said(502, { error: 'not_off', message: 'Ola’s computer could not turn this project off just now. Try again in a moment.' })
    }
  }
  // The dot by a project's name in the apps (Bart, Dec 9: "the user can tap or click on that to flip
  // that state (throw a modal to avoid fat-finger mistakes)"): its computer turned on after that yes,
  // as the website's POST /api/project/wake does. Owners and members; a reader may not. Looking still
  // never turns it on (Dec 8); this explicit yes does. A start that takes longer than wakeWaitMs is
  // "waking", 503 with retry-after, and the app asks again.
  async function turnOnProject(sess, body) {
    const w = membership(sess.personId, body?.slug)
    if (!w || w.status !== 'active') return said(404, NOT_FOUND)
    if (w.role !== 'owner' && w.role !== 'member') return said(403, { error: 'read_only', message: 'You can read this project, but not turn its computer on. Ask its owner.' })
    const waking = workspaces.ensureRunning(w.slug)
    waking.catch(() => {})
    const done = await Promise.race([waking.then(() => true, (e) => e), new Promise((r) => setTimeout(() => r(false), cfg.wakeWaitMs))])
    if (done === false) return said(503, { error: 'waking', message: 'Waking your project…' }, { 'retry-after': '1' })
    if (done !== true) return { refused: done }
    return said(200, { ok: true })
  }
  // OLA-597, Rename and Delete: a new name, or the project deleted for good. Its owner only.
  async function changeProject(sess, what, body) {
    const w = membership(sess.personId, body?.slug)
    if (!w || w.status !== 'active') return said(404, NOT_FOUND)
    if (w.role !== 'owner') return said(403, { error: 'owner_only', message: `Only this project’s owner can ${what} it.` })
    if (what === 'rename') {
      if (!validProjectName(body.name)) return said(400, { error: 'bad_name', message: 'A project needs a name of one line, up to 80 characters.' })
      return said(200, { ok: true, name: renameProject(db, { id: w.id, name: body.name, actor: { actor: sess.personId } }) })
    }
    if (deleting.has(w.slug)) return said(429, { error: 'busy', message: 'This project is being deleted. Wait for it.' }, { 'retry-after': '5' })
    deleting.add(w.slug)
    try {
      await deleteProject(db, {
        id: w.id,
        slug: w.slug,
        actor: { actor: sess.personId },
        before: async () => {
          await workspaces.turnOff(w.slug, `its owner ${sess.handle}, who deleted the project`).catch(() => {})
          await sites.unpublish(w.slug).catch(() => {})
        },
      })
      claude.writeGrants()
      hosted.writeGrants()
      log(`${w.slug}: deleted by its owner ${sess.handle}`)
      return said(200, { ok: true })
    } catch (e) {
      return said(500, { error: 'not_deleted', message: 'The project could not be deleted. It is still here.', detail: String(e.message ?? e).slice(0, 300) })
    } finally {
      deleting.delete(w.slug)
    }
  }

  async function workspaceRoute(req, res, sess, url, p) {
    const slug = req.headers['x-ola-workspace'] ?? (req.method === 'GET' ? url.searchParams.get('w') : null)
    const ws = membership(sess.personId, slug)
    if (!ws) return json(res, 404, NOT_FOUND)
    // Closed by the admin CLI (a rotation could not make it safe): refused, to its members only.
    if (ws.status !== 'active') return json(res, 423, CLOSED)
    const canRun = ws.role === 'owner' || ws.role === 'member'
    if (workspaces.isOff(ws.slug) && !(req.method === 'GET' && req.headers['x-ola-look'] === '1')) {
      const a = offAsks.get(ws.slug) ?? []
      a.push({ at: Date.now(), what: `${req.method} ${p}` })
      offAsks.set(ws.slug, a.slice(-12))
    }
    const readOnly = { error: 'read_only', message: 'You can read this project, but not change it or ask Ola to work in it. Ask its owner if you need more.' }

    // A request that stays open (the event stream above all, also a download) is checked again
    // while it runs: removal from the team, sign-out, revocation, suspension, expiry or the idle
    // limit cuts it within RECHECK_MS. Checked once at the start only, a removed member's or a
    // thief's open stream kept receiving every event of the workspace (review of 2026-11-16, H1).
    // A device (the apps' cloud, deviceCloud below) is checked by its pass, a browser by its session.
    const still = () => (sess.device ? devices.stillValid(sess.device) : auth.stillValid(sess))
    const hold = () => {
      const timer = setInterval(() => {
        if (still() && membership(sess.personId, ws.slug)?.status === 'active') return
        clearInterval(timer)
        res.destroy()
      }, RECHECK_MS)
      res.on('close', () => clearInterval(timer))
    }

    if (p.startsWith('/oc/')) {
      const need = routeNeed(req.method, p.slice(3))
      if (!need) return json(res, 403, { error: 'not_allowed' })
      if (need === 'run' && !canRun) return json(res, 403, readOnly)
      // An open tab's event stream does not wake a workspace stopped for idleness; opening the
      // project (or any other request) does.
      // "What is running?" never turns a computer on: nothing runs in one that is off (Bart, Dec 7:
      // a project he turned off came back on by itself; the page asks this every few seconds).
      if (req.method === 'GET' && p === '/oc/api/session/active' && workspaces.isOff(ws.slug)) return json(res, 503, OFF)
      const kept = look.of(req, ws.slug)
      if (kept) {
        if (p === '/oc/api/event') return json(res, 503, { error: 'asleep', message: 'Your workspace is resting. Open the project to wake it.' }, { 'retry-after': '30' })
        const hit = url.searchParams.has('cursor') ? null : kept.oc?.[p.slice(3)]
        return hit ? json(res, 200, hit) : json(res, 503, OFF)
      }
      if (p === '/oc/api/event' && workspaces.isAsleep(ws.slug)) return json(res, 503, { error: 'asleep', message: 'Your workspace is resting. Open the project to wake it.' }, { 'retry-after': '30' })
      // While the hosted open model or the second model works on a request in a conversation, that
      // conversation runs on it: a prompt the page sends there meanwhile would too, so it waits (hosted.mjs).
      const prompt = req.method === 'POST' ? /^\/oc\/api\/session\/([A-Za-z0-9_-]{1,80})\/prompt$/.exec(p) : null
      const busyWords = prompt ? hosted.busy(ws.slug, prompt[1]) : null
      if (busyWords) return json(res, 409, { error: 'hosted_busy', message: busyWords })
      await workspaces.ensureRunning(ws.slug)
      // An answer to a permission request: a web search or download in it becomes a grant for the
      // gateway first (web.mjs), and "Always in this project" is kept for the project.
      const reply = /^\/oc\/api\/session\/([A-Za-z0-9_-]{1,80})\/permission\/([A-Za-z0-9_-]{1,80})\/reply$/.exec(p)
      if (reply && req.method === 'POST') {
        const body = await readJson(req, 16 * 1024)
        if (!body || typeof body.decision !== 'string') return json(res, 400, { error: 'bad_json' })
        const ask = (m, pathname, b) => workspaces.ocCall(ws.slug, m, pathname, b)
        // A big build's start (ola-build start): the front desk starts it on the yes, and the command prints whether it did.
        const bld = await chatBuild.onReply(ws, sess, reply[1], reply[2], body.decision, ask)
        if (bld) {
          const msg = bld.message ?? (bld.decision === 'reject' && typeof body.message === 'string' ? body.message : null)
          const r = await ask('POST', `/api/session/${reply[1]}/permission/${reply[2]}/reply`, { decision: bld.decision, ...(bld.decision === 'reject' && msg ? { message: msg.slice(0, 2000) } : {}) })
          if (r.status >= 400) return json(res, r.status === 404 ? 404 : 502, { error: 'reply_failed', message: 'Your answer did not reach Ola. Try again.' })
          return res.writeHead(204, { 'cache-control': 'no-store' }).end()
        }
        // A publish (ola-publish): the front desk publishes on the yes, and the command prints how it went.
        const pub = await chatPublish.onReply(ws, sess, reply[1], reply[2], body.decision, body, ask)
        if (pub) {
          const r = await ask('POST', `/api/session/${reply[1]}/permission/${reply[2]}/reply`, { decision: pub.decision, ...(pub.decision === 'reject' && typeof (pub.message ?? body.message) === 'string' ? { message: (pub.message ?? body.message).slice(0, 2000) } : {}) })
          if (r.status >= 400) return json(res, r.status === 404 ? 404 : 502, { error: 'reply_failed', message: 'Your answer did not reach Ola. Try again.' })
          return res.writeHead(204, { 'cache-control': 'no-store' }).end()
        }
        let decision = await web.onReply(ws, sess.personId, reply[1], reply[2], body.decision, ask)
        // Never opencode's own "always": it saves a durable project-wide rule, which is not what
        // "Yes, for the rest of this conversation" says (review 4, H2). The front desk keeps it for
        // this conversation (workspaces.mjs forConversation) and opencode hears "once".
        if (decision === 'always') {
          const pending = await ask('GET', `/api/session/${reply[1]}/permission`)
          const list = Array.isArray(pending.json) ? pending.json : Array.isArray(pending.json?.data) ? pending.json.data : []
          const q = list.find((x) => x?.id === reply[2])
          if (q) workspaces.allowForConversation(ws.slug, reply[1], q.action)
          decision = 'once'
        }
        const r = await ask('POST', `/api/session/${reply[1]}/permission/${reply[2]}/reply`, { decision, ...(typeof body.message === 'string' ? { message: body.message.slice(0, 2000) } : {}) })
        if (r.status >= 400) return json(res, r.status === 404 ? 404 : 502, { error: 'reply_failed', message: 'Your answer did not reach Ola. Try again.' })
        return res.writeHead(204, { 'cache-control': 'no-store' }).end()
      }
      hold()
      return workspaces.forward(ws.slug, ws.id, sess.personId, req, res, p.slice(3), url.search)
    }

    // The project's settings: web search and downloads (shown to everyone, changed by owners and members).
    if (p === '/api/settings' && req.method === 'GET') return json(res, 200, { web: web.settings(ws), role: ws.role })
    if (p === '/api/settings/web' && req.method === 'POST') {
      if (!canRun) return json(res, 403, readOnly)
      const body = await readJson(req)
      if (typeof body?.always !== 'boolean') return json(res, 400, { error: 'bad_json' })
      web.setAlways(ws, sess.personId, body.always)
      return json(res, 200, { web: web.settings(ws) })
    }

    // OLA-603: on a full machine, the person's yes to running this project on the hosted model, in
    // one of the two extra places, until it stops. Owners and members; the project's hosted switch
    // is not asked (Bart: "even if the user's settings are set to No"), its month's ceiling still holds.
    if (p === '/api/project/remote' && req.method === 'POST') {
      if (!canRun) return json(res, 403, readOnly)
      if (!workspaces.isReady(ws.slug) && !(await remoteOffer(ws))) return json(res, 409, { error: 'no_remote', message: 'There is no extra place free just now. Your project opens here by itself as soon as one closes.' })
      try {
        const was = workspaces.isRemote(ws.slug)
        await workspaces.chooseRemote(ws.slug)
        const now = workspaces.isRemote(ws.slug)
        if (now && !was) audit(db, { actor: sess.personId, action: 'remote_started', workspace: ws.id })
        return json(res, 200, { ok: true, remote: now })
      } catch (e) {
        if (['CLOSED', 'MACHINE_BUSY', 'START_FAILED'].includes(e?.code)) return startRefused(res, e)
        throw e
      }
    }
    // The page turns the project's computer on (a first message, "Turn on"): the answer is ok, or
    // "waking" to ask again, or why it cannot start, as /api/project says it.
    if (p === '/api/project/wake' && req.method === 'POST') {
      const waking = workspaces.ensureRunning(ws.slug)
      waking.catch(() => {})
      const done = await Promise.race([waking.then(() => true, (e) => e), new Promise((r) => setTimeout(() => r(false), cfg.wakeWaitMs))])
      if (done === false) return json(res, 503, { error: 'waking', message: 'Waking your project…' }, { 'retry-after': '1' })
      if (done !== true) return startRefused(res, done, done?.code === 'MACHINE_BUSY' ? await remoteOffer(ws) : null)
      return json(res, 200, { ok: true })
    }
    if (p === '/api/project' && req.method === 'GET') {
      // The page only looks and the computer is off: what was kept at the stop, and it stays off.
      const kept = look.of(req, ws.slug)
      // A workspace that is not running is started; if that takes longer than wakeWaitMs the page
      // hears "waking" and asks again, instead of waiting on one long request or showing an error.
      if (!kept && !workspaces.isReady(ws.slug)) {
        const waking = workspaces.ensureRunning(ws.slug)
        waking.catch(() => {})
        const done = await Promise.race([waking.then(() => true, (e) => e), new Promise((r) => setTimeout(() => r(false), cfg.wakeWaitMs))])
        if (done === false) return json(res, 503, { error: 'waking', message: 'Waking your project…' }, { 'retry-after': '1' })
        if (done !== true) return startRefused(res, done, done?.code === 'MACHINE_BUSY' ? await remoteOffer(ws) : null)
      }
      let entries, made
      if (!kept) {
        const slot = takeSlot(sess.personId, ws.slug)
        if (!slot) return json(res, 429, tooMany, { 'retry-after': '5' })
        try {
          await workspaces.ensureRunning(ws.slug)
          entries = await fileEntries(ws)
          made = await madeThings(ws, entries)
        } finally {
          slot.release()
        }
      }
      const members = db.prepare('SELECT p.id, p.display_name FROM memberships m JOIN people p ON p.id = m.person_id JOIN workspaces w ON w.team_id = m.team_id WHERE w.id = ? ORDER BY p.display_name').all(ws.id)
      return json(res, 200, {
        project: { id: ws.slug, name: ws.name, group: ws.team, people: ['you', ...members.filter((m) => m.id !== sess.personId).map((m) => m.display_name)], filesUploaded: kept ? kept.project.filesUploaded : entries.filter((f) => f.origin === 'uploaded').length },
        ...(kept ? { off: true } : {}),
        machine: { working: working(sess.personId), capacity: cfg.capacity },
        // OLA-603: this project is in one of the extra places, on the hosted model until it stops.
        ...(workspaces.isRemote(ws.slug) ? { remote: await hosted.info(ws).then((h) => ({ provider: h.provider, model: modelName(h.model) || null }), () => ({ provider: null, model: null })) } : {}),
        things: kept ? kept.project.things : made,
        // Everything else in the folder, as it is (the home lists it under the things).
        files: kept ? kept.project.files : otherFiles(entries, made),
        otherTotal: kept ? kept.project.otherTotal : otherCount(entries, made),
        role: ws.role,
        // What its people already use elsewhere (links.mjs): shown, never fetched.
        links: linksOf(db, ws.id).map(({ label, url, note }) => ({ label, url, ...(note ? { note } : {}) })),
      })
    }
    // Fallback to Claude (claude.mjs). Reading the setting: any member. Changing it: an owner.
    // Running Claude, answering its questions, stopping it: owners and members.
    if (p === '/api/claude' && req.method === 'GET') return json(res, 200, await claude.info(ws))
    // Both fallbacks at once (hosted.mjs, claude.mjs), and "When a request looks like a stretch".
    if (p === '/api/fallback' && req.method === 'GET') {
      const [c, h, s2] = await Promise.all([claude.info(ws), hosted.info(ws), second.info()])
      return json(res, 200, { claude: c, hosted: h, second: s2, ...hosted.stretchOf(ws), canChange: ws.role === 'owner' })
    }
    // The second model on this machine (second.mjs): any member who may send a request.
    if (p === '/api/second/run' && req.method === 'POST') {
      const body = await readJson(req, 64 * 1024)
      if (!body) return json(res, 400, { error: 'bad_json' })
      if (!canRun) return json(res, 403, readOnly)
      const r = await second.start(ws, sess.personId, body)
      refused(ws, 'second model run', r)
      return json(res, r.status, r.body)
    }
    if ((p === '/api/fallback/settings' || p === '/api/hosted/settings' || p === '/api/hosted/run') && req.method === 'POST') {
      const body = await readJson(req, 64 * 1024)
      if (!body) return json(res, 400, { error: 'bad_json' })
      if (p === '/api/fallback/settings') {
        const r = hosted.setStretch(ws, body)
        return json(res, r.status, r.body)
      }
      if (p === '/api/hosted/settings') {
        const r = await hosted.setSettings(ws, sess.personId, body)
        return json(res, r.status, r.body)
      }
      if (!canRun) return json(res, 403, readOnly)
      const r = await hosted.start(ws, sess.personId, body)
      refused(ws, 'hosted run', r)
      if (r.status === 200) switches.fromRun(ws, body, 'hosted')
      return json(res, r.status, r.body)
    }
    if (p.startsWith('/api/claude/')) {
      const what = p.slice('/api/claude/'.length)
      if (what === 'turns' && req.method === 'GET') {
        const kept = look.of(req, ws.slug)
        if (kept) return json(res, 200, kept.claude?.[url.searchParams.get('conversation') ?? ''] ?? { runs: [] })
        const r = await claude.turns(ws, url.searchParams.get('conversation'))
        return json(res, r.status, r.body)
      }
      if (what === 'follow' && req.method === 'GET') {
        hold()
        return claude.follow(ws, url.searchParams.get('run'), res) || json(res, 404, NOT_FOUND)
      }
      if (req.method !== 'POST' || !['settings', 'run', 'answer', 'stop'].includes(what)) return json(res, 404, NOT_FOUND)
      const body = await readJson(req, 160 * 1024)
      if (!body) return json(res, 400, { error: 'bad_json' })
      if (what === 'settings') {
        const r = await claude.setSettings(ws, sess.personId, body)
        return json(res, r.status, r.body)
      }
      if (!canRun) return json(res, 403, readOnly)
      if (what === 'run') {
        hold()
        const r = await claude.start(ws, sess.personId, body, res, req)
        if (r) refused(ws, 'Claude run', r)
        else switches.fromRun(ws, body, 'claude') // it ran (streamed): a switch when Ola or the hosted model had the last turn
        return r ? json(res, r.status, r.body) : undefined
      }
      const r = what === 'answer' ? claude.answer(ws, body) : claude.stop(ws, body.run)
      return json(res, r.status, r.body)
    }
    // "Compare with Claude" (compare.mjs): everything of it is the owner's; members and viewers get
    // { canCompare: false } and no route that sends anything.
    if (p === '/api/compare' && req.method === 'GET') return json(res, 200, await compare.info(ws, url.searchParams.get('conversation')))
    if (p === '/api/compare/item' && req.method === 'GET') {
      const r = await compare.show(ws, url.searchParams.get('id'))
      return json(res, r.status, r.body)
    }
    if (p.startsWith('/api/compare/') && req.method === 'POST') {
      const what = p.slice('/api/compare/'.length)
      if (!['settings', 'start', 'send', 'discard'].includes(what)) return json(res, 404, NOT_FOUND)
      if (ws.role !== 'owner') return json(res, 403, { error: 'owner_only', message: 'Only the project’s owner can compare with Claude.' })
      const body = await readJson(req, 16 * 1024)
      if (!body) return json(res, 400, { error: 'bad_json' })
      const r = what === 'settings' ? await compare.setSettings(ws, sess.personId, body) : what === 'start' ? await compare.start(ws, sess.personId, body) : what === 'send' ? await compare.send(ws, sess.personId, body) : compare.discard(ws, body)
      refused(ws, `compare ${what}`, r)
      return json(res, r.status, r.body)
    }
    // Runs stopped at the ceiling (the page asks when a run is interrupted, to say why), from the
    // front desk's memory: no exec, does not wake the workspace, is not use.
    if (p === '/api/runs' && req.method === 'GET') return json(res, 200, workspaces.runsOf(ws.slug))
    // "This was wrong" (OLA-235, faults.mjs): the person's yes keeps that request and Ola's answer, on
    // this machine, as a test case to write. GET: which turns of a conversation this person marked.
    if (p === '/api/wrong' && req.method === 'GET') return json(res, 200, { marked: faults.marked(ws.id, sess.personId, url.searchParams.get('conversation')) })
    if (p === '/api/wrong' && (req.method === 'POST' || req.method === 'DELETE')) {
      if (!canRun) return json(res, 403, readOnly)
      const body = await readJson(req, 16 * 1024)
      if (!body) return json(res, 400, { error: 'bad_json' })
      if (req.method === 'POST') await workspaces.ensureRunning(ws.slug)
      const r = req.method === 'POST' ? await faults.mark(ws, sess.personId, body) : faults.unmark(ws, sess.personId, body)
      // OLA-181: an answer marked wrong is no worked example (taking the mark back does not bring it back).
      if (req.method === 'POST' && r.status === 200) await examples.forget(ws.slug, body.conversation, body.turn).catch((e) => log(`examples: not taken out in ${ws.slug} (${e?.message ?? e})`))
      return json(res, r.status, r.body)
    }
    // The page Ola's own model just handed over, pressed all over (OLA-515, workspace/ola-poke): every
    // field typed in and every button pressed in the VM's headless browser, no model involved. Answers
    // { page, dead: [{ what, name, say }] } (page null, dead empty when no .html file changed since the
    // turn began), or 502 when the pressing itself failed, and the page then sends nothing. Asked by the
    // web app after every done turn of Ola's own model with { since: the turn's start, ms }; the page is
    // found here by its time in the VM, however it was written (a write step or `cat > index.html`).
    if (p === '/api/poke' && req.method === 'POST') {
      if (!canRun) return json(res, 403, readOnly)
      const body = await readJson(req, 4 * 1024)
      const since = Number(body?.since)
      if (!Number.isFinite(since) || since < 1.6e12 || since > Date.now() + 86_400_000) return json(res, 400, { error: 'bad_since' })
      const busy = workspaces.holdBusy(ws.slug)
      try {
        // 5 s of slack: the turn's start may come from the page's clock, the file's time from the VM's.
        const t0 = Date.now()
        const r = await workspaces.poke(ws.slug, since - 5000).catch(() => ({ failed: 'failed' }))
        // One line each time it runs (frontdesk/poke.mjs): whether it ran, which page, what it found.
        log(pokeLine({ handle: sess.handle, slug: ws.slug, r, ms: Date.now() - t0, second: body?.second === true }))
        if (r.failed) return json(res, 502, { error: 'poke_failed' })
        return json(res, 200, { page: r.page, dead: r.dead })
      } finally {
        busy()
      }
    }
    // OLA-522: the page says what it did after the second pressing (the question, and the answer), so
    // each step leaves one line in this log like the pressing does. Names and counts only.
    if (p === '/api/poke/note' && req.method === 'POST') {
      if (!canRun) return json(res, 403, readOnly)
      const line = pokeNoteLine({ handle: sess.handle, slug: ws.slug, note: await readJson(req, 1024) })
      if (!line) return json(res, 400, { error: 'bad_note' })
      log(line)
      return json(res, 200, { ok: true })
    }
    // Which engine last changed each file (OLA-224): the project's own record, `ola-db made-by
    // --json` inside the VM (names, engines and times only), for Files. One exec, one transfer slot.
    if (p === '/api/made-by' && req.method === 'GET') {
      const slot = takeSlot(sess.personId, ws.slug)
      if (!slot) return json(res, 429, tooMany, { 'retry-after': '5' })
      const busy = workspaces.holdBusy(ws.slug)
      try {
        await workspaces.ensureRunning(ws.slug)
        const r = await workspaces.madeBy(ws.slug, ['--json'])
        let rows = null
        try {
          rows = r.code === 0 ? JSON.parse(r.out) : null
        } catch {}
        if (!Array.isArray(rows)) return json(res, 502, { error: 'made_by_failed', message: 'Who made each file could not be read just now. Try again in a minute.' })
        const ENG = ['ola', 'hosted', 'claude']
        const files = rows
          .filter((x) => x && typeof x.path === 'string' && workspaces.validRel(x.path) && ENG.includes(x.engine) && ['created', 'changed', 'deleted'].includes(x.how) && typeof x.at === 'string' && !Number.isNaN(Date.parse(x.at)))
          .slice(0, 1000)
          .map((x) => ({ path: x.path, engine: x.engine, how: x.how, at: new Date(x.at).toISOString() }))
        return json(res, 200, { files })
      } catch (e) {
        if (['CLOSED', 'MACHINE_BUSY', 'START_FAILED'].includes(e?.code)) return startRefused(res, e)
        throw e
      } finally {
        slot.release()
        busy()
      }
    }
    // Batch jobs (jobs.mjs): the list and one job (any member), and trial, start, pause, resume and
    // cancel (owners and members; the whole job, outside models and budgets: owners). The list also
    // carries the big builds (OLA-575), and stop is a build's (owners and members).
    if (p === '/api/jobs' || p.startsWith('/api/jobs/') || p === '/api/build-plan') {
      try {
        if (p === '/api/jobs' && req.method === 'GET') return json(res, 200, await jobs.list(ws))
        // A big build's plan, for its yes card (OLA-575): the website's and the apps' card both read it here.
        if (p === '/api/build-plan') {
          if (req.method !== 'GET') return json(res, 405, { error: 'method' })
          const r = await jobs.buildPlan(ws, url.searchParams.get('id'))
          return json(res, r.status, r.body)
        }
        if (p === '/api/jobs/job' && req.method === 'GET') {
          const r = await jobs.show(ws, url.searchParams.get('id'), { stage: url.searchParams.get('stage'), offset: intParam(url, 'offset', 0, 1_000_000), limit: intParam(url, 'limit', 50, 200), problems: url.searchParams.get('problems') === '1' })
          return json(res, r.status, r.body)
        }
        const what = p.slice('/api/jobs/'.length)
        if (req.method !== 'POST' || !['trial', 'start', 'pause', 'resume', 'cancel', 'stop'].includes(what)) return json(res, 404, NOT_FOUND)
        const body = await readJson(req, 16 * 1024)
        if (!body) return json(res, 400, { error: 'bad_json' })
        const r = await jobs.act(ws, sess.personId, what, body)
        return json(res, r.status, r.body)
      } catch (e) {
        if (['CLOSED', 'MACHINE_BUSY', 'START_FAILED'].includes(e?.code)) return startRefused(res, e)
        if (e?.code === 'JOB_FAILED' || e?.code === 'NO_JOB') return json(res, 502, { error: 'job_failed', message: 'The project’s jobs could not be read just now. Try again in a minute.' })
        throw e
      }
    }
    // Data: the project database, read-only, through `ola-db api` inside the VM (never opened on
    // the host). Each request is one exec with a time and size cap, and one transfer slot.
    if (p.startsWith('/api/data') && req.method === 'GET') {
      const slot = takeSlot(sess.personId, ws.slug)
      if (!slot) return json(res, 429, tooMany, { 'retry-after': '5' })
      const busy = workspaces.holdBusy(ws.slug)
      try {
        await workspaces.ensureRunning(ws.slug)
        return await dataRoute(req, res, ws, url, p, hold)
      } catch (e) {
        if (e?.code === 'NO_TABLE') return json(res, 404, { error: 'no_table', message: 'That table is not in this project’s data any more.' })
        if (e?.code === 'DB_FAILED') return json(res, 502, { error: 'data_failed', message: /long/.test(e.message) ? 'That took too long. Try a narrower search.' : 'The project’s data could not be read just now. Try again in a minute.' })
        throw e
      } finally {
        slot.release()
        busy()
      }
    }

    // Reading real documents and Open for every kind (2026-11-17): a table's rows, a thumbnail,
    // the project's disk, and uploads in pieces. Each holds one transfer slot while it runs.
    // A card's small picture is not a reason to turn the computer on.
    if (p === '/api/thumb' && url.searchParams.get('look') === '1' && workspaces.isOff(ws.slug)) return json(res, 503, OFF)
    // Nor is the room a project takes, read by the apps' Settings (a look): "Not known just now."
    if (p === '/api/disk' && req.method === 'GET' && req.headers['x-ola-look'] === '1' && workspaces.isOff(ws.slug)) return json(res, 503, OFF)
    if (p === '/api/view/table' || p === '/api/thumb' || p === '/api/disk' || p.startsWith('/api/uploads')) {
      if (p.startsWith('/api/uploads') && !canRun) return json(res, 403, readOnly)
      const piece = p.startsWith('/api/uploads/') && req.method === 'PUT'
      const declared = Number(req.headers['content-length'] ?? NaN)
      if (piece && (!Number.isSafeInteger(declared) || declared < 0)) return json(res, 411, { error: 'length_required', message: 'The upload did not say its size. Try again from the page.' })
      if (piece && declared > cfg.chunkBytes) return json(res, 413, { error: 'too_large', message: 'That piece is larger than Ola takes at once. Reload the page and try again.' })
      const slot = takeSlot(sess.personId, ws.slug, piece ? { upload: true, bytes: declared } : {})
      if (!slot) return json(res, 429, tooMany, { 'retry-after': '5' })
      const busy = workspaces.holdBusy(ws.slug)
      try {
        await workspaces.ensureRunning(ws.slug)
        return await documentRoute(req, res, sess, ws, url, p, hold)
      } finally {
        slot.release()
        busy()
      }
    }

    // Publish (sites.mjs, OLA-209): what is published (any member), and the list, the publish and
    // the takedown (the owner only, each one a yes in the sheet, whatever "Lots of permissions" says).
    if (p === '/api/site' && req.method === 'GET') return json(res, 200, { published: sites.status(ws.slug), canPublish: ws.role === 'owner', configured: sites.configured(), origin: sites.origin, acceptableUse: ACCEPTABLE_USE })
    if (p === '/api/site/preview' || p === '/api/site/publish' || p === '/api/site/unpublish') {
      if (ws.role !== 'owner') return json(res, 403, { error: 'owner_only', message: 'Only the project’s owner can publish its pages, or take them down.' })
      // A site published from a Mac holds this address (OLA-223): the project's pages never replace it.
      if (siteNames.heldByPerson(ws.slug)) return json(res, 409, { error: 'taken', message: `sites.ola.cx/${ws.slug}/ already holds a site someone published from their Mac, so this project’s pages cannot go there. Write to Ola’s team.` })
      if ((p === '/api/site/preview') !== (req.method === 'GET') || !['GET', 'POST'].includes(req.method)) return json(res, 405, { error: 'method' })
      const body = req.method === 'POST' ? await readJson(req) : null
      if (req.method === 'POST' && !body) return json(res, 400, { error: 'bad_json' })
      if (p === '/api/site/unpublish') {
        const m = sites.status(ws.slug)
        const r = await sites.unpublish(ws.slug)
        if (r.status === 200) audit(db, { actor: sess.personId, action: 'site_unpublished', workspace: ws.id, nameRef: nameRef(keys, ws.id, m?.page ?? m?.folder ?? ''), size: r.body.files })
        return json(res, r.status, r.body)
      }
      const sel = req.method === 'GET' ? { page: url.searchParams.get('page') ?? undefined, folder: url.searchParams.get('folder') ?? undefined } : { page: body.page, folder: body.folder }
      if (sel.page === undefined) delete sel.page
      if (sel.folder === undefined || sel.page !== undefined) delete sel.folder
      if (p === '/api/site/publish' && body.confirm !== true) return json(res, 400, { error: 'confirm', message: 'Publishing needs your yes in the sheet.' })
      const slot = takeSlot(sess.personId, ws.slug)
      if (!slot) return json(res, 429, tooMany, { 'retry-after': '5' })
      const busy = workspaces.holdBusy(ws.slug)
      try {
        await workspaces.ensureRunning(ws.slug)
        const ctx = siteCtx(ws)
        const was = sites.status(ws.slug)
        const r = p === '/api/site/preview' ? await sites.preview(ctx, sel) : await sites.publish(ctx, sel, typeof body.fingerprint === 'string' ? body.fingerprint : '')
        if (p === '/api/site/publish') auditSitePublish(ws, sess, sel, r, was)
        else if (r.body?.error === 'secret') audit(db, { actor: sess.personId, action: 'site_refused', workspace: ws.id, nameRef: nameRef(keys, ws.id, sel.page ?? sel.folder ?? ''), ok: false })
        return json(res, r.status, r.body)
      } finally {
        slot.release()
        busy()
      }
    }

    // The list of files, to a page that only looks while the computer is off: as it was at the stop.
    if (p === '/api/files' && req.method === 'GET') {
      const kept = look.of(req, ws.slug)
      if (kept?.files) return json(res, 200, kept.files)
    }
    // A picture shown in a conversation (the apps mark it as a look) is not a reason to turn the
    // computer on; a file the person opens is asked for without the mark, and is.
    if (req.method === 'GET' && p.startsWith('/api/files/') && req.headers['x-ola-look'] === '1' && workspaces.isOff(ws.slug)) return json(res, 503, OFF)
    // A reader's delete is refused before anything turns the computer on.
    if (req.method === 'DELETE' && p.startsWith('/api/files/') && !canRun) return json(res, 403, readOnly)
    // Every other route runs at least one `container exec`: one transfer slot each.
    const upload = p === '/api/files' && req.method === 'POST'
    let slot = null
    if (upload) {
      if (!canRun) return json(res, 403, readOnly)
      const name = url.searchParams.get('name') ?? ''
      if (!validName(name)) return json(res, 400, { error: 'bad_name', message: 'The file name has characters Ola does not accept. Rename it with letters, digits and spaces.' })
      const declared = Number(req.headers['content-length'] ?? NaN)
      if (!Number.isSafeInteger(declared) || declared < 0) return json(res, 411, { error: 'length_required', message: 'The upload did not say its size. Try again from the page.' })
      if (declared > cfg.maxUpload) return json(res, 413, { error: 'too_large', message: tooLargeMessage(cfg.maxUpload) })
      slot = takeSlot(sess.personId, ws.slug, { upload: true, bytes: declared })
    } else if (['/api/files', '/api/activity'].includes(p) || p.startsWith('/api/files/')) slot = takeSlot(sess.personId, ws.slug)
    else return json(res, 404, NOT_FOUND)
    if (!slot) return json(res, 429, tooMany, { 'retry-after': '5' })
    const busy = workspaces.holdBusy(ws.slug)
    try {
      await workspaces.ensureRunning(ws.slug)
      return await transfer(req, res, sess, ws, url, p, canRun, readOnly, slot, hold)
    } finally {
      slot.release()
      busy()
    }
  }

  // What Publish reads of a workspace (sites.mjs): its file list as the VM reports it (hidden files
  // too, so a .env in a folder is refused rather than quietly skipped), each file through ola-get
  // like a download, whether a file was uploaded by a person, and the workspace's own secrets.
  function siteCtx(ws) {
    return {
      slug: ws.slug,
      list: () => workspaces.filesAsync(ws.slug),
      async read(rel, max) {
        // The one hidden file it may read: a publish copy's record (OLA-244, OLA-267).
        if (!workspaces.validRel(rel) && !workspaces.validRecordRel?.(rel)) return null
        const f = await workspaces.getStream(ws.slug, rel)
        if (!f) return null
        if (f.size > max) return f.kill(), null
        const parts = []
        let n = 0
        try {
          for await (const c of f.stream) {
            n += c.length
            if (n > max) return null
            parts.push(c)
          }
        } catch {
          return null
        } finally {
          f.kill()
        }
        return n === f.size ? Buffer.concat(parts) : null
      },
      uploaded: (rel) => {
        const u = db.prepare('SELECT sha256 FROM uploads WHERE workspace_id = ? AND name_ref = ?').get(ws.id, nameRef(keys, ws.id, rel))
        const now = shas.get(`${ws.slug}\0${rel}`)
        return !!u && (!now || now === u.sha256) // a file Ola wrote over since is no longer the group's upload (OLA-371)
      },
      secrets: () => workspaces.secretValues(ws.slug),
    }
  }

  // ---------------------------------------------------------------- documents (2026-11-17)
  //
  // What happens to a file once it is in the project, whichever way it came (one request or in
  // pieces), all of it inside the VM: a zip is unpacked into a folder (ola-unzip: bombs, paths
  // that climb out, links and absurd counts refused, with the zip kept as a plain file), a SQLite
  // database is attached read-only to the project's data after its integrity check, a document
  // is indexed (OCR for scanned pages). The answer says which, in words the page shows as text.
  async function afterUpload(ws, sess, name) {
    if (/\.zip$/i.test(name)) {
      const z = await workspaces.unzip(ws.slug, name)
      if (z.refused) return { refused: `${name} was not unpacked: ${z.refused}. It is kept as it is, as a file nothing opens.` }
      const at = Date.now()
      const ins = db.prepare('INSERT INTO uploads (workspace_id, name_ref, sha256, size, at) VALUES (?, ?, ?, ?, ?) ON CONFLICT (workspace_id, name_ref) DO UPDATE SET sha256 = excluded.sha256, size = excluded.size, at = excluded.at')
      for (const f of z.files) {
        ins.run(ws.id, nameRef(keys, ws.id, f.path), f.sha256, f.size, at)
        audit(db, { actor: sess.personId, action: 'file_uploaded', workspace: ws.id, nameRef: nameRef(keys, ws.id, f.path), sha256: f.sha256, size: f.size })
      }
      // The zip itself goes: its files are in the folder now.
      if (await workspaces.removeFile(ws.slug, name).catch(() => false)) db.prepare('DELETE FROM uploads WHERE workspace_id = ? AND name_ref = ?').run(ws.id, nameRef(keys, ws.id, name))
      const done = workspaces.holdBusy(ws.slug)
      workspaces.dbAddFolder(ws.slug, z.folder).then((ok) => ok || log(`${ws.slug}: an unpacked folder could not be indexed`)).finally(done)
      return { unpacked: { folder: z.folder, files: z.files.length, renamed: z.renamed?.length ?? 0, skipped: z.skipped ?? 0 } }
    }
    if (/\.(db|sqlite|sqlite3)$/i.test(name)) {
      const a = await workspaces.dbAttach(ws.slug, name)
      if (a.refused) return { refused: `${name} was not added to Data: ${a.refused}.` }
      return { attached: a }
    }
    if (workspaces.isDocument(name)) {
      // Recorded and indexed in the project database, as one Ola downloads is. Not awaited: a
      // long PDF takes seconds, a scanned one longer.
      const done = workspaces.holdBusy(ws.slug)
      workspaces.dbAdd(ws.slug, name, { by: 'upload', ms: 30 * 60_000 }).then((ok) => ok || log(`${ws.slug}: an upload could not be indexed`)).finally(done)
    }
    return {}
  }

  // Uploads in pieces: the front desk's memory says who started which, the VM holds the bytes
  // (/work/.ola/uploads/<id>.part, ola-put). A piece must start where the last one ended, so a
  // dropped connection resumes from what the VM really has. A front desk restart forgets the
  // uploads; the page then starts again (the VM clears parts left for two days).
  const pieces = new Map() // id -> { slug, wsId, personId, name, size, replace, at }
  const PIECES_PER_PERSON = 8
  function pieceOf(sess, ws, id) {
    const u = /^[0-9a-f]{32}$/.test(id) ? pieces.get(id) : null
    if (!u || u.personId !== sess.personId || u.slug !== ws.slug) return null
    if (Date.now() - u.at > 24 * 3600_000) return pieces.delete(id), null
    return u
  }
  async function documentRoute(req, res, sess, ws, url, p, hold) {
    const rel = url.searchParams.get('path') ?? ''
    const plain = workspaces.validRel(rel) && !rel.split('/').some((x) => x.startsWith('.'))
    if (p === '/api/view/table' && req.method === 'GET') {
      if (!plain || !/\.(csv|tsv|xlsx|xlsm)$/i.test(rel)) return json(res, 404, NOT_FOUND)
      const args = ['table', rel, '--offset', String(intParam(url, 'offset', 0, 1e9)), '--limit', String(intParam(url, 'limit', 50, 200) || 50)]
      const sheet = url.searchParams.get('sheet')
      if (sheet && sheet.length <= 64) args.push('--sheet', sheet)
      const sort = url.searchParams.get('sort')
      if (sort && sort.length <= 128) args.push('--sort', sort, '--dir', url.searchParams.get('dir') === 'desc' ? 'desc' : 'asc')
      const q = url.searchParams.get('q')
      if (q && q.trim()) args.push('--q', q.slice(0, 200))
      const t = await workspaces.viewJson(ws.slug, args)
      if (!t || !Array.isArray(t.columns) || !Array.isArray(t.rows)) return json(res, 404, { error: 'not_shown', message: 'That table could not be shown. Download the file instead.' })
      if (url.searchParams.get('first') === '1') audit(db, { actor: sess.personId, action: 'page_opened', workspace: ws.id, nameRef: nameRef(keys, ws.id, rel) })
      return json(res, 200, { table: rel, columns: t.columns.slice(0, 300).map((c) => ({ name: String(c?.name ?? '').slice(0, 200), type: '' })), rows: t.rows.slice(0, 200), total: Number(t.total) || 0, offset: Number(t.offset) || 0, limit: Number(t.limit) || 50, sheets: Array.isArray(t.sheets) ? t.sheets.slice(0, 64).map(String) : null, sheet: typeof t.sheet === 'string' ? t.sheet : null })
    }
    if (p === '/api/thumb' && req.method === 'GET') {
      // A small picture of a thing on the project home: an image as it is, a PDF's first page.
      // Only as an image (never a document of this origin), with a sandbox CSP and nosniff.
      if (!plain || req.headers['sec-fetch-dest'] !== 'image') return json(res, 404, NOT_FOUND)
      const ext = rel.slice(rel.lastIndexOf('.') + 1).toLowerCase()
      const type = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', pdf: 'image/png' }[ext]
      if (!type) return json(res, 404, NOT_FOUND)
      const gone = new AbortController()
      res.on('close', () => gone.abort())
      const f = ext === 'pdf' ? await workspaces.viewStream(ws.slug, ['pdf-page', rel, 1, '--width', 480], { signal: gone.signal }) : await workspaces.getStream(ws.slug, rel, { signal: gone.signal })
      if (!f) return res.destroyed ? undefined : json(res, 404, NOT_FOUND)
      if (f.size > 8 * 1024 * 1024) return f.kill(), json(res, 413, { error: 'too_large' })
      res.writeHead(200, { 'content-type': type, 'content-length': String(f.size), 'cache-control': 'private, max-age=60', 'content-security-policy': "sandbox; default-src 'none'; style-src 'unsafe-inline'" })
      try {
        for await (const c of f.stream) if (!res.write(c) && !res.destroyed) await new Promise((r) => (res.once('drain', r), res.once('close', r)))
        res.end()
      } catch {
        res.destroy()
      } finally {
        f.kill()
      }
      return
    }
    if (p === '/api/disk' && req.method === 'GET') {
      const d = await workspaces.disk(ws.slug)
      const uploaded = db.prepare('SELECT coalesce(sum(size), 0) AS n FROM uploads WHERE workspace_id = ?').get(ws.id).n
      return json(res, 200, { ...d, uploaded: Math.min(uploaded, d.files), maxUpload: cfg.maxLibrary })
    }
    if (p === '/api/uploads' && req.method === 'POST') {
      const body = await readJson(req)
      const name = typeof body?.name === 'string' ? body.name : ''
      const size = body?.size
      if (!validName(name)) return json(res, 400, { error: 'bad_name', message: 'The file name has characters Ola does not accept. Rename it with letters, digits and spaces.' })
      if (!Number.isSafeInteger(size) || size < 0) return json(res, 400, { error: 'bad_size' })
      if (size > cfg.maxLibrary) return json(res, 413, { error: 'too_large', message: tooLargeMessage(cfg.maxLibrary) })
      const free = (await workspaces.disk(ws.slug)).free
      if (size > free * 0.9) return json(res, 507, { error: 'no_room', message: `This project has room for about ${Math.floor((free * 0.9) / 1024 ** 2)} MB more, and the file is ${Math.ceil(size / 1024 ** 2)} MB. Delete something from Files, or ask Bart for more room.` })
      // The same file again (same name and size, same person): carry on where it stopped.
      for (const [id, u] of pieces) {
        if (u.personId === sess.personId && u.slug === ws.slug && u.name === name && u.size === size) {
          const have = await workspaces.uploadStatus(ws.slug, id)
          if (have !== null && have <= size) return (u.at = Date.now()), json(res, 200, { id, have, chunk: cfg.chunkBytes })
          pieces.delete(id)
        }
      }
      if ([...pieces.values()].filter((u) => u.personId === sess.personId).length >= PIECES_PER_PERSON) return json(res, 429, tooMany, { 'retry-after': '30' })
      const id = randomUUID().replace(/-/g, '')
      pieces.set(id, { slug: ws.slug, wsId: ws.id, personId: sess.personId, name, size, replace: body.replace === true, at: Date.now() })
      return json(res, 201, { id, have: 0, chunk: cfg.chunkBytes })
    }
    const m = /^\/api\/uploads\/([0-9a-f]{32})(\/finish)?$/.exec(p)
    const u = m && pieceOf(sess, ws, m[1])
    if (!u) return json(res, 404, { error: 'no_upload', message: 'That upload is no longer under way. Choose the file again to start over.' })
    if (!m[2] && req.method === 'GET') return json(res, 200, { id: m[1], have: (await workspaces.uploadStatus(ws.slug, m[1])) ?? 0, size: u.size })
    if (!m[2] && req.method === 'DELETE') {
      pieces.delete(m[1])
      await workspaces.abortUpload(ws.slug, m[1])
      return json(res, 200, { aborted: true })
    }
    if (!m[2] && req.method === 'PUT') {
      const offset = Number.parseInt(url.searchParams.get('offset') ?? '', 10)
      const declared = Number(req.headers['content-length'])
      if (!Number.isSafeInteger(offset) || offset < 0 || offset + declared > u.size) return json(res, 400, { error: 'bad_offset' })
      let moved = 0
      let mark = 0
      const slow = setInterval(() => (moved - mark < 32 * 1024 && !req.complete ? req.destroy() : (mark = moved)), 30_000)
      async function* counted() {
        for await (const c of req) {
          moved += c.length
          yield c
        }
      }
      try {
        const r = await workspaces.putChunk(ws.slug, m[1], offset, counted(), { maxBytes: declared })
        u.at = Date.now()
        if (r.mismatch) return json(res, 409, { error: 'offset', have: r.have })
        return json(res, 200, { have: r.have })
      } catch (e) {
        if (e.code === 'ABORTED') return json(res, 400, { error: 'aborted' }, { connection: 'close' })
        return json(res, 502, { error: 'write_failed', message: 'A piece could not be written on Ola’s computer. Try again.' })
      } finally {
        clearInterval(slow)
      }
    }
    if (m[2] && req.method === 'POST') {
      const have = await workspaces.uploadStatus(ws.slug, m[1])
      if (have !== u.size) return json(res, 409, { error: 'incomplete', have: have ?? 0, message: 'Not all of the file has arrived yet.' })
      let got
      try {
        got = await workspaces.finishUpload(ws.slug, m[1], u.name, { replace: u.replace })
      } catch (e) {
        if (e.code === 'EXISTS') return json(res, 409, { error: 'exists', message: `There is already a file called ${u.name}.` })
        return json(res, 502, { error: 'write_failed', message: 'The file could not be written on Ola’s computer. Nothing was kept.' })
      }
      pieces.delete(m[1])
      const ref = nameRef(keys, ws.id, u.name)
      db.prepare('INSERT INTO uploads (workspace_id, name_ref, sha256, size, at) VALUES (?, ?, ?, ?, ?) ON CONFLICT (workspace_id, name_ref) DO UPDATE SET sha256 = excluded.sha256, size = excluded.size, at = excluded.at').run(ws.id, ref, got.sha256, got.size, Date.now())
      audit(db, { actor: sess.personId, action: 'file_uploaded', workspace: ws.id, nameRef: ref, sha256: got.sha256, size: got.size })
      return json(res, 201, { path: u.name, size: got.size, sha256: got.sha256, ...(await afterUpload(ws, sess, u.name)) })
    }
    return json(res, 404, NOT_FOUND)
  }

  const TABLE = /^[A-Za-z0-9_][A-Za-z0-9_ .-]{0,127}$/
  const intParam = (url, k, d, max) => Math.min(max, Math.max(0, Number.parseInt(url.searchParams.get(k) ?? '', 10) || d))
  async function dataRoute(req, res, ws, url, p, hold) {
    if (p === '/api/data') return json(res, 200, await workspaces.dbApi(ws.slug, ['tables']))
    if (p === '/api/data/table') {
      const name = url.searchParams.get('name') ?? ''
      if (!TABLE.test(name)) return json(res, 404, NOT_FOUND)
      const args = ['browse', '--table', name, '--offset', String(intParam(url, 'offset', 0, 1e9)), '--limit', String(intParam(url, 'limit', 50, 200) || 50)]
      const sort = url.searchParams.get('sort')
      if (sort && sort.length <= 128) args.push('--sort', sort, '--dir', url.searchParams.get('dir') === 'desc' ? 'desc' : 'asc')
      const q = url.searchParams.get('q')
      if (q && q.trim()) args.push('--q', q.slice(0, 200))
      return json(res, 200, await workspaces.dbApi(ws.slug, args))
    }
    if (p === '/api/data/docs') {
      const args = ['docs', '--offset', String(intParam(url, 'offset', 0, 1e9)), '--limit', String(intParam(url, 'limit', 50, 100) || 50)]
      const q = url.searchParams.get('q')
      if (q && q.trim()) args.push('--q', q.slice(0, 200))
      return json(res, 200, await workspaces.dbApi(ws.slug, args))
    }
    if (p === '/api/data/download' || p === '/api/data/xlsx') {
      const name = url.searchParams.get('name') ?? ''
      if (p === '/api/data/xlsx' && !TABLE.test(name)) return json(res, 404, NOT_FOUND)
      const s = workspaces.dbStream(ws.slug, p === '/api/data/download' ? ['backup'] : ['xlsx', '--table', name])
      res.on('close', () => s.kill())
      hold()
      const file = p === '/api/data/download' ? `${ws.slug}-data.db` : `${name}.xlsx`
      let started = false
      for await (const c of s.stream) {
        if (!started) {
          started = true
          res.writeHead(200, { 'content-type': p === '/api/data/download' ? 'application/vnd.sqlite3' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(file)}`, 'cache-control': 'no-store' })
        }
        if (!res.write(c)) await new Promise((r) => (res.once('drain', r), res.once('close', r)))
        if (res.destroyed) break
      }
      const code = await s.done
      if (!started) return json(res, code === 4 ? 404 : 502, code === 4 ? NOT_FOUND : { error: 'data_failed', message: 'The download could not be made just now. Try again in a minute.' })
      if (code !== 0) return res.destroy()
      return res.end()
    }
    return json(res, 404, NOT_FOUND)
  }

  async function transfer(req, res, sess, ws, url, p, canRun, readOnly, slot, hold) {
    if (p === '/api/files' && req.method === 'GET') {
      const files = await fileEntries(ws)
      return json(res, 200, { files: files.slice(0, MAX_LISTED), ...(files.length > MAX_LISTED ? { more: files.length - MAX_LISTED } : {}) })
    }
    if (p === '/api/files' && req.method === 'POST') {
      const name = url.searchParams.get('name') ?? ''
      const tooBig = { error: 'too_large', message: tooLargeMessage(cfg.maxUpload) }
      // A signed-in upload may take its time, but not trickle: under 32 KiB in 30 s ends it.
      let got
      let moved = 0
      let mark = 0
      const slow = setInterval(() => (moved - mark < 32 * 1024 && !req.complete ? req.destroy() : (mark = moved)), 30_000)
      async function* counted() {
        for await (const c of req) {
          moved += c.length
          yield c
        }
      }
      try {
        got = await workspaces.putStream(ws.slug, name, counted(), { replace: url.searchParams.get('replace') === '1', maxBytes: cfg.maxUpload })
      } catch (e) {
        if (e.code === 'EXISTS') return json(res, 409, { error: 'exists', message: `There is already a file called ${name}.` })
        if (e.code === 'TOO_LARGE') return json(res, 413, tooBig, { connection: 'close' })
        audit(db, { actor: sess.personId, action: 'file_uploaded', workspace: ws.id, nameRef: nameRef(keys, ws.id, name), ok: false })
        return json(res, 502, { error: 'write_failed', message: 'The file could not be written on Ola’s computer. Nothing was kept.' })
      } finally {
        clearInterval(slow)
      }
      const ref = nameRef(keys, ws.id, name)
      db.prepare('INSERT INTO uploads (workspace_id, name_ref, sha256, size, at) VALUES (?, ?, ?, ?, ?) ON CONFLICT (workspace_id, name_ref) DO UPDATE SET sha256 = excluded.sha256, size = excluded.size, at = excluded.at').run(ws.id, ref, got.sha256, got.size, Date.now())
      audit(db, { actor: sess.personId, action: 'file_uploaded', workspace: ws.id, nameRef: ref, sha256: got.sha256, size: got.size })
      return json(res, 201, { path: name, size: got.size, sha256: got.sha256, ...(await afterUpload(ws, sess, name)) })
    }
    if (p.startsWith('/api/files/')) {
      let rel
      try {
        rel = decodeURIComponent(p.slice('/api/files/'.length))
      } catch {
        return json(res, 404, NOT_FOUND)
      }
      if (!workspaces.validRel(rel) || rel.split('/').some((x) => x.startsWith('.'))) return json(res, 404, NOT_FOUND)
      const ref = nameRef(keys, ws.id, rel)
      if (req.method === 'GET') {
        // The exec dies with the request: a browser that gives up before the header kills it, and
        // ola-get refuses anything but a regular file at once (a FIFO hung it; review L1).
        const gone = new AbortController()
        res.on('close', () => gone.abort())
        const f = await workspaces.getStream(ws.slug, rel, { signal: gone.signal })
        if (!f) return res.destroyed ? undefined : json(res, 404, NOT_FOUND)
        if (res.destroyed) return f.kill()
        if (!slot.grow(f.size)) {
          f.kill()
          return json(res, 503, { error: 'busy', message: 'Ola’s computer is moving a lot of data just now. Try the download again in a minute.' }, { 'retry-after': '30' })
        }
        hold()
        res.writeHead(200, {
          'content-type': 'application/octet-stream',
          'content-length': String(f.size),
          'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(rel.split('/').pop())}`,
          'cache-control': 'no-store',
        })
        const sha = createHash('sha256')
        let sent = 0
        // A download must keep moving like an upload: under 32 KiB taken in 30 s ends it, so an
        // unread one cannot hold its exec and its bytes for good (second review, 2026-11-16).
        let mark = 0
        const slow = setInterval(() => (sent - mark < 32 * 1024 ? res.destroy() : (mark = sent)), Number(process.env.OLA_FD_SLOW_MS) || 30_000)
        try {
          for await (const c of f.stream) {
            sha.update(c)
            sent += c.length
            // A response already destroyed (the client left while the next chunk was on its way)
            // never emits 'drain' or 'close' again: waiting for either held the download's exec,
            // slot and bytes for good (third review, 2026-11-16; the same in views.mjs).
            if (!res.write(c) && !res.destroyed) await new Promise((r) => (res.once('drain', r), res.once('close', r)))
            if (res.destroyed) break
          }
          res.end()
        } catch {
          res.destroy()
        } finally {
          clearInterval(slow)
          f.kill()
        }
        const whole = sent === f.size && !res.destroyed
        audit(db, { actor: sess.personId, action: 'file_downloaded', workspace: ws.id, nameRef: ref, sha256: whole ? sha.digest('hex') : null, size: sent, ok: whole })
        return
      }
      if (req.method === 'DELETE') {
        if (!canRun) return json(res, 403, readOnly)
        if (!(await workspaces.removeFile(ws.slug, rel))) return json(res, 404, NOT_FOUND)
        // Its document row and index entries go with it.
        await workspaces.dbRemove(ws.slug, rel)
        const row = db.prepare('SELECT sha256, size FROM uploads WHERE workspace_id = ? AND name_ref = ?').get(ws.id, ref)
        db.prepare('DELETE FROM uploads WHERE workspace_id = ? AND name_ref = ?').run(ws.id, ref)
        audit(db, { actor: sess.personId, action: 'file_deleted', workspace: ws.id, nameRef: ref, sha256: row?.sha256 ?? null, size: row?.size ?? null })
        return json(res, 200, { deleted: rel })
      }
    }
    if (p === '/api/activity' && req.method === 'GET') {
      // What happened to this workspace's data, newest first. File names are matched back from
      // the keyed hashes of the files that are still there; a deleted file shows no name.
      const names = new Map((await fileEntries(ws)).map((f) => [nameRef(keys, ws.id, f.path).toString('hex'), f.path]))
      // "Read by a run" rows are the workspace's own claim (from its event stream), so they get
      // their own 200: however many a hostile run reports, they cannot push what people did
      // (uploads, downloads, deletes, runs started) out of the view (review of 2026-11-16, H2).
      const q = (kind) =>
        db
          .prepare(
            `SELECT a.id, a.at, a.action, a.actor_kind, p.display_name AS who, a.name_ref, a.sha256, a.size, a.ok FROM audit a LEFT JOIN people p ON p.id = a.actor_person_id
             WHERE a.workspace_id = ? AND (a.actor_kind = 'run') = ? ORDER BY a.id DESC LIMIT 200`,
          )
          .all(ws.id, kind ? 1 : 0)
      const rows = [...q(false), ...q(true)].sort((x, y) => y.id - x.id)
      return json(res, 200, {
        activity: rows.map((r) => ({ at: new Date(r.at).toISOString(), action: r.action, by: r.actor_kind === 'admin' ? 'Bart' : r.who ?? null, viaRun: r.actor_kind === 'run', file: r.name_ref ? names.get(Buffer.from(r.name_ref).toString('hex')) ?? null : null, size: r.size, sha256: r.sha256, ok: !!r.ok })),
      })
    }
    return json(res, 404, NOT_FOUND)
  }

  // ---------------------------------------------------------------- the apps' cloud (OLA-150)
  //
  // Bart, 2026-11-18: "cloud sessions that I can see from the website or the apps". The Mac and
  // iPhone apps signed in to an account (devices.mjs: name and password, a device pass, no cookie)
  // reach the same projects, conversations and files as that person's browser, through the same
  // membership checks (workspaceRoute), and nothing else:
  //   GET /api/device/projects                     the person's projects, as /api/me lists them
  //   GET /api/device/projects/on                  which of them have their computer on, as /api/projects/on
  //   POST /api/device/projects                    a new project, as POST /api/projects (admins)
  //   POST /api/device/projects/off|rename|delete  as /api/projects/off|rename|delete
  //   POST /api/device/projects/wake               its computer on, as /api/project/wake (the dot's yes)
  //   ANY /api/device/w/<project>/oc/<opencode>    the web's one list of opencode routes (proxy.mjs)
  //   GET /api/device/w/<project>/oc/api/info      answered here: the pass and the membership work
  //   GET /api/device/w/<project>/api/files[/<f>]  the file list and a download
  //   GET /api/device/w/<project>/api/fallback     the project's fallbacks (OLA-337)
  //   POST /api/device/w/<project>/api/hosted/run  one request on the hosted model or a picked choice
  //   GET /api/device/w/<project>/api/site/preview  the files a publish yes would put online (owner only)
  //   GET /api/device/w/<project>/api/build-plan?id=  a big build's plan, for its yes card (OLA-575)
  //   POST /api/device/w/<project>/api/page-ai      a page's ola/ai/ call from the apps' page view (pageai.mjs)
  //   POST /api/device/w/<project>/api/page-search  a page's ola/search/ call from the apps' page view (pagesearch.mjs)
  //   POST /api/device/w/<project>/api/files?name=  one file added, as the website's Upload
  //   POST|GET|PUT|DELETE /api/device/w/<project>/api/uploads[/<id>[/finish]]  a big file in pieces
  //   DELETE /api/device/w/<project>/api/files/<f>  a file deleted
  //   GET|POST|DELETE /api/device/w/<project>/api/wrong  "This was wrong" (OLA-235)
  //   GET /api/device/w/<project>/api/project       what Ola made, its sources, the links elsewhere
  //   GET /api/device/w/<project>/api/site          what is published; POST .../api/site/publish|unpublish (owner only)
  //   GET /api/device/w/<project>/api/settings, /api/disk; POST .../api/settings/web,
  //     /api/fallback/settings, /api/hosted/settings, /api/claude/settings  the project's Settings
  // Under /api/device/ the TLS front lets a pass through (ops/tls.mjs) and nowhere else. A write
  // needs no Origin or CSRF token: the pass is never sent by a browser on its own.
  // The person's projects, the one changed last first (projects.mjs, OLA-593): one list for the
  // website (/api/me) and the apps (/api/device/projects), which show it in the order sent.
  const projectsOf = (personId) => listProjects(db, personId, { workedAt: workspaces.workedAt })
  async function deviceCloud(req, res, url, p) {
    const dev = devices.deviceFor(req)
    if (!dev) return json(res, 401, { error: 'signed_out' })
    // Which of the person's projects have their computer on: the apps' orange dot (Bart, Dec 8: "just
    // like in the web app"), asked every few seconds, so it is not counted as the person working.
    if (p === '/api/device/projects/on') return req.method === 'GET' ? json(res, 200, { on: workspaces.onNow(projectsOf(dev.personId).map((x) => x.slug)) }) : json(res, 405, { error: 'method' })
    seen(dev.personId)
    // The projects' column in the apps, under the website's own rules (newProject and the rest above):
    // Turn off on a project's "…" (Bart, Dec 8: "like we have on the web app"), "+", Rename, Delete.
    const person = { personId: dev.personId, handle: dev.person.handle, name: dev.person.name, isAdmin: dev.person.admin }
    const column = { '/api/device/projects/off': turnOffProject, '/api/device/projects/rename': (s, b) => changeProject(s, 'rename', b), '/api/device/projects/delete': (s, b) => changeProject(s, 'delete', b) }
    if (column[p]) return req.method === 'POST' ? send(res, await column[p](person, await readJson(req, 16 * 1024))) : json(res, 405, { error: 'method' })
    if (p === '/api/device/projects/wake') {
      if (req.method !== 'POST') return json(res, 405, { error: 'method' })
      const r = await turnOnProject(person, await readJson(req, 16 * 1024))
      return r.refused ? startRefused(res, r.refused) : send(res, r)
    }
    if (p === '/api/device/projects' && req.method === 'POST') return send(res, await newProject(person, await readJson(req, 16 * 1024)))
    if (p === '/api/device/projects') return req.method === 'GET' ? json(res, 200, { projects: projectsOf(dev.personId) }) : json(res, 405, { error: 'method' })
    const m = /^\/api\/device\/w\/([^/]{1,40})(\/.*)$/.exec(p)
    const rest = m?.[2] ?? ''
    const files = req.method === 'GET' && (rest === '/api/files' || rest.startsWith('/api/files/'))
    // The project's fallbacks, and one request handed to the hosted open model or a picked choice
    // (OLA-337: the Mac app's "Try again with" and the choice in its box, in a cloud project).
    const fallback = (req.method === 'GET' && rest === '/api/fallback') || (req.method === 'POST' && rest === '/api/hosted/run')
    // The front desk's look at the files before a publish yes (OLA-325): the apps' card shows the
    // same sizes, left-out line and warnings as the website's sheet, and its yes the fingerprint.
    const sitePreview = req.method === 'GET' && rest === '/api/site/preview'
    // A big build's plan for the apps' yes card (OLA-575), as the website reads it.
    const buildPlan = req.method === 'GET' && rest === '/api/build-plan'
    // Add files and Delete in the apps (Dec 8: "as the website does"): the website's own routes, with
    // their limits, their sentences and their rule (owners and members), in one piece or in pieces.
    const fileChange = (req.method === 'POST' && rest === '/api/files') || (req.method === 'DELETE' && rest.startsWith('/api/files/')) || (req.method === 'POST' && rest === '/api/uploads') || /^\/api\/uploads\/[0-9a-f]{32}(\/finish)?$/.test(rest)
    // "This was wrong" under an answer of Ola's, and taking it back: the website's route and rules.
    const wrongMark = rest === '/api/wrong' && ['GET', 'POST', 'DELETE'].includes(req.method)
    // Made by Ola, its sources and the links elsewhere, as the website's panel reads them (a look:
    // with the computer off, what was kept at the stop).
    const made = req.method === 'GET' && rest === '/api/project'
    // Publish and Unpublish from that list (Dec 8): the website's routes and rule (the owner only).
    const publishing = (req.method === 'GET' && rest === '/api/site') || (req.method === 'POST' && (rest === '/api/site/publish' || rest === '/api/site/unpublish'))
    // A cloud project's Settings, as the website's page: the fallbacks and "When a request looks like
    // a stretch" (the owner), web search and downloads (owners and members), the room it takes.
    const projectSettings = (req.method === 'GET' && (rest === '/api/settings' || rest === '/api/disk')) || (req.method === 'POST' && ['/api/settings/web', '/api/fallback/settings', '/api/hosted/settings', '/api/claude/settings'].includes(rest))
    // A page's own address for a signed-in device to open in the browser (OLA-576): {url}, the same
    // short-lived link the website's Open sends a person to.
    if (m && req.method === 'GET' && rest === '/api/open-link') {
      const ws = membership(dev.personId, m[1])
      const rel = url.searchParams.get('path') ?? ''
      if (!appdomain || !ws || kindOf(rel) !== 'page' || !workspaces.validRel(rel) || rel.split('/').some((x) => x.startsWith('.'))) return json(res, 404, NOT_FOUND)
      if (ws.status !== 'active') return json(res, 423, CLOSED)
      return json(res, 200, { url: appdomain.link(req, { personId: dev.personId, device: dev }, ws, rel) })
    }
    // AI in a page Ola built, opened in the Mac or iPhone app's own page view (Bart, Dec 9: a feature
    // goes on all three apps): the page's POST to ola/ai/, passed on by the app as the signed-in
    // device for a project the person is in. The same call, caps and queue as the preview's (pageai.mjs):
    // counted for the project, the visitor's address is the device's.
    if (m && (rest === '/api/page-ai' || rest === '/api/page-search')) {
      const ws = membership(dev.personId, m[1])
      if (!ws) return json(res, 404, NOT_FOUND)
      if (ws.status !== 'active') return json(res, 423, CLOSED)
      return (rest === '/api/page-ai' ? pageAi : pageSearch).handle(req, res, { key: ws.slug, address: clientOf(req) })
    }
    if (!m || (!rest.startsWith('/oc/') && !files && !fallback && !sitePreview && !buildPlan && !fileChange && !wrongMark && !made && !publishing && !projectSettings)) return json(res, 404, NOT_FOUND)
    // The project is named by the path; whatever the device sent as X-Ola-Workspace is replaced.
    req.headers['x-ola-workspace'] = m[1]
    if (rest === '/oc/api/info' && req.method === 'GET') {
      const ws = membership(dev.personId, m[1])
      if (!ws) return json(res, 404, NOT_FOUND)
      if (ws.status !== 'active') return json(res, 423, CLOSED)
      return json(res, 200, { data: { project: ws.slug, name: ws.name, role: ws.role } })
    }
    const sess = { personId: dev.personId, handle: dev.person.handle, name: dev.person.name, isAdmin: dev.person.admin, device: dev }
    return workspaceRoute(req, res, sess, url, rest)
  }

  // ---------------------------------------------------------------- Publish from a Mac (OLA-223)
  //
  // Bart, 2026-11-19: "when i'm on the local computer, there's no reason it shouldn't be able to
  // publish to the ola server if the user asks for it". A signed-in device (the Mac app or `ola`,
  // through its model door: the agent's `ola-publish` never holds the device's pass) publishes a
  // folder of its files at sites.ola.cx/<name>/, under the rules of cloud Publish (sites.mjs prepare:
  // the list, the secret and private-data check, the caps, the kinds of file, the fingerprint of the
  // list the person saw) and a name the person owns (makeSiteNames):
  //   GET  /api/device/sites             the person's sites: names, addresses, what is up
  //   POST /api/device/sites/preview     {name, folder, files}: the exact list and the address; nothing leaves
  //   POST /api/device/sites/publish     the same, with {fingerprint, confirm: true}: published
  //   POST /api/device/sites/unpublish   {name}: taken down (the name stays the person's)
  // The files come in the body as base64; hidden files and working folders only by name.
  const NOT_ON = 'Publishing to sites.ola.cx is not switched on yet on Ola’s server, so nothing was published. The page is still on this Mac; Ola can put it online with GitHub and Vercel instead, or publish it here once Ola’s team switches it on.'
  async function deviceSites(req, res, p) {
    const dev = devices.deviceFor(req)
    if (!dev) return json(res, 401, { error: 'signed_out' })
    seen(dev.personId)
    if (p === '/api/device/sites') {
      if (req.method !== 'GET') return json(res, 405, { error: 'method' })
      const list = siteNames.mine(dev.personId).map((r) => ({ name: r.name, url: `${sites.origin}/${r.name}/`, published: sites.status(r.name), takenDown: !!r.taken_down_at }))
      return json(res, 200, { sites: list, origin: sites.origin, configured: sites.configured(), acceptableUse: ACCEPTABLE_USE })
    }
    const what = { '/api/device/sites/preview': 'preview', '/api/device/sites/publish': 'publish', '/api/device/sites/unpublish': 'unpublish' }[p]
    if (!what) return json(res, 404, NOT_FOUND)
    if (req.method !== 'POST') return json(res, 405, { error: 'method' })
    const body = await readJson(req, what === 'unpublish' ? 4096 : Math.ceil((cfg.sites.maxTotal * 4) / 3) + 4 * 1024 * 1024, 120_000)
    if (!body) return json(res, 400, { error: 'bad_json', message: 'The request was not one Ola can read, or larger than one publish takes. Nothing was published.' })
    const ref = (name) => nameRef(keys, 0, `site:${name}`)
    if (what === 'unpublish') {
      const name = typeof body.name === 'string' ? body.name.trim().toLowerCase() : ''
      const r = siteNames.row(name)
      if (!r || r.person_id !== dev.personId) return json(res, 404, { error: 'not_yours', message: `You have no site at sites.ola.cx/${name}/.` })
      const out = await sites.unpublish(name)
      if (out.status === 200) audit(db, { actor: dev.personId, action: 'site_unpublished', nameRef: ref(name), size: out.body.files })
      return json(res, out.status, out.body)
    }
    const sent = readSent(body, cfg.sites)
    if (sent.refused) return json(res, sent.refused.status, sent.refused.body)
    const { name, folder, files } = sent.ok
    const problem = siteNames.problem(name, dev.personId)
    if (problem) return json(res, problem.status, problem.body)
    if (what === 'publish' && body.confirm !== true) return json(res, 400, { error: 'confirm', message: 'Publishing needs the person’s yes for this list.' })
    const slot = takeSlot(dev.personId, `site:${name}`)
    if (!slot) return json(res, 429, tooMany, { 'retry-after': '5' })
    try {
      const ctx = sentCtx(name, folder, files)
      if (what === 'preview') {
        const r = await sites.preview(ctx, { folder })
        if (r.body?.error === 'secret') audit(db, { actor: dev.personId, action: 'site_refused', nameRef: ref(name), ok: false })
        return json(res, r.status, r.status === 200 ? { ...r.body, name, configured: sites.configured(), ...(sites.configured() ? {} : { notOn: NOT_ON }) } : r.body)
      }
      // No deploy token on the server yet (~/.ola/sites.env, OLA-209): said plainly, no name taken.
      if (!sites.configured()) return json(res, 503, { error: 'not_set_up', message: NOT_ON })
      // The name is taken now, with no await since problem() said yes; a first publish that fails
      // gives it back.
      const fresh = siteNames.claim(name, dev.personId)
      const was = sites.status(name)
      const r = await sites.publish(ctx, { folder }, typeof body.fingerprint === 'string' ? body.fingerprint : '')
      if (r.status !== 200 && fresh) siteNames.release(name, dev.personId)
      if (r.body?.error === 'secret') audit(db, { actor: dev.personId, action: 'site_refused', nameRef: ref(name), ok: false })
      if (r.status === 200) audit(db, { actor: dev.personId, action: was ? 'site_updated' : 'site_published', nameRef: ref(name), size: r.body.total, sha256: r.body.fingerprint })
      return json(res, r.status, r.status === 200 ? { ...r.body, name } : r.body)
    } finally {
      slot.release()
    }
  }

  async function handle(req, res) {
    // A request pipelined behind one already refused and closing is not answered.
    if (lingering(req)) return req.socket.destroy()
    // A project's own address under the apps' domain (appdomain.mjs): its own checks and headers.
    const appSlug = slugOfHost(cfg.app, req.headers.host)
    if (appSlug !== undefined) return appdomain.handle(req, res, appSlug)
    secure(res, https)
    if (req.headers.host !== originHost) return json(res, 421, { error: 'wrong_host' })
    const url = new URL(req.url ?? '/', cfg.origin)
    const p = url.pathname
    // A page's AI address (pageai.mjs), before the origin rule below: the page's origin is opaque (the
    // preview) or another site (sites.ola.cx, passed on by its host), and the call is not a sign-in.
    // Its search address (pagesearch.mjs) the same way, ola/search/ beside the page.
    if ((isAiPath(p) || isSearchPath(p)) && p.startsWith('/v/')) {
      const slug = views.aiSlug(req, p)
      if (!slug) return json(res, 404, NOT_FOUND, { 'access-control-allow-origin': '*' })
      return (isAiPath(p) ? pageAi : pageSearch).handle(req, res, { key: slug, address: clientOf(req) })
    }
    const aiSite = /^\/ola\/(ai|search)\/site\/([a-z0-9][a-z0-9-]{0,62})\/?$/.exec(p)
    if (aiSite) {
      if (!sites.status(aiSite[2])) return json(res, 404, NOT_FOUND, { 'access-control-allow-origin': '*' })
      // The visitor's address as the site's host passed it on (its first X-Forwarded-For); the per-page
      // day cap holds whatever a caller writes there.
      const fwd = String(req.headers['x-forwarded-for'] ?? '').split(',')[0].trim()
      return (aiSite[1] === 'ai' ? pageAi : pageSearch).handle(req, res, { key: aiSite[2], address: fwd ? addressKey(fwd) : clientOf(req) })
    }
    const api = p.startsWith('/api/') || p.startsWith('/oc/')
    const site = req.headers['sec-fetch-site']
    if (api && site && site !== 'same-origin' && site !== 'none') return json(res, 403, { error: 'cross_site' })
    // What this release serves (only past the door with a device's pass): the Mac app compares skills.
    if (p === '/api/device/version' && req.method === 'GET') return json(res, 200, release)
    // A signed-in device (the Mac app, the command line): its pass, no cookie, no Origin (devices.mjs).
    if (devices.enabled && (p === '/api/device/projects' || p === '/api/device/projects/on' || p === '/api/device/projects/off' || p === '/api/device/projects/wake' || p === '/api/device/projects/rename' || p === '/api/device/projects/delete' || p.startsWith('/api/device/w/'))) return deviceCloud(req, res, url, p)
    if (devices.enabled && (p === '/api/device/sites' || p.startsWith('/api/device/sites/'))) return deviceSites(req, res, p)
    if (devices.isDeviceRoute(p)) return devices.handle(req, res, p)
    const writes = req.method !== 'GET' && req.method !== 'HEAD'
    if (writes && req.headers.origin !== cfg.origin) return json(res, 403, { error: 'wrong_origin' })

    if (p === '/api/health') return json(res, 200, { ok: true })
    // Apple's check that the Ola Mac app may use this site's passkeys (webcredentials): a fixed
    // file, no cookie. The TLS front lets exactly this GET through without its passcode.
    if (p === AASA_PATH && (req.method === 'GET' || req.method === 'HEAD')) return json(res, 200, AASA)
    // A page Ola built, under its grant (views.mjs): no cookie is needed or wanted here.
    if (p.startsWith('/v/')) return views.serve(req, res, p)

    // ---------------------------------------------- sign-in (no session yet)
    if (p.startsWith('/api/auth/')) {
      if (req.method !== 'POST') return json(res, 405, { error: 'method' })
      const body = await readJson(req)
      if (!body) return json(res, 400, { error: 'bad_json' })
      if (!auth.allow(p.slice('/api/auth/'.length), clientOf(req), body)) return json(res, 429, { error: 'slow_down', message: 'Too many tries. Wait a minute and try again.' }, { 'retry-after': '60' })
      let r
      if (p === '/api/auth/register/options') r = await auth.registerOptions(body.invite)
      else if (p === '/api/auth/register/verify') r = await auth.registerVerify(body.ceremony, body.response)
      else if (p === '/api/auth/login/options') r = await auth.loginOptions()
      else if (p === '/api/auth/login/verify') r = await auth.loginVerify(body.ceremony, body.response)
      // Passwords: sign in, choose one from an invitation, set one from the admin's link.
      else if (p === '/api/auth/password') r = await auth.passwordSignIn(body, clientOf(req), parseCookie(req.headers.cookie ?? '')[auth.knownCookieName] ?? null)
      else if (p === '/api/auth/invite/info') r = auth.inviteInfo(body.invite)
      else if (p === '/api/auth/invite/password') r = await auth.invitePassword(body.invite, body.password)
      else if (p === '/api/auth/reset/info') r = auth.resetInfo(body.token)
      else if (p === '/api/auth/reset') r = await auth.reset(body.token, body.password)
      else return json(res, 404, NOT_FOUND)
      const cookies = r.cookies ?? (r.cookie ? [r.cookie] : [])
      return json(res, r.status, r.body, { ...(r.headers ?? {}), ...(cookies.length ? { 'set-cookie': cookies } : {}) })
    }

    // ---------------------------------------------- signed in
    if (api) {
      const sess = auth.session(req)
      if (!sess) return json(res, 401, { error: 'signed_out', message: 'You are signed out. Sign in again.' }, { 'set-cookie': auth.clearCookie })
      if (writes && !auth.csrfOk(sess, req)) return json(res, 403, { error: 'csrf', message: 'Reload the page and try again.' })
      seen(sess.personId)
      if (p === '/api/me' && req.method === 'GET') {
        const list = projectsOf(sess.personId)
        const dl = devices.enabled ? devices.list(sess) : null
        return json(res, 200, { person: { handle: sess.handle, name: sess.name, ...(sess.isAdmin ? { admin: true } : {}) }, csrf: sess.csrf, workspaces: list, machine: { working: working(sess.personId), capacity: cfg.capacity }, policy: { deleteNotice: cfg.deleteNotice, maxUpload: cfg.maxUpload, searchProvider: cfg.searchProvider }, notices: auth.notices(sess), devices: dl ? { allowed: dl.allowed, count: dl.devices.length } : null })
      }
      // Devices: the page approves an app's sign-in, lists the person's computers, removes one.
      if (p === '/api/device/grant' && req.method === 'POST') return devices.grant(req, res, sess)
      if (p === '/api/devices' || p.startsWith('/api/devices/')) {
        if (!devices.enabled) return json(res, 404, NOT_FOUND)
        if (p === '/api/devices' && req.method === 'GET') return json(res, 200, devices.list(sess))
        if (req.method === 'DELETE') {
          const r = devices.remove(sess, p.slice('/api/devices/'.length))
          return json(res, r.status, r.body)
        }
        return json(res, 404, NOT_FOUND)
      }
      // "Open" on a page: a navigation from the app (same-origin, so the Strict cookie came along).
      if (p === '/api/open' && req.method === 'GET') return appdomain && kindOf(url.searchParams.get('path') ?? '') === 'page' ? appdomain.open(req, res, sess, url) : views.open(req, res, sess, url)
      // The Quality page (admins only): comparisons over time, Ola against Claude, the copies; and
      // the weekly number as a small JSON for the lead's board.
      if ((p === '/api/quality' || p === '/api/quality/weekly') && req.method === 'GET') {
        if (!sess.isAdmin) return json(res, 404, NOT_FOUND)
        return json(res, 200, p === '/api/quality' ? compare.quality() : compare.weekly())
      }
      // "New project" on the projects page: admins only (anyone else hears 404), the same code as
      // `admin.mjs create-workspace`. The project goes in the admin's own team, the one their
      // newest project is in (a team named after them when they have none), with them as owner.
      if (p === '/api/projects' && req.method === 'POST') return send(res, await newProject(sess, await readJson(req)))
      // OLA-591, the admin's panel: everything happening on this machine now (now.mjs), and turning
      // off any project's computer. Anyone else hears 404, as for the other admin routes.
      if (p === '/api/admin/now' && req.method === 'GET') {
        if (!sess.isAdmin) return json(res, 404, NOT_FOUND)
        return json(res, 200, rightNow.snapshot())
      }
      if (p === '/api/admin/off' && req.method === 'POST') {
        if (!sess.isAdmin) return json(res, 404, NOT_FOUND)
        const body = await readJson(req)
        const w = typeof body?.slug === 'string' ? db.prepare("SELECT slug FROM workspaces WHERE slug = ? AND status = 'active'").get(body.slug) : null
        if (!w) return json(res, 404, NOT_FOUND)
        try {
          const was = await workspaces.turnOff(w.slug, `the admin ${sess.handle}, from the admin page`)
          return json(res, 200, { ok: true, was: was ? 'on' : 'off' })
        } catch {
          return json(res, 502, { error: 'not_off', message: 'Ola’s computer could not turn this project off just now. Try again in a moment.' })
        }
      }
      // OLA-589, the Projects page: which of the person's own projects have their computer on, and
      // "Turn off" for one of them. Never another person's project: both go by membership.
      if (p === '/api/projects/on' && req.method === 'GET') {
        const mine = db.prepare("SELECT w.slug FROM memberships m JOIN workspaces w ON w.team_id = m.team_id WHERE m.person_id = ? AND w.status = 'active'").all(sess.personId).map((r) => r.slug)
        return json(res, 200, { on: workspaces.onNow(mine), capacity: cfg.capacity })
      }
      if (p === '/api/projects/off' && req.method === 'POST') return send(res, await turnOffProject(sess, await readJson(req)))
      // OLA-597, the "…" on Your projects: a new name, or the project deleted for good. Its owner only.
      if ((p === '/api/projects/rename' || p === '/api/projects/delete') && req.method === 'POST') return send(res, await changeProject(sess, p.endsWith('rename') ? 'rename' : 'delete', await readJson(req)))
      if (p === '/api/signout' && req.method === 'POST') {
        auth.signOut(sess)
        return json(res, 200, { ok: true }, { 'set-cookie': auth.clearCookie })
      }
      // The person's own account: password, passkeys, the "ask for my passkey" switch, their Macs.
      if (p === '/api/account' && req.method === 'GET') return json(res, 200, auth.account(sess))
      if (p.startsWith('/api/account/')) {
        if (req.method !== 'POST') return json(res, 405, { error: 'method' })
        const body = await readJson(req)
        if (!body) return json(res, 400, { error: 'bad_json' })
        let r
        if (p === '/api/account/password') r = await auth.setPassword(sess, body)
        else if (p === '/api/account/require-passkey') r = await auth.setRequirePasskey(sess, body)
        else if (p === '/api/account/passkey/options') r = await auth.addPasskeyOptions(sess, body)
        else if (p === '/api/account/passkey/verify') r = await auth.addPasskeyVerify(sess, body.ceremony, body.response)
        else if (p === '/api/account/signout-everywhere') {
          auth.signOutEverywhere(sess)
          return json(res, 200, { ok: true }, { 'set-cookie': auth.clearCookie })
        } else return json(res, 404, NOT_FOUND)
        return json(res, r.status, r.body, r.headers ?? {})
      }
      return await workspaceRoute(req, res, sess, url, p)
    }

    // ---------------------------------------------- the page
    // Only the built app. Nothing a workspace made is ever served from this origin: a site or
    // preview the agent builds gets its own origin (appdomain.mjs, README "Apps with their own address").
    if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, { error: 'method' })
    let rel = '/'
    try {
      rel = decodeURIComponent(p)
    } catch {}
    let file = path.join(cfg.dist, path.normalize(rel).replace(/^([/\\])+/, ''))
    if (!file.startsWith(cfg.dist + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) file = path.join(cfg.dist, 'index.html')
    const type = TYPES[path.extname(file)]
    if (!type) return json(res, 404, NOT_FOUND)
    res.writeHead(200, {
      'content-type': type,
      'cache-control': file.includes(`${path.sep}assets${path.sep}`) ? 'public, max-age=31536000, immutable' : 'no-store',
      'content-security-policy': CSP_PAGE + (https ? '; upgrade-insecure-requests' : ''),
    })
    if (req.method === 'HEAD') return res.end()
    fs.createReadStream(file).pipe(res)
  }

  // Headers whole within 5 s and at most 8 KiB; an idle kept-alive connection closes after 5 s;
  // a body not wanted is not read (json() above). requestTimeout stays long for an upload that
  // passed sign-in, which has its own minimum rate.
  // The requests being answered, for a stop that lets them finish (drain, below).
  const active = new Set()
  const server = http.createServer({ requestTimeout: 15 * 60_000, headersTimeout: 5_000, keepAliveTimeout: 5_000, maxHeaderSize: 8 * 1024, connectionsCheckingInterval: 1_000 }, (req, res) => {
    res.olaStream = /\/event(\?|$)/.test(req.url ?? '')
    active.add(res)
    res.on('close', () => active.delete(res))
    handle(req, res).catch((e) => {
      // OLA-489: which project and which route, so a refused start is found by the project's name
      // (a checker read "nothing in frontdesk.log" for chk479-f beside 40 bare "error (MACHINE_BUSY)").
      const w = String(req.headers['x-ola-workspace'] ?? new URL(req.url ?? '/', 'http://x').searchParams.get('w') ?? '')
      const where = /^[a-z0-9][a-z0-9-]{1,30}[a-z0-9]$/.test(w) ? ` in ${w}` : ''
      log(`error (${e?.code ?? e?.name ?? 'error'})${where} on ${req.method} ${(req.url ?? '').split('?')[0].slice(0, 120)}`)
      if (res.headersSent) res.destroy()
      else if (['MACHINE_BUSY', 'CLOSED', 'START_FAILED'].includes(e?.code)) startRefused(res, e)
      else json(res, 500, { error: 'server_error', message: 'Ola’s computer could not do that just now. Nothing was changed.' })
    })
  })
  server.maxConnections = 512

  // At most connectionsPerAddress open connections from one client address.
  const perAddr = new Map()
  const admit = (sock, addr) => {
    if ((perAddr.get(addr) ?? 0) >= cfg.connectionsPerAddress) return sock.destroy(), false
    bump(perAddr, addr, 1)
    sock.once('close', () => (bump(perAddr, addr, -1), perAddr.get(addr) <= 0 && perAddr.delete(addr)))
    return true
  }
  // What the front desk listens with: the HTTP server itself, or (OLA_FD_PROXY_PROTOCOL=1) a TCP
  // server that reads the relay's PROXY v1 line ("PROXY TCP4 <client> <us> <port> <port>\r\n"),
  // notes the client's address, and hands the connection to the HTTP server.
  let listener = server
  if (cfg.proxyProtocol) {
    listener = net.createServer({ pauseOnConnect: true, allowHalfOpen: false }, (sock) => {
      let head = Buffer.alloc(0)
      const timer = setTimeout(() => sock.destroy(), 5_000)
      const onData = (d) => {
        head = Buffer.concat([head, d])
        const nl = head.indexOf('\r\n')
        // The spec's longest v1 line is 107 bytes with its CRLF; anything longer is refused.
        if (nl < 0 ? head.length > 107 : nl > 105) return clearTimeout(timer), sock.destroy()
        if (nl < 0) return
        clearTimeout(timer)
        sock.off('data', onData)
        sock.pause()
        const m = /^PROXY (TCP4|TCP6) (\S{2,45}) (\S{2,45}) (\d{1,5}) (\d{1,5})$/.exec(head.subarray(0, nl).toString('latin1'))
        const fam = m && (m[1] === 'TCP4' ? 4 : 6)
        if (!m || net.isIP(m[2]) !== fam || net.isIP(m[3]) !== fam || +m[4] > 65535 || +m[5] > 65535) return sock.destroy()
        // Limited by its key: an IPv6 client by its /64 (auth.mjs addressKey).
        sock.olaClient = addressKey(m[2])
        if (!admit(sock, sock.olaClient)) return
        const rest = head.subarray(nl + 2)
        if (rest.length) sock.unshift(rest)
        // The HTTP parser must read through the stream (where the rest of the first chunk was put
        // back), not straight from the handle.
        if (sock._handle) sock._handle._consumed = true
        server.emit('connection', sock)
        sock.resume()
      }
      sock.on('data', onData)
      sock.on('error', () => sock.destroy())
      sock.resume()
    })
    listener.maxConnections = 512
    // The HTTP server never listens itself here, and Node starts its header and request timeouts
    // (headersTimeout, requestTimeout, checked each connectionsCheckingInterval) on its 'listening'
    // event: without this, behind the PROXY protocol a client could send its headers one byte at a
    // time for as long as it liked (second review, 2026-11-16: still open after 12 s, against a
    // 408 at 6 s without the PROXY protocol). Refuse to start if that hook is not where it was.
    if (!server.listeners('listening').some((f) => f.name === 'setupConnectionsTracking')) throw new Error('this Node does not start HTTP timeouts on listening; the PROXY protocol mode needs review')
    listener.once('listening', () => server.emit('listening'))
  } else server.on('connection', (sock) => admit(sock, addressKey(sock.remoteAddress)))
  /**
   * The first half of a stop (a deploy restarts the front desk, OLA-94): no new connection is taken
   * (the TLS front holds new requests until the next front desk listens), the event streams end now
   * (the page opens its stream again at once, on the next front desk), and requests in flight get up
   * to `ms` to finish. Resolves with how many were still open.
   */
  const drain = (ms) =>
    new Promise((resolve) => {
      listener.close()
      server.closeIdleConnections()
      for (const res of active) if (res.olaStream) res.destroy()
      const until = Date.now() + ms
      const tick = () => (active.size === 0 || Date.now() >= until ? resolve(active.size) : setTimeout(tick, 25))
      tick()
    })
  return { server, listener, db, cfg, workspaces, views, appdomain, claude, hosted, jobs, compare, devices, sites, drain, close: () => (appdomain?.close(), madeBy.close(), devices.close(), compare.close(), jobs.close(), claude.close(), hosted.close(), workspaces.close(), web.close(), listener.close(), listener !== server && server.close(), db.close()) }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  const fd = makeFrontDesk()
  fd.listener.listen(fd.cfg.port, fd.cfg.host, () => console.log(JSON.stringify({ t: new Date().toISOString(), event: 'start', origin: fd.cfg.origin, port: fd.listener.address().port, proxyProtocol: fd.cfg.proxyProtocol, idleStopMin: fd.cfg.idleStopMs / 60_000, runCeilingMin: fd.cfg.runCeilingMs / 60_000 })))
  // launchd's stop (a deploy's kickstart -k) is SIGTERM, and it waits for the exit before starting
  // the next front desk: requests in flight finish first, for at most 5 s.
  let stopping = false
  const stop = async () => {
    if (stopping) return
    stopping = true
    const left = await fd.drain(5_000)
    console.log(JSON.stringify({ t: new Date().toISOString(), event: 'stop', unfinished: left }))
    fd.close()
    process.exit(0)
  }
  process.on('SIGTERM', stop)
  process.on('SIGINT', stop)
}
