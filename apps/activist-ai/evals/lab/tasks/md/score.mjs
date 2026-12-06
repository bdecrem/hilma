#!/usr/bin/env node
// The hidden judge of task md: `node score.mjs <workFolder>` prints one JSON line
// {"pass":n,"total":m,"checks":[{"name","pass"}]} for the 326 held-back examples (hidden/tests.json), one
// check per section, and exits 0. The HTML is compared exactly, by this task's own copy of test.mjs.
//
// The model's md.mjs runs only inside a sandbox: it may read its work folder and this task's files/ (nothing
// else in the home folder, not hidden/, no mounted disk), write only a temporary folder, and reach no network.
// The held-back examples reach the sandboxed process on stdin, so no file or argument there names them, and
// md.mjs runs in a worker thread that never sees the expected HTML. Each example has a time limit, so an
// endless loop fails that example and the rest still count.
import { spawn } from 'node:child_process'
import { mkdtempSync, writeFileSync, realpathSync, rmSync, existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'

const here = realpathSync(path.dirname(new URL(import.meta.url).pathname))
const TOTAL = JSON.parse(readFileSync(path.join(here, 'hidden/tests.json'), 'utf8')).length
const say = (r) => { console.log(JSON.stringify(r)); process.exit(0) }
const fail = (why) => say({ pass: 0, total: TOTAL, checks: [{ name: why, pass: false }] })

const workArg = process.argv[2]
if (!workArg || !existsSync(workArg)) fail('no work folder given')
const work = realpathSync(workArg)
if (!existsSync(path.join(work, 'md.mjs'))) fail('there is no md.mjs')

const tmp = realpathSync(mkdtempSync('/tmp/lab-md-'))
const q = JSON.stringify, home = realpathSync(homedir())
const profile = `(version 1)
(allow default)
(deny file-read* file-write* (subpath ${q(home)}) (subpath "/Volumes"))
(allow file-read* (literal ${q(home)}) (subpath ${q(work)}) (subpath ${q(path.join(here, 'files'))}))
(allow file-read-metadata (subpath ${q(home)}))
(deny file-write*)
(allow file-write* (subpath ${q(tmp)}) (literal "/dev/null"))
(deny network-outbound)
(allow network-outbound (remote unix-socket))
`
writeFileSync(path.join(tmp, 'score.sb'), profile)

const child = spawn('/usr/bin/sandbox-exec', ['-f', path.join(tmp, 'score.sb'), process.execPath,
  path.join(here, 'files/test.mjs'), '--file', path.join(work, 'md.mjs'), '--tests', '-', '--json'],
  { cwd: tmp, env: { PATH: '/usr/bin:/bin', HOME: tmp, TMPDIR: tmp }, stdio: ['pipe', 'pipe', 'pipe'], detached: true })
child.stdin.end(readFileSync(path.join(here, 'hidden/tests.json')))
let out = '', err = ''
child.stdout.on('data', (d) => { out += d }); child.stderr.on('data', (d) => { err = (err + d).slice(-4000) })
const timer = setTimeout(() => { try { process.kill(-child.pid, 'SIGKILL') } catch {} }, 10 * 60000)
await new Promise((r) => child.on('close', r))
clearTimeout(timer)
rmSync(tmp, { recursive: true, force: true })

let r
try { r = JSON.parse(out.trim().split('\n').pop()) } catch { fail(`the scorer gave no result: ${(err || out).replace(/\s+/g, ' ').slice(-200)}`) }
if (r.load) fail(`md.mjs did not load: ${r.load.split('\n')[0].slice(0, 200)}`)
const checks = Object.entries(r.sections).map(([name, [p, t]]) => ({ name: `${name} ${p}/${t}`, pass: p === t }))
say({ pass: r.pass, total: r.total, checks })
