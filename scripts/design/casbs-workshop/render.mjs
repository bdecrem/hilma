// The real site in each proposed look: for every look in looks.json, a scratch copy of the casbs-agents checkout whose
// House variables are replaced by the look's, run through the site's own check/shots.mjs.
//   node scripts/design/casbs-workshop/render.mjs <casbs-agents checkout> <out dir>
// Writes <out>/<look>/*.png (118 pictures each) and <out>/house/ for the look as it is.
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { execFileSync, spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
const HERE = path.dirname(fileURLToPath(import.meta.url))
const [src, out] = process.argv.slice(2)
if (!src || !out) { console.error('Usage: node render.mjs <casbs-agents checkout> <out dir>'); process.exit(1) }
const looks = JSON.parse(fs.readFileSync(path.join(HERE, 'looks.json')))
const PW = path.resolve(HERE, '../../..')

export function patch(css, look) {
  const v = look.vars
  const block = keys => keys.map(k => `${k}: ${v[k]};`).join(' ')
  const main = ['--bg', '--body', '--pane', '--raise', '--rule', '--ink', '--soft', '--faint', '--accent', '--on-accent', '--solid', '--paper', '--paper-ink', '--paper-rule', '--paper-soft']
  let n = 0
  const sub = (re, to) => { if (!re.test(css)) throw new Error(`no match: ${re}`); css = css.replace(re, to); n++ }
  sub(/\[data-theme="house"\] \{\n[^}]*\}/, `[data-theme="house"] { ${block(main)} }`)
  sub(/\[data-theme="house"\] \{ --pop:[^}]*\}/, `[data-theme="house"] { ${block(['--pop', '--field-bg', '--error', '--paper-accent'])} }`)
  sub(/\[data-theme="house"\] \{ background: #151618; \}/, `[data-theme="house"] { background: ${look.html}; color-scheme: ${look.scheme}; }${look.scheme === 'light' ? ' [data-theme="house"] .pop { box-shadow: 0 12px 32px rgba(0,0,0,.12); }' : ''}`)
  sub(/\[data-theme="house"\] \{ --compose-bg:[^}]*\}/, `[data-theme="house"] { ${block(['--compose-bg', '--compose-line', '--compose-focus', '--compose-shade'])} }`)
  sub(/\[data-theme="house"\] \{ --bar-solid:[^}]*\}/, `[data-theme="house"] { ${block(['--bar-solid'])} }`)
  return css
}

const run = (dir, to) => new Promise((res, rej) => {
  const p = spawn(process.execPath, ['check/shots.mjs', to], { cwd: dir, env: { ...process.env, PLAYWRIGHT: PW }, stdio: ['ignore', 'pipe', 'pipe'] })
  let log = ''; p.stdout.on('data', d => log += d); p.stderr.on('data', d => log += d)
  p.on('close', code => code ? rej(new Error(`${to}: ${log.slice(-600)}`)) : res(log.trim().split('\n').pop()))
})
const jobs = []
for (const [id, look] of Object.entries(looks)) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `workshop-${id}-`))
  execFileSync('rsync', ['-a', '--exclude', '.git', '--exclude', 'data', `${src}/`, `${dir}/`])
  const file = path.join(dir, 'public/site.css')
  fs.writeFileSync(file, patch(fs.readFileSync(file, 'utf8'), look))
  jobs.push(run(dir, path.join(path.resolve(out), id)).then(l => console.log(id, l)))
}
if (!fs.existsSync(path.join(out, 'house'))) jobs.push(run(path.resolve(src), path.join(path.resolve(out), 'house')).then(l => console.log('house', l)))
await Promise.all(jobs)
