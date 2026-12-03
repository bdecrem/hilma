// CASBS Quest: the book a fellow's five ghosts write (2026-12-03, schema 026). Leaves no longer
// fall. When a fellow has had a real talk (three exchanges, ghost-picks.ts) with each of their own
// five ghosts, the server writes their book with those five, from the one line the game knows about
// the fellow's work and everything the fellow told each ghost. Opus 5.5, one call per contribution:
//   plan      gives the five their jobs by fit, the title and three chapters
//   chapter   three ghosts in turn, each reading what came before, each in their own ink
//   notes     each chapter writer writes in the margins of the other two chapters
//   preface   one ghost, having read the chapters
//   drawings  one ghost draws every picture (one per chapter and a plate)
//   credits   "the ghost of <name> (<year>)" and what each did (no call)
// Every step's result is kept in semibart_ghost_books.work as soon as it is done, so a run that
// dies (a function's time limit, a failed call) is picked up where it stopped (resumeDue).
// Nine pages: preface, two pages a chapter, the plate, the credits. No Next imports.

import type Anthropic from '@anthropic-ai/sdk'
import { db } from './db'
import { completedText } from '../anthropic-response'
import { announce } from './social'
import { getBook, parseArt, saveBook, type Art, type Book, type BookGhost, type BookPage, type MarginNote } from './books'
import { conversation, MAX_PICKS, picksOf, REAL_TALK, exchanges, rosterGhost } from './ghost-picks'
import { whoIs } from './ghosts'
import type { SemibartUser } from './auth'
import rosterFile from './roster.json'

const MODEL = 'claude-opus-5-5'
/** The three chapter writers' inks, from the game's own palette (the book cover's blue and two of
 *  the shelf's spine colours), dark enough to read on the cream page. */
export const INKS = ['#2b3fff', '#7d2e2e', '#2f6b45']
const ROMAN = ['I', 'II', 'III']
const STALE_MS = 5 * 60_000

const FELLOWS = (rosterFile as unknown as { fellows: Record<string, { name: string; look: string }> }).fellows
/** The one line the game knows about a player's work. Bart is not in the FELLOWS table; the check
 *  account has a made-up line of its own so the whole thing can be tried without a real fellow. */
const LINES: Record<string, string> = {
  bart: 'Bart. Fellow. Builder of things. Teaches a seminar on how to use AI, and is building a piano course called Takt.',
  check: 'Check. A test fellow. Studies how small towns decide where the new school goes, and who gets heard.',
}
export function workLine(character: string): string | null {
  return LINES[character] || (/^check\d+$/.test(character) ? LINES.check : null) || FELLOWS[character]?.look || null
}

type Plan = { title: string; subtitle: string; preface: string; drawings: string; chapters: { by: string; title: string; brief: string }[] }
type Chapter = { a: string; b: string }
type Work = {
  plan?: Plan
  chapters?: Chapter[]
  notes?: Record<string, { chapter: number; on: string; text: string }[]>
  preface?: string
  drawings?: { chapters: Art[]; plate: Art; caption: string }
  usage?: { input: number; output: number; calls: number; ms: number }
}

/* ---------- when a book is due ---------- */

const sameSet = (a: string[], b: string[]) => a.length === b.length && [...a].sort().join(',') === [...b].sort().join(',')

/** A player's five, when they have really talked with all five of them in this study and their
 *  current book is not already by those five. Null otherwise. */
export async function bookDue(character: string, study: string): Promise<string[] | null> {
  const mine = await picksOf(character, study)
  if (mine.length !== MAX_PICKS) return null
  const n = await exchanges(character, mine)
  if (mine.some(id => (n[id] || 0) < REAL_TALK)) return null
  const book = await getBook(character)
  if (book?.ghosts && sameSet(book.ghosts.map(g => g.id), mine)) return null
  return [...mine].sort()
}

/** Claim the writing of this book: a new job, a failed or stalled one, or a job for a different
 *  five (the owner changed their picks). False when someone is already writing it. */
