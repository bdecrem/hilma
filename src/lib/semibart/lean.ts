import { db } from './db'
import type { SemibartUser } from './auth'
import { roomOfStudy } from './live-ghosts'

// CASBS Quest: a live ghost leans on one thing in its old study (schema 033; the game side and the whole
// idea are in public/semibart/lean.js). The server keeps who leaned on what and when; it never looks at
// the room's drawing. One lean a day per ghost (the day is California's), one thing off per study (the
// newest row), back by itself after two days, or when a fellow of that study clicks it.

export type Off = { thing: string; r: number[]; dir: 1 | -1 }
type Row = { id: number; room: string; thing: string; r: number[]; by_character: string; created_at: string; righted_at: string | null }
const HOLD_HOURS = 48
const day = (t: number | string) => new Date(t).toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' })
const asOff = (r: Row): Off => ({ thing: r.thing, r: r.r, dir: r.id % 2 ? 1 : -1 })

/** What is off right now, by room. Rides on the rooms poll (room-handlers.ts `roomsIndex`). */
export async function offNow(): Promise<Record<string, Off>> {
  const since = new Date(Date.now() - HOLD_HOURS * 36e5).toISOString()
  const { data, error } = await db().from('semibart_leans').select('id, room, thing, r, by_character, created_at, righted_at').gte('created_at', since).order('created_at', { ascending: false }).limit(300)
  if (error) throw new Error(`semibart_leans: ${error.message}`)
  const out: Record<string, Off> = {}, seen = new Set<string>()
  for (const row of (data || []) as Row[]) {
    if (seen.has(row.room)) continue   // only a study's newest lean counts
    seen.add(row.room)
    if (!row.righted_at) out[row.room] = asOff(row)
  }
  return out
}

export type LeanResult = { off: Off } | { say: string; status: number }

/** A live ghost leans on a thing in the study that was theirs. The thing is named by the game (its hover
 *  name and its rectangle in room pixels); the server only holds it to a sane size. */
export async function leanOn(user: SemibartUser, room: string, thing: string, rIn: unknown): Promise<LeanResult> {
  if (user.kind !== 'ghost') return { say: 'It does not move. I am not a ghost.', status: 403 }
  if (!room || roomOfStudy(user.study) !== room) return { say: 'Nothing. This was never my study.', status: 403 }
  const name = (thing || '').trim()
  const r = Array.isArray(rIn) ? rIn.map(n => Math.round(Number(n))) : []
  if (!name || name.length > 40 || r.length !== 4 || !r.every(n => Number.isFinite(n))) return { say: 'Nothing. It stays where it is.', status: 400 }
  const [x, y, w, h] = r
  if (x < 2 || y < 2 || w < 5 || h < 5 || w > 110 || h > 96 || w * h > 5200 || x + w > 318 || y + h > 142) return { say: 'Nothing. It is too much for a ghost.', status: 400 }
  const { data: mine, error } = await db().from('semibart_leans').select('created_at').eq('by_character', user.character).order('created_at', { ascending: false }).limit(1)
  if (error) throw new Error(`semibart_leans: ${error.message}`)
  if (mine && mine[0] && day(mine[0].created_at) === day(Date.now())) return { say: 'Nothing. One lean a day is all a ghost has.', status: 429 }
  const { data: row, error: e2 } = await db().from('semibart_leans').insert({ room, thing: name, r, by_character: user.character }).select('id, room, thing, r, by_character, created_at, righted_at').single()
  if (e2 || !row) throw new Error(`semibart_leans: ${e2 ? e2.message : 'no row'}`)
  return { off: asOff(row as Row) }
}

/** A fellow of the study (or an admin) puts the thing back. Nothing to put back is fine too. */
export async function putBack(user: SemibartUser, room: string): Promise<{ ok: true } | { say: string; status: number }> {
  if (user.kind === 'ghost') return { say: 'A ghost does not tidy.', status: 403 }
  if (user.role !== 'admin' && roomOfStudy(user.study) !== room) return { say: 'Not my study.', status: 403 }
  const { error } = await db().from('semibart_leans').update({ righted_at: new Date().toISOString(), righted_by: user.character }).eq('room', room).is('righted_at', null)
  if (error) throw new Error(`semibart_leans: ${error.message}`)
  return { ok: true }
}
