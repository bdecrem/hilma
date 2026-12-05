// Plain Request -> Response handlers for CASBS Quest's social features (see social.ts): the
// notes on a desk, the announcements ticker, personas, and the chat with a room's Claude.
// hilma mounts them under /api/semibart/{desk,events,personas,agent}. No Next imports.

import { isFailure, sessionUser, userByCharacter } from './auth'
import { activateGhost, ghostBoards, liveGhosts, liveStates, roomOfStudy, setGhostStyle } from './live-ghosts'
import { leaveNote, removeNote } from './notes'
import { boardNotices, pinNotice, takeDown } from './board'
import { rosterRoom } from './rooms'
import { runRoomChat, type ChatTurn } from './social-agent'
import { allPages, allPersonas, announce, BOOK_PAGES, deskNotes, doorNotes, eventsAfter, roomOf } from './social'
import { getBook, ghostWritten } from './books'
import { allRealTalks, startIfDue } from './ghost-book'
import { MAX_COMMENT, runFlamewar } from './flamewar'
import { getWreck, sweepWreck } from './seminar'
import { runGhostChat } from './ghosts'
import { forBart, noteLeft, soon } from './notify'
import { canPickIn, rosterGhost, setPicks, studyGhosts, studyList, writeNotes } from './ghost-picks'
import { leanOn, putBack } from './lean'
import { gongForFeed, leave as leaveGong, ring as ringGong, room as gongRoom, say as gongSay, type Recent } from './gong'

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
 *  game who walks in. GET ?doors=1 -> { notes } with a room each: the notes on the outside of doors. POST { to, body } -> { note }. DELETE ?id= (its reader, its author, an admin). */
export const desk: Handler = guarded(async req => {
  const url = new URL(req.url)
  const user = await sessionUser(req)
  if (!user) return json({ error: 'Sign in first.' }, 401)
  if (req.method === 'GET') {
    // ?doors=1: every note stuck on the outside of a study's door, for the campus map
    if (url.searchParams.get('doors')) return json({ notes: await doorNotes(user) })
    // ?ghosts=1: every live ghost that has signed in, for Who's where (live-ghosts.ts)
    if (url.searchParams.get('ghosts')) return json({ ghosts: await liveGhosts() })
    const room = (url.searchParams.get('room') || '').toLowerCase()
    if (!rosterRoom(room)) return json({ error: 'No such room.' }, 404)
    const [notes, ghosts] = await Promise.all([deskNotes(room, user), ghostBoards(room, user)])
    return json({ room, notes, ghosts })
  }
  if (req.method === 'POST') {
    const { to, body } = await readBody(req)
    const r = await leaveNote(user, String(to || ''), String(body || ''))
    if (isFailure(r)) return json({ error: r.error }, r.status)
    soon(() => noteLeft(user, r.to, r.body || ''))
    const toUser = r.to !== user.character && !user.quiet ? await userByCharacter(r.to) : null
    if (toUser && toUser.kind === 'ghost') {
      const room = roomOfStudy(toUser.study) || ''
      await announce({ kind: 'note', actor: user.character, room, text: `${first(user.name)} pinned a note to the board of the ghost of ${toUser.name}.`, quietMinutes: 10 })
        .catch(e => console.error('[semibart/social] announce', e))
    } else if (toUser) {
      const toName = (await deskNotes(roomOf(r.to) || r.to, user)).find(n => n.id === r.id)?.to.name || r.to
      await announce({ kind: 'note', actor: user.character, room: roomOf(r.to) || r.to, text: r.to === 'bart' ? `${first(user.name)} pinned a note to Bart's board.` : (roomOf(r.to) || r.to) === 'kevin' ? `${first(user.name)} pinned a note for ${toName} to the board in Study 27.` : `${first(user.name)} pinned a note to ${toName}'s board.`, quietMinutes: 10 })
        .catch(e => console.error('[semibart/social] announce', e))
    }
    return json({ note: { id: r.id, to: { character: r.to, name: r.to }, from: { character: user.character, name: first(user.name), ...(user.kind === 'ghost' ? { ghost: true } : {}) }, body: r.body, color: r.color, created_at: r.created_at, canRemove: true } })
  }
  if (req.method === 'DELETE') {
    const r = await removeNote(user, url.searchParams.get('id') || '')
    return isFailure(r) ? json({ error: r.error }, r.status) : json(r)
  }
  return json({ error: 'Method not allowed.' }, 405)
})

