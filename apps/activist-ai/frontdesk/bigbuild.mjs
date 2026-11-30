// The big build's one yes (OLA-575). The agent runs `ola-build start <id>` as a command of its own; opencode
// asks the person (always: web/server/buildask.mjs buildRules), on the website, the Mac or the iPhone; and the
// answer comes here before it goes on to opencode, the way a publish's does (chatpublish.mjs):
//
//   - no            passed on; the command never runs, nothing starts
//   - yes           the front desk starts the build (jobs.mjs buildYes: who may, one job at a time in a
//                   project, the grant, the runner), "always" counting as once; then the command runs and
//                   prints whether it started, from the build's own record, so Ola says so in the conversation.
//
// The conversation the yes came from is kept with the build, so the note at its end lands there.
import { buildAskOf } from '../web/server/buildask.mjs'

/** `deps`: { buildYes(ws, personId, sessionID, id) -> { ok, message }, log } */
export function makeChatBuild({ buildYes, log = () => {} }) {
  return {
    /** The person's answer to a permission request: null when it is not a build's start (the caller goes on as before), else { decision, message? }. */
    async onReply(ws, sess, sessionID, requestID, decision, ocAsk) {
      const list = await ocAsk('GET', `/api/session/${sessionID}/permission`)
      const all = Array.isArray(list.json) ? list.json : Array.isArray(list.json?.data) ? list.json.data : []
      const req = all.find((p) => p?.id === requestID) ?? null
      const parsed = req ? buildAskOf(req.action, req.resources) : null
      if (!parsed) return null
      if (parsed.bad) return { decision: 'reject', message: `Not started: ${parsed.bad}` }
      if (decision !== 'once' && decision !== 'always') return { decision }
      let r
      try {
        r = await buildYes(ws, sess.personId, sessionID, parsed.start)
      } catch (e) {
        log(`${ws.slug}: a big build could not start (${e?.code ?? e?.message ?? e})`)
        return { decision: 'reject', message: 'Not started: Ola’s server could not start the build just now. Nothing runs.' }
      }
      if (!r.ok) log(`${ws.slug}: a big build was not started (${String(r.message).slice(0, 120)})`)
      // The command runs either way and prints what happened (started, or not and why), from the build's record.
      return { decision: 'once' }
    },
  }
}
