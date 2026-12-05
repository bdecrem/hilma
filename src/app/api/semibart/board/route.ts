// CASBS Quest: the announcement board by the dining room (anyone signed in reads and pins).
import { board } from '@/lib/semibart/social-handlers'
import '@/app/api/semibart/later'
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const GET = board
export const POST = board
export const DELETE = board