async function claim(character: string, ids: string[]): Promise<boolean> {
  const { data: row, error } = await db().from('semibart_ghost_books').select('ghosts, status, updated_at').eq('character', character).maybeSingle()
  if (error) throw new Error(`semibart_ghost_books: ${error.message}`)
  const now = new Date().toISOString()
  if (!row) {
    const { error: e } = await db().from('semibart_ghost_books').insert({ character, ghosts: ids, status: 'writing', work: {}, started_at: now, updated_at: now })
    return !e   // a unique violation: someone else claimed it a moment ago
  }
  const same = sameSet(row.ghosts as string[], ids)
  const stalled = row.status === 'writing' && Date.now() - Date.parse(row.updated_at as string) > STALE_MS
  if (same && row.status === 'writing' && !stalled) return false
  const patch = same ? { status: 'writing', error: null, updated_at: now } : { ghosts: ids, status: 'writing', work: {}, error: null, started_at: now, updated_at: now }
  const { data: up, error: e } = await db().from('semibart_ghost_books').update(patch).eq('character', character).eq('updated_at', row.updated_at as string).select('character')
  return !e && !!up && up.length > 0
}

/** If this player's book is due and nobody is writing it, claim it and return the work to run
 *  (the caller runs it after answering). Null when there is nothing to do. */
export async function startIfDue(user: Pick<SemibartUser, 'character' | 'name'>, study: string): Promise<(() => Promise<void>) | null> {
  const ids = await bookDue(user.character, study)
  if (!ids || !(await claim(user.character, ids))) return null
  return () => writeGhostBook(user.character, user.name.split(' ')[0], study).then(() => undefined)
}

/* ---------- one call ---------- */

async function opus(work: Work, system: string, prompt: string, effort: 'low' | 'medium' | 'high' = 'medium'): Promise<string> {
  const apiKey = process.env.ANTHROPIC_API_KEY
  if (!apiKey) throw new Error('ANTHROPIC_API_KEY is not set')
  const { default: AnthropicSDK } = await import('@anthropic-ai/sdk')
  const client = new AnthropicSDK({ apiKey })
  const t0 = Date.now()
  const res = await client.messages.stream({ model: MODEL, max_tokens: 16000, output_config: { effort }, system, messages: [{ role: 'user', content: prompt }] } as never).finalMessage() as Anthropic.Message
  const u = work.usage || (work.usage = { input: 0, output: 0, calls: 0, ms: 0 })
  u.input += res.usage.input_tokens; u.output += res.usage.output_tokens; u.calls++; u.ms += Date.now() - t0
  return completedText(res)
}
const json = <T>(text: string): T => { const m = text.match(/[[{][\s\S]*[\]}]/); if (!m) throw new Error('no JSON in the reply'); return JSON.parse(m[0]) as T }
const tag = (t: string, s: string) => (new RegExp(`<${t}>([\\s\\S]*?)</${t}>`).exec(s)?.[1] ?? '').trim()
const words = (s: string, n: number) => { const w = s.trim().split(/\s+/); return w.length <= n ? s.trim() : w.slice(0, n).join(' ').replace(/[,;:]$/, '') + '.' }

/* ---------- who the five are ---------- */

type Five = { id: string; name: string; year: string; study: string; living: boolean; brief: string; talk: string }

async function theFive(character: string, first: string, ids: string[]): Promise<Five[]> {
  return Promise.all(ids.map(async id => {
    const g = rosterGhost(id), w = await whoIs(id)
    if (!g || !w) throw new Error(`no note for ghost ${id}`)
    const turns = await conversation(character, id)
    const talk = turns.map(t => `${t.role === 'user' ? first : w.name}: ${t.text}`).join('\n')
    return { id, name: g.name, year: g.year, study: g.study, living: w.living, brief: w.about, talk }
  }))
}
const presence = (f: Five) => f.living
  ? `${f.name} is living. Their ghost is the scholar they were in their fellowship year, ${f.year}: it knows their work up to then and nothing after, and does not speak for the living person today.`
  : `${f.name} has died. Their ghost knows nothing after their death, except what ${'the fellow'} told it.`
const card = (f: Five, first: string) => `## ${f.name} (Study ${f.study}, ${f.year}), id ${f.id}
${presence(f)}
${f.brief}
What ${first} said to them, and what they said back:
${f.talk || '(nothing on record)'}`

