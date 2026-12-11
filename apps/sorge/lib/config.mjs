// Paths, secrets and settings. Everything is read from the environment (launchd loads ~/.sorge.env).
import os from 'node:os'
import path from 'node:path'
import fs from 'node:fs'

const HOME = os.homedir()
export const PORT = Number(process.env.SORGE_PORT || 3930)
// The app's address under ola.cx. It was /sorge until 2026-12-08; the server redirects that one here.
// The front end gets BASE from the HTML the server serves ({{BASE}} is filled in), never its own copy.
export const BASE = '/hannelore'
export const OLD_BASES = ['/sorge']
export const DATA = process.env.SORGE_DATA || path.join(HOME, 'sorge')
export const LIBRARY_DB = path.join(DATA, 'library.db')   // the sources; the agent only reads it
export const APP_DB = path.join(DATA, 'app.db')           // conversations and their events
export const DOCS = path.join(DATA, 'docs')               // the PDFs, <document id>.pdf
export const WORKSPACE = path.join(DATA, 'workspace')     // the Claude Code working directory (it has no file tools)
export const MODEL = process.env.SORGE_MODEL || 'claude-opus-5-5'
export const EFFORT = process.env.SORGE_EFFORT || 'high'
export const TRANSLATE_MODEL = process.env.SORGE_TRANSLATE_MODEL || 'claude-sonnet-5-5'   // the English of a page in the reader

// The accounts: SORGE_USERS="Bart:passcode,Jim:passcode". The name before the colon is the one shown on
// conversations; sign-in matches it without regard to case.
export const USERS = new Map(String(process.env.SORGE_USERS || '').split(',').map(s => s.trim()).filter(Boolean).map(s => {
  const i = s.indexOf(':')
  if (i < 1 || i === s.length - 1) throw new Error(`SORGE_USERS: "${s}" is not name:passcode`)
  return [s.slice(0, i).trim().toLowerCase(), { name: s.slice(0, i).trim(), passcode: s.slice(i + 1) }]
}))
export const SECRET = process.env.SORGE_SECRET
// who answers the requests that need an OK (lib/jobs.mjs), in the app and by text
export const APPROVER = 'Bart'
if (!USERS.size || !SECRET) throw new Error('SORGE_USERS and SORGE_SECRET must be set (see ~/.sorge.env)')
for (const d of [DATA, DOCS, WORKSPACE]) fs.mkdirSync(d, { recursive: true })
