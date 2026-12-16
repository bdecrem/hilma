// The backups' tests (OLA-86): node --test ops/backup-test.mjs (seconds, any Mac with age).
// Everything runs in a temporary home: the key, two "drives" (folders), a platform database, a
// gateway folder and made-up projects from a stand-in snapshotter. Real age, real tar; no VM.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { after, test } from 'node:test'
import { toPrune } from './keep.mjs'

const T = mkdtempSync(path.join(tmpdir(), 'ola-backup-test-'))
const D1 = path.join(T, 'sandisk')
const D2 = path.join(T, 'home-drive')
const VOL = path.join(T, 'Volumes')
for (const d of [D1, D2, VOL]) mkdirSync(d, { recursive: true })
Object.assign(process.env, {
  OLA_HOME: path.join(T, 'ola'),
  OLA_BACKUP_WORK: path.join(T, 'work'),
  OLA_BACKUP_LOGS: path.join(T, 'logs'),
  OLA_FD_DATA: path.join(T, 'frontdesk'),
  OLA_GATEWAY_STATE: path.join(T, 'gateway'),
  OLA_BACKUP_VOLUMES: VOL,
  OLA_BACKUP_DESTS: D1,
})
const B = await import('./backup.mjs')
after(() => rmSync(T, { recursive: true, force: true }))

const SECRET_WORD = 'mangrove-ledger-7731' // appears in the made-up data; must never appear in a copy
mkdirSync(process.env.OLA_FD_DATA, { recursive: true })
{
  const db = new DatabaseSync(path.join(process.env.OLA_FD_DATA, 'platform.db'))
  db.exec(`PRAGMA journal_mode=WAL; CREATE TABLE users(id INTEGER PRIMARY KEY, handle TEXT); INSERT INTO users(handle) VALUES ('${SECRET_WORD}'), ('kim'); CREATE TABLE workspaces(id TEXT); INSERT INTO workspaces VALUES ('alpha');`)
  db.close() // a WAL left behind is fine: VACUUM INTO reads through it
}
writeFileSync(path.join(process.env.OLA_FD_DATA, 'frontdesk.key'), 'k'.repeat(64))
mkdirSync(process.env.OLA_GATEWAY_STATE, { recursive: true })
writeFileSync(path.join(process.env.OLA_GATEWAY_STATE, 'usage.json'), '{"alpha":12}')

// A stand-in for ws.mjs snapshotAll: what a real snapshot leaves, per project.
const fakeSnap = (projects, { fail = [] } = {}) => async (dir) => {
  for (const id of projects) {
    const out = path.join(dir, id)
    mkdirSync(out, { recursive: true })
    writeFileSync(path.join(out, 'project.db'), `db of ${id} ${SECRET_WORD}`)
    writeFileSync(path.join(out, 'files.tar'), `files of ${id}`)
    writeFileSync(path.join(out, 'manifest.json'), JSON.stringify({ id, database: { tables: { documents: 1 } } }))
  }
  return { done: projects, failed: fail }
}
const noTurn = async () => {}
const quiet = () => {}

test('refuses with no key, and makes one without printing the secret', () => {
  assert.throws(() => B.publicKey(), /no backup key/)
  const r = spawnSync(process.execPath, [path.join(import.meta.dirname, 'backup.mjs'), 'key'], { encoding: 'utf8', env: process.env })
  assert.equal(r.status, 0, r.stderr)
  assert.doesNotMatch(r.stdout + r.stderr, /AGE-SECRET-KEY/)
  assert.match(r.stdout, /public half age1/)
  assert.match(readFileSync(B.P.key, 'utf8'), /AGE-SECRET-KEY-1/)
  assert.equal(B.makeKey().made, false, 'a second run keeps the key')
})

test('refuses when no backup drive is plugged in', async () => {
  await assert.rejects(B.backup({ snapshotAll: fakeSnap(['alpha']), takeTurn: noTurn, say: quiet }), /no backup drive is plugged in/)
})

test('init-drive marks a drive and erases nothing; a second name for it is refused', () => {
  writeFileSync(path.join(D1, 'their-photo.jpg'), 'x')
  assert.equal(B.initDrive(D1, 'sandisk').new, true)
  assert.ok(existsSync(path.join(D1, 'their-photo.jpg')))
  assert.throws(() => B.initDrive(D1, 'home'), /already the backup drive "sandisk"/)
  assert.deepEqual(B.listDrives().map((d) => d.name), ['sandisk'])
})

