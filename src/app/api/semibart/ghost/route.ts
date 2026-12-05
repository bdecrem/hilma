// CASBS Quest: a line to one of the ghosts in the studies (src/lib/semibart/ghosts.ts). The line
// that completes a real talk with the last of a player's five starts their book, written after the
// answer has gone out (next/server's after; src/lib/semibart/ghost-book.ts, about four minutes).
import { after } from 'next/server'
import { ghost } from '@/lib/semibart/social-handlers'
import '@/app/api/semibart/later'
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 800
export const POST = (req: Request) => ghost(req, work => after(work))
