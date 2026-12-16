// Runs mini-healthcheck.sh. The Monday job starts Node, not bash, because on the iMac it is Node that Bart has
// allowed to read the Documents folder; started as bash it was refused ("Operation not permitted"), found Dec 15.
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
const r = spawnSync('/bin/bash', [fileURLToPath(new URL('./mini-healthcheck.sh', import.meta.url)), ...process.argv.slice(2)], { stdio: 'inherit' })
process.exit(r.status ?? 1)
