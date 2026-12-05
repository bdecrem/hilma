import { db } from './db'
import { createHash, randomBytes } from 'node:crypto'
import { isQuietCharacter, type SemibartUser } from './auth'
import { mayInvite, rosterGhost, type RosterGhost } from './ghost-picks'
import { ROSTER, placeName } from './rooms'
import { announce, type DeskNote } from './social'
import { forBartNamed } from './notify'
import ghostRoster from './ghost-roster.json'

// Ghosts as live accounts (2026-12-04, schema 030). Bart: "A user can use their chat feature, so by
// clicking on the icon for Claude in their room, they can just type the name of a ghost and ask for that
// ghost to be activated, and then that user will specify a login code ... They will live in this virtual
// way in their old study with a little message board presence."
// - activateGhost: "Bring to life" on a row of the Ghosts in the Study card (ghosts.js), or the door-frame
//   Claude's tool (social-agent.ts), which finds the id by name. Makes the account row with no passcode and
//   an invite link (schema 031; good 24 hours from its first opening); Claude never writes the row.
// - Opening the link (redeemInvite, POST /api/semibart/invite) signs the visitor in as the ghost; the game
//   asks once for a passcode and shows the sign-in name (first name + "ghost"). From that first sign-in it has a
//   board in the room of its old study (ghostBoards, read with the desk), where anyone, itself included,
//   pins notes. It has no desk and no room: mayDecorate and canPickIn refuse it.
// - Not everyone can be brought to life (mayInvite, ghost-picks.ts; the rules are in apps/semibart/GHOST-INVITES.md):
//   a past fellow recorded or presumed dead gets no link. activateGhost refuses, an old link for one no longer
//   opens, and the card shows no control and no "brought back" line for one who never signed in.
// The AI ghosts (ghosts.ts, the picks, the gong, the books) are untouched: this is a second way to be present.
// No Next imports.

type Raw = [string, string, string, string, string, number]
const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim()
let _all: RosterGhost[] | null = null
const everyone = (): RosterGhost[] => _all || (_all = Object.entries(ghostRoster as unknown as Record<string, Raw[]>).flatMap(([, rows]) => rows.map(r => rosterGhost(r[0])!)))

/** The room key of a study ('13' -> 'john', '16' -> 'bart'), or null for a study with no room in the game. */
export function roomOfStudy(study: string): string | null {
  for (const [k, r] of Object.entries(ROSTER)) if (r.study === study) return k
  return null
}

/** The ghosts the game knows by a typed name: exact full names first, then a unique last name. */
export function findGhosts(typed: string, year?: string): RosterGhost[] {
  const q = fold(typed.replace(/^the ghost of /i, ''))
  if (!q) return []
  let hits = everyone().filter(g => fold(g.name) === q)
  if (!hits.length) hits = everyone().filter(g => fold(g.name).split(' ').pop() === q.split(' ').pop() && fold(g.name).startsWith(q.split(' ')[0].slice(0, 1)))
  if (year) { const y = year.replace(/\D/g, '').slice(0, 4); const narrowed = hits.filter(g => g.year.startsWith(y)); if (narrowed.length) hits = narrowed }
  return hits
}

const firstToken = (name: string) => fold(name).split(' ').find(w => w.length >= 2) || fold(name).replace(/ /g, '')
async function taken(login: string): Promise<boolean> {
  const { data, error } = await db().from('semibart_users').select('id').or(`login.eq.${login},character.eq.${login}`).limit(1)
  if (error) throw new Error(`semibart_users: ${error.message}`)
  return !!(data && data.length)
}
async function loginFor(g: RosterGhost): Promise<string> {
  const first = firstToken(g.name), last = fold(g.name).split(' ').pop() || ''
  const tries = [`${first}ghost`, `${first}${last.charAt(0)}ghost`]
  for (const t of tries) if (!(await taken(t))) return t
  for (let n = 2; ; n++) if (!(await taken(`${first}${last.charAt(0)}ghost${n}`))) return `${first}${last.charAt(0)}ghost${n}`
}

export type Activation =
  | { ok: true; already: boolean; login: string; name: string; study: string; room: string; link?: string; signedIn: boolean; by: string }
  | { ok: false; say: string; choices?: string[] }

const SITE = 'https://casbs.quest'
const INVITE_DAYS = 14
const sha = (t: string) => createHash('sha256').update(t).digest('hex')
async function newInvite(id: string): Promise<string> {
  const token = randomBytes(24).toString('base64url')
  const { error } = await db().from('semibart_users').update({ invite_hash: sha(token), invite_expires: new Date(Date.now() + INVITE_DAYS * 864e5).toISOString() }).eq('id', id)
  if (error) throw new Error(`semibart_users: ${error.message}`)
  return `${SITE}/?ghost=${token}`
}

