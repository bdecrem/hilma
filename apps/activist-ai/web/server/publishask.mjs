// Publish from the conversation (OLA-230): the agent in a cloud project runs
//
//   ola-publish <folder | page.html> --files index.html,style.css,…
//   ola-publish unpublish                 (the project's pages taken down, also asked)
//
// as a command of its own. opencode asks first, always (proxy.mjs permissionsFor). Under "Ask before
// each step" the person answers; under "Lots of permissions" the front desk answers it itself and
// publishes with no question (frontdesk/server.mjs onPublishAsk, Dec 9). The page shows that question as the Publish sheet's list (the
// files that would go public, the address) and sends the fingerprint of the list it showed; the
// Mac and iPhone apps show the command, whose --files is the list. On the person's yes the front
// desk publishes (frontdesk/chatpublish.mjs, the same prepare() and checks as the Publish button)
// and hands the outcome to the waiting command inside the project's computer, which prints it for
// the agent. One parser for the page and the front desk, so both read the command the same way.
import { shellWords } from './webask.mjs'

const TOOLS = new Set(['ola-publish', '/opt/ola/bin/ola-publish'])
const HELP = new Set(['--help', '-h', 'help'])
export const STATUS_ALONE = 'it says nothing about whether the page is live or was ever published. Run `ola-publish status` by itself, with nothing after it (no pipe, no tail, no ;); it prints the outcome.'

/** True when a shell command is (or starts as) a call of ola-publish. */
export const isPublishCommand = (cmd) => TOOLS.has(String(cmd ?? '').trim().split(/\s+/)[0])

/**
 * What a publish command asks for: { sel: { folder } | { page }, files: [...] } for a simple call,
 * { status: true } for `ola-publish status` (never asked), { bad: sentence } for one of ours in a
 * form the front desk will not act on, or null for any other command.
 */
export function publishRequestOf(cmd) {
  if (!isPublishCommand(cmd)) return null
  // `2>&1` at the end changes nothing about what is published (OLA-267: a card showed the raw command for it).
  const w = shellWords(String(cmd).trim().replace(/\s+2>&1$/, ''))
  // A status with something after it (a pipe, tail): never run, and it is not a publish (OLA-421).
  if (/^\s*\S+\s+status(?![\w-])/.test(String(cmd)) && !(w && w.length === 2 && w[1] === 'status')) return { bad: STATUS_ALONE, statusBad: true }
  if (!w || !TOOLS.has(w[0])) return { bad: 'Run ola-publish as a command of its own, with nothing before or after it (no pipes, ; or &&).' }
  if (w[1] === 'status' && w.length === 2) return { status: true }
  // Its help (OLA-267: a yes was asked for `ola-publish --help`): never asked, prints the usage.
  if (w.length === 1 || HELP.has(w[1])) return { status: true }
  if (w[1] === 'unpublish') return w.length === 2 ? { unpublish: true } : { bad: 'In a project, take its pages down with just: ola-publish unpublish' }
  let target = null
  let files = null
  for (let i = 1; i < w.length; i++) {
    if (w[i] === '--files') {
      if (files !== null || i + 1 >= w.length) return { bad: 'Name the files once, after --files, separated by commas.' }
      files = w[++i]
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    } else if (w[i].startsWith('-') || target !== null) return { bad: `ola-publish takes one folder (or one page) and --files; “${w[i]}” is not one of those.` }
    else target = w[i].replace(/^\/work\//, '').replace(/^\.\//, '').replace(/\/+$/, '')
  }
  if (!target) return { bad: 'Name the folder to publish: ola-publish site --files index.html,…' }
  if (!files?.length) return { bad: 'List every file that will be public after --files (the list from publish.py check), so the person sees exactly what goes.' }
  if (files.length > 500 || files.some((f) => f.length > 300)) return { bad: 'That list of files is too long for one publish.' }
  return { sel: /\.html?$/i.test(target) ? { page: target } : { folder: target }, files }
}

/** The publish request in a permission's resources: exactly one command, and it is ola-publish. */
export function publishAskOf(action, resources) {
  if (action !== 'shell' && action !== 'bash') return null
  const list = Array.isArray(resources) ? resources : []
  if (!list.some(isPublishCommand)) return null
  if (list.length !== 1) return { bad: 'Run ola-publish as a command of its own.' }
  return publishRequestOf(list[0])
}

/** The same list, whatever the order: the files the command named and the files that would go. */
export const sameFiles = (a, b) => a.length === b.length && [...a].sort().join('\n') === [...b].sort().join('\n')

/**
 * opencode permission rules: a publish is always asked (it leaves the machine and is public), its
 * `status` never is. Last in the session's rules, so they win over "Lots of permissions".
 */
export function publishRules() {
  const out = []
  for (const action of ['shell', 'bash'])
    for (const tool of TOOLS) {
      out.push({ action, resource: tool, effect: 'ask' }, { action, resource: `${tool} *`, effect: 'ask' })
      out.push({ action, resource: `${tool} status`, effect: 'allow' })
      // Looking the command up is never a publish (OLA-267): its help and the bare command print the usage.
      for (const r of [tool, `${tool} --help`, `${tool} --help *`, `${tool} -h`, `${tool} -h *`, `${tool} help`, `which ${tool}`, `command -v ${tool}`]) out.push({ action, resource: r, effect: 'allow' })
    }
  return out
}
