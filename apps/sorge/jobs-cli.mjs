// Collections from the command line, on the mini (the running server picks up what is queued within ten seconds):
//   cd ~/hilma-deploy/apps/sorge
//   run() { bash -c 'set -a; . ~/.sorge.env; set +a; unset ANTHROPIC_API_KEY; exec /opt/homebrew/bin/node --no-warnings jobs-cli.mjs "$@"' _ "$@"; }
//   run chapters
//   run chapter "PEPFAR" "US global AIDS relief from 2003" [--by jim]   start a chapter
//   run start --chapter pepfar --title "Bush's public papers on PEPFAR" --what "…" --estimate 120 [--by bart] [--approved]
//       --approved: Bart's OK given here (any size); without it the usual rules apply (over 50 waits and texts him)
//   run list [--chapter pepfar]
//   run approve <id> | refuse <id> | cancel <id>
//   run reset-week                            the count of the week's collecting starts again at 0 (Bart's call)
//   run text-preview <id> [local|remote]      the text a waiting request sends Bart, built and stopped before it leaves
//   run remove-chapter <id>                   a check chapter: its documents, pages, PDFs, collections, leads and the
//                                             conversations labelled with it alone go; refuses a chapter older than a day
import fs from 'node:fs'
import path from 'node:path'
import * as store from './lib/store.mjs'
import * as jobs from './lib/jobs.mjs'
import { chapters, removeChapterDocuments } from './lib/libwrite.mjs'
import { DOCS, DATA } from './lib/config.mjs'

const [cmd, ...rest] = process.argv.slice(2)
const opt = k => { const i = rest.indexOf(`--${k}`); return i < 0 ? undefined : rest[i + 1] }
const has = k => rest.includes(`--${k}`)
const show = j => console.log(`${j.id}  ${j.chapter_id}  ${j.state}${j.approval ? ` (${j.approval})` : ''}  ${j.line}`)

if (cmd === 'chapters') {
  for (const c of chapters.list()) console.log(`${c.id}  ${c.title}: ${c.documents} documents, ${c.offline} not online, ${c.leads} leads${c.translate ? ', translated' : ''}`)
} else if (cmd === 'chapter') {
  const c = chapters.create({ title: rest[0], description: rest[1], by: opt('by') || 'bart' })
  console.log(`started ${c.id}: ${c.title}`)
} else if (cmd === 'start') {
  for (const k of ['chapter', 'title', 'what', 'estimate']) if (!opt(k)) throw new Error(`--${k} is needed`)
  const r = await jobs.request({ chapter: opt('chapter'), by: opt('by') || 'bart', title: opt('title'), what: opt('what'),
    note: opt('note') || opt('what'), estimate: Number(opt('estimate')), approvedBy: has('approved') ? 'bart (command line)' : null, startNow: false })
  show(r.job)
  if (r.textError) console.log(r.textError)
  console.log(r.reason ? `waits for Bart: ${r.reason}` : 'queued: the server starts it within ten seconds')
} else if (cmd === 'list') {
  for (const j of store.jobs.list(opt('chapter') ? { chapter: opt('chapter') } : {})) show(jobs.view(j))
} else if (cmd === 'approve' || cmd === 'refuse') {
  show(jobs.decide(rest[0], cmd === 'approve', 'bart (command line)'))
  console.log('the server starts it within ten seconds')
} else if (cmd === 'cancel') {
  // only a waiting or queued one can be cancelled from here; a running one belongs to the server (cancel it in the app)
  const j = store.jobs.get(rest[0])
  if (!['waiting', 'queued'].includes(j?.state)) throw new Error(`it is ${j?.state || 'not there'}: cancel a running collection in the app`)
  show(jobs.cancel(rest[0], 'bart (command line)'))
} else if (cmd === 'reset-week') {
  store.jobs.resetWeek()
  console.log(`the week's count is now ${store.jobs.committedWeek()}`)
} else if (cmd === 'text-preview') {
  console.log(await jobs.previewText(rest[0], rest[1] || 'local'))
} else if (cmd === 'remove-chapter') {
  const c = chapters.get(rest[0])
  if (!c) throw new Error(`no chapter ${rest[0]}`)
  if (Date.now() - new Date(c.created_at) > 864e5) throw new Error('that chapter is older than a day; this is for check chapters only')
  const live = store.jobs.list({ chapter: c.id, states: ['collecting', 'adding'] })
  if (live.length) throw new Error(`still collecting: ${live.map(j => j.id).join(', ')}; cancel those first`)
  const ids = removeChapterDocuments(c.id)
  for (const id of ids) fs.rmSync(path.join(DOCS, `${id}.pdf`), { force: true })
  const js = store.jobs.list({ chapter: c.id })
  for (const j of js) { fs.rmSync(path.join(DATA, 'jobs', j.id), { recursive: true, force: true }); store.jobs.remove(j.id) }
  const chats = store.chats.list().filter(x => x.chapters.length === 1 && x.chapters[0] === c.id)
  for (const x of chats) store.chats.remove(x.id)
  chapters.removeEmpty(c.id)
  console.log(`removed ${c.id}: ${ids.length} documents, ${js.length} collections, ${chats.length} conversations`)
} else {
  console.log(fs.readFileSync(new URL(import.meta.url), 'utf8').split('\n').filter(l => l.startsWith('//')).join('\n'))
}
// the store and the jobs module keep timers and connections open; without this a command sat for minutes after its work was done
process.exit(0)