const RULES = (first: string) => `# How it is written
- Sincere. This is what these scholars, with their real ideas and their own way of arguing, would actually make of ${first}'s work. It is not comedy: no jokes for their own sake, no bits, no winking. Their own wit is welcome where they really had it.
- Accurate. Use only what you are told about each ghost and about ${first}. Do not invent quotations (do not quote anyone at all), anecdotes, private facts, findings of ${first}'s that you were not told, or opinions a scholar is not known to have held.
- A living scholar's ghost is who they were in their fellowship year and nothing after; it does not speak for the living person about today. A ghost who has died knows nothing after their death, except what ${first} told it.
- ${first} is a real fellow at CASBS this year who will read this in front of colleagues. Address their work seriously and generously; disagreement is welcome when it is the ghost's real disagreement.
- Plain text, short plain sentences, no markdown, no lists, no exclamation marks.`

const SETTING = (first: string, line: string, study: string) => `CASBS Quest is a point-and-click pixel game of the Center for Advanced Study in the Behavioral Sciences at Stanford, played by this year's fellows. Outside every study hangs the list of fellows who had it before: the Ghosts in the Study. ${first}, a fellow this year in Study ${study}, picked five of them and has had a real conversation with each. Now the five write ${first}'s book together: one writes the preface, three write a chapter each and write notes in the margins of each other's chapters, and one draws every picture.

What the game knows about ${first}'s work: ${JSON.stringify(line)}`

/* ---------- the steps ---------- */

async function plan(work: Work, five: Five[], first: string, line: string, study: string): Promise<Plan> {
  const text = await opus(work, `${SETTING(first, line, study)}\n\n${RULES(first)}`, `The five ghosts:

${five.map(f => card(f, first)).join('\n\n')}

Plan the book. Give each of the five one job, by fit:
- "preface": the one best placed to say what this book is for, from their own vantage.
- "drawings": the one with the best eye for it: whose work was visual, spatial, diagrammatic, or close to things you can draw. They draw every picture.
- three chapters: the three with the most to say about ${first}'s subject from their own ideas, in an order where each chapter can answer the one before.
Set a title (at most 48 characters) and a subtitle (at most 80): a real title these five would put on a book about ${first}'s work. For each chapter: a title (at most 40 characters) and a brief of two sentences: the argument it makes about ${first}'s subject, from that ghost's real ideas and what ${first} told them.

Answer with one JSON object and nothing else:
{"title":"...","subtitle":"...","preface":"<id>","drawings":"<id>","chapters":[{"by":"<id>","title":"...","brief":"..."},{...},{...}]}`)
  const p = json<Plan>(text)
  const ids = five.map(f => f.id)
  const used = [p.preface, p.drawings, ...(p.chapters || []).map(c => c.by)]
  if (!p.title || (p.chapters || []).length !== 3 || !sameSet(used, ids)) throw new Error(`the plan does not give each of the five one job: ${JSON.stringify(used)}`)
  return { title: p.title.slice(0, 60), subtitle: (p.subtitle || '').slice(0, 100), preface: p.preface, drawings: p.drawings, chapters: p.chapters.map(c => ({ by: c.by, title: c.title.slice(0, 48), brief: c.brief })) }
}

const voice = (f: Five, first: string, line: string, study: string, job: string) => `${SETTING(first, line, study)}

You are the ghost of ${f.name}, who had Study ${f.study} in ${f.year}. ${presence(f)}
${f.brief}

Your job in this book: ${job}. Write in your own voice, from your own ideas and your own way of arguing, brought to bear on ${first}'s subject.

What ${first} said to you, and what you said back:
${f.talk || '(nothing on record)'}

${RULES(first)}`

const bookSoFar = (p: Plan, five: Five[], chapters: Chapter[]) => chapters.map((c, i) => `Chapter ${ROMAN[i]}, "${p.chapters[i].title}", by the ghost of ${five.find(f => f.id === p.chapters[i].by)!.name}:\n${c.a}\n${c.b}`).join('\n\n')

async function chapter(work: Work, i: number, five: Five[], first: string, line: string, study: string): Promise<Chapter> {
  const p = work.plan!, me = five.find(f => f.id === p.chapters[i].by)!
  const before = work.chapters!.slice(0, i)
  const text = await opus(work, voice(me, first, line, study, `chapter ${ROMAN[i]} of three, "${p.chapters[i].title}"`), `The book: "${p.title}"${p.subtitle ? `, ${p.subtitle}` : ''}.
The plan: ${p.chapters.map((c, k) => `chapter ${ROMAN[k]} "${c.title}" by the ghost of ${five.find(f => f.id === c.by)!.name}: ${c.brief}`).join(' ')}

${before.length ? `What has been written so far:\n\n${bookSoFar(p, five, before)}\n\nYou have read it. Take it up where it helps: build on it, or say where you part ways, and why.\n\n` : 'Yours is the first chapter.\n\n'}Write your chapter. It is two small pages in a pixel font:
<a>the first page, under a drawing: at most 30 words. Open your argument.</a>
<b>the second page: at most 65 words. Make the argument and land it.</b>
Your chapter, briefly: ${p.chapters[i].brief}`)
  const a = tag('a', text), b = tag('b', text)
  if (!a || !b) throw new Error(`chapter ${i + 1} is missing a page`)
  return { a: words(a, 40), b: words(b, 80) }
}

