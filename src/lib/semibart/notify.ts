import { db } from './db'

// CASBS Quest email notifications (schema apps/semibart/schema/029). Two kinds:
// - noteForYou: everyone who has turned it on gets one email when someone else leaves them a note.
// - forBart: Bart (the account `bart`) gets one for every sign-in and everything anyone does.
//   Bart: "So I wanna get lots of notifications. I'm curious to see how active the app is." No digest,
//   no rate limit. His own actions, the check accounts and demobart never send one.
//   It says that something happened, never who did it, who it was for or what was written. Bart, Dec 4:
//   'right now i get messages that say stuff like "Amy left a note for Brian" - that's creepy. Don't email
//   me that level of detail (just "someone left a note for someone!" or some such)'.
// - forBartNamed: the one kind with names, a live ghost brought back or signing in for the first time.
//   The card and the wire show the same to everyone, and it is the kind Bart may have to undo.
// Sending never blocks or fails the action: routes hand the work to `soon`, which runs it after the
// answer has gone out (next/server's after, registered by src/app/api/semibart/later.ts), and a failed
// send is logged, never thrown. SendGrid by fetch; plain text. No Next imports here.

export type Actor = { character: string; name: string; quiet?: boolean }
const FROM = { email: 'quest@kochitolabs.com', name: 'CASBS Quest' }
const LINK = 'https://casbs.quest'
const quiet = (character: string) => /^check\d*$/.test(character) || character === 'demobart'
const first = (name: string) => name.split(' ')[0]
export const validEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) && s.length <= 200

type Later = (work: () => Promise<void>) => void
let schedule: Later | null = null
/** The route layer registers how to run work after the answer (next/server's after). */
export function registerLater(fn: Later) { schedule = fn }
/** Run a notification after the answer has gone out. */
export function soon(work: () => Promise<void>) {
  if (!schedule) { console.error('[semibart/notify] no after() registered for this route; nothing sent'); return }
  schedule(() => work().catch(e => console.error('[semibart/notify]', e)))
}

/** The owner's own settings, for their /me. */
export type Settings = { email: string | null; on: boolean; news: boolean }
export async function settingsOf(userId: string): Promise<Settings> {
  const { data, error } = await db().from('semibart_users').select('email, notify, news_mail').eq('id', userId).maybeSingle()
  if (error) throw new Error(`semibart_users: ${error.message}`)
  return { email: data?.email ?? null, on: !!data?.notify && !!data?.email, news: !!data?.news_mail && !!data?.email }
}

/** Save an address and the switches. Saving an address turns notes on unless `on` says otherwise; no
 *  address, both are off. `news` (now and then an email about what is new in the game, sent by Bart with
 *  scripts/semibart/send-update.mjs; the card on the board ticks it) is left as it is when not given. */
export async function saveSettings(userId: string, emailIn: string, on: boolean | undefined, news?: boolean): Promise<Settings | { error: string; status: number }> {
  const email = (emailIn || '').trim()
  if (email && !validEmail(email)) return { error: "That doesn't look like an email address.", status: 400 }
  const next: { email: string | null; notify: boolean; news_mail?: boolean } = { email: email || null, notify: email ? on !== false : false }
  if (!email) next.news_mail = false
  else if (typeof news === 'boolean') next.news_mail = news
  const { error } = await db().from('semibart_users').update(next).eq('id', userId)
  if (error) throw new Error(`semibart_users: ${error.message}`)
  return settingsOf(userId)
}

async function addressOf(character: string): Promise<string | null> {
  const { data, error } = await db().from('semibart_users').select('email, notify').eq('character', character).maybeSingle()
  if (error) throw new Error(`semibart_users: ${error.message}`)
  return data && data.notify && data.email ? data.email : null
}

async function send(to: string, subject: string, text: string): Promise<number> {
  const key = process.env.SENDGRID_API_KEY
  if (!key) { console.error('[semibart/notify] SENDGRID_API_KEY is not set; nothing sent'); return 0 }
  const r = await fetch('https://api.sendgrid.com/v3/mail/send', {
    method: 'POST',
    headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    body: JSON.stringify({ personalizations: [{ to: [{ email: to }] }], from: FROM, subject, content: [{ type: 'text/plain', value: text }] }),
  })
  if (r.status !== 202) console.error(`[semibart/notify] SendGrid ${r.status}: ${(await r.text()).slice(0, 200)}`)
  else console.log(`[semibart/notify] sent "${subject}" (202)`)
  return r.status
}

/** One email to whoever a note is for, if they have it on. Never for your own note. `where` is
 *  'desk' for a fellow, 'board' for a ghost's message board. */
export async function noteForYou(from: Actor, toCharacter: string, body: string, where: 'desk' | 'board' = 'desk'): Promise<number> {
  if (from.character === toCharacter || from.quiet || quiet(from.character)) return 0
  const to = await addressOf(toCharacter)
  if (!to) return 0
  return send(to, `A note from ${first(from.name)} on your ${where}`, `${body}\n\n${from.name}\n\n${LINK}`)
}

const now = () => new Date().toLocaleString('en-US', { timeZone: 'America/Los_Angeles' })
/** One email to Bart that something happened: "Quest: someone left a note for someone". No names, and
 *  nothing anyone wrote. `actor` only decides whether to send at all. */
export async function forBart(actor: Actor, what: string): Promise<number> {
  if (actor.character === 'bart' || actor.quiet || quiet(actor.character)) return 0
  const to = await addressOf('bart')
  if (!to) return 0
  return send(to, `Quest: someone ${what}`.slice(0, 140), `${now()}\n\n${LINK}`)
}

/** One email to Bart with who did what and a line of detail: only for a live ghost brought back or
 *  signing in for the first time. */
export async function forBartNamed(actor: Actor, what: string, detail = ''): Promise<number> {
  if (actor.character === 'bart' || actor.quiet || quiet(actor.character)) return 0
  const to = await addressOf('bart')
  if (!to) return 0
  return send(to, `Quest: ${first(actor.name)} ${what}`.slice(0, 140), `${detail ? detail.trim() + '\n\n' : ''}${actor.name} (${actor.character}), ${now()}\n\n${LINK}`)
}

/** Both emails a note causes: one to whoever it is for (if they have it on), one to Bart. */
export async function noteLeft(from: Actor, toCharacter: string, body: string): Promise<void> {
  const { data } = await db().from('semibart_users').select('name, kind').eq('character', toCharacter).maybeSingle()
  const ghost = data?.kind === 'ghost'
  // a note to self: nothing, except a live ghost posting on its own board, which Bart hears about
  if (toCharacter === from.character) { if (ghost) await forBart(from, 'posted on their own board'); return }
  await Promise.all([noteForYou(from, toCharacter, body, ghost ? 'board' : 'desk'), forBart(from, ghost ? "left a note on a ghost's board" : 'left a note for someone')])
}

