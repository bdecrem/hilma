// The front desk's own endpoints: who is signed in, the project and its things, the workspace's
// files, and passkey sign-in. Served by the front desk (../../frontdesk/server.mjs) and by
// dev.mjs for local work (same paths). Every failure becomes a Problem with a plain sentence.
//
// The workspace is named per tab, in the address (?w=<slug>), and sent on every request as
// X-Ola-Workspace; the front desk checks membership on each one. Writes also carry the session's
// CSRF token (X-Ola-CSRF), which the page learns from /api/me.
import type { DataSummary, DocsPage, FileEntry, MadeByEntry, Me, Problem, ProjectPayload, Settings, TablePage } from './types.ts'
import type { ActivityRow } from './activity.ts'

export class DeskError extends Error {
  problem: Problem
  status: number
  /** The reply's own JSON, when it had one (OLA-603: a full machine's reply carries what it offers). */
  body: unknown
  constructor(problem: Problem, status: number, body: unknown = null) {
    super(problem.text)
    this.problem = problem
    this.status = status
    this.body = body
  }
}

const UNREACHABLE: Problem = { text: 'Ola’s computer did not answer. Check your connection; nothing was changed.', detail: null }

/** The workspace this tab is on, from ?w= in the address. */
export const workspace = (): string | null => new URLSearchParams(location.search).get('w')
let csrf = ''
export const setCsrf = (t: string) => (csrf = t)
// The largest file the front desk accepts (from /api/me). A larger one is refused here, before a
// byte is sent: a browser still sending a body rarely reads the 413 the server answered with.
let maxUpload = 0
export const setMaxUpload = (n: number | undefined) => (maxUpload = Number.isSafeInteger(n) && n! > 0 ? n! : 0)
/** The same sentence as the server's (web/server/files.mjs, tooLargeMessage). */
const tooLarge = (max: number) => `That file is larger than ${Math.round((max / 1024 / 1024) * 10) / 10} MB, the most Ola accepts.`
/** Headers for every request to the front desk (the opencode client gets them too). */
export const deskHeaders = (): Record<string, string> => ({ ...(workspace() ? { 'x-ola-workspace': workspace()! } : {}), ...(csrf ? { 'x-ola-csrf': csrf } : {}) })

/** The mark on a read made only to show the project: it does not turn the project's computer on. */
export const LOOK = { 'x-ola-look': '1' }
async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response
  try {
    res = await fetch(path, { ...init, credentials: 'same-origin', headers: { accept: 'application/json', ...deskHeaders(), ...(init?.headers ?? {}) } })
  } catch (e) {
    throw new DeskError({ ...UNREACHABLE, detail: String(e) }, 0)
  }
  const body = await res.json().catch(() => null)
  // The session ended (signed out elsewhere, revoked, expired): the page goes back to sign-in.
  if (res.status === 401 && path !== '/api/me' && !path.startsWith('/api/auth/')) window.dispatchEvent(new Event('ola:signed-out'))
  if (!res.ok) {
    const text = typeof body?.message === 'string' ? body.message : res.status === 404 ? 'That is no longer there.' : 'Ola’s computer could not do that.'
    throw new DeskError({ text, detail: `${res.status} ${body?.error ?? ''}`.trim() }, res.status, body)
  }
  return body as T
}
const post = <T>(path: string, body: unknown) => call<T>(path, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } })

/** What a project made with "+" is called until its first request names it (the app server's projects.mjs). */
export const UNNAMED = 'New project'

export interface RunsPayload {
  executing: number
  stopped: { session: string; at: string; minutes: number; message: string }[]
}

