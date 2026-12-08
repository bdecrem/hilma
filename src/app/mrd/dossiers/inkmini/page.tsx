import type { Metadata } from 'next'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import Md from '../review/Md'

export const dynamic = 'force-static'

const TITLE = 'MRD · the whole project on a budget'
const DESC = 'What the tests with Inkling 2 Mini showed on new dossiers, updates and legislative histories, and what the whole project would cost.'

export const metadata: Metadata = {
  title: TITLE,
  description: DESC,
  openGraph: { url: 'https://ola.cx/mrd/dossiers/inkmini', title: TITLE, description: DESC },
}

export default function Page() {
  // the report lives in apps/mrd/dossiers; read at build time, the page is static
  const text = readFileSync(join(process.cwd(), 'apps/mrd/dossiers/UPDATE-2026-12-08.md'), 'utf8').replace(/^# .*\n/, '')
  return (
    <main className="wrap">
      <header className="top">
        <div className="eyebrow">
          <span><a href="/mrd/dossiers">MRD · six new dossiers</a> · the whole project on a budget · 2026-12-08</span>
        </div>
        <h1>Can a free model do the research, <em>and Claude only decide?</em></h1>
        <p className="lede">
          Three jobs tested: a new dossier, updates to 2026 and legislative histories back to 2000. Then the plan for all 77 countries: which
          model does what, the quality to expect, and what it costs on the Claude plan.
        </p>
      </header>
      <article className="panel rv-report">
        <Md text={text} />
      </article>
    </main>
  )
}
