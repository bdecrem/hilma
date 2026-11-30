// The big build's one yes (OLA-575): the agent in a cloud project runs
//
//   ola-build start <id>
//
// as a command of its own, after `ola-build propose` wrote the build down. opencode asks the person first,
// always, whatever "Lots of permissions" says (the rules below, last in the session's rules, as for a
// publish), and the person's yes reaches the front desk (frontdesk/bigbuild.mjs) before it reaches
// opencode: the front desk starts the build, then lets the command run, which prints that it started.
// Every other `ola-build` command (propose, status, stop, check, --help) is never asked.
// One parser for the page and the front desk, so both read the command the same way.
import { shellWords } from './webask.mjs'

const TOOLS = new Set(['ola-build', '/opt/ola/bin/ola-build'])
const ID = /^[0-9a-f]{12}$/

/** True when a shell command is (or starts as) a call of ola-build. */
export const isBuildCommand = (cmd) => TOOLS.has(String(cmd ?? '').trim().split(/\s+/)[0])

/** What an `ola-build` command asks for: { start: id }, { other: true } (never asked), { bad: sentence }, or null for any other command. */
export function buildRequestOf(cmd) {
  if (!isBuildCommand(cmd)) return null
  const w = shellWords(String(cmd).trim().replace(/\s+2>&1$/, ''))
  if (!w || !TOOLS.has(w[0])) return { bad: 'Run ola-build start as a command of its own, with nothing before or after it (no pipes, ; or &&).' }
  if (w[1] !== 'start') return { other: true }
  if (w.length !== 3 || !ID.test(w[2])) return { bad: 'Start a big build with exactly: ola-build start <id> (the id ola-build propose printed).' }
  return { start: w[2] }
}

/** The build start in a permission's resources: exactly one command, and it is `ola-build start <id>`. */
export function buildAskOf(action, resources) {
  if (action !== 'shell' && action !== 'bash') return null
  const list = Array.isArray(resources) ? resources : []
  const asks = list.map(buildRequestOf).filter((x) => x && !x.other)
  if (!asks.length) return null
  if (list.length !== 1) return { bad: 'Run ola-build start as a command of its own.' }
  return asks[0]
}

/** opencode permission rules: a start is always the person's yes; everything else of ola-build is never asked. */
export function buildRules() {
  const out = []
  for (const action of ['shell', 'bash'])
    for (const tool of TOOLS) {
      out.push({ action, resource: tool, effect: 'allow' }, { action, resource: `${tool} *`, effect: 'allow' })
      out.push({ action, resource: `${tool} start`, effect: 'ask' }, { action, resource: `${tool} start *`, effect: 'ask' })
    }
  return out
}
