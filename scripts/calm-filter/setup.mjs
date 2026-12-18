// Gives the extension its key: writes apps/calm-filter/extension/key.local.js (not in the repo)
// from CALM_FILTER_KEY in .env.local, making the key first if there is none.
//   node scripts/calm-filter/setup.mjs            the real servers: ola.cx scores, calm-mini.tunn3l.sh checks claims
//   node scripts/calm-filter/setup.mjs http://localhost:3288                         score through a local dev server
//   node scripts/calm-filter/setup.mjs http://localhost:3299 http://localhost:3299   both through the stub (stub.mjs)
// Prints the key's last four characters only.
import { randomBytes } from 'node:crypto'
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const envFile = join(root, '.env.local')
const backend = process.argv[2]
const checker = process.argv[3]

let key = (readFileSync(envFile, 'utf8').match(/^CALM_FILTER_KEY=(.+)$/m) || [])[1]?.trim()
if (!key) {
  key = randomBytes(24).toString('base64url')
  appendFileSync(envFile, `\n# Calm Filter (apps/calm-filter): shared by the extension and /api/calm/score\nCALM_FILTER_KEY=${key}\n`)
  console.log('made a new key in .env.local: put the same value on Vercel as CALM_FILTER_KEY')
}

const lines = [`var CALM_KEY = ${JSON.stringify(key)};`]
if (backend) lines.push(`var CALM_BACKEND = ${JSON.stringify(backend.replace(/\/$/, ''))};`)
if (checker) lines.push(`var CALM_CHECK = ${JSON.stringify(checker.replace(/\/$/, ''))};`)
writeFileSync(join(root, 'apps/calm-filter/extension/key.local.js'), lines.join('\n') + '\n')
console.log(`key.local.js written, key ends ${key.slice(-4)}${backend ? ', scoring through ' + backend : ''}${checker ? ', checking through ' + checker : ''}`)
