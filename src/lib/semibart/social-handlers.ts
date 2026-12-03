// Plain Request -> Response handlers for CASBS Quest's social features (see social.ts): the
// notes on a desk, the announcements ticker, personas, and the chat with a room's Claude.
// hilma mounts them under /api/semibart/{desk,events,personas,agent}. No Next imports.

import { isFailure, sessionUser } from './auth'
import { leaveNote, removeNote } from './notes'
import { rosterRoom } from './rooms'
import { runRoomChat, type ChatTurn } from './social-agent'
import { allPages, allPersonas, announce, BOOK_PAGES, deskNotes, eventsAfter, pickLeaf, roomOf } from './social'
import { getBook } from './books'
import { MAX_COMMENT, runFlamewar } from './flamewar'
import { getWreck, sweepWreck } from './seminar'
import { runGhostChat } from './ghosts'
import { setPicks, studyGhosts, studyList, writeNotes } from './ghost-picks'

const json = (body: unknown, status = 200, cache = 'no-store') =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': cache } })
type Handler = (req: Request) => Promise<Response>
const guarded = (h: Handler): Handler => async req => {
  try { return await h(req) } catch (e) {
    console.error('[semibart/social]', e)
    return json({ error: 'Something went wrong on our side.' }, 500)
  }
}
async function readBody(req: Request): Promise<Record<string, unknown>> {
  try { const b = await req.json(); return b && typeof b === 'object' ? b : {} } catch { return {} }
}
const first = (name: string) => name.split(' ')[0]

/** Signed in only. GET ?room=mary -> { notes }: everything stuck to the desk, for anyone in the
 *  game who walks in. POST { to, body } -> { note }. DELETE ?id= (its reader, its author, an admin). */
export const desk: Handler = guarded(async req => {
  const url = new URL(req.url)
  const user = await sessionUser(req)
  if (!user) return json({ error: 'Sign in first.' }, 401)
  if (req.method === 'GET') {
    const room = (url.searchParams.get('room') || '').toLowerCase()
    if (!rosterRoom(room)) return json({ error: 'No such room.' }, 404)
    return json({ room, notes: await deskNotes(room, user) })
  }
  if (req.method === 'POST') {
    const { to, body } = await readBody(req)
    const r = await leaveNote(user, String(to || ''), String(body || ''))
    if (isFailure(r)) return json({ error: r.error }, r.status)
    if (r.to !== user.character) {
      const toName = (await deskNotes(roomOf(r.to) || r.to, user)).find(n => n.id === r.id)?.to.name || r.to
      await announce({ kind: 'note', actor: user.character, room: roomOf(r.to) || r.to, text: r.to === 'bart' ? `${first(user.name)} pinned a note to Bart's board.` : (roomOf(r.to) || r.to) === 'kevin' ? `${first(user.name)} pinned a note for ${toName} to the board in Study 27.` : `${first(user.name)} pinned a note to ${toName}'s board.`, quietMinutes: 10 })
        .catch(e => console.error('[semibart/social] announce', e))
    }
    return json({ note: { id: r.id, to: { character: r.to, name: r.to }, from: { character: user.character, name: first(user.name) }, body: r.body, color: r.color, created_at: r.created_at, canRemove: true } })
  }
  if (req.method === 'DELETE') {
    const r = await removeNote(user, url.searchParams.get('id') || '')
    return isFailure(r) ? json({ error: r.error }, r.status) : json(r)
  }
  return json({ error: 'Method not allowed.' }, 405)
})

/** GET ?after=ID -> { events }: announcements newer than that id (0: the last few of today).
 *  Every open tab polls this, so the CDN holds each answer for a few seconds. */
export const events: Handler = guarded(async req => {
  const after = Math.max(0, Math.floor(Number(new URL(req.url).searchParams.get('after')) || 0))
  return json({ events: await eventsAfter(after) }, 200, 'public, max-age=0, s-maxage=4, stale-while-revalidate=8')
})

/** GET -> { personas: { mary: { look, come, hello, lines, doing } } }: only what differs from the game. */
export const personas: Handler = guarded(async () => json({ personas: await allPersonas() }))

/** POST { room, messages: [{ role: 'user' | 'claude', text }] } -> { reply, room?, persona? }.
 *  The room's occupants, and admins anywhere. Can take a minute or two when the room changes. */
export const agent: Handler = guarded(async req => {
  const user = await sessionUser(req)
  if (!user) return json({ error: 'Sign in first.', reply: 'Sign in first.' }, 401)
  const b = await readBody(req)
  const room = String(b.room || '').toLowerCase()
  const turns: ChatTurn[] = (Array.isArray(b.messages) ? b.messages : [])
    .filter((m): m is { role: string; text: string } => !!m && typeof m === 'object' && typeof (m as { text?: unknown }).text === 'string')
    .map(m => ({ role: m.role === 'claude' ? 'claude' as const : 'user' as const, text: m.text.trim().slice(0, 600) }))
    .filter(m => m.text).slice(-12)
  const r = await runRoomChat(user, room, turns)
  return json(r.body, r.status)
})

/** POST { ghost, text, opener? } (signed in) -> { reply, talked?, of?, real? }: one line to a ghost
 *  in a study (ghosts.ts). The conversation so far is kept on the server. */
export const ghost: Handler = guarded(async req => {
  const user = await sessionUser(req)
  if (!user) return json({ error: 'Sign in first.', reply: 'Sign in first.' }, 401)
  const b = await readBody(req)
  const text = typeof b.text === 'string' ? b.text.trim().slice(0, 400) : ''
  const opener = typeof b.opener === 'string' ? b.opener.trim().slice(0, 240) : undefined
  const r = await runGhostChat(user, String(b.ghost || '').toLowerCase(), text, opener || undefined)
  const { status, ...body } = r
  return json(body, status)
})