/** POST /api/semibart/style { style } (a live ghost): what it wears, four digits (live-ghosts.ts). */
export const style: Handler = guarded(async req => {
  const user = await sessionUser(req)
  if (!user) return json({ error: 'Sign in first.' }, 401)
  const b = await readBody(req)
  const r = await setGhostStyle(user, String(b.style || ''))
  return 'error' in r ? json({ error: r.error }, r.status) : json(r)
})

/** POST /api/semibart/lean { room, thing, r } (a live ghost, in its old study) -> { off } | { say };
 *  { room, right: 1 } (a fellow of that study) -> { ok }. lean.ts; nothing goes on the wire. */
export const lean: Handler = guarded(async req => {
  const user = await sessionUser(req)
  if (!user) return json({ say: 'Sign in first.' }, 401)
  const b = await readBody(req)
  const room = String(b.room || '')
  if (b.right) { const r = await putBack(user, room); return 'ok' in r ? json(r) : json({ say: r.say }, r.status) }
  const r = await leanOn(user, room, String(b.thing || ''), b.r)
  if (!('off' in r)) return json({ say: r.say }, r.status)
  if (!user.quiet) soon(async () => { await forBart(user, 'leaned on something in a study') })
  return json(r)
})

/** The announcement board by the dining room (board.ts). Signed in only.
 *  GET ?before=<created_at> -> { notices, more, newest }: newest first, a page at a time.
 *  POST { body } -> { notice }: anyone pins one; a real account's puts a line on the wire and tells Bart.
 *  DELETE ?id= -> { ok } (its author or an admin). */
export const board: Handler = guarded(async req => {
  const url = new URL(req.url)
  const user = await sessionUser(req)
  if (!user) return json({ error: 'Sign in first.' }, 401)
  if (req.method === 'GET') return json(await boardNotices(user, url.searchParams.get('before') || undefined))
  if (req.method === 'POST') {
    const { body } = await readBody(req)
    const r = await pinNotice(user, String(body || ''))
    if (isFailure(r)) return json({ error: r.error }, r.status)
    if (!user.quiet) {
      await announce({ kind: 'note', actor: user.character, room: 'board', text: `${first(user.name)} pinned something by the cafeteria.`, quietMinutes: 10 })
        .catch(e => console.error('[semibart/social] announce', e))
      soon(async () => { await forBart(user, 'pinned something on the board') })
    }
    return json({ notice: r })
  }
  if (req.method === 'DELETE') {
    const r = await takeDown(user, url.searchParams.get('id') || '')
    return isFailure(r) ? json({ error: r.error }, r.status) : json(r)
  }
  return json({ error: 'Method not allowed.' }, 405)
})

/** GET ?after=ID -> { events }: announcements newer than that id (0: the last few of today).
 *  Every open tab polls this, so the CDN holds each answer for a few seconds. */
