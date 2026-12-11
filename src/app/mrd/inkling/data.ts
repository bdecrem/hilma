import fs from 'fs'
import path from 'path'

// written by apps/mrd/dossiers/ink/export_web.py from the test runs
export type Src = { name: string; url: string | null; note?: string }
export type D = { date: string; answer: string; implementation?: string }
export type Row = {
  id: number; topic: string; question: string; start: string | null; reason: string; change: string; missing: string; sources: Src[]
  ours?: string; ours_impl?: string; key?: string | null; key_impl?: string | null; alone?: string | null; alone_impl?: string | null
  alone_reason?: string; alone_change?: string; alone_sources?: Src[]
  ours_dates?: D[]; key_dates?: D[] | null; same_dates?: number; same: boolean | null
}
export type Test = { test: string; country: string; compared_with: 'cornell' | 'opus' | null; cost: number; alone_cost: number | null; questions: Row[] }

export const TESTS = {
  dossier: { name: 'New dossier', countries: ['chile'] },
  update: { name: 'Update to 2026', countries: ['argentina', 'chile', 'colombia'] },
  history: { name: 'History back to 2000', countries: ['argentina', 'chile', 'colombia'] },
} as const
export type TestKey = keyof typeof TESTS
export const COUNTRY: Record<string, string> = { argentina: 'Argentina', chile: 'Chile', colombia: 'Colombia' }

export function load(test: string, country: string): Test | null {
  const f = path.join(process.cwd(), 'src/app/mrd/inkling/data', `${test}-${country}.json`)
  return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null
}