export interface FrontDesk {
  me(): Promise<Me>
  signOut(): Promise<void>
  project(): Promise<ProjectPayload>
  /** Turns the project's computer on, and comes back when it is. */
  wake(): Promise<void>
  /** OLA-603: on a full machine, the person's yes to running this project on the hosted model until it next closes. */
  runRemote(): Promise<{ ok: boolean; remote: boolean }>
  /** Admins: a new project; it opens at ?w=<slug>. Without a name it is UNNAMED until its first request names it. */
  newProject(name?: string): Promise<{ slug: string; name: string }>
  /** Runs the front desk stopped at the run ceiling in the last day, and why (the message to show). */
  runs(): Promise<RunsPayload>
  files(): Promise<FileEntry[]>
  /** What happened to this project's files, newest first (OLA-102): the front desk's own log. */
  activity(): Promise<ActivityRow[]>
  /** Which engine last changed each file (OLA-224): the project's own record. */
  madeBy(): Promise<MadeByEntry[]>
  /** The page changed since `since` (ms), pressed all over in the project's computer (OLA-515): which page, and what is dead. */
  poke(since: number, second?: boolean): Promise<{ page: string | null; dead: { what: string; name: string; say: string }[] }>
  /** OLA-522: one line in the front desk log for the question after the second pressing, and its answer. */
  pokeNote(note: { event: 'asked' | 'yes' | 'no'; offered: boolean; dead: number }): Promise<unknown>
  /** Sends one file to the workspace. Rejects with a DeskError (409 when the name is taken). */
  upload(file: File, opts?: { replace?: boolean }): Promise<UploadResult>
  downloadUrl(path: string): string
  /** Where "Open" goes, for every kind it shows (canOpen): a page, picture, PDF (at a page) or
   * document in the front desk's sandboxed wrapper, a table in this app's own table view. */
  openUrl(path: string, page?: number): string
  /** A file that comes in pieces (resumable), with progress; what happened after (unpacked, attached). */
  uploadLarge(file: File, opts: { replace?: boolean; onProgress?: (sent: number, total: number) => void; signal?: AbortSignal }): Promise<UploadResult>
  /** A table file's rows, as the Data tab shows a table (GET /api/view/table). */
  viewTable(path: string, opts: { offset?: number; limit?: number; sort?: string; dir?: 'asc' | 'desc'; q?: string; sheet?: string; first?: boolean }): Promise<TablePage & { sheets?: string[] | null; sheet?: string | null }>
  /** A small picture of a thing (an image, a PDF's first page). */
  thumbUrl(path: string): string
  disk(): Promise<DiskUse>
  remove(path: string): Promise<void>
  settings(): Promise<Settings>
  /** "Always in this project" for web search and downloads, on or off. */
  setWeb(always: boolean): Promise<Settings['web']>
  data(): Promise<DataSummary>
  table(name: string, opts: { offset?: number; limit?: number; sort?: string; dir?: 'asc' | 'desc'; q?: string }): Promise<TablePage>
  docs(opts: { q?: string; offset?: number }): Promise<DocsPage>
  databaseUrl(): string
  excelUrl(table: string): string
}

