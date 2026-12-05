// CASBS Quest: the gong in the seminar room (2026-12-03). That is how every seminar at CASBS starts.
// A fellow bangs it; within one poll of the events feed every open game hears it and gets one line,
// "Gong. <Name> is convening their ghosts.", with one control that takes the player straight in.
// The ringer's five ghosts take the back row; everyone who came is drawn as themselves; it is one
// shared conversation on the one line to type on. After a person's line at most one ghost answers:
// the one the player tapped (the line is then to that ghost, whatever it is about), else the one it
// fits. A question always gets a ghost, and so does any line when the speaker is alone with them
// (Bart, Dec 3, after his own gong got silence: "if i ask a question, one or more of the ghosts should
// still respond ... at least SOMETHING is said IN THE VOICE of that ghost. and i can tap on a ghost
// and speak with that specific one"). Small talk between several people gets nobody.
// No log (Bart: "We won't need a chat log. That's a little creepy."): a line is kept only long enough
// to deliver it (LINE_TTL_MS), everything goes when the gong ends, and nothing from a gong reaches the
// ghosts' stored conversations, the books or the wire, except the one line that the gong was rung.
// Ends: the ringer leaves (or stops polling), the room has been empty for three minutes, or thirty
// minutes. One gong at a time per channel; one ring per person in ten minutes. Check accounts ring
// on their own channel ('check'), which only check accounts' games ask for, so a check never reaches
// a real player. Table: apps/semibart/schema/027_semibart_gong.sql. No Next imports.
// A revived ghost's gong starts a band instead (2026-12-05, schema 035; Bart: "when a revived ghosts bangs the
// gong, the room is emptied and they are starting a band, they can pick what instrument to play and choose
// between Jazz, Blues, Rocky, Heavy Metal music, then the band just plays - all ghosts. Party in the seminar
// room and a message is sent to everyone in the game at that time."): no back row and no line to type on;
// `band` holds the genre and five players, the ringer first, then every other revived ghost that has signed
// in (up to four; a quiet one only in a quiet ringer's band), then ghosts the game makes up. A ghost brought
// back by a check account rings on the check channel, like the check accounts themselves.

import { isQuietCharacter, type SemibartUser } from './auth'
import { db } from './db'
import { announce, countTurn } from './social'
import { ghostNote, picksOf, rosterGhost } from './ghost-picks'
import { ghostSays, whoIs } from './ghosts'
import { completedText } from '../anthropic-response'

export const isCheck = (character: string | null | undefined) => !!character && /^check\d*$/.test(character)
export const channelOf = (u: Pick<SemibartUser, 'character' | 'kind' | 'quiet'>) => (isCheck(u.character) || (u.kind === 'ghost' && u.quiet) ? 'check' : 'room')

export const INSTRUMENTS = ['guitar', 'bass', 'drums', 'keys', 'sax'] as const
export const GENRES = ['jazz', 'blues', 'rock', 'metal'] as const
export type Instrument = (typeof INSTRUMENTS)[number]
export type Genre = (typeof GENRES)[number]
/** One of the five: a revived ghost (character, name, style) or, with none, a ghost the game made up. */
export type Player = { instrument: Instrument; character?: string; name?: string; style?: string }
export type Band = { genre: Genre; full: string; players: Player[] }
// who stands where behind the ringer, left to right on the table: the four instruments the ringer did not pick
const BACKLINE: Instrument[] = ['keys', 'bass', 'drums', 'guitar', 'sax']

const LINE_TTL_MS = 30_000
const RINGER_GONE_MS = 90_000          // the ringer's game has stopped asking: they have left
const EMPTY_MS = 3 * 60_000
const MAX_MS = 30 * 60_000
const COOLDOWN_MS = 10 * 60_000
const HERE_MS = 15_000                 // seen this recently = in the room
const MAX_LINE = 200

