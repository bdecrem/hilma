// CASBS Quest: your notifications (an email when someone leaves you a note). The handler lives in
// src/lib/semibart/handlers.ts; the address is private to its owner.
import { notify } from '@/lib/semibart/handlers'
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const POST = notify
