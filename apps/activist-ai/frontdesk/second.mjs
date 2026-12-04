// A second model on Ola's computer, the app server's side (Bart, Dec 4: "use the ask instead button for
// this - make sure it just has all 3 options in a pulldown style ui - for all users"). On the Studio it
// is Qwen4-35B-A3B under its own llama-server, served by the gateway as the model name `second`.
//
// It is local: no switch, no grant, no money, no consent, no owner-only rule. Any member who may send a
// request in the project may send one request to it from under a reply ("Ask another model"). Whether
// the machine has it is the gateway's word (GET /v1/usage with the usage token says `second: true`);
// its name as people read it is a setting, OLA_FD_SECOND_NAME (default "Qwen4").
//
// A run (POST /api/second/run) is the hosted run's machinery (hosted.mjs makeSwitchedRuns, shared, so a
// project has one such run at a time): the session switched to `ola/second`, the request sent as the
// person's prompt, watched to its end, switched back to `ola/general`; the page's own prompts into that
// conversation wait meanwhile. Which engine made a file is recorded as `hosted` with the model
// `second:<name>` (madeby.mjs; the record's engines are fixed in every project's database). Each run is
// audited second_used with numbers only: the tokens the gateway counted for `second` during it.
import { audit } from './db.mjs'
import { gatewayUsage } from './claude.mjs'
import { secondModel } from './madeby.mjs'

const ID = /^[A-Za-z0-9_-]{1,80}$/
const MAX_REQUEST = 20_000

export function secondConfig(env = process.env) {
  const name = (env.OLA_FD_SECOND_NAME ?? 'Qwen4').trim()
  if (!/^[\p{L}\p{N} .\-]{1,30}$/u.test(name)) throw new Error('OLA_FD_SECOND_NAME must be 1 to 30 letters, digits, spaces, dots or dashes')
  return { name }
}

export function makeSecond({ db, sc, cc, runner, log }) {
  let status = { at: 0, value: null }
  const usage = async (fresh = false) => {
    if (!fresh && Date.now() - status.at < 5000) return status.value
    status = { at: Date.now(), value: await gatewayUsage(cc) }
    return status.value
  }
  const tokens = (u, caller) => u?.byModel?.get(caller)?.second ?? null

  /** Part of GET /api/fallback: whether this machine serves the second model, and its name. */
  async function info() {
    const g = await usage()
    return { available: g?.second === true, name: sc.name }
  }

  /** POST /api/second/run: one request with the second model, in the person's conversation. */
  async function start(ws, personId, body) {
    const request = typeof body?.request === 'string' ? body.request.trim() : ''
    const session = body?.conversation
    if (!request || request.length > MAX_REQUEST || typeof session !== 'string' || !ID.test(session)) return { status: 400, body: { error: 'bad_request', message: 'That request could not be read.' } }
    status.at = 0
    if (!(await info()).available) return { status: 503, body: { error: 'not_set_up', message: `${sc.name} is not set up on this machine.` } }
    const caller = `ws-${ws.slug}`
    const r = await runner.start(ws, personId, {
      kind: 'second',
      label: sc.name,
      session,
      request,
      model: 'second',
      engine: 'hosted',
      madeByModel: secondModel(sc.name),
      extra: { before: null },
      async prepare(run) {
        run.before = await usage(true)
      },
      async finish(run, started) {
        if (!started) return
        const b = tokens(run.before, caller)
        const a = tokens(await usage(true), caller)
        const diff = (k) => (a ? Math.max(0, (a[k] ?? 0) - (b?.[k] ?? 0)) : null)
        audit(db, { actor: run.personId, action: 'second_used', workspace: run.wsId, tokensIn: diff('tokens_in'), tokensOut: diff('tokens_out') })
        log(`${run.slug}: a ${sc.name} run ended`)
      },
    })
    if (r.busy) return { status: 409, body: { error: 'run_busy', message: r.busy } }
    if (r.error) {
      const message = r.error.status === 404 ? 'That conversation is not in this project.' : `${sc.name} could not start in your project just now. Nothing was changed.`
      return { status: r.error.status ?? 502, body: { error: 'second_failed', message } }
    }
    log(`${ws.slug}: a ${sc.name} run started`)
    return { status: 200, body: { ok: true, run: r.run.id, model: 'second', name: sc.name } }
  }

  return { info, start }
}
