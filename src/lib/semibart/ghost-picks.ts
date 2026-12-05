// CASBS Quest: the ghosts each fellow picks from their study (2026-12-03, schema 025).
// The card on the wall lists everyone who had the study (ghost-roster.json, from the Center's own
// data, rebuilt by scripts/semibart/ghosts-build.mjs). A fellow ticks up to five. The first time
// anyone picks a given person, the server writes a note about them once, from a web search, for
// everyone (writeNote: Sonnet 5.5 + web search); until it is ready that ghost does not drift in.
// Every player's conversation with every ghost is kept (semibart_ghost_turns).
// No Next imports. Stages after this one (the book, the gong) read through:
//   picksOf(character, study?)       a player's five
//   ghostNote(id)                    the note, or null while it is not ready
//   conversation(character, ghostId) a player's turns with one ghost, oldest first
//   ghostSays(id, prompt) in ghosts.ts: one line from a ghost in its own voice

import { db } from './db'
import { allUsers, type SemibartUser } from './auth'
import { completedText } from '../anthropic-response'
import ROSTER_JSON from './ghost-roster.json'
import VITAL_JSON from './ghost-vital.json'

export const MAX_PICKS = 5
/** A "real talk": this many exchanges with one ghost. */
export const REAL_TALK = 3
const NOTE_MODEL = 'claude-sonnet-5-5'

export type RosterGhost = { id: string; name: string; year: string; inst: string; field: string; dead: boolean; study: string }
type RawRow = [string, string, string, string, string, number]
const ROSTER = ROSTER_JSON as unknown as Record<string, RawRow[]>
const toGhost = (study: string, r: RawRow): RosterGhost => ({ id: r[0], name: r[1], year: r[2], inst: r[3], field: r[4], dead: !!r[5], study })
// Who may be sent an invite link as a live ghost (2026-12-04). Bart: "MOST casbs ghosts are probably deceased
// ... i think we should not let those ghosts be revived - insensitive". The list is made by
// scripts/semibart/ghost-vital.mjs from the rules in apps/semibart/GHOST-INVITES.md; anyone not on it gets no
// link. It is only about links: everyone can still be picked as a ghost.
const VITAL = new Set((VITAL_JSON as { link: string[] }).link)
export const mayInvite = (ghostId: string) => VITAL.has(ghostId)
let _byId: Map<string, RosterGhost> | null = null
function byId(): Map<string, RosterGhost> {
  if (_byId) return _byId
  _byId = new Map()
  for (const [study, rows] of Object.entries(ROSTER)) for (const r of rows) _byId.set(r[0], toGhost(study, r))
  return _byId
}
/** Everyone who had a study, by year. Empty for a study the Center's list does not have ('016', '002'). */
export const studyList = (study: string): RosterGhost[] => (Object.prototype.hasOwnProperty.call(ROSTER, study) ? ROSTER[study] : []).map(r => toGhost(study, r))
export const rosterGhost = (id: string): RosterGhost | null => byId().get(id) || null

/** Whether this player picks ghosts in this study: it is their own (numbered, on the Center's list),
 *  or they are the check-only account, which may pick in any study under its own name. */
export const canPickIn = (user: SemibartUser, study: string) => !!studyList(study).length && user.kind !== 'ghost' && (user.study === study || /^check\d*$/.test(user.character))

/* ---------- picks ---------- */

export async function picksOf(character: string, study?: string): Promise<string[]> {
  let q = db().from('semibart_ghost_picks').select('ghost_id, study').eq('character', character).order('picked_at')
  if (study) q = q.eq('study', study)
  const { data, error } = await q
  if (error) throw new Error(`semibart_ghost_picks: ${error.message}`)
  return (data || []).map(r => r.ghost_id as string)
}

/** Every pick in a study, by who picked. */
export async function picksIn(study: string): Promise<Record<string, string[]>> {
  const { data, error } = await db().from('semibart_ghost_picks').select('character, ghost_id').eq('study', study).order('picked_at')
  if (error) throw new Error(`semibart_ghost_picks: ${error.message}`)
  const out: Record<string, string[]> = {}
  for (const r of data || []) (out[r.character as string] = out[r.character as string] || []).push(r.ghost_id as string)
  return out
}

