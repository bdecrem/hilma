// The collector's confinement. A collector reads web pages, and a page can carry words written to take it over; the
// mini holds secrets (~/.sorge.env, ~/.ssh, the Claude login) and other projects. So a collector:
//   - runs its shell commands in Claude Code's own sandbox (macOS seatbelt): no reading anywhere in the home folder
//     except its job folder, no writing outside the job folder, no unsandboxed commands at all, the login token
//     removed from the commands' environment;
//   - may use Read, Write, Edit, Glob and Grep only on paths inside its job folder (checked here, on the real path);
//   - gets an environment with nothing in it but what Claude Code needs to run.
// If the sandbox cannot start, the collector does not start (failIfUnavailable). check/confine.mjs proves it.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const HOME = os.homedir()
const FILE_TOOLS = new Set(['Read', 'Write', 'Edit', 'MultiEdit', 'Glob', 'Grep', 'NotebookEdit'])
export const COLLECTOR_TOOLS = ['Bash', 'Read', 'Write', 'Edit', 'Glob', 'Grep', 'WebSearch', 'WebFetch']

// the real path of p, or of its deepest existing folder with the rest added (a file about to be written)
function realish(p) {
  let cur = path.resolve(p), rest = []
  for (;;) {
    try { return path.join(fs.realpathSync(cur), ...rest) } catch {}
    const up = path.dirname(cur)
    if (up === cur) return path.resolve(p)
    rest.unshift(path.basename(cur)); cur = up
  }
}
export const inside = (dir, p) => { const r = realish(p); return r === dir || r.startsWith(dir + path.sep) }

export function canUseToolIn(dir) {
  return async (name, input) => {
    if (name === 'WebSearch' || name === 'WebFetch') return { behavior: 'allow', updatedInput: input }
    if (FILE_TOOLS.has(name)) {
      const paths = [input.file_path, input.notebook_path, input.path].filter(v => typeof v === 'string' && v)
      if (typeof input.pattern === 'string' && name === 'Glob' && (input.pattern.startsWith('/') || input.pattern.startsWith('~') || input.pattern.includes('..')))
        return { behavior: 'deny', message: 'Only files inside the job folder.' }
      if (!paths.length && name !== 'Glob' && name !== 'Grep') return { behavior: 'deny', message: 'Give a path inside the job folder.' }
      for (const p of paths) {
        const abs = path.isAbsolute(p) ? p : path.join(dir, p.replace(/^~(?=\/|$)/, HOME))
        if (p.startsWith('~') || !inside(dir, abs)) return { behavior: 'deny', message: `Only files inside the job folder (${dir}).` }
      }
      return { behavior: 'allow', updatedInput: input }
    }
    // Bash reaches here when Claude Code would rather ask about a command (a loop, a compound line, a path outside the
    // folder). With allowUnsandboxedCommands false every command runs in the sandbox regardless, so it may run; a
    // request to leave the sandbox is refused outright.
    if (name === 'Bash' && !input.dangerouslyDisableSandbox) return { behavior: 'allow', updatedInput: input }
    return { behavior: 'deny', message: `${name} is not available here.` }
  }
}

// What a collector's Claude Code may have in its environment: no SORGE_* secrets, no API keys.
export function collectorEnv() {
  const keep = ['PATH', 'LANG', 'TMPDIR', 'USER', 'LOGNAME', 'SHELL', 'CLAUDE_CODE_OAUTH_TOKEN']
  const env = { HOME, CLAUDE_AGENT_SDK_CLIENT_APP: 'sorge-collector/0.1' }
  for (const k of keep) if (process.env[k]) env[k] = process.env[k]
  env.PATH = `/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin`
  return env
}

export function confinedOptions(jobDir) {
  const dir = fs.realpathSync(jobDir)
  return {
    cwd: dir,
    tools: COLLECTOR_TOOLS,
    allowedTools: ['WebSearch', 'WebFetch'],
    permissionMode: 'default',
    canUseTool: canUseToolIn(dir),
    settingSources: [],
    env: collectorEnv(),
    sandbox: {
      enabled: true, failIfUnavailable: true, autoAllowBashIfSandboxed: true, allowUnsandboxedCommands: false,
      network: { allowedDomains: ['*'] },
      filesystem: { denyRead: [HOME], allowRead: [dir], allowWrite: [dir] },
      credentials: { envVars: [{ name: 'CLAUDE_CODE_OAUTH_TOKEN', mode: 'deny' }] },
    },
    settings: { permissions: { blockReadsOutsideWorkingDirectories: true, blockWritesOutsideWorkingDirectories: true } },
  }
}
