// Runs a saved sample of a real feed through the two steps and counts what comes out.
//
//   npx tsx --env-file=.env.local scripts/calm-filter/feed-test.ts triage <dir>
//   npx tsx --env-file=.env.local scripts/calm-filter/feed-test.ts check  <dir> [check server]
//   npx tsx scripts/calm-filter/feed-test.ts report <dir>
//
// <dir> holds feed.json: [{url, author, handle, time, text, quoted, images[], links[]}], as scraped
// from the page. triage writes triage.json (the scorer's verdict per post), check sends every claim
// to the check server and writes checks.json, report prints the counts and writes report.md.
// The feed sample itself is other people's posts and stays out of this repo.

import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { scorePosts, type CalmVerdict } from '../../src/lib/calm/score'

type Post = { url: string; author: string; handle: string; time: string; text: string; quoted: string; images: string[]; links: string[] }
type Check = { url: string; claim: string; id?: string; hit: boolean; seconds: number; status: string; verdict?: string; summary?: string; sources?: unknown[]; error?: string }

const [, , step, dir, serverArg] = process.argv
if (!step || !dir) throw new Error('usage: feed-test.ts triage|check|report <dir> [check server]')
const SERVER = serverArg || 'https://calm-mini.tunn3l.sh'
const read = <T,>(name: string): T => JSON.parse(readFileSync(join(dir, name), 'utf8')) as T
const write = (name: string, data: unknown) => writeFileSync(join(dir, name), JSON.stringify(data, null, 1))
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function triage() {
  const posts = read<Post[]>('feed.json')
  const out: Array<CalmVerdict & { seconds: number }> = []
  for (let i = 0; i < posts.length; i += 20) {
    const batch = posts.slice(i, i + 20)
    const t = Date.now()
    const verdicts = await scorePosts(
      batch.map((p) => ({ id: p.url, author: p.author, text: p.text, quoted: p.quoted, images: p.images.join(' | '), link: p.links.join(' ') })),
      [],
    )
    const seconds = (Date.now() - t) / 1000
    for (const v of verdicts) out.push({ ...v, seconds })
    console.log(`${i + batch.length}/${posts.length}  ${seconds.toFixed(1)} s  ${verdicts.filter((v) => v.claim).length} claims, ${verdicts.filter((v) => v.inflammatory).length} inflammatory`)
    write('triage.json', out)
  }
}

async function check() {
  const key = process.env.CALM_FILTER_KEY
  if (!key) throw new Error('CALM_FILTER_KEY is not set')
  const posts = new Map(read<Post[]>('feed.json').map((p) => [p.url, p]))
  const claims = read<CalmVerdict[]>('triage.json').filter((v) => v.claim)
  const done: Check[] = existsSync(join(dir, 'checks.json')) ? read<Check[]>('checks.json') : []
  const have = new Set(done.filter((c) => c.status === 'done').map((c) => c.url))
  const todo = claims.filter((v) => !have.has(v.id))
  const headers = { 'content-type': 'application/json', 'x-calm-key': key }

  const one = async (v: CalmVerdict): Promise<Check> => {
    const p = posts.get(v.id)!
    const t = Date.now()
    const base: Check = { url: v.id, claim: v.claim!, hit: false, seconds: 0, status: 'failed' }
    try {
      const r = await fetch(`${SERVER}/check`, { method: 'POST', headers, body: JSON.stringify({ claim: v.claim, post: { url: p.url, author: p.author, text: p.text, quoted: p.quoted, time: p.time } }) })
      if (!r.ok) return { ...base, error: `POST /check ${r.status}` }
      let rec = (await r.json()) as Check
      const hit = rec.status === 'done'
      while (rec.status === 'checking' && Date.now() - t < 240_000) {
        await sleep(3000)
        const g = await fetch(`${SERVER}/check/${rec.id}`, { headers })
        if (g.ok) rec = (await g.json()) as Check
      }
      return { ...base, ...rec, url: v.id, hit, seconds: (Date.now() - t) / 1000 }
    } catch (err) {
      return { ...base, error: (err as Error).message, seconds: (Date.now() - t) / 1000 }
    }
  }

  // four at a time, the way a reader's screen would ask
  for (let i = 0; i < todo.length; i += 4) {
    const got = await Promise.all(todo.slice(i, i + 4).map(one))
    for (const g of got) {
      done.push(g)
      console.log(`${g.seconds.toFixed(0).padStart(4)} s  ${(g.verdict || g.status).padEnd(16)} ${g.hit ? '(known) ' : ''}${g.claim.slice(0, 110)}`)
    }
    write('checks.json', done)
  }
}

function report() {
  const posts = read<Post[]>('feed.json')
  const tri = read<CalmVerdict[]>('triage.json')
  const checks = existsSync(join(dir, 'checks.json')) ? read<Check[]>('checks.json') : []
  const byUrl = new Map(posts.map((p) => [p.url, p]))
  const claims = tri.filter((v) => v.claim)
  const ok = checks.filter((c) => c.status === 'done')
  const fresh = ok.filter((c) => !c.hit).map((c) => c.seconds).sort((a, b) => a - b)
  const pct = (q: number) => (fresh.length ? fresh[Math.min(fresh.length - 1, Math.floor(q * fresh.length))].toFixed(0) : '-')
  const count = (v: string) => ok.filter((c) => c.verdict === v).length
  const lines: string[] = []
  lines.push(`# Calm Filter on a real For You feed`, '')
  lines.push(`${posts.length} posts. ${tri.filter((v) => v.inflammatory).length} inflammatory. ${claims.length} carry a checkable claim (${Math.round((100 * claims.length) / posts.length)}%).`)
  lines.push(`${ok.length} claims checked, ${checks.length - ok.length} failed. ${ok.filter((c) => c.hit).length} were already known.`)
  lines.push(`New checks: median ${pct(0.5)} s, 9 in 10 under ${pct(0.9)} s, slowest ${fresh.length ? fresh[fresh.length - 1].toFixed(0) : '-'} s.`)
  lines.push(`Supported ${count('supported')}, contradicted ${count('contradicted')}, unconfirmed ${count('unconfirmed')}, missing context ${count('missing_context')}.`, '')
  for (const verdict of ['contradicted', 'missing_context', 'unconfirmed', 'supported']) {
    const rows = ok.filter((c) => c.verdict === verdict)
    if (!rows.length) continue
    lines.push(`## ${verdict.replace('_', ' ')} (${rows.length})`, '')
    for (const c of rows) lines.push(`- @${byUrl.get(c.url)?.handle}: ${c.claim}`, `  ${c.summary || ''} (${c.seconds.toFixed(0)} s) ${c.url}`)
    lines.push('')
  }
  const muted = tri.filter((v) => v.inflammatory)
  lines.push(`## Muted as inflammatory (${muted.length})`, '')
  for (const v of muted) lines.push(`- @${byUrl.get(v.id)?.handle}: ${v.reason}  ${v.id}`)
  writeFileSync(join(dir, 'report.md'), lines.join('\n') + '\n')
  console.log(lines.slice(0, 7).join('\n'))
}

const run = step === 'triage' ? triage() : step === 'check' ? check() : Promise.resolve(report())
run.catch((err) => {
  console.error(err)
  process.exit(1)
})