/** Replace a player's picks in a study (at most five, all from that study). Returns the ids that
 *  still need a note written: the caller writes them after answering (writeNotes). */
export async function setPicks(user: SemibartUser, study: string, ids: string[]): Promise<{ error?: string; picks: string[]; toWrite: string[] }> {
  if (!canPickIn(user, study)) return { error: 'Only the people of this study pick its ghosts.', picks: [], toWrite: [] }
  const want = [...new Set(ids)]
  if (want.length > MAX_PICKS) return { error: `Five at most.`, picks: [], toWrite: [] }
  for (const id of want) { const g = rosterGhost(id); if (!g || g.study !== study) return { error: 'Not a ghost of this study.', picks: [], toWrite: [] } }
  const had = await picksOf(user.character, study)
  const gone = had.filter(id => !want.includes(id)), added = want.filter(id => !had.includes(id))
  if (gone.length) {
    const { error } = await db().from('semibart_ghost_picks').delete().eq('character', user.character).eq('study', study).in('ghost_id', gone)
    if (error) throw new Error(`semibart_ghost_picks: ${error.message}`)
  }
  if (added.length) {
    const { error } = await db().from('semibart_ghost_picks').insert(added.map(ghost_id => ({ character: user.character, study, ghost_id })))
    if (error) throw new Error(`semibart_ghost_picks: ${error.message}`)
  }
  return { picks: want, toWrite: await claimNotes(want) }
}

/* ---------- notes ---------- */

export type GhostNote = {
  /** 'public': the search found a real record; 'thin': little beyond the Center's own line. */
  record: 'public' | 'thin'
  who: string; field: string; work: string; views: string; manner: string; era: string
  /** null while living; otherwise the year (or date) of death as the search found it. */
  died: string | null
  openers: string[]
  sources: string[]
}

export async function noteStates(ids: string[]): Promise<Record<string, 'writing' | 'ready' | 'failed'>> {
  if (!ids.length) return {}
  const { data, error } = await db().from('semibart_ghost_notes').select('ghost_id, status').in('ghost_id', ids)
  if (error) throw new Error(`semibart_ghost_notes: ${error.message}`)
  return Object.fromEntries((data || []).map(r => [r.ghost_id, r.status]))
}

export async function ghostNote(id: string): Promise<GhostNote | null> {
  const { data, error } = await db().from('semibart_ghost_notes').select('status, note').eq('ghost_id', id).maybeSingle()
  if (error) throw new Error(`semibart_ghost_notes: ${error.message}`)
  return data && data.status === 'ready' ? data.note as GhostNote : null
}

const STALE_MS = 10 * 60_000
/** Of these ids, the ones whose note this caller should write now: none yet, a failed one, or a
 *  'writing' that has sat for ten minutes (its writer died). Claims them so two pickers don't both write. */
export async function claimNotes(ids: string[]): Promise<string[]> {
  if (!ids.length) return []
  const { data, error } = await db().from('semibart_ghost_notes').select('ghost_id, status, updated_at').in('ghost_id', ids)
  if (error) throw new Error(`semibart_ghost_notes: ${error.message}`)
  const have = new Map((data || []).map(r => [r.ghost_id as string, r]))
  const out: string[] = []
  for (const id of ids) {
    const r = have.get(id)
    if (!r) {
      const { error: e } = await db().from('semibart_ghost_notes').insert({ ghost_id: id, status: 'writing' })
      if (!e) out.push(id)   // a unique violation means someone else claimed it a moment ago
    } else if (r.status === 'failed' || (r.status === 'writing' && Date.now() - Date.parse(r.updated_at as string) > STALE_MS)) {
      const { data: up, error: e } = await db().from('semibart_ghost_notes').update({ status: 'writing', error: null, updated_at: new Date().toISOString() })
        .eq('ghost_id', id).eq('updated_at', r.updated_at as string).select('ghost_id')
      if (!e && up && up.length) out.push(id)
    }
  }
  return out
}

