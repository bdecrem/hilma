// Making a project (a workspace): one place for the admin CLI (`admin.mjs create-workspace`) and
// the page's "New project" (POST /api/projects, admins only). The VM is made first, by
// ../workspace/ws.mjs create; only then is the project written to the database, so a failed VM
// leaves nothing behind.
import { spawn } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { audit } from './db.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
export const SLUG = /^[a-z0-9][a-z0-9-]{1,30}[a-z0-9]$/
/** A project's name as typed on the page: one line, 1 to 80 characters, no control characters. */
export const validProjectName = (s) => typeof s === 'string' && s.trim().length >= 1 && s.trim().length <= 80 && !/[\u0000-\u001f\u007f]/.test(s)

/** `ws.mjs create <slug> [limits]`, without blocking the server. Resolves to its exit status. */
export function makeVm(slug, limits = [], { stdio = 'inherit' } = {}) {
  return new Promise((ok) => {
    const child = spawn(process.execPath, [path.join(HERE, '../workspace/ws.mjs'), 'create', slug, ...limits], { stdio, env: process.env })
    child.on('error', () => ok(1))
    child.on('exit', (code) => ok(code ?? 1))
  })
}

/** `ws.mjs destroy <slug> --confirm <slug>`, without blocking the server: the computer, its volume, every file. */
export function destroyVm(slug, { stdio = 'ignore' } = {}) {
  return new Promise((ok) => {
    const child = spawn(process.execPath, [path.join(HERE, '../workspace/ws.mjs'), 'destroy', slug, '--confirm', slug], { stdio, env: process.env })
    child.on('error', () => ok(1))
    child.on('exit', (code) => ok(code ?? 1))
  })
}

/** A new name for a project (OLA-597). Its address (the slug) stays, so links to it keep working. */
export function renameProject(db, { id, name, actor }) {
  if (!validProjectName(name)) throw new Error('a project name is one line of 1 to 80 characters')
  db.prepare('UPDATE workspaces SET name = ? WHERE id = ?').run(name.trim(), id)
  audit(db, { ...actor, action: 'workspace_renamed', workspace: id })
  return name.trim()
}

/**
 * Deletes a project for good (OLA-597): its computer is turned off, its public pages taken down, then the
 * computer and every file are wiped (`vm`, ws.mjs destroy), and only then is the project marked deleted, so
 * a wipe that fails leaves a project its owner can still open or delete again. `before` runs first (turn
 * off, take the pages down) and may fail without stopping the delete: the wipe stops the computer itself.
 */
export async function deleteProject(db, { id, slug, actor, before = async () => {}, vm = destroyVm }) {
  await before().catch(() => {})
  if ((await vm(slug)) !== 0) throw new Error('ws.mjs destroy failed; the project is still there')
  db.prepare("UPDATE workspaces SET status = 'closed', deleted_at = ? WHERE id = ?").run(Date.now(), id)
  audit(db, { ...actor, action: 'workspace_deleted', workspace: id })
}

/**
 * Makes the project. `team` is { slug, name? } (a new team needs a name); `ownerId` becomes its
 * owner; `actor` is the audit row's actor ({ actorKind: 'admin' } from the CLI, the person from the
 * page). Throws an Error with a plain message; returns the new workspace's id.
 */
export async function createWorkspace(db, { slug, name, team, ownerId = null, limits = [], actor = { actorKind: 'admin' }, vm = makeVm }) {
  if (!slug || !SLUG.test(slug)) throw new Error('a workspace slug is 3 to 32 lowercase letters, digits or dashes')
  if (!validProjectName(name)) throw new Error('a project name is one line of 1 to 80 characters')
  if (db.prepare('SELECT 1 FROM workspaces WHERE slug = ?').get(slug)) throw new Error(`workspace ${slug} already exists`)
  const now = Date.now()
  let t = db.prepare('SELECT * FROM teams WHERE slug = ?').get(team.slug)
  if (!t && !team.name) throw new Error('a new team needs --team-name')
  if ((await vm(slug, limits)) !== 0) throw new Error('ws.mjs create failed; nothing was added to the database')
  if (!t) {
    db.prepare('INSERT INTO teams (slug, name, created_at) VALUES (?, ?, ?)').run(team.slug, team.name, now)
    t = db.prepare('SELECT * FROM teams WHERE slug = ?').get(team.slug)
  }
  const w = db.prepare("INSERT INTO workspaces (slug, name, team_id, status, created_at) VALUES (?, ?, ?, 'active', ?)").run(slug, name.trim(), t.id, now)
  const id = Number(w.lastInsertRowid)
  audit(db, { ...actor, action: 'workspace_created', workspace: id })
  if (ownerId) {
    db.prepare("INSERT INTO memberships (team_id, person_id, role, added_at) VALUES (?, ?, 'owner', ?) ON CONFLICT (team_id, person_id) DO UPDATE SET role = 'owner'").run(t.id, ownerId, now)
    audit(db, { ...actor, action: 'member_added', subject: ownerId, role: 'owner', workspace: id })
  }
  return { id, slug, team: t }
}

/** A slug for a name typed on the page: its words, then a short random tail, so two "Notes" differ. */
export function slugFor(name, tail) {
  const base = name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 22).replace(/-+$/, '')
  return `${base || 'project'}-${tail}`
}

// What counts as a change to a project, of the things the audit log records. Opening a project,
// reading or downloading a file, and settings are not in the list.
const CHANGES = ['workspace_created', 'run_started', 'file_uploaded', 'file_deleted', 'claude_used', 'hosted_used', 'job_trial_started', 'job_started', 'job_resumed', 'job_finished', 'site_published', 'site_updated', 'site_unpublished'].map((a) => `'${a}'`).join(', ')

/**
 * A person's active projects, the one changed last first (OLA-593, Bart, Dec 2: "projects should be
 * sorted by date most recently modified (reverse chronological order)"). Changed: a request to Ola,
 * Ola still working on one (`workedAt(slug)`, a time the front desk holds in memory, 0 when none), a
 * file added or deleted, a big job, a site put online or taken down. A project nothing happened in
 * counts from the day it was made. Two changed at the same moment are in name order.
 */
export function listProjects(db, personId, { workedAt = () => 0 } = {}) {
  return db
    .prepare(
      `SELECT w.slug, w.name, t.name AS team, m.role,
         COALESCE((SELECT max(a.at) FROM audit a WHERE a.workspace_id = w.id AND a.action IN (${CHANGES})), w.created_at) AS changed
       FROM memberships m JOIN teams t ON t.id = m.team_id JOIN workspaces w ON w.team_id = t.id
       WHERE m.person_id = ? AND w.status = 'active'`,
    )
    .all(personId)
    .map((w) => ({ ...w, changed: Math.max(w.changed, workedAt(w.slug) || 0) }))
    .sort((a, b) => b.changed - a.changed || a.name.localeCompare(b.name))
    .map(({ changed, ...w }) => ({ ...w, changedAt: new Date(changed).toISOString() }))
}
