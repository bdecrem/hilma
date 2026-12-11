import { NextResponse } from 'next/server'
import { secretOk, textBart } from '@/lib/hannelore/approvals'

export const runtime = 'nodejs'
export const maxDuration = 30

// POST /api/hannelore/imsg  { text, [dry] }, header x-hannelore-secret
// Hannelore on the Mac mini texts Bart when a collection needs his OK (apps/sorge/lib/notify.mjs).
// dry: true answers with what would be sent and sends nothing.
export async function POST(req: Request) {
  if (!secretOk(req.headers.get('x-hannelore-secret'))) return NextResponse.json({ error: 'not found' }, { status: 404 })
  const body = (await req.json().catch(() => null)) as { text?: unknown; dry?: unknown } | null
  const text = typeof body?.text === 'string' ? body.text.trim().slice(0, 1500) : ''
  if (!text) return NextResponse.json({ error: 'empty' }, { status: 400 })
  try {
    return NextResponse.json(await textBart(text, body?.dry === true))
  } catch (e) {
    console.error('[hannelore/imsg] send failed:', e)
    return NextResponse.json({ error: 'the iMessage bridge did not take it' }, { status: 502 })
  }
}