export async function writeNotes(ids: string[]): Promise<void> {
  for (const id of ids) {
    try {
      const note = await writeNote(id)
      const { error } = await db().from('semibart_ghost_notes').update({ status: 'ready', note, error: null, updated_at: new Date().toISOString() }).eq('ghost_id', id)
      if (error) throw new Error(`semibart_ghost_notes: ${error.message}`)
    } catch (e) {
      console.error('[semibart/ghost-note]', id, e)
      await db().from('semibart_ghost_notes').update({ status: 'failed', error: String((e as Error).message || e).slice(0, 500), updated_at: new Date().toISOString() }).eq('ghost_id', id)
    }
  }
}

const NOTE_PROMPT = (g: RosterGhost) => `Write a short research note about one real person, for a game in which they speak as a ghost of their old study at the Center for Advanced Study in the Behavioral Sciences (CASBS) at Stanford. The note is the only thing the ghost will know about itself.

The Center's own record: ${g.name}, ${g.field || 'field not given'}, ${g.inst || 'institution not given'}, a CASBS fellow in ${g.year}, Study ${g.study}.${g.dead ? ' The Center lists them as deceased.' : ''}

Search the web for this person (more than one person may share the name: use the field, institution and year to make sure you have the right one). Then write the note.

Rules:
- Hold only what the search found. Do not invent quotations, anecdotes, private facts, or views. If you found little, say so: set "record" to "thin" and keep every field to what the Center's record says (field, institution, year) plus anything you did find.
- No quotations of the person at all unless a source quotes them word for word; prefer paraphrase.
- "died": the year of death if a source gives it, else null. If the Center lists them as deceased and no source gives the year, write "deceased, year not found".
- "openers": two lines the ghost might open a conversation with, in the first person, as the scholar they were in ${g.year}: about their work or this study, true to the record, one or two plain sentences each, at most 140 characters. No jokes for their own sake, no name-dropping of themselves (the player is to work out who they are), nothing invented.

Answer with one JSON object and nothing else:
{"record":"public"|"thin","who":"one or two sentences","field":"...","work":"best-known work and ideas, as of and after ${g.year}, with years","views":"their real positions and what they argued against","manner":"how they argued or wrote, if a source describes it, else empty","era":"the period and setting of their career","died":null|"...","openers":["...","..."],"sources":["url", ...]}`

/** One note, from a web search. Throws when the model does not finish or the JSON does not parse. */
export async function writeNote(id: string): Promise<GhostNote> {
  const g = rosterGhost(id)
  if (!g) throw new Error(`no such ghost: ${id}`)
  const apiKey = process.env.ANTHROPIC_API_KEY
  if (!apiKey) throw new Error('ANTHROPIC_API_KEY is not set')
  const { default: AnthropicSDK } = await import('@anthropic-ai/sdk')
  const client = new AnthropicSDK({ apiKey })
  type Block = { type: string; text?: string }
  const messages: { role: 'user' | 'assistant'; content: string | Block[] }[] = [{ role: 'user', content: NOTE_PROMPT(g) }]
  // Sonnet + the basic web search tool (as src/lib/book-scout/research.ts): a long search may pause the turn; resume it.
  let res: { stop_reason?: string | null; content: Block[] } | null = null
  for (let i = 0; i < 5; i++) {
    res = await client.messages.create({
      model: NOTE_MODEL, max_tokens: 8000,
      tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 5 }],
      messages,
    } as never) as unknown as { stop_reason?: string | null; content: Block[] }
    if (res.stop_reason !== 'pause_turn') break
    messages.push({ role: 'assistant', content: res.content })
  }
  const text = completedText(res!)
  const m = text.match(/\{[\s\S]*\}/)
  if (!m) throw new Error('no JSON in the note')
  const n = JSON.parse(m[0]) as Partial<GhostNote>
  const s = (v: unknown) => typeof v === 'string' ? v.trim() : ''
  const openers = (Array.isArray(n.openers) ? n.openers : []).map(s).filter(Boolean).map(o => o.slice(0, 200)).slice(0, 2)
  if (!s(n.who) || !openers.length) throw new Error('the note is missing who or openers')
  return {
    record: n.record === 'public' ? 'public' : 'thin',
    who: s(n.who), field: s(n.field) || g.field, work: s(n.work), views: s(n.views), manner: s(n.manner), era: s(n.era),
    died: n.died ? s(n.died) : (g.dead ? 'deceased, year not found' : null),
    openers, sources: (Array.isArray(n.sources) ? n.sources : []).map(s).filter(u => /^https?:\/\//.test(u)).slice(0, 8),
  }
}

