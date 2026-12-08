import type { Metadata } from 'next'
import { load } from './data'

export const dynamic = 'force-static'

const TITLE = 'How to finish the MRD for less'
const DESC = 'Three tests of a free model on our own computer doing the legal research, and a proposal for finishing all 77 countries.'

export const metadata: Metadata = {
  title: TITLE,
  description: DESC,
  openGraph: { url: 'https://ola.cx/mrd/inkling', title: TITLE, description: DESC },
}

function tally(test: string, countries: string[]) {
  let same = 0, total = 0
  for (const c of countries) {
    const d = load(test, c)
    if (!d) continue
    for (const r of d.questions) {
      if (test === 'history') { if (r.key_dates) { total += r.ours_dates?.length || 0; same += r.same_dates || 0 } }
      else { total += 1; same += r.same ? 1 : 0 }
    }
  }
  return { same, total, pct: Math.round((100 * same) / total) }
}

const W = (test: string, c: string, label: string) => <a href={`/mrd/inkling/${test}/${c}`}>{label}</a>

export default function Page() {
  const dossier = tally('dossier', ['chile'])
  const update = tally('update', ['argentina', 'chile'])
  const history = tally('history', ['argentina', 'chile'])

  return (
    <main>
      <a className="back" href="/mrd/dossiers">← MRD dossiers</a>
      <h1>How to finish the MRD for less</h1>
      <p className="date">December 8, 2026</p>

      <p className="answer">
        Finishing the MRD means three kinds of work: new dossiers for 25 countries, updating the existing countries to 2026, and
        legislative histories back to 2000 for all 77. Done entirely on Claude, that is about $22,300 of work, more than a month of the
        whole Claude plan. We tested whether Inkling 2 Mini, a free model that runs on our own Mac Studio, can do the legal research,
        with Claude only making the final call on each answer.
      </p>

      <h2>Three tests</h2>
      <p>
        One run each. In every test Inkling searched for the laws, read them and cut out the passages that matter; Claude Opus read
        those passages and gave the answer. Each page below shows every question, the answer, what it is compared with, and the
        reasoning and laws behind it.
      </p>

      <h3>1. A new dossier</h3>
      <p>
        Chile coded from scratch, compared with Cornell&apos;s own coding for 2023: the same answer on <b>{dossier.same} of {dossier.total}</b>,
        exactly what Claude alone gets. It cost $4.96 against $19.55 for Claude alone.
      </p>
      <p className="work">See the work: {W('dossier', 'chile', 'Chile')}</p>

      <h3>2. Updates to 2026</h3>
      <p>
        Argentina and Chile, compared with Claude doing the same update alone: the same 2026 answer on <b>{update.same} of {update.total}</b>,
        for about $8.50 a country against $31. Answers that really change are rare, and this is where it is weakest: it found 1 of the
        3 that Claude alone found. Giving it a list of every new law in the period first, and letting Claude open up to 8 laws itself,
        found the one it missed in Chile. Colombia was then done that way for real, $11.60 in all, with 3 changed answers.
      </p>
      <p className="work">See the work: {W('update', 'argentina', 'Argentina')} · {W('update', 'chile', 'Chile')} · {W('update', 'colombia', 'Colombia')}</p>

      <h3>3. Histories back to 2000</h3>
      <p>
        Argentina and Chile, each question answered for 2000, 2005, 2010 and 2015, compared with Claude alone: the same answer
        on <b>{history.same} of {history.total}</b> date-answers, for about $11 a country against $38 ($20.70 with the list of laws and
        the 8 extra laws, measured on Colombia). The weak spot is the year 2000: some laws in force then were later replaced, and their
        texts from the 1990s could not be found online by any model. Those answers need a person.
      </p>
      <p className="work">See the work: {W('history', 'argentina', 'Argentina')} · {W('history', 'chile', 'Chile')} · {W('history', 'colombia', 'Colombia')}</p>

      <h3>And the checks</h3>
      <p>
        Before an answer is published, its quotes are checked against the law and a second model tries to prove it wrong. Inkling
        can do the first (it agreed with Claude Sonnet on 58 of 64 answers in Costa Rica) but not the second: of 13 answers Claude
        Opus rejected, Inkling rejected only 2.
      </p>

      <h2>Proposal</h2>
      <p>Do all 77 countries this way:</p>
      <ul>
        <li><b>Inkling 2 Mini</b> (free, on the Mac Studio): all the searching and reading, and the check that every quote is really in the law.</li>
        <li><b>Claude Opus</b>: a list of each country&apos;s new laws, every answer from Inkling&apos;s research, and the second reader who tries to prove each answer wrong.</li>
        <li><b>Claude Fable</b>, the strongest model: redoes the answers the second reader rejects.</li>
        <li><b>The Cornell team</b>: the answers no model can find a source for, mostly the year 2000.</li>
      </ul>

      <h3>Quality to expect</h3>
      <p>
        The same as doing it all on Claude: {update.pct}% of update answers and {history.pct}% of history answers are the same as Claude
        alone, and a new dossier scores exactly what Claude alone scores. The weak spot is the small number of answers that really
        change over time; the list of new laws and the extra reading make up for some of that, not yet measured on a whole country.
      </p>

      <h3>Cost</h3>
      <p className="note">Claude work at API prices. Inkling&apos;s work costs nothing.</p>
      <div className="scroll">
        <table>
          <thead><tr><th>Work</th><th className="n">Countries</th><th className="n">Each</th><th className="n">Total</th><th className="n">Claude alone</th></tr></thead>
          <tbody>
            <tr><td>New dossiers</td><td className="n">25</td><td className="n">$5</td><td className="n">$125</td><td className="n">$500</td></tr>
            <tr><td>Checking the new dossiers</td><td className="n">25</td><td className="n">$210–250</td><td className="n">$5,750</td><td className="n">$6,500</td></tr>
            <tr><td>Checking the 6 test dossiers</td><td className="n">6</td><td className="n">$210–250</td><td className="n">$1,400</td><td className="n">$1,550</td></tr>
            <tr><td>Updates to 2026</td><td className="n">46</td><td className="n">$11.60</td><td className="n">$534</td><td className="n">$1,426</td></tr>
            <tr><td>Checking the updates</td><td className="n">46</td><td className="n">about $70</td><td className="n">$3,200</td><td className="n">$3,200</td></tr>
            <tr><td>Histories back to 2000</td><td className="n">77</td><td className="n">$20.70</td><td className="n">$1,594</td><td className="n">$2,926</td></tr>
            <tr><td>Checking the histories</td><td className="n">77</td><td className="n">about $80</td><td className="n">$6,200</td><td className="n">$6,200</td></tr>
          </tbody>
          <tfoot><tr><td>Total</td><td /><td /><td className="n">about $18,800</td><td className="n">about $22,300</td></tr></tfoot>
        </table>
      </div>
      <p>
        Almost all of it is checking. The checks on updates and histories have not been measured yet; their price comes from earlier
        estimates. Half of a dossier&apos;s checking is Fable redoing answers, about $8 each.
      </p>

      <h3>On the Claude Ultra plan</h3>
      <p>
        Ultra is $200 a month. When we measured it in July, a week of the plan held about $3,500 of work at API prices, roughly
        $15,000 a month. The whole project is <b>five to six weeks of the entire plan</b>, or two and a half to three months at half the
        plan. Without the checks it is about four days. Fable has its own, smaller weekly limit, which may slow the redo step.
      </p>
      <p>
        How sure: about 60%. Running the checks on one update and one history would cost about $200 and make the estimate firm. The
        cheapest saving left to test is the redo on a cheaper model than Fable.
      </p>
      <p>
        Inkling&apos;s part is free but takes time: about 300 hours on the Mac Studio, two weeks running day and night alongside its
        other work.
      </p>

      <p className="note" style={{ marginTop: 64 }}>
        The test runs, the reports and every command are in the repository:{' '}
        <a href="https://github.com/bdecrem/hilma/blob/main/apps/mrd/dossiers/INKMINI-PLAN.md">the lab notebook</a>. The whole test cost $78.36.
      </p>
    </main>
  )
}