const qs = (o: Record<string, string | number | undefined>) =>
  Object.entries(o)
    .filter(([, v]) => v !== undefined && v !== '')
    .map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`)
    .join('&')

const filePath = (path: string) => `/api/files/${path.split('/').map(encodeURIComponent).join('/')}`

/** What Open does with a file (frontdesk/views.mjs kindOf): null when it only downloads. */
export const openKind = (path: string): 'page' | 'image' | 'pdf' | 'doc' | 'table' | null =>
  /\.html?$/i.test(path) ? 'page' : /\.(png|jpe?g|gif|webp|avif|svg)$/i.test(path) ? 'image' : /\.pdf$/i.test(path) ? 'pdf' : /\.(docx|md|markdown|txt|odt)$/i.test(path) ? 'doc' : /\.(csv|tsv|xlsx|xlsm)$/i.test(path) ? 'table' : null
export const canOpen = (path: string) => openKind(path) !== null
/** A path as a citation or a step names it: plain parts, no dot names, at most 6 (validRel). */
export const plainPath = (p: string) => p.length <= 1300 && p.split('/').length <= 6 && p.split('/').every((x) => /^[A-Za-z0-9][A-Za-z0-9 ._()+,-]{0,199}$/.test(x) && !x.includes('..'))
/** Files above this size go in pieces (resumable); so do zips and databases, which are unpacked or attached. */
export const PIECE_THRESHOLD = 8 * 1024 * 1024
export const goesInPieces = (file: File) => file.size > PIECE_THRESHOLD || /\.(zip|db|sqlite|sqlite3)$/i.test(file.name)

export interface UploadResult {
  path: string
  size: number
  unpacked?: { folder: string; files: number; renamed: number; skipped: number }
  attached?: { alias: string; tables: number }
  refused?: string
}
export interface DiskUse {
  total: number
  used: number
  free: number
  files: number
  data: number
  ola: number
  uploaded: number
  maxUpload: number
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

// ---------------------------------------------------------------- Fallback to Claude
export interface ClaudeRunRecord {
  run: string
  at: number
  autonomy: 'go' | 'ask'
  why: 'asked' | 'stuck' | 'always'
  request: string
  events: any[]
  active: boolean
}

/** Reads an NDJSON reply line by line until it ends (or the signal aborts). */
async function ndjson(res: Response, onEvent: (e: any) => void): Promise<void> {
  const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader()
  let buf = ''
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    buf += value
    let nl
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl)
      buf = buf.slice(nl + 1)
      if (!line.trim()) continue
      let e
      try {
        e = JSON.parse(line)
      } catch {
        continue // a line that is not JSON is not ours
      }
      try {
        onEvent(e)
      } catch (err) {
        console.error('ola: a Claude event could not be shown', err)
      }
    }
  }
}
async function stream(path: string, init: RequestInit, onEvent: (e: any) => void): Promise<void> {
  let res: Response
  try {
    res = await fetch(path, { ...init, credentials: 'same-origin', headers: { accept: 'application/x-ndjson', ...deskHeaders(), ...(init.headers ?? {}) } })
  } catch (e) {
    throw new DeskError({ ...UNREACHABLE, detail: String(e) }, 0)
  }
  if (res.status === 401) window.dispatchEvent(new Event('ola:signed-out'))
  if (!res.ok) {
    const body = await res.json().catch(() => null)
    throw new DeskError({ text: typeof body?.message === 'string' ? body.message : 'Claude could not start just now.', detail: `${res.status} ${body?.error ?? ''}`.trim() }, res.status)
  }
  await ndjson(res, onEvent)
}

export const claude = {
  info: () => call<import('./types.ts').ClaudeInfo>('/api/claude'),
  settings: (body: { enabled?: boolean; consent?: boolean; auto?: string }) => post<import('./types.ts').ClaudeInfo>('/api/claude/settings', body),
  /** Starts a run and reads it until it ends; each line goes to onEvent. */
  run: (body: { request: string; context: string; conversation: string; autonomy: 'go' | 'ask'; why: 'asked' | 'stuck' | 'always'; once?: boolean; switchedFrom?: 'ola' | 'hosted'; fromMessage?: string }, onEvent: (e: any) => void, signal?: AbortSignal) =>
    stream('/api/claude/run', { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' }, signal }, onEvent),
  /** A run already going (after a lost connection): its lines so far, then the rest. */
  follow: (run: string, onEvent: (e: any) => void, signal?: AbortSignal) => stream(`/api/claude/follow?run=${encodeURIComponent(run)}`, { signal }, onEvent),
  answer: (run: string, requestId: string, decision: 'once' | 'always' | 'reject') => post('/api/claude/answer', { run, request_id: requestId, decision }),
  stop: (run: string) => post('/api/claude/stop', { run }),
  turns: async (conversation: string) => (await call<{ runs: ClaudeRunRecord[] }>(`/api/claude/turns?conversation=${encodeURIComponent(conversation)}`, { headers: LOOK })).runs,
}

// ---------------------------------------------------------------- both fallbacks, and the hosted open model
export const fallback = {
  info: () => call<import('./types.ts').FallbackInfo>('/api/fallback'),
  /** "When a request looks like a stretch", and where a handover goes (owner only). */
  settings: (body: { stretch?: string; stretchTo?: string }) => post<{ stretch: string; stretchTo: string }>('/api/fallback/settings', body),
}
export const hosted = {
  settings: (body: { enabled?: boolean; consent?: boolean }) => post<import('./types.ts').HostedInfo>('/api/hosted/settings', body),
  /** One request with the hosted open model, in this conversation; its run is followed on opencode's own stream. */
  run: (body: { request: string; conversation: string; once?: boolean; why?: 'asked' | 'stuck'; switchedFrom?: 'ola'; fromMessage?: string }) => post<{ ok: true; run: string; provider: string }>('/api/hosted/run', body),
}
/** The second model on this machine (frontdesk/second.mjs): one request in this conversation, followed on opencode's stream. */
export const second = {
  run: (body: { request: string; conversation: string }) => post<{ ok: true; run: string; name: string }>('/api/second/run', body),
}

/** "This was wrong" (OLA-235, frontdesk/faults.mjs): the person's yes keeps that request and Ola's answer as a test case to write. */
export const wrong = {
  marked: (conversation: string) => call<{ marked: string[] }>(`/api/wrong?conversation=${encodeURIComponent(conversation)}`),
  mark: (conversation: string, turn: string, why: string) => post<{ ok: true; id: number; already?: boolean }>('/api/wrong', { conversation, turn, why, yes: true }),
  unmark: (conversation: string, turn: string) => call<{ ok: true; deleted: number }>('/api/wrong', { method: 'DELETE', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ conversation, turn }) }),
}
/** "Compare with Claude" (frontdesk/compare.mjs): owner only. */
export const compare = {
  info: (conversation?: string | null) => call<import('./types.ts').CompareInfo>(`/api/compare${conversation ? `?conversation=${encodeURIComponent(conversation)}` : ''}`),
  item: (id: string) => call<import('./types.ts').CompareItem>(`/api/compare/item?id=${encodeURIComponent(id)}`),
  settings: (body: { real?: boolean; consent?: boolean; auto?: 'ask' | 'daily'; perDay?: number; capUsd?: number }) => post<import('./types.ts').CompareInfo>('/api/compare/settings', body),
  start: (body: { conversation: string; message: string; mode: 'twin' | 'real'; once?: boolean; consent?: boolean }) => post<{ id: string; state: string }>('/api/compare/start', body),
  send: (id: string, release = false) => post<{ id: string; state: string }>('/api/compare/send', { id, release }),
  discard: (id: string) => post<{ ok: true }>('/api/compare/discard', { id }),
}
/** Signing in the Mac app and the command line (frontdesk/devices.mjs). */
export const devicesApi = {
  grant: (b: { challenge: string; name: string; kind: 'mac' | 'cli'; port: number }) => post<{ code: string }>('/api/device/grant', b),
  list: () => call<{ enabled: boolean; allowed: boolean; devices: import('./types.ts').Device[] }>('/api/devices'),
  remove: (id: number) => call<{ ok: true }>(`/api/devices/${id}`, { method: 'DELETE' }),
}
/** Publish (frontdesk/sites.mjs): what is published (anyone in the project), and for the owner the
 * list of what would go public, the publish (a yes for exactly that list) and the takedown. */
export interface SiteStatus {
  published: { url: string; at: string; files: number; page: string | null; folder: string | null } | null
  canPublish: boolean
  configured: boolean
  origin: string
  acceptableUse: string
}
export type SiteChoice = { page: string } | { folder: string }
export interface SitePreview {
  url: string
  page: string
  items: { path: string; as: string; size: number; uploaded: boolean }[]
  leftOut: { path: string; why: string }[]
  warnings: string[]
  total: number
  fingerprint: string
  published: SiteStatus['published']
  acceptableUse: string
}
export const site = {
  status: () => call<SiteStatus>('/api/site'),
  preview: (sel: SiteChoice) => call<SitePreview>(`/api/site/preview?${'page' in sel ? `page=${encodeURIComponent(sel.page)}` : `folder=${encodeURIComponent(sel.folder)}`}`),
  publish: (sel: SiteChoice, fingerprint: string) => post<{ url: string; again: boolean; files: number; live: boolean }>('/api/site/publish', { ...sel, fingerprint, confirm: true }),
  unpublish: () => post<{ unpublished: true; url: string; gone: boolean }>('/api/site/unpublish', {}),
  /** The person's answer to Ola's `ola-publish` (OLA-230): yes with the fingerprint of the list the
   * sheet showed (the front desk then publishes exactly that), or no with the reason. */
  answer: (sessionID: string, requestID: string, a: { decision: 'once'; fingerprint: string } | { decision: 'reject'; message?: string }) =>
    post<null>(`/oc/api/session/${encodeURIComponent(sessionID)}/permission/${encodeURIComponent(requestID)}/reply`, a),
}
/** The Quality page (admins only). */
/** The Projects page (OLA-589): which of the person's projects have their computer on, and turning one off. */
export const projectsApi = {
  on: () => call<{ on: { slug: string; working: boolean }[]; capacity: number }>('/api/projects/on'),
  off: (slug: string) => post<{ ok: boolean; was: 'on' | 'off' }>('/api/projects/off', { slug }),
  /** OLA-597: a new name, or the project deleted for good. Its owner only. */
  rename: (slug: string, name: string) => post<{ ok: boolean; name: string }>('/api/projects/rename', { slug, name }),
  remove: (slug: string) => post<{ ok: boolean }>('/api/projects/delete', { slug }),
}
/** The admin's panel (OLA-591): everything happening on Ola's computer now, and turning off any project. */
export const adminApi = {
  now: () => call<import('./types.ts').Now>('/api/admin/now'),
  off: (slug: string) => post<{ ok: boolean; was: 'on' | 'off' }>('/api/admin/off', { slug }),
}
export const qualityApi = { get: () => call<import('./types.ts').Quality>('/api/quality') }

export const desk: FrontDesk = {
  me: () => call<Me>('/api/me'),
  signOut: async () => {
    await call('/api/signout', { method: 'POST' })
  },
  // A read made just to show the project says so (LOOK): with its computer off, the app server
  // answers from what it kept at the stop and the computer stays off.
  project: () => call<ProjectPayload>('/api/project', { headers: LOOK }),
  wake: async () => {
    for (let tries = 0; ; tries++) {
      try {
        await post('/api/project/wake', {})
        return
      } catch (e) {
        if (!(e instanceof DeskError && e.status === 503 && /waking/.test(e.problem.detail ?? '')) || tries > 90) throw e
        await new Promise((r) => setTimeout(r, 1000))
      }
    }
  },
  runRemote: () => post<{ ok: boolean; remote: boolean }>('/api/project/remote', {}),
  newProject: (name) => post<{ slug: string; name: string }>('/api/projects', name ? { name } : {}),
  runs: () => call<RunsPayload>('/api/runs'),
  files: async () => (await call<{ files: FileEntry[] }>('/api/files', { headers: LOOK })).files,
  activity: async () => (await call<{ activity: ActivityRow[] }>('/api/activity')).activity,
  madeBy: async () => (await call<{ files: MadeByEntry[] }>('/api/made-by')).files,
  poke: (since, second) => post<{ page: string | null; dead: { what: string; name: string; say: string }[] }>('/api/poke', { since, ...(second ? { second: true } : {}) }),
  pokeNote: (note) => post('/api/poke/note', note).catch(() => null),
  upload: (file, opts) =>
    maxUpload && file.size > maxUpload
      ? Promise.reject(new DeskError({ text: tooLarge(maxUpload), detail: '413 too_large (not sent)' }, 413))
      : call(`/api/files?name=${encodeURIComponent(file.name)}${opts?.replace ? '&replace=1' : ''}`, {
      method: 'POST',
      body: file,
      headers: { 'content-type': 'application/octet-stream' },
    }),
  // A download is a plain link (no custom headers), so it names the workspace in the address.
  downloadUrl: (path) => `${filePath(path)}?w=${encodeURIComponent(workspace() ?? '')}`,
  openUrl: (path, page) =>
    openKind(path) === 'table'
      ? `/?w=${encodeURIComponent(workspace() ?? '')}#/table?path=${encodeURIComponent(path)}`
      : `/api/open?w=${encodeURIComponent(workspace() ?? '')}&path=${encodeURIComponent(path)}${page && openKind(path) === 'pdf' ? `&page=${page}#page-${page}` : ''}`,
  uploadLarge: async (file, opts) => {
    const start = await post<{ id: string; have: number; chunk: number }>('/api/uploads', { name: file.name, size: file.size, replace: !!opts.replace })
    let have = start.have
    opts.onProgress?.(have, file.size)
    let tries = 0
    while (have < file.size) {
      if (opts.signal?.aborted) throw new DeskError({ text: 'The upload was stopped. Choose the file again to carry on where it stopped.', detail: 'aborted' }, 0)
      const piece = file.slice(have, Math.min(file.size, have + start.chunk))
      try {
        const r = await call<{ have: number }>(`/api/uploads/${start.id}?offset=${have}`, { method: 'PUT', body: piece, headers: { 'content-type': 'application/octet-stream' }, signal: opts.signal })
        have = r.have
        tries = 0
      } catch (e) {
        // A dropped connection or a busy machine: ask how much arrived, and go on from there.
        if (e instanceof DeskError && (e.status === 0 || e.status === 409 || e.status === 429 || e.status >= 500) && tries < 8 && !opts.signal?.aborted) {
          tries++
          await sleep(Math.min(30_000, 1000 * 2 ** tries))
          try {
            have = (await call<{ have: number }>(`/api/uploads/${start.id}`)).have
          } catch {}
          continue
        }
        throw e
      }
      opts.onProgress?.(have, file.size)
    }
    return call<UploadResult>(`/api/uploads/${start.id}/finish`, { method: 'POST', body: '{}', headers: { 'content-type': 'application/json' } })
  },
  viewTable: (path, o) => call(`/api/view/table?${qs({ path, offset: o.offset, limit: o.limit, sort: o.sort, dir: o.dir, q: o.q, sheet: o.sheet, first: o.first ? 1 : undefined })}`),
  thumbUrl: (path) => `/api/thumb?${qs({ w: workspace() ?? '', path, look: 1 })}`,
  disk: () => call<DiskUse>('/api/disk'),
  remove: async (path) => {
    await call(filePath(path), { method: 'DELETE' })
  },
  settings: () => call<Settings>('/api/settings'),
  setWeb: async (always) => (await post<{ web: Settings['web'] }>('/api/settings/web', { always })).web,
  data: () => call<DataSummary>('/api/data'),
  table: (name, o) => call<TablePage>(`/api/data/table?${qs({ name, offset: o.offset, limit: o.limit, sort: o.sort, dir: o.dir, q: o.q })}`),
  docs: (o) => call<DocsPage>(`/api/data/docs?${qs({ q: o.q, offset: o.offset })}`),
  databaseUrl: () => `/api/data/download?w=${encodeURIComponent(workspace() ?? '')}`,
  excelUrl: (table) => `/api/data/xlsx?${qs({ name: table, w: workspace() ?? '' })}`,
}

