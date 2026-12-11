// Texts to Bart, for a collection that needs his OK. They go through ola.cx (POST /api/hannelore/imsg, the same
// sending path as Venture's texts: src/lib/f2/bluebubbles.ts → the imsghttp agent on this mini), authenticated with
// SORGE_BRIDGE_SECRET, which is also set on Vercel as HANNELORE_BRIDGE_SECRET. Every text starts with "Hannelore:" (the
// webhook drops our own echoes by it). His "yes" or "no" comes back to POST /api/approvals/reply (server.mjs), sent by
// the dispatcher in src/lib/imessage/dispatch.ts.
export const MARK = 'Hannelore:'
const URL_ = process.env.SORGE_IMSG_URL || 'https://ola.cx/api/hannelore/imsg'

// dry: 'local' builds the request and stops before sending it; 'remote' sends it to ola.cx asking it to stop before the
// text leaves (it answers with what it would send). Neither texts anyone.
export async function textBart(text, { dry } = {}) {
  const secret = process.env.SORGE_BRIDGE_SECRET
  if (!secret) throw new Error('SORGE_BRIDGE_SECRET is not set in ~/.sorge.env, so no text can go to Bart')
  const body = { text: `${MARK} ${String(text).trim()}`, ...(dry === 'remote' ? { dry: true } : {}) }
  const req = { url: URL_, method: 'POST', headers: { 'Content-Type': 'application/json', 'x-hannelore-secret': secret }, body: JSON.stringify(body) }
  if (dry === 'local') return { dry: 'local', url: req.url, text: body.text }
  let res
  try { res = await fetch(req.url, { method: req.method, headers: req.headers, body: req.body, signal: AbortSignal.timeout(40000) }) }
  catch (e) { throw new Error(`the text to Bart did not go out: ${new URL(req.url).host} could not be reached (${e.cause?.code || e.message})`) }
  const out = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(`the text to Bart did not go out: ${res.status} ${out.error || res.statusText}`)
  return out
}
