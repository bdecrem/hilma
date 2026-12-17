// Every text Onething sends leaves through here. Real numbers go out as
// iMessages; the demo number's texts (sign-in code, welcome) go to Bart's own
// phone instead, marked "[demo]", so a demo account works without a phone that
// can receive iMessages. The hourly tick skips the demo number, so it gets no
// daily question or reminder (2026-09-20).
// (Email was the first choice — SendGrid is out of credit, 2026-09-18.)
// Nothing else knows the difference.

import { sendIMessage, type SendArgs } from '@/lib/f2/bluebubbles'
import { BART } from './notify'

/// (555) 555-0101 — a fictional number, typed into the sign-in form for demos.
export const DEMO_PHONES = new Set(['+15555550101'])
export const DEMO_PREFIX = '[demo] '

export function isDemoPhone(phone: string): boolean {
  return DEMO_PHONES.has(phone)
}

/// Numbers that get no daily texts (10am question, 10pm reminder) and no
/// sign-up notes. Bart asked for his to stop, 2026-12-17. Texts they ask for
/// still go out: a sign-in code, the reply to a sentence they send.
export const QUIET_PHONES = new Set([BART])

export function isQuietPhone(phone: string): boolean {
  return QUIET_PHONES.has(phone)
}

export async function sendText(args: SendArgs): Promise<void> {
  const to = 'addresses' in args ? args.addresses[0] : undefined
  if (to && isDemoPhone(to)) {
    await sendIMessage({ addresses: [BART], text: `${DEMO_PREFIX}${args.text}` })
    return
  }
  await sendIMessage(args)
}