// Batch jobs (frontdesk/jobs.mjs): the list, one job with a page of its rows, and the person's say.
export const jobs = {
  list: () => call<import('./types.ts').JobsPayload>('/api/jobs'),
  one: (id: string, o: { stage?: 'trial' | 'full'; offset?: number; problems?: boolean } = {}) =>
    call<import('./types.ts').JobPage>(`/api/jobs/job?${qs({ id, stage: o.stage, offset: o.offset, limit: 50, problems: o.problems ? 1 : undefined })}`),
  act: (action: 'trial' | 'start' | 'pause' | 'resume' | 'cancel' | 'stop', body: Record<string, unknown>) => post<{ ok: boolean; state: string; budget?: number }>(`/api/jobs/${action}`, body),
  /** A big build's plan, for its yes card (OLA-575). */
  buildPlan: (id: string) => call<{ build: import('./types.ts').Build }>(`/api/build-plan?${qs({ id })}`),
}

// ---------------------------------------------------------------- passkeys (WebAuthn)
//
// The server sends WebAuthn options as JSON (base64url for binary); the browser API wants
// ArrayBuffers and gives ArrayBuffers back. These two small converters are all the glue.
const fromB64 = (s: string) => {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4))
  return Uint8Array.from(b, (c) => c.charCodeAt(0)).buffer
}
const toB64 = (buf: ArrayBuffer | null) =>
  buf ? btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') : undefined