/** Bring a ghost (its id in ghost-roster.json) to life for `by`: make its account, with no passcode and
 *  an invite link. Already brought to life and still without a passcode: the one who did it gets
 *  a fresh link (the old one dies); anyone else gets only the state. A passcode set: never a link again.
 *  (Until 2026-12-04 the cut was the first sign-in, so a ghost who opened the link and closed the tab
 *  before setting a passcode had no way back in: the link was spent and no new one could be made.) */
export async function activateGhost(by: SemibartUser, ghostId: string): Promise<Activation> {
  if (by.kind === 'ghost') return { ok: false, say: 'Ghosts do not bring back ghosts.' }
  const g = rosterGhost(ghostId)
  if (!g) return { ok: false, say: "Nobody by that name ever had a study here, as far as the Center's list goes." }
  // says nothing about why: for many of them we simply do not know
  if (!mayInvite(g.id)) return { ok: false, say: `No invite link can be made for ${g.name}. Their ghost can still be picked on the card of their old study.` }
  const room = roomOfStudy(g.study)
  const { data: had, error } = await db().from('semibart_users').select('id, login, activated_by, last_seen_at, passcode_hash').eq('ghost_id', g.id).maybeSingle()
  if (error) throw new Error(`semibart_users: ${error.message}`)
  if (had) {
    const signedIn = !!had.last_seen_at, mine = had.activated_by === by.character
    const link = !had.passcode_hash && mine ? await newInvite(had.id) : undefined
    return { ok: true, already: true, login: had.login, name: g.name, study: g.study, room: room || '', link, signedIn, by: had.activated_by || '' }
  }
  if (!room) return { ok: false, say: `${placeName(g.study)} is empty in the game. There is no wall to hang their board on.` }
  const login = await loginFor(g)
  const { data: row, error: e2 } = await db().from('semibart_users').insert({
    character: login, login, aliases: [], name: g.name, study: g.study, role: 'user', kind: 'ghost', ghost_id: g.id, activated_by: by.character,
  }).select('id').single()
  if (e2 || !row) {
    if (e2 && /duplicate|unique/i.test(e2.message)) return activateGhost(by, ghostId)   // brought back a moment ago by someone else
    throw new Error(`semibart_users: ${e2 ? e2.message : 'no row'}`)
  }
  const link = await newInvite(row.id)
  await forBartNamed(by, `brought back the ghost of ${g.name}`, `Sign-in name: ${login}. ${placeName(g.study)}, ${g.year}.`)
  return { ok: true, already: false, login, name: g.name, study: g.study, room, link, signedIn: false, by: by.character }
}

/** Opening an invite link: the ghost's row, or null for a dead or unknown link. A link is good for 14 days
 *  until it is first opened, and from then for 24 hours, as often as it is opened. Bart, Dec 4, after
 *  John Markoff's link was spent by a look at it before John got there: "this sounds too brittle ... it
 *  should just work for 24 hours after first opened or some such". The first opening is what pulls the end
 *  in to 24 hours; later ones find it already nearer and leave it. `fresh`: no passcode set yet. */
const OPEN_HOURS = 24
export async function redeemInvite(token: string): Promise<{ id: string; first: boolean; fresh: boolean } | null> {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token || '')) return null
  const { data, error } = await db().from('semibart_users').select('id, ghost_id, invite_expires, last_seen_at, passcode_hash').eq('invite_hash', sha(token)).eq('kind', 'ghost').maybeSingle()
  if (error) throw new Error(`semibart_users: ${error.message}`)
  if (!data || !data.invite_expires || Date.parse(data.invite_expires) < Date.now()) return null
  if (!mayInvite(data.ghost_id || '')) return null   // a link made before the list existed, for someone who gets none
  const end = Math.min(Date.parse(data.invite_expires), Date.now() + OPEN_HOURS * 36e5)
  const { data: used, error: e2 } = await db().from('semibart_users').update({ invite_expires: new Date(end).toISOString(), last_seen_at: new Date().toISOString() }).eq('id', data.id).eq('invite_hash', sha(token)).select('id')
  if (e2) throw new Error(`semibart_users: ${e2.message}`)
  return used && used.length ? { id: data.id, first: !data.last_seen_at, fresh: !data.passcode_hash } : null
}

