// Builds the extension's download: a zip of ../extension at its manifest version, with a key.local.js made from this
// machine's CALM_FILTER_KEY, into ~/calm-filter/release/ (never into the repo: it holds the key). update.sh runs it;
// the web pages serve it to signed-in accounts only, at /calm-filter/download.
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { DATA } from './lib/store.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const EXT = path.join(HERE, '..', 'extension')
const KEY = process.env.CALM_FILTER_KEY
if (!KEY) { console.error('CALM_FILTER_KEY is not set'); process.exit(1) }

const version = JSON.parse(fs.readFileSync(path.join(EXT, 'manifest.json'), 'utf8')).version
const out = path.join(DATA, 'release')
const tmp = fs.mkdtempSync(path.join(DATA, 'release-build-'))
const dir = path.join(tmp, `calm-filter-${version}`)
try {
  fs.cpSync(EXT, dir, { recursive: true, filter: src => path.basename(src) !== 'key.local.js' && path.basename(src) !== '.DS_Store' })
  fs.writeFileSync(path.join(dir, 'key.local.js'), `var CALM_KEY = ${JSON.stringify(KEY)};\n`)
  fs.mkdirSync(out, { recursive: true })
  const zip = path.join(out, `calm-filter-${version}.zip`)
  fs.rmSync(zip, { force: true })
  execFileSync('/usr/bin/zip', ['-qr', '-X', zip, path.basename(dir)], { cwd: tmp })
  fs.writeFileSync(path.join(out, 'current.json'), JSON.stringify({ version, file: path.basename(zip), built_at: new Date().toISOString() }) + '\n')
  for (const f of fs.readdirSync(out)) if (f.endsWith('.zip') && f !== path.basename(zip)) fs.rmSync(path.join(out, f))
  console.log(`release: ${path.basename(zip)} (${(fs.statSync(zip).size / 1024).toFixed(0)} KB)`)
} finally {
  fs.rmSync(tmp, { recursive: true, force: true })
}