/** Plain words for what the browser said when a passkey step did not happen. */
function passkeyProblem(e: unknown): DeskError {
  if (e instanceof DeskError) return e
  const name = (e as DOMException)?.name
  const text =
    name === 'NotAllowedError'
      ? 'The passkey step was cancelled or timed out. Nothing was changed; try again when you are ready.'
      : name === 'InvalidStateError'
        ? 'This device already has a passkey for Ola. Sign in with it from the sign-in page.'
        : name === 'NotSupportedError' || !window.PublicKeyCredential
          ? 'This browser cannot use passkeys. Try a current Safari, Chrome, Edge or Firefox.'
          : 'Your passkey could not be used just now. Nothing was changed.'
  return new DeskError({ text, detail: String(e) }, 0)
}

// This browser has used a passkey for Ola (made one, or signed in with one): only then does the
// sign-in page offer "Use a passkey instead". Browser storage can be blocked or empty: then it is
// simply not offered, and the name and password work as ever.
const PASSKEY_FLAG = 'ola.passkey-used'
export const passkeyUsedHere = (): boolean => {
  try {
    return localStorage.getItem(PASSKEY_FLAG) === '1'
  } catch {
    return false
  }
}
const notePasskeyUsed = () => {
  try {
    localStorage.setItem(PASSKEY_FLAG, '1')
  } catch {}
}

