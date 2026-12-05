import { db } from './db'
import { allUsers, isQuietCharacter, type Failure, type SemibartUser } from './auth'

// The announcement board in front of the dining room (2026-12-04, schema 032). Bart: "Put it in front of
// the cafeteria, because that's where our real announcement board lives. And on there, I, Bart, can write
// shit for everyone to read. Matter of fact, let anybody be able to post to it." A notice is a row of
// semibart_notes with place 'board' and no to_user. Anyone signed in pins one (280 characters); its author
// or an admin takes it down. A check account's notices are seen only by check accounts. No Next imports.

export const BOARD_MAX = 280
export const BOARD_PAGE = 7
const COLORS = ['yellow', 'pink', 'blue', 'green']
const PER_DAY = 30
const first = (name: string) => name.split(' ')[0]

export type Notice = {
  id: string; body: string; color: string; created_at: string
  from: { character: string; name: string; ghost?: boolean }
  canRemove: boolean
}

/** Newest first, BOARD_PAGE at a time; `before` (a created_at) pages to older ones. `newest`: the
 *  created_at of the newest notice this viewer can see, for the yellow paper on the map. */
export async function boardNotices(viewer: SemibartUser, before?: string): Promise<{ notices: Notice[]; more: boolean; newest: string | null }> {
  const users = await allUsers()
  const byId = new Map(users.map(u => [u.id, u]))
  const quietIds = users.filter(u => isQuietCharacter(u.character) || isQuietCharacter(u.activated_by)).map(u => u.id)
  let q = db().from('semibart_notes').select('id, from_user, body, color, created_at')
    .eq('place', 'board').is('removed_at', null).order('created_at', { ascending: false }).limit(BOARD_PAGE + 1)
  // a check account's notices are for check accounts only
  if (!viewer.quiet && quietIds.length) q = q.not('from_user', 'in', `(${quietIds.join(',')})`)
  if (before && !Number.isNaN(Date.parse(before))) q = q.lt('created_at', before)
  const { data, error } = await q
  if (error) throw new Error(`semibart_notes: ${error.message}`)
  const rows = data || []
  const notices = rows.slice(0, BOARD_PAGE).map(n => {
    const from = byId.get(n.from_user)
    return {
      id: n.id as string, body: n.body as string, color: n.color as string, created_at: n.created_at as string,
      from: { character: from ? from.character : '', name: from ? (from.kind === 'ghost' ? `${first(from.name)} (ghost)` : first(from.name)) : 'someone', ...(from && from.kind === 'ghost' ? { ghost: true } : {}) },
      canRemove: viewer.role === 'admin' || viewer.id === n.from_user,
    }
  })
  let newest = notices[0]?.created_at ?? null
  if (before) {
    let nq = db().from('semibart_notes').select('created_at').eq('place', 'board').is('removed_at', null).order('created_at', { ascending: false }).limit(1)
    if (!viewer.quiet && quietIds.length) nq = nq.not('from_user', 'in', `(${quietIds.join(',')})`)
    const { data: top, error: e2 } = await nq
    if (e2) throw new Error(`semibart_notes: ${e2.message}`)
    newest = top?.[0]?.created_at ?? null
  }
  return { notices, more: rows.length > BOARD_PAGE, newest }
}

export async function pinNotice(viewer: SemibartUser, bodyIn: string): Promise<Notice | Failure> {
  const body = (bodyIn || '').trim().replace(/\s+/g, ' ')
  if (!body) return { error: 'The notice is empty.', status: 400 }
  if (body.length > BOARD_MAX) return { error: `Keep it to ${BOARD_MAX} characters. It is a notice, not a memo.`, status: 400 }
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString()
  const { count, error: ce } = await db().from('semibart_notes').select('id', { count: 'exact', head: true }).eq('from_user', viewer.id).gte('created_at', since)
  if (ce) throw new Error(`semibart_notes: ${ce.message}`)
  if ((count || 0) >= PER_DAY) return { error: 'That is a lot of paper for one day. More tomorrow.', status: 429 }
  const color = COLORS[Math.floor(Math.random() * COLORS.length)]
  const { data, error } = await db().from('semibart_notes').insert({ to_user: null, from_user: viewer.id, body, color, place: 'board' }).select('id, created_at').single()
  if (error || !data) throw new Error(`semibart_notes: ${error ? error.message : 'no row'}`)
  return { id: data.id, body, color, created_at: data.created_at, from: { character: viewer.character, name: viewer.kind === 'ghost' ? `${first(viewer.name)} (ghost)` : first(viewer.name), ...(viewer.kind === 'ghost' ? { ghost: true } : {}) }, canRemove: true }
}

/** Its author or an admin takes a notice down. */
export async function takeDown(viewer: SemibartUser, id: string): Promise<{ ok: true } | Failure> {
  const { data, error } = await db().from('semibart_notes').select('id, from_user, removed_at, place').eq('id', id).maybeSingle()
  if (error) throw new Error(`semibart_notes: ${error.message}`)
  if (!data || data.removed_at || data.place !== 'board') return { error: 'That notice is gone.', status: 404 }
  if (data.from_user !== viewer.id && viewer.role !== 'admin') return { error: 'Only whoever pinned it can take it down.', status: 403 }
  const { error: e2 } = await db().from('semibart_notes').update({ removed_at: new Date().toISOString() }).eq('id', id)
  if (e2) throw new Error(`semibart_notes: ${e2.message}`)
  return { ok: true }
}
