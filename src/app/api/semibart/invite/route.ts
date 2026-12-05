// CASBS Quest: a live ghost's invite link (https://casbs.quest/?ghost=<token>) signs the visitor in once.
// The handler lives in src/lib/semibart/handlers.ts; the ghosts in src/lib/semibart/live-ghosts.ts.
import { invite } from '@/lib/semibart/handlers'
import '@/app/api/semibart/later'
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const POST = invite