export const events: Handler = guarded(async req => {
  const url = new URL(req.url)
  const after = Math.max(0, Math.floor(Number(url.searchParams.get('after')) || 0))
  // the live gong, if any: ch=check is the check accounts' own gong (gong.ts), asked for only by their games
  const channel = url.searchParams.get('ch') === 'check' ? 'check' : 'room'
  const [evs, gong] = await Promise.all([eventsAfter(after), gongForFeed(channel)])
  return json({ events: evs, gong }, 200, 'public, max-age=0, s-maxage=4, stale-while-revalidate=8')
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
 *  in a study (ghosts.ts). The conversation so far is kept on the server. The line that completes a
 *  real talk with the last of a player's five starts their book (ghost-book.ts), handed to `later`. */
export async function ghost(req: Request, later: (work: () => Promise<void>) => void): Promise<Response> {
  return guarded(async req => {
    const user = await sessionUser(req)
    if (!user) return json({ error: 'Sign in first.', reply: 'Sign in first.' }, 401)
    const b = await readBody(req)
    const id = String(b.ghost || '').toLowerCase()
    const text = typeof b.text === 'string' ? b.text.trim().slice(0, 400) : ''
    const opener = typeof b.opener === 'string' ? b.opener.trim().slice(0, 240) : undefined
    const r = await runGhostChat(user, id, text, opener || undefined)
    const { status, ...body } = r
    if (status === 200) soon(async () => { await forBart(user, 'talked with a ghost') })
    const g = rosterGhost(id)
    if (r.real && g && r.of && r.talked === r.of && canPickIn(user, g.study)) {
      const work = await startIfDue(user, g.study)
      if (work) later(async () => { await work(); await forBart(user, 'got their book') })
    }
    return json(body, status)
  })(req)
}

/** The ghosts of one study (ghost-picks.ts). GET ?study=36 -> the card's list, who picked whom,
 *  which picked ghosts are ready to drift in. POST { study, picks: [ids] } -> the same, after saving
 *  the viewer's picks (five at most; their own study only). Notes that need writing are handed to
 *  `later`, which the route runs after answering, so a pick never waits on a web search. */
export async function ghosts(req: Request, later: (work: () => Promise<void>) => void): Promise<Response> {
  return guarded(async req => {
    const user = await sessionUser(req)
    if (!user) return json({ error: 'Sign in first.' }, 401)
    const url = new URL(req.url)
    let study = url.searchParams.get('study') || '', toWrite: string[] = [], revived: unknown = null
    if (req.method === 'POST') {
      const b = await readBody(req)
      study = String(b.study || '')
      // { study, revive: id }: "Bring to life" on a row of the card (live-ghosts.ts), for anyone signed in
      if (typeof b.revive === 'string') {
        const g = rosterGhost(b.revive)
        if (!g || g.study !== study) return json({ error: 'Not a ghost of this study.' }, 404)
        const r = await activateGhost(user, g.id)
        if (!r.ok) return json({ error: r.say }, 409)
        revived = r
        const s = await studyGhosts(user, study)
        return json({ ...s.body, live: await liveStates(study, user), revived })
      }
      const r = await setPicks(user, study, Array.isArray(b.picks) ? b.picks.map(String) : [])
      if (r.error) return json({ error: r.error }, 403)
      toWrite = r.toWrite
      soon(async () => { await forBart(user, 'picked ghosts') })
    }
    if (!studyList(study).length) return json({ error: 'No such study.' }, 404)
    const s = await studyGhosts(user, study)
    const ids = [...new Set([...toWrite, ...s.toWrite])]
    if (ids.length) later(() => writeNotes(ids))
    // an owner's view also starts a book that is due, or picks up one whose writing stopped
    const book = s.body.canPick ? await startIfDue(user, study) : null
    if (book) later(async () => { await book(); await forBart(user, 'got their book') })
    return json({ ...s.body, writing: ids, live: await liveStates(study, user) })
  })(req)
}

/** GET -> { pages: { mary: 4 }, done: ['mary'], talked: { mary: 2 } }: the shelves. `pages`: how far a
 *  book written ahead of time got from the loose leaves (no leaf falls since 2026-12-03); `done`:
 *  whose book stands finished on their desk (ten leaves, or written by their ghosts); `talked`: how
 *  many of their own five ghosts each player has really talked with (the grey spines). */
export const pages: Handler = guarded(async req => {
  if (req.method !== 'GET') return json({ error: 'No leaves fall any more.' }, 410)
  const [found, ghostBooks, talked] = await Promise.all([allPages(), ghostWritten(), allRealTalks()])
  const done = [...new Set([...Object.keys(found).filter(k => found[k] >= BOOK_PAGES), ...ghostBooks])]
  return json({ pages: found, done, talked }, 200, 'public, max-age=0, s-maxage=5, stale-while-revalidate=10')
})

/** Whether a character's book is finished: ten leaves picked up, or written by their ghosts. */
export const isFinished = (b: { ghosts?: unknown }, found: number) => found >= BOOK_PAGES || !!b.ghosts

/** What of a book a reader may see: an admin, the whole book at any time; anyone else, the
 *  whole book once it is finished (ten leaves, or written by the ghosts), and nothing before, its owner included. */
export function visibleBook(b: { form: string; title: string; subtitle: string; pages: unknown[]; version: number; share?: string; ghosts?: unknown }, who: string, found: number, viewer: { character: string; role: string }) {
  found = Math.max(0, Math.min(BOOK_PAGES, found))
  const unlocked = isFinished(b, found), admin = viewer.role === 'admin', mine = viewer.character === who
  if (!admin && !unlocked) return null
  // its own page's link: for an admin, and for its owner once it is finished
  const link = b.share && (admin || (mine && unlocked)) ? `https://ola.cx/semibart/book/${b.share}` : null
  return { character: who, form: b.form, title: b.title, subtitle: b.subtitle, pages: b.pages, ghosts: b.ghosts ?? null, found, unlocked, version: b.version, mine, admin, link }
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
  if (r.ok) soon(async () => { await forBart(user, 'started a flame war at the seminar') })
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
  if (swept && !/^check\d*$/.test(user.character)) await announce({ kind: 'system', actor: user.character, room: 'seminar', text: `${first(user.name)} swept up the seminar room. Mostly.`, quietMinutes: 30 }).catch(e => console.error('[semibart/social] announce', e))
  if (swept) soon(async () => { await forBart(user, 'swept up the seminar room') })
  return json({ swept })
})

/** The gong in the seminar room (gong.ts). Signed in only, never cached.
 *  GET ?after=ID -> { gong, people, lines }: the room for a game standing in it (marks the asker there).
 *  POST { action: 'ring', instrument?, genre? } -> { gong } or { say } (a revived ghost's ring needs both: a band);
 *  { action: 'say', text, recent: [{ who, text }] } -> { id };
 *  { action: 'leave' } -> { ok }. Whether a ghost answers a line is worked out after answering (`later`). */
export async function gong(req: Request, later: (work: () => Promise<void>) => void): Promise<Response> {
  return guarded(async req => {
    const user = await sessionUser(req)
    if (!user) return json({ error: 'Sign in first.', say: 'I should sign in first.' }, 401)
    if (req.method === 'GET') return json(await gongRoom(user, Math.max(0, Math.floor(Number(new URL(req.url).searchParams.get('after')) || 0))))
    if (req.method !== 'POST') return json({ error: 'Method not allowed.' }, 405)
    const b = await readBody(req)
    if (b.action === 'ring') {
      const r = await ringGong(user, { instrument: String(b.instrument || ''), genre: String(b.genre || '') }); const { status, ...body } = r
      if (status === 200 && r.gong) soon(async () => { await forBart(user, r.gong!.band ? 'started a band' : 'rang the gong') })
      return json(body, status)
    }
    if (b.action === 'leave') { await leaveGong(user); return json({ ok: true }) }
    if (b.action === 'say') {
      const recent: Recent[] = (Array.isArray(b.recent) ? b.recent : []).slice(-8)
        .filter((r): r is Recent => !!r && typeof r === 'object' && typeof (r as Recent).text === 'string')
        .map(r => ({ who: String(r.who || '').slice(0, 40), text: r.text.slice(0, 200) }))
      const to = typeof b.to === 'number' && Number.isInteger(b.to) && b.to >= 0 && b.to < 5 ? b.to : null
      const r = await gongSay(user, typeof b.text === 'string' ? b.text : '', recent, to)
      if (r.later) later(r.later)
      if (!r.error) soon(async () => { await forBart(user, 'said something at the gong') })
      return r.error ? json({ error: r.error }, r.status) : json({ id: r.id })
    }
    return json({ error: 'Unknown action.' }, 400)
  })(req)
}
