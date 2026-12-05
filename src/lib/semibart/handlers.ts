import { allUsers, changePasscode, isFailure, isQuietCharacter, logIn, passcodeIsDefault, pub, resetPasscode, sessionRow, signInById, type SemibartUser } from './auth'
import { ghostFirstSignIn, redeemInvite } from './live-ghosts'
import { leaveNote, notesFor, removeNote } from './notes'
import { clearCookie, setCookie } from './session'
import { forBart, noteLeft, saveSettings, settingsOf, soon } from './notify'

// Plain Request -> Response handlers for CASBS Quest accounts and notes. hilma mounts them under
// /api/semibart/* (src/app/api/semibart/<name>/route.ts, one line each); the game's own project
// can mount the same functions.

type Handler = (req: Request) => Promise<Response>
const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers } })
const fail = (f: { error: string; status: number }) => json({ error: f.error }, f.status)
async function readBody(req: Request): Promise<Record<string, string>> {
  try { const b = await req.json(); return b && typeof b === 'object' ? b : {} } catch { return {} }
}
const guarded = (h: Handler): Handler => async req => {
  try { return await h(req) } catch (e) {
    console.error('[semibart]', e)
    return json({ error: 'Something went wrong on our side.' }, 500)
  }
}
// quiet: a ghost a check account brought back; its game asks for the check channel's gong (gong.ts)
const meOut = (u: Pick<SemibartUser, 'character' | 'name' | 'study' | 'role' | 'kind'> & { style?: string | null; ghost_style?: string | null; quiet?: boolean; activated_by?: string | null }, isDefault: boolean) => ({ character: u.character, name: u.name, study: u.study, role: u.role, kind: u.kind, passcodeIsDefault: isDefault, ...(u.kind === 'ghost' ? { style: u.style || u.ghost_style || '', ...(u.quiet || isQuietCharacter(u.activated_by) ? { quiet: true } : {}) } : {}) })

/** GET /api/semibart/me -> { user } or { user: null } */
export const me: Handler = guarded(async req => {
  const row = await sessionRow(req)
  // the address is private: only its owner's own /me carries it
  return json({ user: row ? { ...meOut(row, passcodeIsDefault(row)), notify: await settingsOf(row.id) } : null })
})

/** POST /api/semibart/login { name, passcode } */
export const login: Handler = guarded(async req => {
  const { name, passcode } = await readBody(req)
  const r = await logIn(String(name || ''), String(passcode || ''))
  if (isFailure(r)) return fail(r)
  const row = await sessionRow(new Request(req.url, { headers: { cookie: `semibart_session=${r.token}` } }))
  soon(() => forBart(r.user, r.user.kind === 'ghost' ? 'signed in (a live ghost)' : 'signed in').then(() => undefined))
  return json({ user: { ...meOut(r.user, row ? passcodeIsDefault(row) : true), notify: await settingsOf(r.user.id) } }, 200, { 'set-cookie': setCookie(req, r.token) })
})

/** POST /api/semibart/invite { token }: a live ghost's invite link (live-ghosts.ts). Signs the visitor
 *  in as that ghost; the link keeps working for 24 hours after its first opening. The game asks for a
 *  passcode while the ghost has none. */
export const invite: Handler = guarded(async req => {
  const { token } = await readBody(req)
  const r = await redeemInvite(String(token || ''))
  if (!r) return json({ error: 'That link is too old. Ask whoever sent it for a new one.' }, 410)
  const s = await signInById(r.id)
  if (!s) return json({ error: 'That ghost is gone.' }, 410)
  if (r.first) soon(() => ghostFirstSignIn(s.user))
  else soon(() => forBart(s.user, 'signed in by link (a live ghost)').then(() => undefined))
  return json({ user: { ...meOut(s.user, r.fresh), notify: await settingsOf(s.user.id) } }, 200, { 'set-cookie': setCookie(req, s.token) })
})

/** POST /api/semibart/logout */
export const logout: Handler = guarded(async req => json({ ok: true }, 200, { 'set-cookie': clearCookie(req) }))

/** POST /api/semibart/passcode { current, next } (signed in) */
export const passcode: Handler = guarded(async req => {
  const row = await sessionRow(req)
  if (!row) return json({ error: 'Sign in first.' }, 401)
  const { current, next } = await readBody(req)
  const r = await changePasscode(row, String(current || ''), String(next || ''))
  if (isFailure(r)) return fail(r)
  soon(() => forBart(pub(row), 'set a new passcode').then(() => undefined))
  return json({ ok: true, user: { ...meOut(row, false), notify: await settingsOf(row.id) } }, 200, { 'set-cookie': setCookie(req, r.token) })
})

/** GET ?for=a,b | POST { to, body } | DELETE ?id= (signed in) */
export const notes: Handler = guarded(async req => {
  const row = await sessionRow(req)
  if (!row) return json({ error: 'Sign in first.' }, 401)
  const url = new URL(req.url)
  if (req.method === 'GET') {
    const who = (url.searchParams.get('for') || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean).slice(0, 6)
    return json({ notes: await notesFor(pub(row), who) })
  }
  if (req.method === 'POST') {
    const { to, body } = await readBody(req)
    const r = await leaveNote(pub(row), String(to || ''), String(body || ''))
    if (isFailure(r)) return fail(r)
    soon(() => noteLeft(pub(row), r.to, r.body || ''))
    return json({ note: r })
  }
  if (req.method === 'DELETE') {
    const r = await removeNote(pub(row), url.searchParams.get('id') || '')
    return isFailure(r) ? fail(r) : json(r)
  }
  return json({ error: 'Method not allowed.' }, 405)
})

/** POST /api/semibart/notify { email, on, news? } (signed in) -> { notify: { email, on, news } }. Saving an
 *  address turns notes on; an empty address turns both off. news: the occasional email about what is new. */
export const notify: Handler = guarded(async req => {
  const row = await sessionRow(req)
  if (!row) return json({ error: 'Sign in first.' }, 401)
  const b = await readBody(req) as Record<string, unknown>
  const r = await saveSettings(row.id, String(b.email || ''), typeof b.on === 'boolean' ? b.on : undefined, typeof b.news === 'boolean' ? b.news : undefined)
  return isFailure(r) ? fail(r) : json({ notify: r })
})

/** GET /api/semibart/admin/users (admin): everyone, with sign-in state */
export const adminUsers: Handler = guarded(async req => {
  const row = await sessionRow(req)
  if (!row || row.role !== 'admin') return json({ error: 'Admins only.' }, 403)
  const users = (await allUsers()).map(u => ({ character: u.character, name: u.name, study: u.study, role: u.role, passcodeIsDefault: !u.passcode_hash, lastSeen: u.last_seen_at, locked: !!(u.locked_until && Date.parse(u.locked_until) > Date.now()) }))
  return json({ users })
})

/** POST /api/semibart/admin/reset { character } (admin): passcode back to the study number */
export const adminReset: Handler = guarded(async req => {
  const row = await sessionRow(req)
  if (!row || row.role !== 'admin') return json({ error: 'Admins only.' }, 403)
  const { character } = await readBody(req)
  const r = await resetPasscode(String(character || ''))
  return isFailure(r) ? fail(r) : json({ ok: true, user: { character: r.character, name: r.name } })
})
