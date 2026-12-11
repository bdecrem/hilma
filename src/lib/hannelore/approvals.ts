import crypto from 'node:crypto'
import { sendIMessage } from '@/lib/f2/bluebubbles'
import { ownerHandles } from '@/lib/venture/messages'

// Hannelore (apps/sorge, on the Mac mini) asks Bart by text before a big collection (2026-12-11):
//   out  the mini posts to /api/hannelore/imsg with the shared secret; the text goes to Bart's phone, starting
//        with HANNELORE_MARK (the webhook drops our own echoes by it);
//   in   Bart answers "yes" or "no". dispatchInbound (src/lib/imessage/dispatch.ts) passes such a text from his own
//        handle to the mini's /api/approvals/reply first; when nothing there is waiting, the text is dispatched as
//        it always was.
// The secret is HANNELORE_BRIDGE_SECRET here and SORGE_BRIDGE_SECRET in ~/.sorge.env on the mini: the same value.

export const HANNELORE_MARK = 'Hannelore:'
const YES_NO = /^\s*(yes|no)\.?\s*$/i
const MINI = process.env.HANNELORE_URL || 'https://sorge.tunn3l.sh/hannelore'

export const yesOrNo = (text: string): 'yes' | 'no' | null => (YES_NO.exec(text)?.[1]?.toLowerCase() as 'yes' | 'no') ?? null

function secret(): string {
  const s = process.env.HANNELORE_BRIDGE_SECRET
  if (!s) throw new Error('HANNELORE_BRIDGE_SECRET is not set')
  return s
}
export function secretOk(given: unknown): boolean {
  const s = process.env.HANNELORE_BRIDGE_SECRET
  if (!s || typeof given !== 'string' || given.length !== s.length) return false
  return crypto.timingSafeEqual(Buffer.from(given), Buffer.from(s))
}

/// Ask the mini whether this answers a waiting request. { handled: false } when nothing is waiting.
export async function replyToHannelore(answer: 'yes' | 'no'): Promise<{ handled: boolean; reply?: string }> {
  const res = await fetch(`${MINI}/api/approvals/reply`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-hannelore-secret': secret() },
    body: JSON.stringify({ answer }),
    signal: AbortSignal.timeout(15000),
  })
  if (!res.ok) throw new Error(`hannelore reply failed (${res.status}): ${(await res.text()).slice(0, 200)}`)
  return (await res.json()) as { handled: boolean; reply?: string }
}

/// Bart's phone (a phone number first, an email handle otherwise).
export async function bartAddress(): Promise<string> {
  const handles = await ownerHandles()
  const to = handles.find((h) => !h.includes('@')) ?? handles[0]
  if (!to) throw new Error('no iMessage handle is paired to Bart\'s account')
  return to
}

/// A text to Bart from Hannelore. dry: build it and stop before it leaves.
export async function textBart(text: string, dry = false): Promise<{ to: string; text: string; sent: boolean }> {
  const body = text.startsWith(HANNELORE_MARK) ? text : `${HANNELORE_MARK} ${text}`
  const to = await bartAddress()
  if (dry) return { to: `…${to.slice(-4)}`, text: body, sent: false }
  await sendIMessage({ addresses: [to], text: body })
  return { to: `…${to.slice(-4)}`, text: body, sent: true }
}

/// Answer his text in the chat it came from.
export async function answerBart(chatGuid: string, reply: string, send = sendIMessage): Promise<void> {
  await send({ chatGuid, text: `${HANNELORE_MARK} ${reply}` })
}
