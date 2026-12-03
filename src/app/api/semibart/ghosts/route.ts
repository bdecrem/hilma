// CASBS Quest: the ghosts of one study, and a fellow's five picks (src/lib/semibart/ghost-picks.ts).
// A new pick's note is written by a web search after the answer has gone out (next/server's after).
import { after } from 'next/server'
import { ghosts } from '@/lib/semibart/social-handlers'
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 300
const handle = (req: Request) => ghosts(req, work => after(work))
export const GET = handle
export const POST = handle
