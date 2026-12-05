// CASBS Quest rooms as data: step a room back one change.
import { roomUndo } from '@/lib/semibart/room-handlers'
import '@/app/api/semibart/later'
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
type Ctx = { params: Promise<{ room: string }> }
export const POST = async (req: Request, ctx: Ctx) => roomUndo(req, (await ctx.params).room)