/** The live state of a study's ghosts for its card: who brought whom back, and whether they have signed in. */
export async function liveStates(study: string, viewer: SemibartUser): Promise<Record<string, { login: string; by: string; byName: string; signedIn: boolean; mine: boolean; again: boolean }>> {
  const { data, error } = await db().from('semibart_users').select('ghost_id, login, activated_by, last_seen_at, passcode_hash').eq('kind', 'ghost').eq('study', study)
  if (error) throw new Error(`semibart_users: ${error.message}`)
  if (!data || !data.length) return {}
  const byChars = [...new Set(data.map(d => d.activated_by).filter(Boolean))]
  const { data: who } = await db().from('semibart_users').select('character, name').in('character', byChars)
  const names = new Map((who || []).map(w => [w.character, w.name.split(' ')[0]]))
  return Object.fromEntries(data.filter(d => d.ghost_id && (d.last_seen_at || mayInvite(d.ghost_id))).map(d => [d.ghost_id, { login: d.login, by: d.activated_by || '', byName: names.get(d.activated_by) || d.activated_by || '', signedIn: !!d.last_seen_at, mine: d.activated_by === viewer.character, again: d.activated_by === viewer.character && !d.passcode_hash }]))
}

/** A live ghost's first sign-in: one line on the wire, and Bart hears of it. */
export async function ghostFirstSignIn(user: SemibartUser): Promise<void> {
  if (!user.quiet) await announce({ kind: 'system', actor: user.character, room: roomOfStudy(user.study) || '', text: `The ghost of ${user.name} is back in ${placeName(user.study)}.` })
  await forBartNamed(user, 'signed in for the first time (a live ghost)', `${placeName(user.study)}.`)
}

export type GhostBoard = { character: string; name: string; style: string; notes: DeskNote[] }

/** The boards of the live ghosts of one room: every ghost of that study that has signed in, with its notes. */
export async function ghostBoards(room: string, viewer: SemibartUser | null): Promise<GhostBoard[]> {
  const r = ROSTER[room]
  if (!r || !Object.prototype.hasOwnProperty.call(ROSTER, room)) return []
  const { data: ghosts, error } = await db().from('semibart_users').select('id, character, name, ghost_style').eq('kind', 'ghost').eq('study', r.study).not('last_seen_at', 'is', null).order('created_at')
  if (error) throw new Error(`semibart_users: ${error.message}`)
  if (!ghosts || !ghosts.length) return []
  const { data: notes, error: e2 } = await db().from('semibart_notes').select('id, to_user, from_user, body, color, created_at')
    .in('to_user', ghosts.map(g => g.id)).is('removed_at', null).eq('place', 'desk').order('created_at', { ascending: true }).limit(80)
  if (e2) throw new Error(`semibart_notes: ${e2.message}`)
  const fromIds = [...new Set((notes || []).map(n => n.from_user))]
  const { data: authors } = fromIds.length ? await db().from('semibart_users').select('id, character, name, kind').in('id', fromIds) : { data: [] }
  const who = new Map((authors || []).map(a => [a.id, a]))
  return ghosts.map(gh => ({
    character: gh.character, name: gh.name, style: gh.ghost_style || '',
    notes: (notes || []).filter(n => n.to_user === gh.id).map(n => {
      const f = who.get(n.from_user)
      return {
        id: n.id, to: { character: gh.character, name: gh.name.split(' ')[0] }, from: { character: f ? f.character : '', name: f ? f.name.split(' ')[0] : 'someone', ...(f && f.kind === 'ghost' ? { ghost: true } : {}) },
        body: n.body, color: n.color, created_at: n.created_at,
        canRemove: !!viewer && (viewer.role === 'admin' || viewer.id === n.to_user || viewer.id === n.from_user),
      }
    }),
  }))
}

/** Every live ghost that has signed in, for Who's where. */
export async function liveGhosts(): Promise<{ character: string; name: string; study: string; room: string }[]> {
  const { data, error } = await db().from('semibart_users').select('character, name, study, activated_by').eq('kind', 'ghost').not('last_seen_at', 'is', null).order('name')
  if (error) throw new Error(`semibart_users: ${error.message}`)
  return (data || []).filter(g => !isQuietCharacter(g.activated_by)).map(g => ({ character: g.character, name: g.name, study: g.study, room: roomOfStudy(g.study) || '' }))
}

/** What a live ghost wears: four digits, hat, sticker, tattoo, mark (schema 034). Only the ghost itself sets it. */
export async function setGhostStyle(user: SemibartUser, style: string): Promise<{ style: string } | { error: string; status: number }> {
  if (user.kind !== 'ghost') return { error: 'Only a ghost wears these.', status: 403 }
  if (!/^[0-3]{4}$/.test(style || '')) return { error: 'Not a thing in the box.', status: 400 }
  const { error } = await db().from('semibart_users').update({ ghost_style: style }).eq('id', user.id)
  if (error) throw new Error(`semibart_users: ${error.message}`)
  return { style }
}
