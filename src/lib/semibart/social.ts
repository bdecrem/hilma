import { db } from './db'
import { allUsers, type SemibartUser } from './auth'
import { ROSTER, rosterRoom } from './rooms'

// CASBS Quest social features (schema apps/semibart/schema/020 and 002): what is stuck to a
// desk, the announcements that scroll along the bottom of the screen, and each fellow's own
// lines. Notes are written and taken down through notes.ts; this file only reads them, and
// here everyone gets the text: a note on a desk is in plain view of whoever walks in.
// No Next imports.

/* ---------- the desk: every note for the people of one room ---------- */

export type DeskNote = {
  id: string; to: { character: string; name: string }; from: { character: string; name: string; ghost?: boolean }
  body: string; color: string; created_at: string
  /** The viewer may take it down: its reader, its author, an admin. */
  canRemove: boolean
}

const first = (name: string) => name.split(' ')[0]

export async function deskNotes(room: string, viewer: SemibartUser | null): Promise<DeskNote[]> {
  const info = rosterRoom(room)
  if (!info) return []
  const users = await allUsers()
  const byId = new Map(users.map(u => [u.id, u]))
  const ids = users.filter(u => info.occupants.includes(u.character)).map(u => u.id)
  if (!ids.length) return []
  const { data, error } = await db().from('semibart_notes')
    .select('id, to_user, from_user, body, color, created_at')
    .in('to_user', ids).is('removed_at', null).eq('place', 'desk')
    .order('created_at', { ascending: true }).limit(80)
  if (error) throw new Error(`semibart_notes: ${error.message}`)
  return (data || []).map(n => {
    const to = byId.get(n.to_user), from = byId.get(n.from_user)
    return {
      id: n.id as string,
      to: { character: to ? to.character : '', name: to ? first(to.name) : 'someone' },
      from: { character: from ? from.character : '', name: from ? first(from.name) : 'someone', ...(from && from.kind === 'ghost' ? { ghost: true } : {}) },
      body: n.body as string, color: n.color as string, created_at: n.created_at as string,
      canRemove: !!viewer && (viewer.role === 'admin' || viewer.id === n.to_user || viewer.id === n.from_user),
    }
  })
}

/* ---------- notes on the outside of a door (schema 028) ----------
   Every live note stuck on a study's door, for the campus map: the game draws each on the door of
   `room` as you see it from the walk. Same shape as a desk note, plus the room. */
export async function doorNotes(viewer: SemibartUser | null): Promise<(DeskNote & { room: string })[]> {
  const users = await allUsers()
  const byId = new Map(users.map(u => [u.id, u]))
  const { data, error } = await db().from('semibart_notes')
    .select('id, to_user, from_user, body, color, created_at')
    .eq('place', 'door').is('removed_at', null)
    .order('created_at', { ascending: true }).limit(80)
  if (error) throw new Error(`semibart_notes: ${error.message}`)
  return (data || []).flatMap(n => {
    const to = byId.get(n.to_user), from = byId.get(n.from_user), room = to ? roomOf(to.character) : null
    if (!to || !room) return []
    return [{
      id: n.id as string, room,
      to: { character: to.character, name: first(to.name) },
      from: { character: from ? from.character : '', name: from ? first(from.name) : 'someone', ...(from && from.kind === 'ghost' ? { ghost: true } : {}) },
      body: n.body as string, color: n.color as string, created_at: n.created_at as string,
      canRemove: !!viewer && (viewer.role === 'admin' || viewer.id === n.to_user || viewer.id === n.from_user),
    }]
  })
}

/** The room a character lives in ('kevin' for the three in Study 27), or null. */
export function roomOf(character: string): string | null {
  if (rosterRoom(character)) return character
  for (const k of Object.keys(ROSTER)) if (ROSTER[k].occupants.includes(character)) return k
  return null
}

/* ---------- announcements ---------- */

export type EventKind = 'note' | 'room' | 'persona' | 'system'
export type EventOut = { id: number; kind: EventKind; actor: string; room: string; text: string; at: string }

const clean = (s: string, max: number) => s.replace(/\s+/g, ' ').trim().slice(0, max)

/** Put a line on the ticker. With quietMinutes, a line of the same kind by the same actor about
 *  the same room inside that window is not repeated (five notes in a row are one headline). */