async function marginNotes(work: Work, k: number, five: Five[], first: string, line: string, study: string): Promise<{ chapter: number; on: string; text: string }[]> {
  const p = work.plan!, me = five.find(f => f.id === p.chapters[k].by)!
  const others = [0, 1, 2].filter(i => i !== k)
  const text = await opus(work, voice(me, first, line, study, `you wrote chapter ${ROMAN[k]}; now you write in the margins of the other two chapters`), `The whole book so far:

${bookSoFar(p, five, work.chapters!)}

Write one note in the margin of each of the other two chapters (${others.map(i => ROMAN[i]).join(' and ')}), in your own ink: at most 100 characters, in your own voice, a real response from your own ideas: where you agree and why, where you would push back, what they leave out. Each note answers a few words of that chapter's second page: copy two to six of its words exactly as "on".

Answer with one JSON array and nothing else:
[{"chapter":${others[0] + 1},"on":"exact words","text":"..."},{"chapter":${others[1] + 1},"on":"exact words","text":"..."}]`, 'low')
  const notes = json<{ chapter: number; on: string; text: string }[]>(text)
    .filter(n => others.includes(Number(n.chapter) - 1) && typeof n.text === 'string' && n.text.trim())
    .map(n => ({ chapter: Number(n.chapter) - 1, on: String(n.on || '').trim(), text: n.text.trim().slice(0, 140) }))
  if (!notes.length) throw new Error(`no margin notes from chapter ${k + 1}`)
  return notes
}

async function preface(work: Work, five: Five[], first: string, line: string, study: string): Promise<string> {
  const p = work.plan!, me = five.find(f => f.id === p.preface)!
  const text = await opus(work, voice(me, first, line, study, 'the preface'), `The book: "${p.title}"${p.subtitle ? `, ${p.subtitle}` : ''}. The pictures are by the ghost of ${five.find(f => f.id === p.drawings)!.name}.

The three chapters:

${bookSoFar(p, five, work.chapters!)}

You have read them. Write the preface: at most 80 words. Say what ${first} is working on and why it matters, from where you stand, and what these chapters do with it. Inside <preface></preface>.`)
  const t = tag('preface', text)
  if (!t) throw new Error('no preface')
  return words(t, 95)
}

const DRAW = `Draw it as pixel art, the way the game is drawn: chunky, flat colours, dark outlines, no shading to speak of. Give it as rows of single characters, at most 44 wide and 26 tall, all rows the same length, '.' for bare paper, and a palette mapping each other character to a hex colour (at most 8 colours). The paper is cream (#fff7e6), so draw in darker colours. One clear, readable picture of one thing, seen with your own eye: what you, given your work, would see in it.
Format:
<art palette="k:#141414 r:#7d2e2e">
rows
</art>`

async function drawing(work: Work, five: Five[], first: string, line: string, study: string, what: string, caption: boolean): Promise<{ art: Art; caption: string }> {
  const p = work.plan!, me = five.find(f => f.id === p.drawings)!
  const ask = `${what}\n\n${DRAW}${caption ? '\nThen a caption in your own voice, at most 14 words: <caption>...</caption>' : ''}`
  for (let attempt = 0; attempt < 2; attempt++) {
    const text = await opus(work, voice(me, first, line, study, 'you draw every picture in the book'), ask)
    const art = parseArt(text)
    if (art && art.rows.length >= 8) return { art, caption: caption ? words(tag('caption', text), 18) : '' }
  }
  throw new Error('the drawing did not come out')
}

