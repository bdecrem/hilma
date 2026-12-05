// CASBS Quest accounts: the handler lives in src/lib/semibart/handlers.ts (plain Request -> Response).
import { notes } from '@/lib/semibart/handlers'
import '@/app/api/semibart/later'
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const GET = notes, POST = notes, DELETE = notes