export interface Prepared {
  ceremony: string
  options: any
  /** On an invitation: the name Bart gave the person, for the greeting. */
  name?: string
}

export const passkeys = {
  /** Step one of an invitation: the server's options (and the person's name) for a new passkey. */
  prepareRegister: (invite: string) => post<Prepared>('/api/auth/register/options', { invite }),
  /** Step one of a sign-in: a fresh challenge for any passkey this device holds for Ola. */
  prepareSignIn: () => post<Prepared>('/api/auth/login/options', {}),

  /** Makes the passkey (the browser's prompt) and registers it; the front desk then sets the session cookie. */
  async finishRegister({ ceremony, options }: Prepared, verifyPath = '/api/auth/register/verify'): Promise<void> {
    try {
      const cred = (await navigator.credentials.create({
        publicKey: {
          ...options,
          challenge: fromB64(options.challenge),
          user: { ...options.user, id: fromB64(options.user.id) },
          excludeCredentials: (options.excludeCredentials ?? []).map((c: any) => ({ ...c, id: fromB64(c.id) })),
        },
      })) as PublicKeyCredential
      const r = cred.response as AuthenticatorAttestationResponse
      await post(verifyPath, {
        ceremony,
        response: {
          id: cred.id,
          rawId: toB64(cred.rawId),
          type: cred.type,
          clientExtensionResults: cred.getClientExtensionResults(),
          authenticatorAttachment: cred.authenticatorAttachment ?? undefined,
          response: { clientDataJSON: toB64(r.clientDataJSON), attestationObject: toB64(r.attestationObject), transports: r.getTransports?.() ?? [] },
        },
      })
      notePasskeyUsed()
    } catch (e) {
      throw passkeyProblem(e)
    }
  },

  /** Asks the browser for a passkey and signs in with it. */
  async finishSignIn({ ceremony, options }: Prepared): Promise<void> {
    try {
      const cred = (await navigator.credentials.get({
        publicKey: { ...options, challenge: fromB64(options.challenge), allowCredentials: (options.allowCredentials ?? []).map((c: any) => ({ ...c, id: fromB64(c.id) })) },
      })) as PublicKeyCredential
      const r = cred.response as AuthenticatorAssertionResponse
      await post('/api/auth/login/verify', {
        ceremony,
        response: {
          id: cred.id,
          rawId: toB64(cred.rawId),
          type: cred.type,
          clientExtensionResults: cred.getClientExtensionResults(),
          authenticatorAttachment: cred.authenticatorAttachment ?? undefined,
          response: { clientDataJSON: toB64(r.clientDataJSON), authenticatorData: toB64(r.authenticatorData), signature: toB64(r.signature), userHandle: toB64(r.userHandle) },
        },
      })
      notePasskeyUsed()
    } catch (e) {
      throw passkeyProblem(e)
    }
  },
}