export type Gong = { id: number; channel: string; ringer: string; name: string; ghosts: string[]; started_at: string; band: Band | null }
export type GongOut = { id: number; ringer: string; name: string; ghosts: number; at: string; band?: { genre: Genre; full: string; players?: Player[] } }
// the events feed (public, cached) carries a band's genre and name; a game in the room gets the players too
const out = (g: Gong, players = false): GongOut => ({ id: g.id, ringer: g.ringer, name: g.name, ghosts: g.ghosts.length, at: g.started_at,
  ...(g.band ? { band: { genre: g.band.genre, full: g.band.full, ...(players ? { players: g.band.players } : {}) } } : {}) })
const COLS = 'id, channel, ringer, name, ghosts, started_at, band'
const first = (name: string) => name.split(' ')[0]

async function endGong(id: number, reason: string): Promise<void> {
  const { error } = await db().from('semibart_gongs').update({ ended_at: new Date().toISOString(), end_reason: reason }).eq('id', id).is('ended_at', null)
  if (error) throw new Error(`semibart_gongs: ${error.message}`)
  // nothing said stays: the lines and who was there go with it
  const a = await db().from('semibart_gong_lines').delete().eq('gong_id', id)
  if (a.error) throw new Error(`semibart_gong_lines: ${a.error.message}`)
  const b = await db().from('semibart_gong_people').delete().eq('gong_id', id)
  if (b.error) throw new Error(`semibart_gong_people: ${b.error.message}`)
}

/** The live gong of a channel, or null. Ends it first if its time is up, its ringer has gone or
 *  the room has been empty for three minutes. */
export async function liveGong(channel: string): Promise<Gong | null> {
  const { data, error } = await db().from('semibart_gongs').select(COLS).eq('channel', channel).is('ended_at', null).maybeSingle()
  if (error) throw new Error(`semibart_gongs: ${error.message}`)
  if (!data) return null
  const g = data as Gong, now = Date.now()
  if (now - Date.parse(g.started_at) > MAX_MS) { await endGong(g.id, 'time'); return null }
  const { data: ppl, error: e2 } = await db().from('semibart_gong_people').select('character, seen_at').eq('gong_id', g.id)
  if (e2) throw new Error(`semibart_gong_people: ${e2.message}`)
  const ringer = (ppl || []).find(p => p.character === g.ringer)
  if (!ringer || now - Date.parse(ringer.seen_at as string) > RINGER_GONE_MS) { await endGong(g.id, 'left'); return null }
  const last = Math.max(0, ...(ppl || []).map(p => Date.parse(p.seen_at as string)))
  if (now - last > EMPTY_MS) { await endGong(g.id, 'empty'); return null }
  return g
}

/** For the events feed: the live gong of the channel the asker belongs to, as every game sees it. */
export async function gongForFeed(channel: string): Promise<GongOut | null> {
  const g = await liveGong(channel)
  return g ? out(g) : null
}

/** The band a revived ghost starts: the ringer on what it picked, the other revived ghosts that have signed
 *  in on the rest (most recently seen first), and made-up ghosts for whatever is left. */
async function bandFor(user: SemibartUser, instrument: Instrument, genre: Genre): Promise<Band> {
  const { data, error } = await db().from('semibart_users').select('character, name, ghost_style, activated_by')
    .eq('kind', 'ghost').not('last_seen_at', 'is', null).neq('character', user.character).order('last_seen_at', { ascending: false }).limit(40)
  if (error) throw new Error(`semibart_users: ${error.message}`)
  const others = (data || []).filter(g => user.quiet || !isQuietCharacter(g.activated_by as string | null)).slice(0, 4)
  const players: Player[] = [{ instrument, character: user.character, name: user.name, style: user.style || '' }]
  BACKLINE.filter(i => i !== instrument).forEach((ins, i) => {
    const o = others[i]
    players.push(o ? { instrument: ins, character: o.character as string, name: o.name as string, style: (o.ghost_style as string | null) || '' } : { instrument: ins })
  })
  return { genre, full: user.name, players }
}

