// Runs projects.sh. The nightly job starts Node, not bash, because on the iMac it is Node that Bart has allowed
// to read the Documents folder; a job launchd starts as bash is refused there ("Operation not permitted", Dec 15).
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
const r = spawnSync('/bin/bash', [fileURLToPath(new URL('./projects.sh', import.meta.url))], { stdio: 'inherit' })
process.exit(r.status ?? 1)