let first
test('the nightly copy: one encrypted file on the drive, no plaintext left anywhere', async () => {
  const now = new Date('2026-11-20T11:30:00Z')
  first = await B.backup({ now, snapshotAll: fakeSnap(['alpha', 'beta']), takeTurn: noTurn, say: quiet })
  assert.equal(first.archive, 'ola-2026-11-20T113000Z.tar.age')
  const dir = path.join(D1, 'ola-backups')
  const bytes = readFileSync(path.join(dir, first.archive))
  assert.match(bytes.subarray(0, 40).toString('latin1'), /^age-encryption\.org\/v1/)
  assert.ok(!bytes.includes(Buffer.from(SECRET_WORD)), 'the made-up secret is not readable in the copy')
  assert.deepEqual(readdirSync(B.P.work), [], 'the work folder is empty after the run')
  const meta = JSON.parse(readFileSync(path.join(dir, first.archive.replace('.tar.age', '.json')), 'utf8'))
  assert.equal(meta.projects, 2)
  assert.doesNotMatch(JSON.stringify(meta), /alpha|beta/, 'the sidecar names no project')
})

test('a copy reads back: decrypted, every checksum matches, the platform database opens', async () => {
  const out = path.join(T, 'restored')
  const r = await B.unpack(path.join(D1, 'ola-backups', first.archive), out)
  assert.deepEqual(r.manifest.projects, ['alpha', 'beta'])
  assert.match(readFileSync(path.join(out, 'projects/alpha/project.db'), 'utf8'), /db of alpha/)
  const db = new DatabaseSync(path.join(out, 'platform/platform.db'), { readOnly: true })
  assert.equal(db.prepare('SELECT count(*) AS n FROM users').get().n, 2)
  db.close()
  assert.ok(existsSync(path.join(out, 'platform/frontdesk/frontdesk.key')))
  assert.ok(existsSync(path.join(out, 'platform/gateway/usage.json')))
})

test('a damaged copy is refused, and so is the wrong key', async () => {
  const src = path.join(D1, 'ola-backups', first.archive)
  const bad = path.join(T, 'bad.tar.age')
  const buf = readFileSync(src)
  buf[buf.length - 20] ^= 0xff
  writeFileSync(bad, buf)
  writeFileSync(bad.replace('.tar.age', '.json'), readFileSync(src.replace('.tar.age', '.json')))
  await assert.rejects(B.unpack(bad, path.join(T, 'r-bad')), /sha256 differs/)
  rmSync(bad.replace('.tar.age', '.json'))
  await assert.rejects(B.unpack(bad, path.join(T, 'r-bad2')), /decrypting failed/)
  const other = path.join(T, 'other-key')
  spawnSync('/opt/homebrew/bin/age-keygen', ['-o', other])
  await assert.rejects(B.unpack(src, path.join(T, 'r-wrong'), { keyFile: other }), /decrypting failed/)
})

test('two drives: both take the copy; the weekly swap is due when the away drive is 9 days old', async () => {
  B.initDrive(D2, 'home')
  process.env.OLA_BACKUP_DESTS = `${D1}:${D2}`
  const r = await B.backup({ now: new Date('2026-11-21T11:30:00Z'), snapshotAll: fakeSnap(['alpha']), takeTurn: noTurn, say: quiet })
  assert.deepEqual(r.written.map((w) => w.drive), ['sandisk', 'home'])
  process.env.OLA_BACKUP_DESTS = D1 // "home" goes home
  assert.equal(B.swapState(Date.parse('2026-11-25T12:00:00Z')).note, null)
  assert.match(B.swapState(Date.parse('2026-11-30T12:00:00Z')).note, /swap the backup drives: "home" last took a copy 9 days ago/)
})

test('a project whose snapshot failed fails the run, after the others are written', async () => {
  await assert.rejects(B.backup({ now: new Date('2026-11-22T11:30:00Z'), snapshotAll: fakeSnap(['alpha'], { fail: ['beta'] }), takeTurn: noTurn, say: quiet }), /1 project\(s\) failed their snapshot: beta/)
  assert.ok(existsSync(path.join(D1, 'ola-backups', 'ola-2026-11-22T113000Z.tar.age')))
})

test('kept: 3 nights, 2 weeks, 1 month, at most six, and never the newest deleted', () => {
  let kept = []
  for (let d = 0; d < 120; d++) {
    const at = Date.parse('2026-12-15T10:15:00Z') + d * 86_400_000
    kept.push({ name: new Date(at).toISOString().slice(0, 10), at })
    const gone = new Set(toPrune(kept).map((c) => c.name))
    kept = kept.filter((c) => !gone.has(c.name))
    assert.ok(kept.length <= 6, `${kept.length} kept`)
    const names = kept.map((c) => c.name)
    if (d === 1) assert.deepEqual(names, ['2026-12-15', '2026-12-16'])
    if (d === 47) assert.deepEqual(names, ['2026-12-31', '2027-01-17', '2027-01-24', '2027-01-29', '2027-01-30', '2027-01-31'])
  }
  assert.deepEqual(toPrune([{ name: 'x', at: 0 }]), [], 'a lone old copy stays')
})