/** Bang the gong. A revived ghost says what it plays and what kind of music (`band`). */
export async function ring(user: SemibartUser, pick: { instrument?: string; genre?: string } = {}): Promise<{ status: number; say?: string; gong?: GongOut; names?: string[] }> {
  const channel = channelOf(user)
  let band: Band | null = null
  if (user.kind === 'ghost') {
    const instrument = INSTRUMENTS.find(i => i === pick.instrument), genre = GENRES.find(g => g === pick.genre)
    if (!instrument || !genre) return { status: 400, say: 'A band needs an instrument and a kind of music.' }
    band = await bandFor(user, instrument, genre)
  }
  const live = await liveGong(channel)
  if (live) return live.ringer === user.character ? { status: 200, gong: out(live, true), names: await ghostNames(live) } : { status: 409, say: 'It is still ringing. Somebody beat me to it.' }
  const since = new Date(Date.now() - COOLDOWN_MS).toISOString()
  const { count, error } = await db().from('semibart_gongs').select('id', { count: 'exact', head: true }).eq('ringer', user.character).gte('started_at', since)
  if (error) throw new Error(`semibart_gongs: ${error.message}`)
  if ((count || 0) > 0) return { status: 429, say: 'Once in ten minutes. The gong has a union.' }
  // the ringer's five, the ones whose notes are ready (a ringer who has picked nobody convenes the people)
  const ghosts: string[] = []
  if (!band) {
    const picks = isCheck(user.character) ? await picksOf(user.character) : await picksOf(user.character, user.study)
    for (const id of picks) if (ghosts.length < 5 && (await ghostNote(id))) ghosts.push(id)
  }
  const { data, error: e2 } = await db().from('semibart_gongs').insert({ channel, ringer: user.character, name: first(user.name), ghosts, band }).select(COLS).single()
  if (e2) {
    if (/duplicate|unique/i.test(e2.message)) return { status: 409, say: 'It is still ringing. Somebody beat me to it.' }
    throw new Error(`semibart_gongs: ${e2.message}`)
  }
  const g = data as Gong
  await here(g, user)
  if (channel === 'room') await announce({ kind: 'system', actor: user.character, room: 'seminar', text: band ? `The ghost of ${user.name} started a band in the seminar room.` : `${first(user.name)} rang the gong in the seminar room.` })
    .catch(e => console.error('[semibart/gong] announce', e))
  return { status: 200, gong: out(g, true), names: await ghostNames(g) }
}

async function here(g: Gong, user: SemibartUser): Promise<void> {
  const { error } = await db().from('semibart_gong_people').upsert({ gong_id: g.id, character: user.character, name: first(user.name), seen_at: new Date().toISOString() }, { onConflict: 'gong_id,character', ignoreDuplicates: false })
  if (error) throw new Error(`semibart_gong_people: ${error.message}`)
}

export type RoomOut = { gong: GongOut | null; people: { character: string; name: string }[]; lines: { id: number; who: string; kind: string; text: string }[]; names?: string[] }

/** The back row's names, in seat order (a game shows a ghost's name under the pointer and on the line). */
const NAMES = new Map<string, string>()
export async function ghostNames(g: Gong): Promise<string[]> {
  return Promise.all(g.ghosts.map(async id => {
    if (!NAMES.has(id)) NAMES.set(id, (await whoIs(id))?.name || 'a ghost')
    return NAMES.get(id)!
  }))
}

/** The room, for a game standing in it: who is there, and the lines after `after`. Marks the asker
 *  as there. Lines older than LINE_TTL_MS are deleted on the way. */
