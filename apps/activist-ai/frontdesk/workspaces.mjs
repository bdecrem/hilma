// The front desk's side of a sealed workspace: start it, reach its opencode through its desk
// socket (workspace/desk.mjs) with the password only this process reads, and move files with the
// workspace tools (ola-put, ola-get, ola-rm, ola-files, through workspace/ws.mjs).
//
// Everything that comes back from a workspace is the workspace's word: the agent can replace
// opencode on its own loopback. Replies are typed and capped by the proxy; file lists are parsed
// strictly by ws.mjs; no host path is ever built from anything the workspace says.
import { spawn } from 'node:child_process'
import { existsSync, statSync } from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import * as ws from '../workspace/ws.mjs'
import * as park from '../ops/park.mjs'
import { makeComeback } from '../ops/comeback.mjs'
import { makeProxy, opencodeCall } from '../web/server/proxy.mjs'
import { audit, nameRef } from './db.mjs'
import { webRequests } from '../web/server/webask.mjs'
import { publishAskOf } from '../web/server/publishask.mjs'
import { buildAskOf } from '../web/server/buildask.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const WS_CLI = path.join(HERE, '../workspace/ws.mjs')
// The most of one opencode reply the front desk reads (oc below): most replies, and a conversation's
// message list, which a long run's tool steps make large (OLA-131).
export const OC_MAX = 256 * 1024
export const MESSAGES_MAX = 32 * 1024 * 1024
const MESSAGES = /^\/api\/session\/[A-Za-z0-9_-]{1,80}\/message(\?|$)/
// The desk takes 16 connections per workspace; keep a few for ws.mjs's own checks.
const MAX_SOCKETS = 12
// "Read by a run" rows a prompt may add (see watch).
const READS_PER_PROMPT = 200
// A run the front desk interrupted at the ceiling that its workspace still reports as running this
// long after: no longer activity (a stuck or lying opencode does not hold the VM).
const CANCEL_GRACE_MS = 60_000
// A running project unused this long may be stopped to make room for one a person is opening (OLA-412).
export const ROOM_IDLE_MS = 5 * 60_000
// What the page shows on a run stopped at the ceiling (GET /api/runs).
export const ceilingMessage = (minutes) =>
  `Ola stopped this after ${minutes >= 60 && minutes % 60 === 0 ? `${minutes / 60} hour${minutes === 60 ? '' : 's'}` : minutes < 1 ? `${Math.round(minutes * 60)} seconds` : `${Math.round(minutes * 10) / 10} minutes`}: that is the longest one request may run, so that no request can hold Ola’s computer for good. What it finished is in the folder. Ask again to carry on, in smaller steps.`

