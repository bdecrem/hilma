// One model call with no tools, through the Agent SDK on Bart's Max login (never an API key): the English summaries
// (ingest/summarize.mjs) and the translation of a page (server.mjs) use it.
import { query } from '@anthropic-ai/claude-agent-sdk'
import { WORKSPACE } from './config.mjs'
import { childEnv } from './env.mjs'

export const isLimit = msg => /usage limit|limit reached|rate.?limit|429|overloaded/i.test(msg || '')

export async function ask({ system, prompt, model = 'claude-sonnet-5-5', effort = 'low', timeoutMs = 10 * 60e3 }) {
  const abort = new AbortController()
  const timer = setTimeout(() => abort.abort(), timeoutMs)
  let out = null, err = ''
  try {
    for await (const m of query({ prompt, options: {
      model, effort, tools: [], settingSources: [], persistSession: false, systemPrompt: system, maxTurns: 1,
      permissionMode: 'dontAsk', cwd: WORKSPACE, env: childEnv(), abortController: abort } })) {
      if (m.type !== 'result') continue
      if (m.subtype === 'success' && !m.is_error && String(m.result || '').trim()) out = String(m.result).trim()
      else err = [m.subtype, ...(m.errors || []), m.result || ''].join(' ').trim()
    }
  } catch (e) { err = abort.signal.aborted ? `no answer after ${timeoutMs / 1000} s` : String(e?.message || e) }
  finally { clearTimeout(timer) }
  if (!out) throw new Error(err || 'no answer')
  return out
}