export async function room(user: SemibartUser, after: number): Promise<RoomOut> {
  const g = await liveGong(channelOf(user))
  if (!g) return { gong: null, people: [], lines: [] }
  await here(g, user)
  const old = new Date(Date.now() - LINE_TTL_MS).toISOString()
  const d = await db().from('semibart_gong_lines').delete().eq('gong_id', g.id).lt('created_at', old)
  if (d.error) throw new Error(`semibart_gong_lines: ${d.error.message}`)
  const since = new Date(Date.now() - HERE_MS).toISOString()
  const [ppl, lines] = await Promise.all([
    db().from('semibart_gong_people').select('character, name').eq('gong_id', g.id).gte('seen_at', since).order('joined_at'),
    db().from('semibart_gong_lines').select('id, who, kind, text').eq('gong_id', g.id).gt('id', after).order('id'),
  ])
  if (ppl.error) throw new Error(`semibart_gong_people: ${ppl.error.message}`)
  if (lines.error) throw new Error(`semibart_gong_lines: ${lines.error.message}`)
  return { gong: out(g, true), people: (ppl.data || []) as RoomOut['people'], lines: (lines.data || []) as RoomOut['lines'], names: await ghostNames(g) }
}

/** Leaving the room. The ringer leaving ends the gong. */
export async function leave(user: SemibartUser): Promise<void> {
  const g = await liveGong(channelOf(user))
  if (!g) return
  if (g.ringer === user.character) { await endGong(g.id, 'left'); return }
  const { error } = await db().from('semibart_gong_people').delete().eq('gong_id', g.id).eq('character', user.character)
  if (error) throw new Error(`semibart_gong_people: ${error.message}`)
}

export type Recent = { who: string; text: string }

/** A person says a line to the room, or to one ghost (`to`, its seat in the back row). Returns the
 *  work of finding whether a ghost answers, which the caller runs after answering (it takes a few seconds). */
export async function say(user: SemibartUser, text: string, recent: Recent[], to: number | null = null): Promise<{ status: number; error?: string; id?: number; later?: () => Promise<void> }> {
  text = text.replace(/\s+/g, ' ').trim().slice(0, MAX_LINE)
  if (!text) return { status: 400, error: 'Say something.' }
  const g = await liveGong(channelOf(user))
  if (!g) return { status: 404, error: 'The gong has stopped.' }
  if (g.band) return { status: 409, error: 'The band is playing.' }   // no line to type on during a band
  await here(g, user)
  const { data, error } = await db().from('semibart_gong_lines').insert({ gong_id: g.id, who: user.character, kind: 'person', text }).select('id').single()
  if (error) throw new Error(`semibart_gong_lines: ${error.message}`)
  if (!g.ghosts.length) return { status: 200, id: data.id as number }
  return { status: 200, id: data.id as number, later: () => ghostAnswer(g, user, text, recent, to).catch(e => console.error('[semibart/gong] ghost', e)) }
}

const QUESTION = /\?|^\s*(who|what|why|how|when|where|which|do|does|did|is|are|was|were|can|could|would|should|will|tell me|explain|any (thoughts|ideas))\b/i

/** Who in the back row the line is for: a ghost id, or null (small talk between the people).
 *  `must`: somebody answers, the one who fits best. */
