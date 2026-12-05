import { db } from './db'
import { hashPasscode, isQuietCharacter, type SemibartUser } from './auth'
import { rosterGhost, type RosterGhost } from './ghost-picks'
import { ROSTER, placeName } from './rooms'
import { announce, type DeskNote } from './social'
import { forBart } from './notify'
import ghostRoster from './ghost-roster.json'

// Ghosts as live accounts (2026-12-04, schema 030). Bart: "A user can use their chat feature, so by
// clicking on the icon for Claude in their room, they can just type the name of a ghost and ask for that
// ghost to be activated, and then that user will specify a login code ... They will live in this virtual
// way in their old study with a little message board presence."
// - activateGhost: the door-frame Claude's tool (social-agent.ts). Checks the name against the ghost list
//   (ghost-roster.json, the same list the picks come from) and makes the account row; Claude never writes it.
// - A live ghost signs in like anyone (first name + "ghost", its passcode). From its first sign-in it has a
//   board in the room of its old study (ghostBoards, read with the desk), where anyone, itself included,
//   pins notes. It has no desk and no room: mayDecorate and canPickIn refuse it.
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
  | { ok: true; already: boolean; login: string; name: string; study: string; room: string; passcode?: string }
  | { ok: false; say: string; choices?: string[] }

/** Activate the ghost of `typed` with a four-digit passcode, for `by`. An activated ghost keeps its
 *  passcode: asking again gives its sign-in name and changes nothing. */
export async function activateGhost(by: SemibartUser, typed: string, passcode: string, year?: string): Promise<Activation> {
  if (by.kind === 'ghost') return { ok: false, say: 'Ghosts do not activate ghosts.' }
  const hits = findGhosts(typed, year)
  if (!hits.length) return { ok: false, say: `Nobody by that name ever had a study here, as far as the Center's list goes.` }
  if (hits.length > 1) return { ok: false, say: 'More than one by that name. Ask which year.', choices: hits.slice(0, 6).map(g => `${g.name}, ${g.year}, Study ${g.study}`) }
  const g = hits[0], room = roomOfStudy(g.study)
  const { data: had, error } = await db().from('semibart_users').select('login').eq('ghost_id', g.id).maybeSingle()
  if (error) throw new Error(`semibart_users: ${error.message}`)
  if (had) return { ok: true, already: true, login: had.login, name: g.name, study: g.study, room: room || '' }
  if (!room) return { ok: false, say: `${placeName(g.study)} is empty in the game. There is no wall to hang their board on.` }
  const code = (passcode || '').trim()
  if (!/^\d{4}$/.test(code)) return { ok: false, say: code ? 'The passcode is four digits.' : 'Ask for the passcode: four digits.' }
  const login = await loginFor(g)
  const { error: e2 } = await db().from('semibart_users').insert({
    character: login, login, aliases: [], name: g.name, study: g.study, role: 'user', kind: 'ghost', ghost_id: g.id,
    activated_by: by.character, passcode_hash: hashPasscode(code), passcode_set_at: new Date().toISOString(),
  })
  if (e2) {
    if (/duplicate|unique/i.test(e2.message)) return activateGhost(by, typed, passcode, year)   // someone activated it a moment ago
    throw new Error(`semibart_users: ${e2.message}`)
  }
  await forBart(by, `activated the ghost of ${g.name}`, `Sign-in name: ${login}. ${placeName(g.study)}, ${g.year}.`)
  return { ok: true, already: false, login, name: g.name, study: g.study, room, passcode: code }
}

/** A live ghost's first sign-in: one line on the wire, and Bart hears of it. */
export async function ghostFirstSignIn(user: SemibartUser): Promise<void> {
  if (!user.quiet) await announce({ kind: 'system', actor: user.character, room: roomOfStudy(user.study) || '', text: `The ghost of ${user.name} is back in ${placeName(user.study)}.` })
  await forBart(user, 'signed in for the first time (a live ghost)', `${placeName(user.study)}.`)
}

export type GhostBoard = { character: string; name: string; notes: DeskNote[] }

/** The boards of the live ghosts of one room: every ghost of that study that has signed in, with its notes. */
export async function ghostBoards(room: string, viewer: SemibartUser | null): Promise<GhostBoard[]> {
  const r = ROSTER[room]
  if (!r || !Object.prototype.hasOwnProperty.call(ROSTER, room)) return []
  const { data: ghosts, error } = await db().from('semibart_users').select('id, character, name').eq('kind', 'ghost').eq('study', r.study).not('last_seen_at', 'is', null).order('created_at')
  if (error) throw new Error(`semibart_users: ${error.message}`)
  if (!ghosts || !ghosts.length) return []
  const { data: notes, error: e2 } = await db().from('semibart_notes').select('id, to_user, from_user, body, color, created_at')
    .in('to_user', ghosts.map(g => g.id)).is('removed_at', null).eq('place', 'desk').order('created_at', { ascending: true }).limit(80)
  if (e2) throw new Error(`semibart_notes: ${e2.message}`)
  const fromIds = [...new Set((notes || []).map(n => n.from_user))]
  const { data: authors } = fromIds.length ? await db().from('semibart_users').select('id, character, name').in('id', fromIds) : { data: [] }
  const who = new Map((authors || []).map(a => [a.id, a]))
  return ghosts.map(gh => ({
    character: gh.character, name: gh.name,
    notes: (notes || []).filter(n => n.to_user === gh.id).map(n => {
      const f = who.get(n.from_user)
      return {
        id: n.id, to: { character: gh.character, name: gh.name.split(' ')[0] }, from: { character: f ? f.character : '', name: f ? f.name.split(' ')[0] : 'someone' },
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
