// "New project" (projects.mjs), without a VM: the shared code behind `admin.mjs create-workspace`
// and POST /api/projects. A stand-in for ws.mjs says yes or no; the database is a fresh one.
// Run: node --test test/projects.test.mjs (also part of frontdesk/check.mjs).
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { audit, openDb } from '../db.mjs'
import { createWorkspace, deleteProject, listProjects, nameByFirstRequest, nameFrom, renameProject, slugFor, UNNAMED, validProjectName } from '../projects.mjs'

const fresh = () => {
  const db = openDb(mkdtempSync(path.join(os.tmpdir(), 'ola-projects-')))
  const id = Number(db.prepare("INSERT INTO people (handle, display_name, status, is_admin, webauthn_user_id, created_at) VALUES ('olga', 'Olga O.', 'active', 1, ?, ?)").run(Buffer.alloc(32), Date.now()).lastInsertRowid)
  return { db, id }
}

test('a new project is made in the team, with its maker as owner, and audited', async () => {
  const { db, id } = fresh()
  const made = []
  const r = await createWorkspace(db, { slug: 'notes-ab12cd', name: '  Made-up notes ', team: { slug: 'olga-team', name: 'Olga O.' }, ownerId: id, actor: { actor: id }, vm: async (slug) => (made.push(slug), 0) })
  assert.deepEqual(made, ['notes-ab12cd'])
  const w = db.prepare('SELECT w.name, w.status, t.slug AS team FROM workspaces w JOIN teams t ON t.id = w.team_id WHERE w.slug = ?').get('notes-ab12cd')
  assert.deepEqual({ ...w }, { name: 'Made-up notes', status: 'active', team: 'olga-team' })
  assert.equal(db.prepare('SELECT role FROM memberships WHERE person_id = ?').get(id).role, 'owner')
  assert.deepEqual(db.prepare('SELECT action FROM audit WHERE workspace_id = ? ORDER BY id').all(r.id).map((x) => x.action), ['workspace_created', 'member_added'])
})

test('a failed VM leaves nothing behind; a taken slug, a bad slug and a bad name are refused before any VM', async () => {
  const { db, id } = fresh()
  let calls = 0
  const vm = async () => (calls++, 1)
  await assert.rejects(createWorkspace(db, { slug: 'notes-ab12cd', name: 'Notes', team: { slug: 'olga-team', name: 'Olga O.' }, ownerId: id, vm }), /ws\.mjs create failed/)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM workspaces').get().n, 0)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM teams').get().n, 0)
  calls = 0
  await assert.rejects(createWorkspace(db, { slug: 'X', name: 'Notes', team: { slug: 'team-t' }, vm }), /slug/)
  await assert.rejects(createWorkspace(db, { slug: 'notes-1', name: 'line\nbreak', team: { slug: 'team-t', name: 'T' }, vm }), /name/)
  await assert.rejects(createWorkspace(db, { slug: 'notes-1', name: 'Notes', team: { slug: 'nobody-yet' }, vm }), /team-name/)
  await createWorkspace(db, { slug: 'notes-1', name: 'Notes', team: { slug: 'team-t', name: 'T' }, vm: async () => 0 })
  await assert.rejects(createWorkspace(db, { slug: 'notes-1', name: 'Notes', team: { slug: 'team-t' }, vm }), /already exists/)
  assert.equal(calls, 0, 'a VM was asked for a refused project')
})

test('slugs from names, and what a name may be', () => {
  assert.equal(slugFor('Hello world!', 'ab12cd'), 'hello-world-ab12cd')
  assert.equal(slugFor('日本', 'ab12cd'), 'project-ab12cd')
  assert.match(slugFor('A very long project name that goes on and on', 'ab12cd'), /^[a-z0-9][a-z0-9-]{1,30}[a-z0-9]$/)
  assert.ok(validProjectName('Spring report') && !validProjectName('') && !validProjectName('   ') && !validProjectName('x'.repeat(81)))
})