/** The ghosts of one study (ghost-picks.ts). GET ?study=36 -> the card's list, who picked whom,
 *  which picked ghosts are ready to drift in. POST { study, picks: [ids] } -> the same, after saving
 *  the viewer's picks (five at most; their own study only). Notes that need writing are handed to
 *  `later`, which the route runs after answering, so a pick never waits on a web search. */
export async function ghosts(req: Request, later: (work: () => Promise<void>) => void): Promise<Response> {
  return guarded(async req => {
    const user = await sessionUser(req)
    if (!user) return json({ error: 'Sign in first.' }, 401)
    const url = new URL(req.url)
    let study = url.searchParams.get('study') || '', toWrite: string[] = []
    if (req.method === 'POST') {
      const b = await readBody(req)
      study = String(b.study || '')
      const r = await setPicks(user, study, Array.isArray(b.picks) ? b.picks.map(String) : [])
      if (r.error) return json({ error: r.error }, 403)
      toWrite = r.toWrite
    }
    if (!studyList(study).length) return json({ error: 'No such study.' }, 404)
    const s = await studyGhosts(user, study)
    const ids = [...new Set([...toWrite, ...s.toWrite])]
    if (ids.length) later(() => writeNotes(ids))
    return json({ ...s.body, writing: ids })
  })(req)
}

/** GET -> { pages: { mary: 4 } }: how far everyone's manuscript has got (the stacks on the desks).
 *  POST (signed in) -> { pages, picked }: you picked up a loose leaf. The tenth makes the book. */
export const pages: Handler = guarded(async req => {
  if (req.method === 'GET') return json({ pages: await allPages() }, 200, 'public, max-age=0, s-maxage=5, stale-while-revalidate=10')
  const user = await sessionUser(req)
  if (!user) return json({ error: 'Sign in first.' }, 401)
  const n = await pickLeaf(user.character)
  if (n === BOOK_PAGES) {
    await announce({ kind: 'system', actor: user.character, room: roomOf(user.character) || '', text: await getBook(user.character).then(b => b ? `${first(user.name)} finished their book: "${b.title}".` : `${first(user.name)} finished their book.`) })
      .catch(e => console.error('[semibart/social] announce', e))
  }
  return json({ pages: n ?? (await allPages())[user.character] ?? 0, picked: n !== null })
})

/** What of a book a reader may see: an admin, the whole book at any time; anyone else, the
 *  whole book once it is finished (all ten pages found), and nothing before, its owner included. */
export function visibleBook(b: { form: string; title: string; subtitle: string; pages: unknown[]; version: number; share?: string }, who: string, found: number, viewer: { character: string; role: string }) {
  found = Math.max(0, Math.min(BOOK_PAGES, found))
  const unlocked = found >= BOOK_PAGES, admin = viewer.role === 'admin', mine = viewer.character === who
  if (!admin && !unlocked) return null
  // its own page's link: for an admin, and for its owner once it is finished
  const link = b.share && (admin || (mine && unlocked)) ? `https://ola.cx/semibart/book/${b.share}` : null
  return { character: who, form: b.form, title: b.title, subtitle: b.subtitle, pages: b.pages, found, unlocked, version: b.version, mine, admin, link }
}

/** GET /api/semibart/books/:who (signed in) -> the book as far as this reader may see it. */
export const book = (req: Request, who: string): Promise<Response> => guarded(async () => {
  const user = await sessionUser(req)
  if (!user) return json({ error: 'Sign in first.' }, 401)
  const b = await getBook(who)
  if (!b) return json({ error: 'No book yet.' }, 404)
  const out = visibleBook(b, who, (await allPages())[who] || 0, user)
  return out ? json(out) : json({ error: 'Not finished yet.' }, 403)
})(req)

/** POST { comment?, cast: [presenter, ...the five at the table], topic } -> the flame war the
 *  question mic starts: { ok, comment, script, headline, shape } or { ok: false, say }.
 *  Signed in only; counts against the day's Claude turns. Takes 20 to 60 seconds. */
export const flamewar: Handler = guarded(async req => {
  const user = await sessionUser(req)
  if (!user) return json({ ok: false, say: 'Sign in first.' }, 401)
  const b = await readBody(req)
  const r = await runFlamewar(user, {
    comment: String(b.comment || '').slice(0, MAX_COMMENT),
    cast: Array.isArray(b.cast) ? b.cast.map(String).slice(0, 8) : [],
    topic: String(b.topic || ''),
  })
  return r.ok ? json(r) : json({ ok: false, say: r.say }, r.status)
})

/** GET -> { wreck }: the seminar room as the last grab of the mic left it (null: tidy). Anyone.
 *  POST (signed in) -> { swept }: the broom; the room is tidy again for everyone. */
export const seminar: Handler = guarded(async req => {
  const user = await sessionUser(req)
  if (req.method === 'GET') return json({ wreck: await getWreck(user?.character) })
  if (req.method !== 'POST') return json({ error: 'Method not allowed.' }, 405)
  if (!user) return json({ error: 'Sign in first.' }, 401)
  const swept = await sweepWreck(user.character)
  if (swept && user.character !== 'check') await announce({ kind: 'system', actor: user.character, room: 'seminar', text: `${first(user.name)} swept up the seminar room. Mostly.`, quietMinutes: 30 }).catch(e => console.error('[semibart/social] announce', e))
  return json({ swept })
})
