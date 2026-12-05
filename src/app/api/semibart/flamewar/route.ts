// CASBS Quest: the flame war the seminar's question mic starts. One Claude call writes the scene.
import { flamewar } from '@/lib/semibart/social-handlers'
import '@/app/api/semibart/later'
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 120
export const POST = flamewar
