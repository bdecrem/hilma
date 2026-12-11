import { NextResponse, after } from 'next/server'
import { authWebhook, isImageAttachment, isRecentOutbound, type BBAttachment } from '@/lib/f2/bluebubbles'
import { findUserByDailyChatGuid } from '@/lib/f2/imessage'
import { f2Supabase } from '@/lib/f2/supabase'
import { isOnethingChat } from '@/lib/onething/inbound'
import { dispatchInbound, POLLY_MARK } from '@/lib/imessage/dispatch'
import { VENTURE_MARK } from '@/lib/venture/messages'
import { HANNELORE_MARK } from '@/lib/hannelore/approvals'

export const runtime = 'nodejs'
// BlueBubbles fire-and-forget: if we don't ack fast it drops the message
// (no retries). We return 200 in ~50ms, then process via after().
export const maxDuration = 60

type BBWebhook = {
  type?: string
  data?: {
    guid?: string
    text?: string
    isFromMe?: boolean
    handle?: { address?: string; service?: string } | null
    chats?: Array<{ guid?: string }>
    attachments?: Array<Partial<BBAttachment> & { guid?: string | null }> | null
  }
}

// Insert the guid into the dedup table. Returns true if this is the
// first time we've seen it, false if it's a duplicate.
async function claimGuid(guid: string): Promise<boolean> {
  const { error } = await f2Supabase()
    .from('f2_processed_webhooks')
    .insert({ guid, client: 'imessage' })
  if (!error) return true
  if (error.code === '23505') return false
  console.error(`[f2/imessage] dedup insert errored for ${guid}:`, error)
  // Fail open — better to risk a dup than to drop the message.
  return true
}

export async function POST(req: Request) {
  const auth = authWebhook(req)
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status })
  }

  let payload: BBWebhook
  try {
    payload = (await req.json()) as BBWebhook
  } catch {
    return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 })
  }

  if (payload.type !== 'new-message') {
    return NextResponse.json({ ok: true, skipped: payload.type ?? 'unknown' })
  }
  const data = payload.data
  if (!data) {
    return NextResponse.json({ ok: true, skipped: 'empty' })
  }

  // A picture's slot in the text is U+FFFC; it is not words.
  const text = (data.text ?? '').replace(/\uFFFC/g, '').trim()
  const attachments = (data.attachments ?? []).filter((a): a is BBAttachment => typeof a?.guid === 'string' && a.guid.length > 0)
  const hasImage = attachments.some(isImageAttachment)
  const chatGuid = data.chats?.[0]?.guid
  const handle = data.handle?.address ?? ''
  const guid = data.guid ?? ''

  // From-me messages are usually our own sends echoing back (the mini
  // sends as the user's own Apple ID) or the user's unrelated personal
  // texts — both dropped. The exception: in the ONE chat that is a user's
  // daily-card channel, the user's replies ALSO register as from-me, so
  // that chat's from-me messages are accepted unless the text matches
  // something we ourselves sent recently.
  let userLabel = handle
  let owner: { app: 'dodo'; id: string } | null = null
  if (data.isFromMe) {
    if ((!text && !hasImage) || !chatGuid || !guid) {
      return NextResponse.json({ ok: true, skipped: 'from-me' })
    }
    // Polly (its own backend since 2026-09-30) sends through the same Apple
    // ID and its ledger is not ours to check; its texts all start with the
    // mark. Without this a Polly daily card to a Dodo user would be graded
    // as their answer.
    if (text.startsWith(POLLY_MARK)) {
      return NextResponse.json({ ok: true, skipped: 'polly-echo' })
    }
    // Venture's texts to Bart carry their own mark, for the same reason.
    if (text.startsWith(VENTURE_MARK)) {
      return NextResponse.json({ ok: true, skipped: 'venture-echo' })
    }
    // And Hannelore's (apps/sorge: a collection waiting for Bart's OK).
    if (text.startsWith(HANNELORE_MARK)) {
      return NextResponse.json({ ok: true, skipped: 'hannelore-echo' })
    }
    const dodoOwner = await findUserByDailyChatGuid(chatGuid)
    owner = dodoOwner ? { app: 'dodo', id: dodoOwner.id } : null
    // Onething users answer in a chat that can also register as from-me
    // (the mini sends as the user's own Apple ID); let those through too.
    if (!owner && !(await isOnethingChat(chatGuid))) {
      return NextResponse.json({ ok: true, skipped: 'from-me' })
    }
  }

  if ((!text && !hasImage) || !chatGuid || !guid || (!data.isFromMe && !handle)) {
    console.log(`[f2/imessage] skip ${guid || '?'}: missing fields (text=${!!text} image=${hasImage} chat=${!!chatGuid} handle=${!!handle} guid=${!!guid})`)
    return NextResponse.json({ ok: true, skipped: 'missing-fields' })
  }

  // Dedup BEFORE the echo check. BlueBubbles can deliver the same message
  // again hours later (2026-09-13: a sign-up note we sent at 06:58Z came back
  // at 12:32Z, after the echo window had lapsed, and was saved as a thought).
  // Claiming the guid first means a second delivery is a duplicate no matter
  // how old the echo ledger entry is.
  const fresh = await claimGuid(guid)
  if (!fresh) {
    console.log(`[f2/imessage] dup ${guid}: already processed`)
    return NextResponse.json({ ok: true, skipped: 'duplicate' })
  }

  if (data.isFromMe) {
    // (we never send pictures, so a picture with no words cannot be an echo)
    if (text && (await isRecentOutbound(text))) {
      console.log(`[f2/imessage] echo ${guid}: our own send in ${chatGuid}`)
      return NextResponse.json({ ok: true, skipped: 'echo' })
    }
    userLabel = chatGuid
    console.log(`[f2/imessage] self-chat reply ${guid} in ${chatGuid}: ${text.slice(0, 80)}`)
  }

  console.log(`[f2/imessage] accepted ${guid} from ${userLabel}: ${text.slice(0, 80)}${hasImage ? ' [+image]' : ''}`)

  // Onething or Dodo — the dispatcher decides (src/lib/imessage/dispatch.ts)
  // and runs the app that owns the message. Polly gets its own copy of every
  // message from BlueBubbles and decides for itself.
  after(async () => {
    try {
      await dispatchInbound({ guid, handle, chatGuid, text, attachments: hasImage ? attachments : undefined, fromMeOwner: owner, replyLabel: userLabel })
    } catch (e) {
      console.error(`[f2/imessage] processing failed for ${guid}`, e)
    }
  })

  return NextResponse.json({ ok: true })
}

export async function GET() {
  return NextResponse.json({ ok: true, route: 'f2/clients/imessage/webhook' })
}