test('a person’s projects are listed with the one changed last first; looking at one changes nothing', async () => {
  const { db, id } = fresh()
  const vm = async () => 0
  const made = {}
  for (const [slug, name] of [['aaa-first', 'Apples'], ['bbb-second', 'Bread'], ['ccc-third', 'Cherries']]) {
    made[slug] = (await createWorkspace(db, { slug, name, team: { slug: 'olga-team', name: 'Olga O.' }, ownerId: id, actor: { actor: id }, vm })).id
    db.prepare('UPDATE workspaces SET created_at = ? WHERE slug = ?').run(1000 + made[slug], slug)
    db.prepare('UPDATE audit SET at = ? WHERE workspace_id = ?').run(1000 + made[slug], made[slug])
  }
  const order = (o) => listProjects(db, id, o).map((w) => w.name)
  assert.deepEqual(order(), ['Cherries', 'Bread', 'Apples'], 'the newest project is not first')
  audit(db, { actor: id, action: 'run_started', workspace: made['aaa-first'] })
  assert.deepEqual(order(), ['Apples', 'Cherries', 'Bread'], 'a request to Ola did not move its project up')
  audit(db, { actor: id, action: 'file_downloaded', workspace: made['bbb-second'] })
  audit(db, { actor: id, action: 'page_opened', workspace: made['bbb-second'] })
  assert.deepEqual(order(), ['Apples', 'Cherries', 'Bread'], 'a download or an opened page counted as a change')
  assert.deepEqual(order({ workedAt: (slug) => (slug === 'bbb-second' ? Date.now() + 5000 : 0) }), ['Bread', 'Apples', 'Cherries'], 'a project Ola is working in is not first')
  const row = listProjects(db, id)[0]
  assert.deepEqual(Object.keys(row).sort(), ['changedAt', 'name', 'role', 'slug', 'team'])
  assert.ok(!Number.isNaN(Date.parse(row.changedAt)))
})

test('OLA-597: a project is renamed in place; deleted, it is wiped first and then leaves every list, and a wipe that fails leaves it as it was', async () => {
  const { db, id } = fresh()
  const a = await createWorkspace(db, { slug: 'tea-ab12cd', name: 'Tea', team: { slug: 'olga-team', name: 'Olga O.' }, ownerId: id, vm: async () => 0 })
  const b = await createWorkspace(db, { slug: 'jam-ab12cd', name: 'Jam', team: { slug: 'olga-team' }, ownerId: id, vm: async () => 0 })
  assert.equal(renameProject(db, { id: a.id, name: '  Green tea ', actor: { actor: id } }), 'Green tea')
  assert.equal(db.prepare('SELECT slug FROM workspaces WHERE name = ?').get('Green tea').slug, 'tea-ab12cd', 'the address stays')
  assert.throws(() => renameProject(db, { id: a.id, name: 'two\nlines', actor: { actor: id } }), /one line/)
  // a wipe that fails: nothing changes
  await assert.rejects(deleteProject(db, { id: b.id, slug: b.slug, actor: { actor: id }, vm: async () => 1 }), /still there/)
  assert.deepEqual(listProjects(db, id).map((w) => w.name).sort(), ['Green tea', 'Jam'])
  // deleted: the steps before the wipe may fail, the wipe decides
  const order = []
  await deleteProject(db, { id: b.id, slug: b.slug, actor: { actor: id }, before: async () => (order.push('before'), Promise.reject(new Error('could not turn off'))), vm: async (slug) => (order.push(`wipe ${slug}`), 0) })
  assert.deepEqual(order, ['before', 'wipe jam-ab12cd'])
  assert.deepEqual(listProjects(db, id).map((w) => w.name), ['Green tea'])
  const row = db.prepare('SELECT status, deleted_at FROM workspaces WHERE id = ?').get(b.id)
  assert.ok(row.status === 'closed' && row.deleted_at > 0)
  assert.deepEqual(db.prepare("SELECT action FROM audit WHERE action LIKE 'workspace_%' ORDER BY id").all().map((x) => x.action), ['workspace_created', 'workspace_created', 'workspace_renamed', 'workspace_deleted'])
})

test('a project made with "+" is named by its first request, once; a greeting names nothing', async () => {
  const { db, id } = fresh()
  const r = await createWorkspace(db, { slug: 'project-ab12cd', name: UNNAMED, team: { slug: 'olga-team', name: 'Olga O.' }, ownerId: id, actor: { actor: id }, vm: async () => 0 })
  assert.equal(nameByFirstRequest(db, { slug: 'project-ab12cd', text: 'hi' }), null)
  assert.equal(nameByFirstRequest(db, { slug: 'project-ab12cd', text: 'Can you make me a website for the made-up tenants union on Maple Street with a sign-up form?' }), 'Make a website for the made-up tenants')
  assert.equal(nameByFirstRequest(db, { slug: 'project-ab12cd', text: 'Now a second request' }), null)
  assert.equal(db.prepare('SELECT name FROM workspaces WHERE id = ?').get(r.id).name, 'Make a website for the made-up tenants')
  assert.equal(db.prepare("SELECT count(*) AS n FROM audit WHERE workspace_id = ? AND action = 'workspace_renamed' AND actor_kind = 'system'").get(r.id).n, 1)
  assert.equal(nameFrom('Summarize the attached PDF'), 'Summarize the attached PDF')
  assert.equal(nameFrom('\n  i want to compare three grant proposals and pick the strongest'), 'Compare three grant proposals')
  assert.equal(nameFrom('???'), null)
})