export function makeWorkspaces({ db, keys, log, idleStopMs = 30 * 60_000, runCeilingMs = 120 * 60_000, cancelGraceMs = CANCEL_GRACE_MS, webModeOf = () => 'ask', onGoWeb = async () => {}, onPublishAsk = async () => {}, onPrompt = async (slug, sessionID, text) => text, onRunEnded = () => {}, comeBack = false, roomIdleMs = ROOM_IDLE_MS, wsRun = null, runningIds = () => ws.running().map((c) => (c.configuration?.id || c.id || '').slice(4)), isRemote = ws.isRemote, remoteMax = ws.REMOTE.max, onRemote = () => {}, beforeStop = async () => {}, onStarted = () => {} }) {
  // OLA-603 (Bart, Dec 3: "4 max on the inkmini. next two are offered to run remote OR wait"): when
  // the four places are in use, a person may say yes to running the project on the hosted model, in
  // one of the machine's two extra places (ws.mjs `start --remote`). `isRemote` reads ws.mjs's mark;
  // `workspaces.remote_since` in the database follows it (syncRemote), and `onRemote` is told when it
  // changes, so the gateway's hosted grants follow too (server.mjs). A project that started this way
  // stays this way until it stops; its next start is an ordinary one.
  const wantRemote = new Map() // slug -> until when the person's yes holds for the start under way
  // `onPrompt` and `onRunEnded` (madeby.mjs, OLA-224): a person's prompt is noted as Ola's turn in
  // the VM before it goes on (and may get a note in front of it), and its run's end ends the turn.
  // "Lots of permissions" (autonomy `go`), from the front desk's own rewrite of each conversation's
  // create and update (web/server/proxy.mjs onAutonomy), never from opencode: `${slug}:${sessionID}`
  // -> 'go' | 'ask'. A web search or download asked in a `go` conversation is answered by the
  // watcher, through `onGoWeb` (server.mjs: a one-time grant for exactly that search, then "once"),
  // so the person sees no question (OLA-139). In memory: after a front desk restart a conversation
  // the page has not touched since asks again, until its switch is used.
  const autonomyOf = new Map()
  const ready = new Map() // slug -> time it last answered
  const starting = new Map() // slug -> Promise
  const refused = new Map() // slug -> { e, at }: the last start refused, for 2 s
  const stopping = new Map() // slug -> Promise
  const agents = new Map()
  const proxies = new Map()
  const watchers = new Map()
  const runBy = new Map() // `${slug}:${sessionID}` -> person id of the last prompt
  const lastUse = new Map() // slug -> time of the last request a person made to it
  const busy = new Map() // slug -> transfers in flight (an upload or download keeps it awake)
  const asleep = new Set() // stopped for idleness here; its event stream does not wake it
  const secretsSeen = new Map() // slug -> the secrets file's mtime when the connections were made
  const runs = new Map() // slug -> Map(sessionID -> { since, cancelledAt }): sessions seen executing
  const lastRun = new Map() // slug -> the last time a session in it was seen executing
  const prompted = new Map() // `${slug}:${sessionID}` -> when a person's prompt for it last went through
  // "Yes, for the rest of this conversation", kept here: `${slug}:${sessionID}` -> Set of opencode
  // actions the person allowed for that conversation. opencode 2.3.0's own "always" saves a durable
  // project-wide allow rule (it outlived the conversation and a restart: review 4, H2), so opencode
  // is only ever told "once", and the watcher answers a later question of the same action in the
  // same conversation "once" by itself. Never a web search or download (web.mjs has its own).
  const forConversation = new Map()
  const ended = new Map() // `${slug}:${sessionID}` -> when its event stream last said a run ended
  const ceilingStops = new Map() // `${slug}:${sessionID}` -> { at, minutes }, for the page (24 h)
  // slug -> when a person's prompt in it last went through. From the audit log at start, so a front
  // desk restart does not hand a run a fresh ceiling (second review, 2026-11-16).
  const lastPrompt = new Map(db.prepare("SELECT w.slug, max(a.at) AS at FROM audit a JOIN workspaces w ON w.id = a.workspace_id WHERE a.action = 'run_started' GROUP BY w.slug").all().map((r) => [r.slug, r.at]))

  // `wsRun` and `runningIds` stand in for ws.mjs and the container list in frontdesk/test/room.test.mjs.
  const run = wsRun ?? ((cmd, slug) =>
    new Promise((resolve, reject) => {
      const child = spawn(process.execPath, cmd === 'start-remote' ? [WS_CLI, 'start', slug, '--remote'] : [WS_CLI, cmd, slug], { stdio: ['ignore', 'ignore', 'pipe'], env: process.env })
      let err = ''
      child.stderr.on('data', (d) => (err = (err + d).slice(-500)))
      // A full machine and a closed workspace are told apart (ws.mjs EXIT), so the page can say so.
      const why = (code) => (code === ws.EXIT.MACHINE_FULL ? 'MACHINE_BUSY' : code === ws.EXIT.CLOSED ? 'CLOSED' : 'START_FAILED')
      child.on('close', (code) => (code === 0 ? resolve() : reject(Object.assign(new Error(err.trim() || `ws ${cmd} exited ${code}`), { code: why(code) }))))
    }))

  // After a rotation (a member removed) the password changed and the container was made again:
  // drop the pooled connections and the watcher made with the old one. A rotation under way
  // (secrets.env.next) counts as a change too, so nothing is reused across it.
  function fresh(slug) {
    let m = 0
    for (const f of [ws.paths(slug).secrets, ws.paths(slug).next])
      try {
        m += statSync(f).mtimeMs
      } catch {}
    if (secretsSeen.has(slug) && secretsSeen.get(slug) !== m) reset(slug)
    secretsSeen.set(slug, m)
  }
  function reset(slug) {
    ready.delete(slug)
    watchers.get(slug)?.req?.destroy()
    agents.get(slug)?.destroy()
    agents.delete(slug)
    proxies.delete(slug)
  }

  // The database's record of which projects hold an extra place, brought in line with ws.mjs's mark.
  const remoteRow = db.prepare('SELECT remote_since AS at FROM workspaces WHERE slug = ?')
  const remoteSet = db.prepare('UPDATE workspaces SET remote_since = ? WHERE slug = ?')
  function syncRemote(slug) {
    let is = false
    try {
      is = Boolean(isRemote(slug))
    } catch {}
    const was = remoteRow.get(slug)?.at != null
    if (is === was) return is
    remoteSet.run(is ? Date.now() : null, slug)
    try {
      onRemote(slug, is)
    } catch (e) {
      log(`${slug}: the hosted grants could not be written after its place changed (${e?.message ?? e})`)
    }
    return is
  }
  const remoteUp = () => [...upNow()].filter((s) => isRemote(s))
  /** May a project be offered an extra place now? Only while one of them is free. */
  const remoteFree = () => remoteMax > 0 && remoteUp().length < remoteMax
  // A start in an extra place, after the four were found full: one of the extra places, or (both
  // taken) the one idle longest is stopped first, by the same rule as for the four.
  async function startRemote(slug, e) {
    if (remoteMax <= 0) throw e
    try {
      await run('start-remote', slug)
    } catch (e2) {
      if (e2?.code !== 'MACHINE_BUSY' || !(await makeRoom(slug, true))) throw e2
      await run('start-remote', slug)
    }
    log(`${slug}: started in an extra place, on the hosted model, at its person's yes`)
  }

  /**
   * Starts the workspace if it is not running (ws.mjs start is idempotent), at most once at a time.
   * `use: false` (the update's restart of parked projects) starts it without counting as use, so a
   * project nobody touched keeps its idle clock (OLA-412: two projects idle 9 and 24 minutes were
   * started again after an update with a fresh 30 minutes each and held two of the four slots).
   * A start refused because the machine is full first makes room (see makeRoom) and tries once more.
   */
  async function ensureRunning(slug, { use = true } = {}) {
    fresh(slug)
    if (use || !lastUse.has(slug)) lastUse.set(slug, Date.now())
    asleep.delete(slug)
    if (Date.now() - (ready.get(slug) ?? 0) < 30_000) return
    if (stopping.has(slug)) await stopping.get(slug).catch(() => {})
    // A start refused a moment ago (a full machine, a closed workspace) is the answer for the next
    // ask too: a wake that took longer than the page waits was only ever heard as "waking".
    const f = refused.get(slug)
    if (!starting.has(slug) && f && Date.now() - f.at < 2000) throw f.e
    if (!starting.has(slug)) {
      // A project the database still shows in an extra place, whose computer is not on (it died, or
      // was stopped from outside): the record and its hosted grant go before it starts, so an
      // ordinary start never runs on the hosted model.
      if (remoteRow.get(slug)?.at != null) {
        upCache.at = 0
        if (!upNow().has(slug)) {
          remoteSet.run(null, slug)
          try {
            onRemote(slug, false)
          } catch {}
        }
      }
      const p = run('start', slug)
        .catch(async (e) => {
          if (e?.code !== 'MACHINE_BUSY' || !use) throw e
          if (await makeRoom(slug)) return run('start', slug)
          if ((wantRemote.get(slug) ?? 0) > Date.now()) return startRemote(slug, e)
          throw e
        })
        .then(() => (wantRemote.delete(slug), (upCache.at = 0), syncRemote(slug), ready.set(slug, Date.now()), refused.delete(slug), back.note(slug), started(slug)), (e) => (refused.set(slug, { e, at: Date.now() }), Promise.reject(e)))
        .finally(() => starting.delete(slug))
      starting.set(slug, p)
    }
    return starting.get(slug)
  }

  // OLA-412: a person waits for a slot only while every running project is really in use. When the
  // machine is full, the running project of this front desk that has gone longest without a request
  // or a run, at least roomIdleMs (5 minutes, the update's park threshold), with no transfer under
  // way and nothing executing in it, is stopped the idle stop's way (its next request wakes it), and
  // the start is tried once more. Before, a new project waited up to 30 minutes behind idle ones.
  let making = null
  async function makeRoom(slug, extra = false) {
    if (making) return making.then(() => makeRoom(slug, extra)) // one at a time: two starts must not stop the same one
    making = (async () => {
      const up = new Set(runningIds())
      const now = Date.now()
      const idle = []
      for (const s of lastUse.keys()) {
        if (s === slug || !up.has(s) || starting.has(s) || stopping.has(s) || (busy.get(s) ?? 0) > 0) continue
        // One of the four makes room only for the four, an extra place only for the extra places (OLA-603).
        if (Boolean(isRemote(s)) !== extra) continue
        const at = Math.max(lastUse.get(s) ?? 0, lastRun.get(s) ?? 0)
        if (now - at >= roomIdleMs) idle.push({ s, idleMs: now - at })
      }
      idle.sort((a, b) => b.idleMs - a.idleMs)
      for (const { s, idleMs } of idle) {
        const executing = await active(s)
        if (executing && executing.size > 0) continue
        try {
          await sleep(s, `stopped after ${Math.round(idleMs / 60_000)} min idle to make room for ${slug}`, 'stop to make room')
          return true
        } catch {}
      }
      log(`${slug}: ${extra ? 'the extra places are taken' : 'the machine is full'} and no running project has been idle for ${Math.round(roomIdleMs / 60_000)} min`)
      return false
    })()
    try {
      return await making
    } finally {
      making = null
    }
  }
  const forget = (slug) => ready.delete(slug)
  const isReady = (slug) => Date.now() - (ready.get(slug) ?? 0) < 30_000
  const isAsleep = (slug) => asleep.has(slug)
  /** An upload or download under way: the workspace is not stopped for idleness meanwhile. */
  function holdBusy(slug) {
    busy.set(slug, (busy.get(slug) ?? 0) + 1)
    let done = false
    return () => {
      if (done) return
      done = true
      busy.set(slug, busy.get(slug) - 1)
      lastUse.set(slug, Date.now())
    }
  }

  // -------------------------------------------------------------- idle stop and the run ceiling
  //
  // A workspace no one has made a request to for idleStopMs (OLA_FD_IDLE_STOP_MIN, 30 minutes),
  // with no transfer under way and no run executing in it, is stopped: an idle VM keeps the memory
  // it once used (Apple's documented limit). An open event stream is not use: a tab left open all
  // night does not hold a VM. Opening the project starts it again (the page says "Waking your
  // workspace…"). Its event stream alone does not wake it.
  //
  // A run is activity. Each sweep asks the workspace's opencode, through its desk, which sessions
  // are executing (GET /api/session/active); while one is, the workspace is not stopped, and idle
  // time counts from the later of the last request and the last sweep that saw a run. Before, a
  // run that went past the idle limit with no new request from the browser was stopped mid-task.
  //
  // The ceiling (OLA_FD_RUN_CEILING_MIN, 2 hours): a session executing for that long without a
  // break is interrupted through opencode's own interrupt route, and the page is told why (GET
  // /api/runs). The clock starts when a sweep first sees the session executing, or at the person's
  // prompt that followed the end of its last run; the workspace's event stream alone can never
  // restart it (that stream is the workspace's word). A session still reported as executing a
  // minute after its interrupt no longer counts as activity, so the idle stop ends it.
  async function active(slug) {
    return new Promise((resolve) => {
      let auth
      try {
        auth = authorization(slug)()
      } catch {
        return resolve(null)
      }
      const req = http.request({ socketPath: ws.paths(slug).opencode, agent: agentFor(slug), path: '/api/session/active', headers: { authorization: auth, accept: 'application/json' }, timeout: 10_000 }, (res) => {
        let t = ''
        res.setEncoding('utf8')
        res.on('data', (d) => {
          t += d
          if (t.length > 256 * 1024) req.destroy()
        })
        res.on('end', () => {
          if (res.statusCode !== 200) return resolve(null)
          try {
            const data = JSON.parse(t)?.data
            if (!data || typeof data !== 'object' || Array.isArray(data)) return resolve(null)
            resolve(new Set(Object.keys(data).filter((id) => /^[A-Za-z0-9_-]{1,80}$/.test(id) && data[id]?.type === 'running').slice(0, 200)))
          } catch {
            resolve(null)
          }
        })
        res.on('error', () => resolve(null))
      })
      req.on('error', () => resolve(null))
      req.on('timeout', () => req.destroy())
      req.end()
    })
  }
  function interrupt(slug, sessionID) {
    return new Promise((resolve) => {
      let auth
      try {
        auth = authorization(slug)()
      } catch {
        return resolve(0)
      }
      const req = http.request({ socketPath: ws.paths(slug).opencode, agent: agentFor(slug), method: 'POST', path: `/api/session/${sessionID}/interrupt`, headers: { authorization: auth, 'content-length': '0' }, timeout: 10_000 }, (res) => (res.resume(), resolve(res.statusCode)))
      req.on('error', () => resolve(0))
      req.on('timeout', () => req.destroy())
      req.end()
    })
  }
  /** Folds what opencode says is executing into `runs`; returns how many count as activity. */
  //
  // The ceiling also holds for the whole workspace (second review, 2026-11-16: a hostile opencode
  // that names a new session id at every sweep was never interrupted and never stopped, and held a
  // VM slot for good with no one using it; a run's subagent sessions have new ids too). Runs count
  // as activity only up to the ceiling after the last prompt a PERSON sent in that workspace; past
  // that, whatever still says it is executing is interrupted (at most 20 a sweep) and the idle stop
  // applies as if nothing ran.
  function track(slug, now, executing) {
    if (!runs.has(slug)) runs.set(slug, new Map())
    const mine = runs.get(slug)
    if (!executing) return mine.clear(), 0 // no answer: nothing is executing there that anyone can see
    for (const id of mine.keys()) if (!executing.has(id)) mine.delete(id)
    const minutes = Math.round((runCeilingMs / 60_000) * 100) / 100
    if (runCeilingMs > 0 && now > (lastPrompt.get(slug) ?? 0) + runCeilingMs + cancelGraceMs + sweepMs) {
      let sent = 0
      for (const id of executing) {
        let r = mine.get(id)
        if (!r) mine.set(id, (r = { since: now, cancelledAt: 0 }))
        if (r.cancelledAt || sent >= 20) continue
        sent++
        r.cancelledAt = now
        if (ceilingStops.size >= 500) ceilingStops.delete(ceilingStops.keys().next().value)
        ceilingStops.set(`${slug}:${id}`, { at: now, minutes })
        interrupt(slug, id).then((status) => log(`${slug}: a run went past the ${minutes} min ceiling after the last prompt and was interrupted (${status})`))
      }
      return 0
    }
    let counting = 0
    for (const id of executing) {
      const key = `${slug}:${id}`
      let r = mine.get(id)
      if (!r) mine.set(id, (r = { since: now, cancelledAt: 0 }))
      else if ((ended.get(key) ?? 0) > r.since && (prompted.get(key) ?? 0) > (ended.get(key) ?? 0)) Object.assign(r, { since: prompted.get(key), cancelledAt: 0 })
      if (runCeilingMs > 0 && !r.cancelledAt && now - r.since >= runCeilingMs) {
        r.cancelledAt = now
        if (ceilingStops.size >= 500) ceilingStops.delete(ceilingStops.keys().next().value)
        ceilingStops.set(key, { at: now, minutes }) // before the interrupt, so the page finds it
        interrupt(slug, id).then((status) => log(`${slug}: a run reached the ${minutes} min ceiling and was interrupted (${status})`))
      }
      if (r.cancelledAt && now - r.cancelledAt > cancelGraceMs) continue
      counting++
    }
    return counting
  }
  // Stopped here, the idle stop's way: its event stream does not wake it, the next request does.
  // `what` names the stop in a failure's log line: 'idle stop' for the idle stop, as before OLA-240
  // (frontdesk/test/hostile-active.mjs counts a stop attempt by that line).
  // Before a stop, the server keeps what the page shows of the project (`beforeStop`, server.mjs
  // "look"), so the project can be opened and read with its computer off (Bart, Dec 4). At most 12 s.
  const started = (slug) => {
    try {
      onStarted(slug)
    } catch {}
  }
  function sleep(slug, said, what = 'idle stop') {
    asleep.add(slug)
    ready.delete(slug)
    const kept = Promise.race([Promise.resolve().then(() => beforeStop(slug)).catch(() => {}), new Promise((r) => setTimeout(r, 12_000).unref?.())])
    const p = kept
      .then(() => (reset(slug), run('stop', slug)))
      .then(() => (back.gone(slug), (upCache.at = 0), syncRemote(slug), log(`${slug}: ${said}`)))
      .catch((e) => {
        asleep.delete(slug)
        log(`${slug}: ${what} failed (${e.code ?? 'error'})`)
        throw e
      })
      .finally(() => stopping.delete(slug))
    stopping.set(slug, p)
    return p
  }
  // The running projects, asked of the machine at most every 2 seconds (the Projects page asks often).
  const upCache = { at: 0, set: new Set() }
  function upNow() {
    if (Date.now() - upCache.at > 2000) {
      try {
        upCache.set = new Set(runningIds())
      } catch {
        upCache.set = new Set()
      }
      upCache.at = Date.now()
    }
    return upCache.set
  }
  let sweeping = false
  async function sweep() {
    if (sweeping) return
    sweeping = true
    try {
      // OLA-469: only a running project is stopped. One whose state folder is gone (destroyed with
      // ws.mjs) is forgotten; one that is simply not running is left alone. Before, eleven destroyed
      // test projects were "stopped" every minute and failed every time (2,291 log lines in a day).
      let up = null
      try {
        up = new Set(runningIds())
      } catch {}
      for (const slug of [...lastUse.keys()]) {
        if (starting.has(slug) || stopping.has(slug) || asleep.has(slug)) continue
        if (!existsSync(ws.paths(slug).dir)) {
          drop(slug)
          continue
        }
        if (up && !up.has(slug)) continue
        const now = Date.now()
        const counting = track(slug, now, await active(slug))
        if (counting > 0) {
          lastRun.set(slug, now)
          const w = watchers.get(slug)
          if (w) w.until = Math.max(w.until, now + 15 * 60_000) // "read by a run" keeps watching a long run
          continue
        }
        const at = Math.max(lastUse.get(slug) ?? 0, lastRun.get(slug) ?? 0)
        if (idleStopMs <= 0 || now - at < idleStopMs || (busy.get(slug) ?? 0) > 0 || starting.has(slug) || stopping.has(slug) || asleep.has(slug)) continue
        sleep(slug, `stopped after ${Math.round((now - at) / 60_000)} min idle`).catch(() => {})
      }
      const old = Date.now() - 24 * 3600_000
      for (const [k, v] of ceilingStops) if (v.at < old) ceilingStops.delete(k)
      for (const m of [prompted, ended]) if (m.size > 5000) m.clear()
    } finally {
      sweeping = false
    }
  }
  // A project the front desk no longer tracks: its computer is gone (destroyed with ws.mjs).
  function drop(slug) {
    for (const m of [lastUse, lastRun, busy, runs, secretsSeen, refused]) m.delete(slug)
    reset(slug)
    log(`${slug}: its workspace is gone (destroyed), no longer tracked`)
  }
  // When the front desk starts, every workspace the platform knows that still has its state folder
  // is tracked. Its idle clock starts from its last prompt, but at most roomIdleMs ago (OLA-469,
  // from OLA-546: counted as just used, an idle project held one of the four places 5 more minutes
  // after a restart). One prompted 2 minutes ago is still held 3 more; the idle stop waits
  // idleStopMs - roomIdleMs at least, as before nearly the same time.
  {
    const now = Date.now()
    for (const w of db.prepare("SELECT slug FROM workspaces WHERE status = 'active'").all())
      if (existsSync(ws.paths(w.slug).dir)) lastUse.set(w.slug, Math.max(lastPrompt.get(w.slug) ?? 0, now - roomIdleMs))
  }
  const sweepMs = Math.max(1000, Math.min(60_000, Math.min(idleStopMs > 0 ? idleStopMs : Infinity, runCeilingMs > 0 ? runCeilingMs : Infinity) / 4))
  const sweeper = idleStopMs > 0 || runCeilingMs > 0 ? setInterval(sweep, sweepMs) : null
  sweeper?.unref()

  // -------------------------------------------------------------- back after a restart
  //
  // OLA-101 (ops/comeback.mjs): the projects this front desk started and has not stopped are kept
  // in $OLA_HOME/up.json; when the machine has restarted since, the service (comeBack: OLA_LAUNCHD)
  // starts them again by itself, through ensureRunning, so the first person back finds them up.
  const back = makeComeback({
    home: ws.HOME,
    log,
    running: () => ws.running().map((c) => (c.configuration?.id || c.id || '').slice(4)),
    start: (slug) => ensureRunning(slug),
    isActive: (slug) => !!db.prepare("SELECT 1 FROM workspaces WHERE slug = ? AND status = 'active'").get(slug),
  })
  if (comeBack) back.resume().catch((e) => log(`starting projects again after a restart: ${e.message}`))

  // -------------------------------------------------------------- parked for an update's tests
  //
  // OLA-240 (ops/park.mjs): while an update's park request stands, a running project unused for
  // its idleMs (5 minutes), with no run executing and no transfer, is stopped the idle stop's way,
  // so the update's suites find room; when the request is gone, the ones still stopped are started
  // again. Polled every 2 s, and only reads two small files when there is nothing to do.
  const parkFiles = park.files(ws.HOME)
  const parker = park.makeParker({
    home: ws.HOME,
    log,
    candidates: async () => {
      const up = new Set(ws.running().map((c) => (c.configuration?.id || c.id || '').slice(4)))
      const out = []
      for (const slug of lastUse.keys()) {
        if (!up.has(slug)) continue
        const now = Date.now()
        let busyNow = (busy.get(slug) ?? 0) > 0 || starting.has(slug) || stopping.has(slug) || now - (lastRun.get(slug) ?? 0) < 60_000
        if (!busyNow) {
          const executing = await active(slug)
          busyNow = !!executing && executing.size > 0
        }
        out.push({ slug, running: true, idleMs: now - Math.max(lastUse.get(slug) ?? 0, lastRun.get(slug) ?? 0), busy: busyNow })
      }
      return out
    },
    park: (slug) => sleep(slug, 'stopped for an update\'s tests', 'stop for an update'),
    wake: (slug) => ensureRunning(slug, { use: false }), // OLA-412: its idle clock goes on
  })
  const parkTimer = setInterval(() => {
    if (existsSync(parkFiles.request) || existsSync(parkFiles.parked)) parker.poll().catch((e) => log(`parking: ${e.message}`))
  }, 2000)
  parkTimer.unref()

  function agentFor(slug) {
    if (!agents.has(slug)) agents.set(slug, new http.Agent({ keepAlive: true, maxSockets: MAX_SOCKETS, maxFreeSockets: 2, timeout: 120_000 }))
    return agents.get(slug)
  }
  // The password is read from the workspace's secrets file (mode 600) on each request, so a
  // rotated password takes effect without a restart. It is never sent to the browser.
  const authorization = (slug) => () => `Basic ${Buffer.from(`opencode:${ws.secrets(slug).OPENCODE_PASSWORD}`).toString('base64')}`

  function proxyFor(slug, workspaceId) {
    if (!proxies.has(slug)) {
      proxies.set(
        slug,
        makeProxy({
          socketPath: ws.paths(slug).opencode,
          agent: agentFor(slug),
          authorization: authorization(slug),
          work: '/work',
          webMode: () => webModeOf(slug),
          log: (m) => {
            forget(slug)
            log(`${slug}: ${m}`)
          },
          onForward: ({ method, pathname }) => {
            const m = /^\/api\/session\/([A-Za-z0-9_-]{1,80})\/prompt$/.exec(pathname)
            if (method === 'POST' && m) watch(slug, workspaceId)
          },
          onPrompt: (sessionID, text) => onPrompt(slug, sessionID, text),
          onAutonomy: (sessionID, a) => {
            autonomyOf.set(`${slug}:${sessionID}`, a)
            if (autonomyOf.size > 20_000) autonomyOf.delete(autonomyOf.keys().next().value)
          },
        }),
      )
    }
    return proxies.get(slug)
  }

  /** What is recorded for a person's prompt: who started the run, its clock, the audit row. */
  function notePrompt(slug, workspaceId, personId, sessionID) {
    runBy.set(`${slug}:${sessionID}`, personId)
    prompted.set(`${slug}:${sessionID}`, Date.now())
    lastPrompt.set(slug, Date.now())
    audit(db, { actor: personId, action: 'run_started', workspace: workspaceId })
  }

  /** Forwards one page request to the workspace's opencode; records who started a run. */
  async function forward(slug, workspaceId, personId, req, res, pathname, search) {
    fresh(slug)
    const m = /^\/api\/session\/([A-Za-z0-9_-]{1,80})\/prompt$/.exec(pathname)
    if (req.method === 'POST' && m) notePrompt(slug, workspaceId, personId, m[1])
    return proxyFor(slug, workspaceId)(req, res, pathname, search)
  }

  /**
   * One request to the workspace's opencode from the front desk itself, never from the page (the
   * hosted model's run: switching a session's model, its prompt). Resolves { status, json }; the
   * reply is the workspace's word, capped and only parsed. A conversation's message list is capped
   * far higher than the rest (OLA-131): a design run's list passed 256 KB, the one cap there was,
   * and the cut reply read as "that request is not in this conversation", so "Just this once" on
   * Compare with Claude was refused. A reply cut at its cap resolves { status: 0, json: null, cut: true }.
   */
  function oc(slug, method, pathname, body = null, max = MESSAGES.test(pathname) ? MESSAGES_MAX : OC_MAX) {
    return new Promise((resolve) => {
      let auth
      try {
        auth = authorization(slug)()
      } catch {
        return resolve({ status: 0, json: null })
      }
      const data = body === null ? null : Buffer.from(JSON.stringify(body))
      const headers = { authorization: auth, accept: 'application/json', ...(data ? { 'content-type': 'application/json', 'content-length': String(data.length) } : { 'content-length': '0' }) }
      let cut = false
      const req = http.request({ socketPath: ws.paths(slug).opencode, agent: agentFor(slug), method, path: pathname, headers, timeout: 20_000 }, (res) => {
        let t = ''
        res.setEncoding('utf8')
        res.on('data', (d) => {
          t += d
          if (t.length > max) {
            cut = true
            req.destroy()
          }
        })
        res.on('end', () => {
          let json = null
          try {
            json = t ? JSON.parse(t) : null
          } catch {}
          resolve({ status: res.statusCode ?? 0, json })
        })
        res.on('error', () => resolve({ status: 0, json: null }))
      })
      req.on('error', () => resolve({ status: 0, json: null, ...(cut ? { cut: true } : {}) }))
      req.on('timeout', () => req.destroy())
      req.end(data ?? undefined)
    })
  }

  // -------------------------------------------------------------- "read by a run"
  //
  // While a run may be going, the front desk keeps its own subscription to the workspace's event
  // stream and writes one audit row for each file opencode's `read` tool opens (by keyed name
  // hash). A shell command that reads a file is not seen here: it is recorded as the run itself.
  //
  // The stream is the workspace's word, and a hostile agent can answer on opencode's port with
  // as many forged `read` events as it likes (review of 2026-11-16, H2: 100,000 rows in 5 s, on
  // the host's shared disk). So: one row per file per watch, and at most READS_PER_PROMPT rows
  // per prompt a person sent (each new prompt allows that many more).
  function watch(slug, workspaceId) {
    const w = watchers.get(slug)
    if (w) return (w.until = Date.now() + 15 * 60_000), (w.budget = Math.min(w.budget + READS_PER_PROMPT, 4 * READS_PER_PROMPT))
    const state = { until: Date.now() + 15 * 60_000, names: new Map(), seen: new Set(), budget: READS_PER_PROMPT, req: null }
    watchers.set(slug, state)
    const req = http.request({ socketPath: ws.paths(slug).opencode, agent: agentFor(slug), path: '/api/event', headers: { authorization: authorization(slug)(), accept: 'text/event-stream' } }, (res) => {
      let buf = ''
      res.setEncoding('utf8')
      res.on('data', (chunk) => {
        buf += chunk
        if (buf.length > 4 * 1024 * 1024) buf = buf.slice(-1024 * 1024) // a huge event is not ours to keep
        let nl
        while ((nl = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, nl).trim()
          buf = buf.slice(nl + 1)
          if (line.startsWith('data:')) onEvent(line.slice(5).trim())
        }
        if (Date.now() > state.until) req.destroy()
      })
      res.on('end', () => watchers.delete(slug))
    })
    state.req = req
    const timer = setInterval(() => Date.now() > state.until && req.destroy(), 60_000)
    req.on('close', () => (clearInterval(timer), watchers.delete(slug)))
    req.on('error', () => watchers.delete(slug))
    req.end()

    function onEvent(raw) {
      let ev
      try {
        ev = JSON.parse(raw)
      } catch {
        return
      }
      const d = ev?.data
      if (d && typeof d.sessionID === 'string' && d.sessionID.length <= 80 && /^session\.execution\.(succeeded|failed|interrupted)$/.test(ev.type)) {
        ended.set(`${slug}:${d.sessionID}`, Date.now())
        if (/^[A-Za-z0-9_-]{1,80}$/.test(d.sessionID)) onRunEnded(slug, d.sessionID, ev.type.slice('session.execution.'.length))
        return
      }      if (!d || typeof d.id !== 'string' || d.id.length > 120) return
      if (ev.type === 'permission.asked' && typeof d.sessionID === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(d.sessionID) && /^[A-Za-z0-9_-]{1,80}$/.test(d.id)) {
        const allowed = forConversation.get(`${slug}:${d.sessionID}`)
        const web = webRequests(d.action, d.resources).length > 0
        // A web step goes ahead without a question under Lots of permissions, and in a project
        // that said "Always in this project" whatever the conversation's switch (OLA-142: the
        // card promises "without asking again", and a conversation under "Ask before each step"
        // asked again at its next search, its rules having been written before the yes).
        if (web && (autonomyOf.get(`${slug}:${d.sessionID}`) === 'go' || webModeOf(slug) === 'always')) {
          onGoWeb(slug, workspaceId, d.sessionID, d.id, runBy.get(`${slug}:${d.sessionID}`) ?? null).catch((e) => log(`${slug}: a web search under Lots of permissions was not answered (${e?.message ?? e})`))
          return
        }
        // The conversation's switch is not in memory (the app server restarted since it was set, or it
        // was set elsewhere): read it from the conversation itself, where the proxy wrote it (Bart, Dec 7:
        // "permissions are already set to Lots Of Permissions. I have gotten 5+ prompts to Allow").
        if (web && !autonomyOf.has(`${slug}:${d.sessionID}`)) {
          opencodeCall({ socketPath: ws.paths(slug).opencode, agent: agentFor(slug), authorization: authorization(slug) }, 'GET', `/api/session/${d.sessionID}`)
            .then((r) => {
              const a = (r.json?.data ?? r.json)?.metadata?.autonomy
              if (a === 'go' || a === 'ask') autonomyOf.set(`${slug}:${d.sessionID}`, a)
              if (a === 'go') return onGoWeb(slug, workspaceId, d.sessionID, d.id, runBy.get(`${slug}:${d.sessionID}`) ?? null)
            })
            .catch((e) => log(`${slug}: the conversation's permission switch could not be read (${e?.message ?? e})`))
          return
        }
        // A publish (OLA-230): under "Ask before each step" each one is its own yes; one that would
        // not publish is answered no, with the reason for Ola (server.mjs onPublishAsk, OLA-267).
        // Under Lots of permissions it goes ahead with no question, like a web search (Bart, Dec 9:
        // "i have Lots of permissions toggled on but each time i say publish it, i'm asked to give
        // permission again"): the last argument is then the person whose request it runs for.
        if (publishAskOf(d.action, d.resources)) {
          const k = `${slug}:${d.sessionID}`
          const go = (a) => onPublishAsk(slug, workspaceId, d.sessionID, d.id, d.action, d.resources, a === 'go' ? (runBy.get(k) ?? null) : null)
          const known = autonomyOf.get(k)
          const read = known
            ? Promise.resolve(known)
            : opencodeCall({ socketPath: ws.paths(slug).opencode, agent: agentFor(slug), authorization: authorization(slug) }, 'GET', `/api/session/${d.sessionID}`)
                .then((r) => {
                  const a = (r.json?.data ?? r.json)?.metadata?.autonomy
                  if (a === 'go' || a === 'ask') autonomyOf.set(k, a)
                  return a
                })
                .catch((e) => (log(`${slug}: the conversation's permission switch could not be read (${e?.message ?? e})`), null))
          read.then(go).catch((e) => log(`${slug}: a publish ask was not checked (${e?.message ?? e})`))
          return
        }
        // The big build's start (OLA-575): the person's own yes, never answered for them; one in a form
        // the front desk does not act on is answered no with the reason, so Ola can run it again right.
        const build = buildAskOf(d.action, d.resources)
        if (build) {
          if (build.bad) opencodeCall({ socketPath: ws.paths(slug).opencode, agent: agentFor(slug), authorization: authorization(slug) }, 'POST', `/api/session/${d.sessionID}/permission/${d.id}/reply`, { decision: 'reject', message: `Not started, and the person was not asked: ${build.bad}` }).catch(() => {})
          return
        }
        if (allowed?.has(d.action) && !web && !publishAskOf(d.action, d.resources)) opencodeCall({ socketPath: ws.paths(slug).opencode, agent: agentFor(slug), authorization: authorization(slug) }, 'POST', `/api/session/${d.sessionID}/permission/${d.id}/reply`, { decision: 'once' }).catch(() => {})
        return
      }
      if (ev.type === 'session.tool.input.started' && typeof d.name === 'string') {
        if (state.names.size > 5000) state.names.clear()
        state.names.set(d.id, d.name)
      } else if (ev.type === 'session.tool.called' && state.names.get(d.id) === 'read' && !state.seen.has(d.id)) {
        let p = d.input?.path ?? d.input?.filePath
        if (typeof p !== 'string' || p.length > 1300) return
        if (p.startsWith('/work/')) p = p.slice(6)
        if (!ws.validRel(p) || state.budget <= 0) return
        const ref = nameRef(keys, workspaceId, p)
        const key = ref.toString('hex')
        if (state.seen.has(key)) return
        state.seen.add(key)
        state.budget--
        const actor = runBy.get(`${slug}:${d.sessionID}`) ?? null
        audit(db, { actorKind: 'run', actor, action: 'file_read_by_run', workspace: workspaceId, nameRef: ref })
      }
    }
  }

  return {
    ensureRunning,
    forget,
    isReady,
    isAsleep,
    holdBusy,
    touch: (slug) => lastUse.set(slug, Date.now()),
    /** When Ola was last seen working in this project (0: not since the front desk started). */
    workedAt: (slug) => lastRun.get(slug) ?? 0,
    /**
     * The admin's "right now" (now.mjs): every project this front desk knows to be on, turning on or
     * off, or waiting for a place on a full machine. Slugs and times only.
     */
    everything: () => {
      const up = upNow()
      const now = Date.now()
      const waiting = [...refused].filter(([, f]) => now - f.at < 20_000 && f.e?.code === 'MACHINE_BUSY').map(([s]) => s)
      return [...new Set([...up, ...starting.keys(), ...stopping.keys(), ...waiting])].map((slug) => ({
        slug,
        state: stopping.has(slug) ? 'turning off' : up.has(slug) ? 'on' : starting.has(slug) ? 'turning on' : 'waiting',
        usedAt: Math.max(lastUse.get(slug) ?? 0, lastRun.get(slug) ?? 0) || null,
        runs: [...(runs.get(slug) ?? [])].map(([sessionID, r]) => ({ since: r.since ?? null, by: runBy.get(`${slug}:${sessionID}`) ?? null })),
        held: (busy.get(slug) ?? 0) > 0,
      }))
    },
    /**
     * OLA-603: the person chose the hosted model over waiting. Their yes holds for the start it
     * begins (a minute at most); the start takes one of the four if one freed meanwhile.
     */
    chooseRemote: (slug) => {
      wantRemote.set(slug, Date.now() + 60_000)
      refused.delete(slug)
      return ensureRunning(slug)
    },
    remoteFree,
    /**
     * At the front desk's start: a project the database shows in an extra place whose computer is no
     * longer there loses the record (and so its hosted grant); one still running there keeps it.
     */
    reconcileRemote: () => {
      upCache.at = 0
      const up = upNow()
      let changed = 0
      for (const r of db.prepare('SELECT slug FROM workspaces WHERE remote_since IS NOT NULL').all()) {
        if (up.has(r.slug) && isRemote(r.slug)) continue
        remoteSet.run(null, r.slug)
        changed++
      }
      if (changed) onRemote(null, false)
      return changed
    },
    /** Is this project in an extra place now (on the hosted model until it stops)? */
    isRemote: (slug) => upNow().has(slug) && Boolean(isRemote(slug)),
    syncRemote,
    /** OLA-589, the Projects page: which of `slugs` have their computer on, and whether Ola is working in each now. */
    onNow: (slugs) => {
      const up = upNow()
      return slugs.filter((s) => up.has(s) && !stopping.has(s)).map((slug) => ({ slug, working: (runs.get(slug)?.size ?? 0) > 0 || (busy.get(slug) ?? 0) > 0 }))
    },
    /**
     * OLA-589: a person turns their project's computer off. Stopped the idle stop's way: nothing is
     * deleted, and the project's next request turns it on again. False when it was already off.
     */
    /** Its computer is not on (or is being stopped) and nothing is starting it. */
    isOff: (slug) => stopping.has(slug) || (!starting.has(slug) && !upNow().has(slug)),
    stateDir: (slug) => ws.paths(slug).dir,
    /** One read from the workspace's opencode, as large as a page of a conversation can be. */
    ocRead: (slug, pathname) => opencodeCall({ socketPath: ws.paths(slug).opencode, agent: agentFor(slug), authorization: authorization(slug) }, 'GET', pathname, undefined, { ms: 8000, max: 32 * 1024 * 1024 }),
    turnOff: async (slug, by = 'a person, from the Projects page') => {
      if (stopping.has(slug)) return stopping.get(slug).then(() => true)
      upCache.at = 0
      if (!upNow().has(slug)) return false
      await sleep(slug, `turned off by ${by}`, 'turn off')
      upCache.at = 0
      return true
    },
    /** Runs stopped at the ceiling in the last 24 hours, and how many sessions are executing. */
    runsOf: (slug) => ({
      executing: runs.get(slug)?.size ?? 0,
      stopped: [...ceilingStops].filter(([k]) => k.startsWith(`${slug}:`)).map(([k, v]) => ({ session: k.slice(slug.length + 1), at: new Date(v.at).toISOString(), minutes: v.minutes, message: ceilingMessage(v.minutes) })),
    }),
    sweep,
    forward,
    /** One JSON request from the front desk itself to the workspace's opencode, through its desk. */
    /** The person said "for the rest of this conversation" to `action` in `sessionID`. */
    allowForConversation(slug, sessionID, action) {
      if (typeof action !== 'string' || action.length > 60) return
      const k = `${slug}:${sessionID}`
      if (!forConversation.has(k)) forConversation.set(k, new Set())
      forConversation.get(k).add(action)
      if (forConversation.size > 5000) forConversation.delete(forConversation.keys().next().value)
    },
    ocCall: (slug, method, pathname, body) => opencodeCall({ socketPath: ws.paths(slug).opencode, agent: agentFor(slug), authorization: authorization(slug) }, method, pathname, body),
    dbApi: ws.dbApi,
    madeBy: ws.madeBy,
    examples: ws.examples,
    poke: ws.poke,
    dbStream: ws.dbStream,
    dbAdd: ws.dbAdd,
    dbRemove: ws.dbRemove,
    isDocument: ws.isDocument,
    oc,
    /** The sessions opencode says are executing (a Set), or null when it does not answer. */
    executing: active,
    /** A prompt the front desk sent itself, recorded as a person's (who, the run's clock, the audit). */
    notePrompt: (slug, workspaceId, personId, sessionID) => (fresh(slug), notePrompt(slug, workspaceId, personId, sessionID), watch(slug, workspaceId)),
    putStream: ws.putStream,
    publishResult: ws.publishResult,
    getStream: ws.getStream,
    // Reading real documents and Open for every kind (README): all inside the VM.
    viewStream: ws.viewStream,
    viewJson: ws.viewJson,
    unzip: ws.unzip,
    dbAttach: ws.dbAttach,
    dbAddFolder: ws.dbAddFolder,
    disk: ws.disk,
    putChunk: ws.putChunk,
    uploadStatus: ws.uploadStatus,
    finishUpload: ws.finishUpload,
    abortUpload: ws.abortUpload,
    removeFile: ws.removeFile,
    filesAsync: ws.filesAsync,
    peek: ws.peek,
    validRel: ws.validRel,
    validRecordRel: ws.validRecordRel,
    /** The workspace's own secrets (its opencode password, its gateway key), only to make sure a
     * page about to be published does not carry one (sites.mjs). Never sent anywhere. */
    secretValues: (slug) => {
      try {
        return Object.values(ws.secrets(slug)).filter((v) => typeof v === 'string' && v.length >= 16)
      } catch {
        return []
      }
    },
    close() {
      if (sweeper) clearInterval(sweeper)
      clearInterval(parkTimer)
      for (const w of watchers.values()) w.req?.destroy()
      for (const a of agents.values()) a.destroy()
    },
  }
}
