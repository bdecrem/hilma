// CASBS Quest: the gong in the seminar room (src/lib/semibart/gong.ts). Whether one of the ringer's
// ghosts answers a line is worked out after the answer has gone out (next/server's after).
import { after } from 'next/server'
import { gong } from '@/lib/semibart/social-handlers'
import '@/app/api/semibart/later'
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60
export const GET = (req: Request) => gong(req, work => after(work))
export const POST = (req: Request) => gong(req, work => after(work))
