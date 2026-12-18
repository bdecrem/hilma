// Once a day (launchd sh.calm.trending, 6:10 AM Pacific): the ten stories trending on X in the US, and a brief on each in
// the store's Known Knowledge, so claims about them are answered from the brief. A story that trends again gets its brief
// refreshed; briefs not refreshed for 14 days are dropped. By hand, on the mini:
//   set -a; . ~/.calm-filter.env; set +a; node --no-warnings ~/hilma-deploy/apps/calm-filter/server/trending.mjs
import * as store from './lib/store.mjs'
import { findTrends, writeBrief, TREND_MODEL } from './lib/model.mjs'

const AT_ONCE = 3
const t0 = Date.now()
const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' })
const log = (...a) => console.log(new Date().toISOString(), ...a)

log(`trending run for ${today} (${TREND_MODEL})`)
const dropped = store.pruneBriefs()
if (dropped) log(`dropped ${dropped} brief(s) older than ${store.BRIEF_DAYS} days`)

let trends
try {
  trends = await findTrends(store.briefs().map(b => ({ id: b.id, topic: b.topic })))
} catch (e) {
  log(`finding the trends failed: ${e.message}`)
  store.logTrendRun({ seconds: (Date.now() - t0) / 1000, topics: [], error: `trends: ${e.message}` })
  process.exit(1)
}
log(`${trends.length} stories (${((Date.now() - t0) / 1000).toFixed(0)} s):\n` + trends.map((t, i) => `  ${i + 1}. ${t.topic}${t.same_as ? ' (refresh)' : ''} [${t.trends.join(', ')}]`).join('\n'))

const done = []
const errors = []
const queue = trends.slice()
async function worker() {
  while (queue.length) {
    const t = queue.shift()
    const old = t.same_as ? store.brief(t.same_as) : null
    const s = Date.now()
    try {
      const b = await writeBrief(t, old)
      const id = store.saveBrief({ ...b, id: old?.id, trended_on: today })
      done.push({ id, topic: b.topic, refreshed: !!old })
      log(`brief ${old ? 'refreshed' : 'written'} in ${((Date.now() - s) / 1000).toFixed(0)} s: ${b.topic} (${b.established.length} facts, ${b.unknown.length} unknown, ${b.misleading.length} misleading${b.dropped ? `, ${b.dropped} unseen sources dropped` : ''})`)
    } catch (e) {
      errors.push(`${t.topic}: ${e.message}`)
      log(`brief failed after ${((Date.now() - s) / 1000).toFixed(0)} s: ${t.topic}: ${e.message}`)
    }
  }
}
await Promise.all(Array.from({ length: AT_ONCE }, worker))

const seconds = (Date.now() - t0) / 1000
store.logTrendRun({ seconds, topics: done, error: errors.length ? errors.join(' | ') : null })
log(`done in ${seconds.toFixed(0)} s: ${done.length} briefs, ${errors.length} failed`)
process.exit(done.length ? 0 : 1)