// ---------------------------------------------------------------- passwords and the account
//
// A normal sign-in: a name and a password (frontdesk/auth.mjs); a passkey as an option, added in
// Your account. When the
// person asks for their passkey too, a right password comes back as a passkey ceremony for them.

export interface AccountInfo {
  hasPassword: boolean
  passwordSetAt: string | null
  requirePasskey: boolean
  passkeys: { id: number; added: string; lastUsed: string | null }[]
  minLength: number
  fresh: boolean
}

export const account = {
  /**
   * Signs in with a password. Resolves to null when signed in, or, with "Ask for my passkey too", to
   * the passkey step the person then starts with a click of their own (Safari asks for a passkey only
   * straight from a click).
   */
  async signIn(handle: string, password: string): Promise<Prepared | null> {
    const r = await post<{ ok?: boolean; passkey?: boolean; ceremony?: string; options?: any }>('/api/auth/password', { handle, password })
    return r.passkey && r.ceremony ? { ceremony: r.ceremony, options: r.options } : null
  },
  inviteInfo: (invite: string) => post<{ name: string; handle: string; kind: 'first' | 'device'; min: number }>('/api/auth/invite/info', { invite }),
  invitePassword: (invite: string, password: string) => post<{ ok: boolean }>('/api/auth/invite/password', { invite, password }),
  resetInfo: (token: string) => post<{ name: string; handle: string; hasPassword: boolean; min: number }>('/api/auth/reset/info', { token }),
  reset: (token: string, password: string) => post<{ ok: boolean }>('/api/auth/reset', { token, password }),
  get: () => call<AccountInfo>('/api/account'),
  setPassword: (current: string, password: string) => post<{ ok: boolean; signedOutElsewhere: number; macsSignedOut: number }>('/api/account/password', { current, password }),
  requirePasskey: (on: boolean, current = '') => post<{ ok: boolean }>('/api/account/require-passkey', { on, current }),
  async addPasskey(current: string): Promise<void> {
    const p = await post<Prepared>('/api/account/passkey/options', { current })
    await passkeys.finishRegister(p, '/api/account/passkey/verify')
  },
  signOutEverywhere: () => post<{ ok: boolean }>('/api/account/signout-everywhere', {}),
}