async function drawings(work: Work, five: Five[], first: string, line: string, study: string): Promise<NonNullable<Work['drawings']>> {
  const p = work.plan!
  const chapterArt = (i: number) => drawing(work, five, first, line, study,
    `The picture at the head of chapter ${ROMAN[i]}, "${p.chapters[i].title}", by the ghost of ${five.find(f => f.id === p.chapters[i].by)!.name}. The chapter:\n${work.chapters![i].a}\n${work.chapters![i].b}`, false)
  const [c0, c1, c2, plate] = await Promise.all([chapterArt(0), chapterArt(1), chapterArt(2), drawing(work, five, first, line, study,
    `The plate near the end of the book: your own picture of ${first}'s subject as a whole, after reading the book. The chapters:\n\n${bookSoFar(p, five, work.chapters!)}`, true)])
  return { chapters: [c0.art, c1.art, c2.art], plate: plate.art, caption: plate.caption }
}

/* ---------- putting it together ---------- */

const ghostName = (f: Five) => `the ghost of ${f.name} (${f.year})`
const Cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

export function assemble(work: Work, five: Five[], first: string, study: string): Book {
  const p = work.plan!, d = work.drawings!, by = (id: string) => five.find(f => f.id === id)!
  const pages: BookPage[] = [{ head: `Preface, by ${ghostName(by(p.preface))}`, text: work.preface!, art: null }]
  p.chapters.forEach((c, i) => {
    const ink = INKS[i], w = by(c.by)
    const notes: MarginNote[] = []
    p.chapters.forEach((o, k) => { if (k !== i) for (const n of (work.notes?.[o.by] || []).filter(n => n.chapter === i)) notes.push({ by: o.by, ink: INKS[k], on: work.chapters![i].b.includes(n.on) ? n.on : '', text: n.text }) })
    pages.push({ head: `${ROMAN[i]}. ${c.title}, by ${ghostName(w)}`, ink, text: work.chapters![i].a, art: d.chapters[i] })
    pages.push({ head: `${ROMAN[i]}. ${c.title}`, ink, text: work.chapters![i].b, art: null, notes })
  })
  pages.push({ head: `Plate, drawn by ${ghostName(by(p.drawings))}`, text: d.caption, art: d.plate })
  pages.push({ head: 'Who wrote this book', text: '', art: null, lines: [
    { text: `Written for ${first} by five ghosts of Study ${study}.` },
    { text: Cap(`${ghostName(by(p.preface))}: the preface.`) },
    ...p.chapters.map((c, i) => ({ text: Cap(`${ghostName(by(c.by))}: chapter ${ROMAN[i]}, and the notes in this ink.`), ink: INKS[i] })),
    { text: Cap(`${ghostName(by(p.drawings))}: every drawing.`) },
  ] })
  const ghosts: BookGhost[] = [
    { ...pick(by(p.preface)), role: 'preface' },
    ...p.chapters.map((c, i) => ({ ...pick(by(c.by)), role: 'chapter' as const, ink: INKS[i], chapter: i + 1 })),
    { ...pick(by(p.drawings)), role: 'drawings' },
  ]
  return { form: `By five ghosts of Study ${study}`, title: p.title, subtitle: p.subtitle, pages, ghosts }
}
const pick = (f: Five) => ({ id: f.id, name: f.name, year: f.year })

async function save(character: string, patch: Record<string, unknown>) {
  const { error } = await db().from('semibart_ghost_books').update({ ...patch, updated_at: new Date().toISOString() }).eq('character', character)
  if (error) throw new Error(`semibart_ghost_books: ${error.message}`)
}

/** Write (or go on writing) a player's book with their claimed five. Each step is stored when it
 *  is done; at the end the book replaces whatever was on their desk and the wire names it. */
