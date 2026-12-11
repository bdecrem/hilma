// Checks the iMessage rule for Hannelore without texting anyone: Bart's "no" is passed to a Hannelore server
// (HANNELORE_URL, e.g. a dev copy on the mini through an ssh tunnel) and its one-line answer is captured, not sent.
// Then the same text with nothing waiting must fall through (false), and a text that is not yes/no must not reach it.
//   HANNELORE_URL=http://localhost:3933/hannelore npx tsx scripts/hannelore-dispatch-check.mts
import { readFileSync } from 'node:fs'
// .env.local wins over the shell (the shell may carry a dead Supabase key); its first line for a name wins
const seen = new Set<string>()
for (const l of readFileSync(new URL('../.env.local', import.meta.url), 'utf8').split('\n')) {
  const m = l.match(/^([A-Z0-9_]+)=(.*)$/)
  if (m && !seen.has(m[1]) && !(m[1] === 'HANNELORE_URL' && process.env.HANNELORE_URL)) { seen.add(m[1]); process.env[m[1]] = m[2].replace(/^["']|["']$/g, '') }
}
const { hanneloreFirst } = await import('../src/lib/imessage/dispatch.ts')
const { ownerHandles } = await import('../src/lib/venture/messages.ts')
const handle = (await ownerHandles()).find((h) => !h.includes('@'))!
const sent: string[] = []
const fake = (async (a: { text: string }) => { sent.push(a.text) }) as never
const m = (text: string, h = handle) => ({ guid: `check-${Date.now()}`, handle: h, chatGuid: 'iMessage;-;check', text })
console.log('Bart "No." with a request waiting:', await hanneloreFirst(m('No.'), fake), sent)
console.log('Bart "no" with nothing waiting:', await hanneloreFirst(m('no'), fake))
console.log('Bart "yes please":', await hanneloreFirst(m('yes please'), fake))
console.log('someone else "yes":', await hanneloreFirst(m('yes', '+15550000000'), fake))
process.exit(0)