export async function announce(e: { kind: EventKind; actor: string; room: string; text: string; quietMinutes?: number }): Promise<void> {
  const text = clean(e.text, 160)
  if (!text) return
  if (e.quietMinutes) {
    const since = new Date(Date.now() - e.quietMinutes * 60_000).toISOString()
    const { count, error } = await db().from('semibart_events').select('id', { count: 'exact', head: true })
      .eq('kind', e.kind).eq('actor', e.actor).eq('room', e.room).gte('created_at', since)
    if (error) throw new Error(`semibart_events: ${error.message}`)
    if ((count || 0) > 0) return
  }
  const { error } = await db().from('semibart_events').insert({ kind: e.kind, actor: e.actor, room: e.room, text })
  if (error) throw new Error(`semibart_events: ${error.message}`)
}

/** How old an announcement may be and still scroll by on the wire. */
const FRESH_MS = 3 * 3600_000
/** Announcements after an id, oldest first. With after = 0: the last few of the past three hours,
 *  so a fresh page has something to scroll. */
export async function eventsAfter(after: number): Promise<EventOut[]> {
  let q = db().from('semibart_events').select('id, kind, actor, room, text, created_at')
  if (after > 0) q = q.gt('id', after).order('id', { ascending: true }).limit(20)
  // on arrival: the last few lines of the last three hours. A day's worth replayed yesterday's notes as if
  // they had just happened, in whatever room you stood in ("Bart left a note on Toussaint's desk", read in Inbal's study).
  else q = q.gte('created_at', new Date(Date.now() - FRESH_MS).toISOString()).order('id', { ascending: false }).limit(4)
  const { data, error } = await q
  if (error) throw new Error(`semibart_events: ${error.message}`)
  const rows = (data || []).map(r => ({ id: r.id as number, kind: r.kind as EventKind, actor: r.actor as string, room: r.room as string, text: r.text as string, at: r.created_at as string }))
  return after > 0 ? rows : rows.reverse()
}

/* ---------- the chat's daily allowance ---------- */

/** Messages one person may send to a room's Claude in 24 hours. */
export const DAILY_TURNS = 60

/** Count this message against the asker's day. False when the day's allowance is used up
 *  (and then nothing is recorded). */
export async function countTurn(character: string, room: string): Promise<boolean> {
  const since = new Date(Date.now() - 24 * 3600_000).toISOString()
  const { count, error } = await db().from('semibart_agent_turns').select('id', { count: 'exact', head: true }).eq('character', character).gte('created_at', since)
  if (error) throw new Error(`semibart_agent_turns: ${error.message}`)
  if ((count || 0) >= DAILY_TURNS) return false
  const { error: e2 } = await db().from('semibart_agent_turns').insert({ character, room })
  if (e2) throw new Error(`semibart_agent_turns: ${e2.message}`)
  return true
}

/* ---------- personas: a fellow's own lines ---------- */

export type Persona = {
  /** What a visitor says when they look at you. */
  look?: string
  /** What you call through the door when someone knocks. */
  come?: string
  /** What you say the first time someone walks in. */
  hello?: string
  /** What you say when talked to, one per click, in turn. */
  lines?: string[]
  /** What you are up to, in a few words: "napping on the couch". */
  doing?: string
  /** How you look, laid over the look the game drew you with: at your desk, on the map, in the seminar. */
  avatar?: Avatar
}
/** The parts of a figure the game can draw (bust() in index.html). A color is '#rrggbb'; false takes a thing off. */
export type Avatar = {
  skin?: string; skinD?: string; hair?: string; hairD?: string; brow?: string; shirt?: string; shirtD?: string; trim?: string
  style?: string; top?: string
  glasses?: string | false; round?: boolean; beard?: string | false; stubble?: string | false; mous?: boolean; earrings?: string | false
  dots?: string | false; band?: string | false
}
export const HAIR_STYLES = ['short', 'swept', 'back', 'bald', 'bob', 'long', 'curly', 'buzz', 'receding'] as const
export const TOPS = ['collar', 'vneck', 'cardigan', 'tee', 'blazer', 'jacket'] as const
const HEX = /^#[0-9a-f]{6}$/
const shade = (hex: string, k: number) => '#' + [1, 3, 5].map(i => Math.max(0, Math.min(255, Math.round(parseInt(hex.slice(i, i + 2), 16) * k))).toString(16).padStart(2, '0')).join('')
const OFF = new Set(['', 'none', 'no', 'off', 'false'])
/** Only what bust() understands, in the form it wants. A base color brings its own shade. */
export function cleanAvatar(a: unknown): Avatar {
  const out: Record<string, unknown> = {}
  if (!a || typeof a !== 'object') return out
  const src = a as Record<string, unknown>
  const hex = (v: unknown) => (typeof v === 'string' && HEX.test(v.trim().toLowerCase()) ? v.trim().toLowerCase() : null)
  for (const k of ['skin', 'skinD', 'hair', 'hairD', 'brow', 'shirt', 'shirtD', 'trim']) { const c = hex(src[k]); if (c) out[k] = c }
  if (out.skin && !hex(src.skinD)) out.skinD = shade(out.skin as string, 0.85)
  if (out.hair && !hex(src.hairD)) out.hairD = shade(out.hair as string, 0.75)
  if (out.shirt && !hex(src.shirtD)) out.shirtD = shade(out.shirt as string, 0.82)
  if ((HAIR_STYLES as readonly string[]).includes(src.style as string)) out.style = src.style
  if ((TOPS as readonly string[]).includes(src.top as string)) out.top = src.top
  // no second color given: a light top under a blazer or cardigan, a lighter shade of the shirt on anything else
  if (!out.trim && out.top) out.trim = out.top === 'blazer' || out.top === 'cardigan' ? '#f2efe9' : out.shirt ? shade(out.shirt as string, 1.18) : undefined
  if (out.trim === undefined) delete out.trim
  for (const k of ['glasses', 'beard', 'stubble', 'earrings', 'dots', 'band']) {
    const v = src[k]
    if (v === false || (typeof v === 'string' && OFF.has(v.trim().toLowerCase()))) out[k] = false
    else { const c = hex(v); if (c) out[k] = c }
  }
  for (const k of ['round', 'mous']) if (typeof src[k] === 'boolean') out[k] = src[k]
  return out as Avatar
}
const LINE = 140, MAX_LINES = 6