test('the weekly restore test reads the newest and the oldest copy and restores one project', async () => {
  const loaded = []
  const r = await B.restoreTest({ now: new Date('2026-11-23T13:00:00Z'), takeTurn: noTurn, say: quiet, loadAndCompare: async (dir, id) => (loaded.push([id, existsSync(path.join(dir, 'project.db'))]), { id }) })
  assert.deepEqual(r.results.map((x) => x.kind), ['newest', 'oldest'])
  assert.equal(loaded.length, 1)
  assert.equal(loaded[0][1], true, 'the project folder handed over holds its database')
  assert.equal(r.results[0].platform.users, 2)
  assert.deepEqual(readdirSync(B.P.work).filter((f) => f !== 'restore'), [])
  assert.ok(!existsSync(path.join(B.P.work, 'restore')), 'no plaintext left after the test')
})

test('the recovery sheet holds the key, is mode 600, and will not overwrite a file', () => {
  const f = path.join(T, 'sheet.html')
  B.recoverySheet(f)
  assert.match(readFileSync(f, 'utf8'), /AGE-SECRET-KEY-1/)
  assert.equal((spawnSync('/usr/bin/stat', ['-f', '%Lp', f], { encoding: 'utf8' }).stdout || '').trim(), '600')
  assert.throws(() => B.recoverySheet(f), /exists/)
})

// OLA-91 (review 4, "the backup copy checks a database outside its box"): a project's database is
// written by the agent, so this machine must never parse it. Its copy is made and checked inside
// the project's own VM (ola-db api snapshot-check, ws.mjs snapshot); here it is only bytes with a
// checksum. A file that looks like SQLite and is not (a parser on this machine would throw on it)
// goes through the nightly copy, the read-back and the restore test untouched.
test('the host never opens a project database: a hostile project.db is copied, read back and handed to the restore as bytes', async () => {
  const hostile = Buffer.concat([Buffer.from('SQLite format 3\0', 'latin1'), Buffer.alloc(84, 0xff), Buffer.from(`not a database ${SECRET_WORD}`)])
  const probe = path.join(T, 'probe.db')
  writeFileSync(probe, hostile)
  assert.throws(() => new DatabaseSync(probe, { readOnly: true }).prepare('PRAGMA integrity_check').get(), undefined, 'the probe: SQLite refuses this file')
  const snap = async (dir) => {
    const out = path.join(dir, 'gamma')
    mkdirSync(out, { recursive: true })
    writeFileSync(path.join(out, 'project.db'), hostile)
    writeFileSync(path.join(out, 'files.tar'), 'files of gamma')
    writeFileSync(path.join(out, 'manifest.json'), JSON.stringify({ id: 'gamma', database: { tables: { documents: 1 } } }))
    return { done: ['gamma'], failed: [] }
  }
  const r = await B.backup({ now: new Date('2026-11-24T11:30:00Z'), snapshotAll: snap, takeTurn: noTurn, say: quiet })
  const out = path.join(T, 'restored-hostile')
  await B.unpack(path.join(D1, 'ola-backups', r.archive), out)
  assert.ok(readFileSync(path.join(out, 'projects/gamma/project.db')).equals(hostile), 'the same bytes came back')
  const handed = []
  await B.restoreTest({ now: new Date('2026-11-24T13:00:00Z'), takeTurn: noTurn, say: quiet, loadAndCompare: async (dir, id) => (handed.push(readFileSync(path.join(dir, 'project.db')).equals(hostile)), { id }) })
  assert.deepEqual(handed, [true], 'the restore got the bytes, for its new VM to load')
  // And by construction: the host side of a snapshot (ws.mjs) loads no SQLite at all, and the only
  // databases backup.mjs opens are the platform's own (copyPlatform, checkPlatform).
  const wsSrc = readFileSync(new URL('../workspace/ws.mjs', import.meta.url), 'utf8')
  assert.doesNotMatch(wsSrc, /from ['"]node:sqlite['"]|require\(['"](node:sqlite|better-sqlite3|sqlite3)['"]\)/)
  const opens = [...readFileSync(new URL('./backup.mjs', import.meta.url), 'utf8').matchAll(/new DatabaseSync\((.+?), \{ readOnly: true \}\)/g)].map((m) => m[1].trim())
  assert.deepEqual(opens, ['db', "path.join(out, 'platform.db')", 'f'], `backup.mjs opens ${opens.join(', ')}`)
})

test('started through a symlinked release folder (how launchd runs it), the command still runs', () => {
  // 2026-11-20: launchd starts ~/ola-staging/current/.../backup.mjs, and current is a symlink. The
  // main-module check compared the link path with the real path, so the 3:30 job exited 0 having
  // done nothing. Every script launchd or the deploy kit starts by path must pass this.
  const link = path.join(T, 'current')
  symlinkSync(path.resolve(import.meta.dirname, '..'), link)
  const r = spawnSync(process.execPath, [path.join(link, 'ops', 'backup.mjs'), 'status'], { encoding: 'utf8', env: process.env })
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /^key {8}/m, 'status printed nothing: main() did not run')
  const run = spawnSync(process.execPath, [path.join(link, 'ops', 'backup.mjs'), 'nonsense'], { encoding: 'utf8', env: process.env })
  assert.equal(run.status, 2, 'an unknown command through the link must reach the usage line')
})