async function pick(g: Gong, speaker: string, text: string, convo: string, must: boolean): Promise<string | null> {
  const who = await Promise.all(g.ghosts.map(async (id, i) => {
    const w = await whoIs(id), r = rosterGhost(id)
    return w ? `${i + 1}. ${w.name} (${r?.field || 'field not given'}, Study ${w.study}${w.year ? `, ${w.year}` : ''}): ${w.about.split('\n').slice(0, 4).join(' ').slice(0, 500)}` : ''
  }))
  const apiKey = process.env.ANTHROPIC_API_KEY
  if (!apiKey) throw new Error('ANTHROPIC_API_KEY is not set')
  const { default: AnthropicSDK } = await import('@anthropic-ai/sdk')
  const client = new AnthropicSDK({ apiKey })
  const res = await client.messages.create({
    model: 'claude-haiku-5-5', max_tokens: 1024,
    output_config: { effort: 'low' },
    system: must
      ? `People are talking in a seminar room. Ghosts of former fellows sit in the back row and listen. The newest line is for them, and one of them answers it: the one it names (by name, by "ghost number N", by field or work), else the one whose work or cast of mind is closest to it, even when it is far from all of them. Reply with only the number of the one ghost who answers. Never 0.`
      : `People are talking in a seminar room. Ghosts of former fellows sit in the back row and listen. A ghost answers only when the newest line is addressed to it (by name, by "ghost number N", by its field or work, or to "the ghosts" in general when one fits best) or plainly touches its own work. Small talk between the people gets nobody. Reply with only the number of the one ghost who answers, or 0 for nobody.`,
    messages: [{ role: 'user', content: `The ghosts:\n${who.filter(Boolean).join('\n')}\n\nThe last few lines:\n${convo || '(none)'}\n\nThe newest line, by ${speaker}: ${text}\n\nWho answers? One number.` }],
  } as never) as unknown as Parameters<typeof completedText>[0]
  const n = parseInt((completedText(res).match(/\d+/) || ['0'])[0], 10)
  if (n >= 1 && n <= g.ghosts.length) return g.ghosts[n - 1]
  return must ? g.ghosts[Math.floor(Math.random() * g.ghosts.length)] : null
}

async function ghostAnswer(g: Gong, user: SemibartUser, text: string, recent: Recent[], to: number | null): Promise<void> {
  const names = await Promise.all(g.ghosts.map(async id => (await whoIs(id))?.name || 'a ghost'))
  const label = (w: string) => /^g\d$/.test(w) ? `the ghost of ${names[Number(w[1])] || 'someone'}` : w
  const convo = recent.slice(-8).map(r => `${label(String(r.who)).slice(0, 40)}: ${String(r.text).slice(0, MAX_LINE)}`).join('\n')
  const speaker = first(user.name)
  let id: string | null = to !== null && g.ghosts[to] ? g.ghosts[to] : null
  const direct = !!id
  if (!id) {
    // a question always gets a ghost; so does any line when nobody else is in the room to hear it
    const since = new Date(Date.now() - HERE_MS).toISOString()
    const { count, error: e0 } = await db().from('semibart_gong_people').select('character', { count: 'exact', head: true }).eq('gong_id', g.id).gte('seen_at', since)
    if (e0) throw new Error(`semibart_gong_people: ${e0.message}`)
    const must = QUESTION.test(text) || (count || 0) <= 1
    // the picker failing must not cost a question its answer
    id = await pick(g, speaker, text, convo, must).catch(e => { if (!must) throw e; console.error('[semibart/gong] pick', e); return g.ghosts[Math.floor(Math.random() * g.ghosts.length)] })
  }
  if (!id) return
  // a ghost's answer counts against the day of the person it answers
  if (!(await countTurn(user.character, 'gong:' + id))) return
  const scene = `${g.name} has rung the gong in the seminar room at CASBS and convened ${g.ghosts.length} ghosts of their study; you are one of them, in the back row.`
  const how = 'one short sentence, in your own voice. Always say something: when it is about your work, what is known of it; when it is not, what a mind like yours makes of it, from where and when you stand. Invent no facts about your life.'
  const line = await ghostSays(id, direct
    ? `(${scene} ${speaker} has walked up to you and is speaking to you, with the room listening. Answer ${speaker} in ${how})\n\nThe last few lines:\n${convo || '(none)'}\n\n${speaker}, to you: ${text}`
    : `(${scene} The people in the room are talking. This is not a private conversation: answer the room in ${how})\n\nThe last few lines:\n${convo || '(none)'}\n\n${speaker}: ${text}`)
  if (!line) return
  // still the same gong? a line for a gong that ended is dropped
  const live = await liveGong(g.channel)
  if (!live || live.id !== g.id) return
  const { error } = await db().from('semibart_gong_lines').insert({ gong_id: g.id, who: 'g' + g.ghosts.indexOf(id), kind: 'ghost', text: line.slice(0, 400) })
  if (error) throw new Error(`semibart_gong_lines: ${error.message}`)
}