export function cleanPersona(p: unknown): Persona {
  const out: Persona = {}
  if (!p || typeof p !== 'object') return out
  const src = p as Record<string, unknown>
  for (const k of ['look', 'come', 'hello', 'doing'] as const) {
    if (typeof src[k] === 'string' && clean(src[k] as string, LINE)) out[k] = clean(src[k] as string, LINE)
  }
  if (Array.isArray(src.lines)) {
    const lines = src.lines.filter((l): l is string => typeof l === 'string').map(l => clean(l, LINE)).filter(Boolean).slice(0, MAX_LINES)
    if (lines.length) out.lines = lines
  }
  const avatar = cleanAvatar(src.avatar)
  if (Object.keys(avatar).length) out.avatar = avatar
  return out
}

export async function allPersonas(): Promise<Record<string, Persona>> {
  const { data, error } = await db().from('semibart_personas').select('character, data')
  if (error) throw new Error(`semibart_personas: ${error.message}`)
  const out: Record<string, Persona> = {}
  for (const r of data || []) { const p = cleanPersona(r.data); if (Object.keys(p).length) out[r.character as string] = p }
  return out
}

export async function getPersona(character: string): Promise<Persona> {
  const { data, error } = await db().from('semibart_personas').select('data').eq('character', character).maybeSingle()
  if (error) throw new Error(`semibart_personas: ${error.message}`)
  return cleanPersona(data ? data.data : null)
}

/** Merge a change into a character's persona. A key set to '' (or lines to []) goes back to the
 *  game's own; reset drops everything first. Returns what is stored now. */
export async function setPersona(character: string, patch: Record<string, unknown>, by: string, reset = false): Promise<Persona> {
  const now: Record<string, unknown> = reset ? {} : { ...(await getPersona(character)) }
  for (const k of ['look', 'come', 'hello', 'doing', 'lines']) {
    if (!(k in patch)) continue
    const v = patch[k]
    if (v === '' || v === null || (Array.isArray(v) && !v.length)) delete now[k]
    else now[k] = v
  }
  // the look: part by part over what is stored; null puts back the look the game drew
  if ('avatar' in patch) {
    if (patch.avatar === null) delete now.avatar
    else now.avatar = { ...((now.avatar as object) || {}), ...cleanAvatar(patch.avatar) }
  }
  const next = cleanPersona(now)
  const { error } = await db().from('semibart_personas').upsert({ character, data: next, updated_by: by, updated_at: new Date().toISOString() })
  if (error) throw new Error(`semibart_personas: ${error.message}`)
  return next
}

/* ---------- loose leaves (schema 022): no leaf falls since 2026-12-03 ----------
   A book written ahead of time and finished from ten leaves stays finished; the counts are read,
   never written. Books are now written by a fellow's ghosts (ghost-book.ts). */

export const BOOK_PAGES = 10

/** character -> pages, for everyone who picked up at least one. */
export async function allPages(): Promise<Record<string, number>> {
  const { data, error } = await db().from('semibart_pages').select('character, pages').gt('pages', 0)
  if (error) throw new Error(`semibart_pages: ${error.message}`)
  const out: Record<string, number> = {}
  for (const r of data || []) out[r.character as string] = r.pages as number
  return out
}