export async function writeGhostBook(character: string, first: string, study: string): Promise<Book | null> {
  const { data: row, error } = await db().from('semibart_ghost_books').select('ghosts, work').eq('character', character).maybeSingle()
  if (error) throw new Error(`semibart_ghost_books: ${error.message}`)
  if (!row) throw new Error(`no book job for ${character}`)
  const work = (row.work || {}) as Work
  try {
    const line = workLine(character) || (await getBook(character))?.about
    if (!line) throw new Error(`nothing is known about ${character}'s work`)
    const five = await theFive(character, first, row.ghosts as string[])
    const step = async (k: keyof Work, run: () => Promise<unknown>) => { if (work[k] !== undefined) return; (work as Record<string, unknown>)[k] = await run(); await save(character, { work }) }
    await step('plan', () => plan(work, five, first, line, study))
    if (!work.chapters) work.chapters = []
    for (let i = work.chapters.length; i < 3; i++) { work.chapters.push(await chapter(work, i, five, first, line, study)); await save(character, { work }) }
    await step('notes', async () => Object.fromEntries(await Promise.all(work.plan!.chapters.map(async (c, k) => [c.by, await marginNotes(work, k, five, first, line, study)] as const))))
    await step('preface', () => preface(work, five, first, line, study))
    await step('drawings', () => drawings(work, five, first, line, study))
    const book = assemble(work, five, first, study)
    await saveBook(character, book, '(written by the ghosts)', 'ghosts', line)
    await save(character, { status: 'ready', work, error: null })
    if (!/^check\d*$/.test(character)) await announce({ kind: 'system', actor: character, room: '', text: `${first}'s five ghosts wrote ${first}'s book: "${book.title}".` }).catch(e => console.error('[semibart/ghost-book] announce', e))
    return book
  } catch (e) {
    console.error('[semibart/ghost-book]', character, e)
    await save(character, { status: 'failed', work, error: String((e as Error).message || e).slice(0, 500) })
    return null
  }
}

/* ---------- the owner asks for a change ---------- */

/** The owner asked the door-frame Claude for a change to a ghosts' book. Keeps the structure (who
 *  wrote what, the inks, the drawings unless a change to one is asked for). Null when the rewrite
 *  does not come back whole. */
export async function reviseGhostBook(book: Book, first: string, request: string): Promise<Book | null> {
  const plain = { title: book.title, subtitle: book.subtitle, pages: book.pages.map((p, i) => ({ page: i + 1, head: p.head || '', text: p.text, notes: (p.notes || []).map(n => n.text), lines: (p.lines || []).map(l => l.text), drawing: p.art ? 'yes' : 'no' })) }
  const work: Work = {}
  const text = await opus(work, `You keep the books in CASBS Quest, a pixel game of the Center for Advanced Study in the Behavioral Sciences at Stanford. This book was written for ${first} by five ghosts of their study, scholars who had it before: ${(book.ghosts || []).map(g => `${g.name} (${g.year}, ${g.role === 'chapter' ? `chapter ${g.chapter}` : g.role})`).join('; ')}. Each part stays in its writer's own voice.\n\n${RULES(first)}`,
    `The book, without its drawings:\n${JSON.stringify(plain)}\n\n${first} has read it and asks for a change: ${JSON.stringify(request)}\n\nDo what they ask, as well as it can be done, and keep everything they did not ask to change. Same number of pages, each part still by the same ghost, the same lengths. Answer with the whole book as one JSON object in the same shape (title, subtitle, pages with page, head, text, notes, lines). To redraw a picture, add "art" to that page: {"rows":[...],"palette":{"k":"#141414"}} (at most 44 x 26, '.' for paper, darker colours on cream); leave it out to keep the drawing.`)
  let r: { title?: string; subtitle?: string; pages?: { head?: string; text?: string; notes?: string[]; lines?: string[]; art?: Art }[] }
  try { r = json(text) } catch { return null }
  if (!r.title || !Array.isArray(r.pages) || r.pages.length !== book.pages.length) return null
  const pages = book.pages.map((p, i) => {
    const n = r.pages![i]
    const art = n.art && Array.isArray(n.art.rows) && n.art.palette ? { rows: n.art.rows.slice(0, 26).map(x => String(x).slice(0, 44)), palette: n.art.palette } : p.art
    return { ...p, head: n.head ?? p.head, text: typeof n.text === 'string' ? n.text : p.text, art,
      notes: p.notes?.map((m, k) => ({ ...m, text: n.notes?.[k] ?? m.text })), lines: p.lines?.map((l, k) => ({ ...l, text: n.lines?.[k] ?? l.text })) }
  })
  return { ...book, title: r.title.slice(0, 60), subtitle: (r.subtitle ?? book.subtitle).slice(0, 100), pages }
}

/** For the shelves: how many of their own five each player has really talked with. */
export async function allRealTalks(): Promise<Record<string, number>> {
  const { data, error } = await db().rpc('semibart_real_talks', { p_min: REAL_TALK })
  if (error) throw new Error(`semibart_real_talks: ${error.message}`)
  return Object.fromEntries(((data || []) as { who: string; talked: number }[]).map(r => [r.who, r.talked]))
}