/* ---------- conversations ---------- */

export type StoredTurn = { role: 'user' | 'ghost'; text: string; at: string }

export async function conversation(character: string, ghostId: string, limit = 40): Promise<StoredTurn[]> {
  const { data, error } = await db().from('semibart_ghost_turns').select('role, text, created_at')
    .eq('character', character).eq('ghost_id', ghostId).order('id', { ascending: false }).limit(limit)
  if (error) throw new Error(`semibart_ghost_turns: ${error.message}`)
  return (data || []).reverse().map(r => ({ role: r.role as 'user' | 'ghost', text: r.text as string, at: r.created_at as string }))
}

export async function addTurns(character: string, ghostId: string, turns: { role: 'user' | 'ghost'; text: string }[]): Promise<void> {
  if (!turns.length) return
  const { error } = await db().from('semibart_ghost_turns').insert(turns.map(t => ({ character, ghost_id: ghostId, role: t.role, text: t.text })))
  if (error) throw new Error(`semibart_ghost_turns: ${error.message}`)
}

/** How many exchanges (the player's lines) a player has had with each of these ghosts. */
export async function exchanges(character: string, ids: string[]): Promise<Record<string, number>> {
  if (!ids.length) return {}
  const { data, error } = await db().from('semibart_ghost_turns').select('ghost_id').eq('character', character).eq('role', 'user').in('ghost_id', ids)
  if (error) throw new Error(`semibart_ghost_turns: ${error.message}`)
  const out: Record<string, number> = {}
  for (const r of data || []) out[r.ghost_id as string] = (out[r.ghost_id as string] || 0) + 1
  return out
}

/** Of a player's own five (in their own study), how many they have really talked with. */
export async function realTalks(user: SemibartUser, study = user.study): Promise<{ talked: number; of: number }> {
  const mine = await picksOf(user.character, study)
  const n = await exchanges(user.character, mine)
  return { talked: mine.filter(id => (n[id] || 0) >= REAL_TALK).length, of: mine.length }
}

/* ---------- one study, for the game ---------- */

/** What the game needs in a study: the card's list, who picked whom, which ghosts are ready to
 *  drift in (with their openers), and the viewer's own picks and exchanges. `toWrite`: notes the
 *  caller should write after answering (an owner's view rescues a failed or stalled note). */
export async function studyGhosts(viewer: SemibartUser, study: string) {
  const list = studyList(study)
  const byWho = list.length ? await picksIn(study) : {}
  const users = await allUsers()
  const canPick = canPickIn(viewer, study)
  const owners = users.filter(u => u.study === study && u.kind !== 'ghost' && u.character !== viewer.character)
    .map(u => ({ character: u.character, name: u.name.split(' ')[0], picks: byWho[u.character] || [] }))
  const mine = byWho[viewer.character] || []
  const all = [...new Set([...mine, ...owners.flatMap(o => o.picks)])]
  const states: Record<string, string> = {}, ready: Record<string, { openers: string[] }> = {}
  if (all.length) {
    const { data, error } = await db().from('semibart_ghost_notes').select('ghost_id, status, note').in('ghost_id', all)
    if (error) throw new Error(`semibart_ghost_notes: ${error.message}`)
    for (const r of data || []) { states[r.ghost_id] = r.status; if (r.status === 'ready') ready[r.ghost_id] = { openers: (r.note as GhostNote).openers } }
  }
  const n = await exchanges(viewer.character, mine)
  const toWrite = canPick ? await claimNotes(mine.filter(id => states[id] !== 'ready')) : []
  return {
    body: {
      study, canPick, max: MAX_PICKS, realTalk: REAL_TALK,
      list: list.map(g => ({ id: g.id, name: g.name, year: g.year, field: g.field, ...(mayInvite(g.id) ? { inv: 1 } : {}) })),
      mine, owners, ready, exchanges: n,
      talked: mine.filter(id => (n[id] || 0) >= REAL_TALK).length,
    },
    toWrite,
  }
}
