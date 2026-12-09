import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { TESTS, COUNTRY, load, type Row, type TestKey } from '../../data'

export const dynamic = 'force-static'
export const dynamicParams = false

export function generateStaticParams() {
  return (Object.keys(TESTS) as TestKey[]).flatMap(test => TESTS[test].countries.map(country => ({ test, country })))
}

type Props = { params: Promise<{ test: string; country: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { test, country } = await params
  const t = `${TESTS[test as TestKey]?.name}: ${COUNTRY[country]}`
  return { title: t, openGraph: { url: `https://ola.cx/mrd/inkling/${test}/${country}`, title: t } }
}

export default async function Page({ params }: Props) {
  const { test, country } = await params
  const d = load(test, country)
  if (!d) notFound()
  const name = TESTS[test as TestKey].name
  const other = d.compared_with === 'cornell' ? "Cornell's coders, 2023" : 'Claude alone'
  const isHist = test === 'history'
  const qs = d.questions
  const differ = qs.filter(r => r.same === false)
  const rest = qs.filter(r => r.same !== false)
  const dateTotal = qs.reduce((s, r) => s + (r.key_dates ? r.ours_dates?.length || 0 : 0), 0)
  const dateSame = qs.reduce((s, r) => s + (r.same_dates || 0), 0)
  const aloneSame = qs.filter(r => r.alone != null && r.alone === r.key).length
  const changed = qs.filter(r => test === 'update' ? r.start && r.ours && r.start !== r.ours : isHist && new Set(r.ours_dates?.map(x => x.answer)).size > 1).length

  return (
    <main className="wide">
      <a className="back" href="/mrd/inkling">← MRD Next Steps</a>
      <h1>{name}: {COUNTRY[country]}</h1>
      <p className="answer">
        {qs.length} questions. Inkling 2 Mini did the research and Claude Opus gave each answer from it, for ${d.cost.toFixed(2)}
        {d.alone_cost ? <> (Claude alone: ${d.alone_cost.toFixed(2)})</> : null}.{' '}
        {d.compared_with === null ? <>
          There is no Claude-alone run for {COUNTRY[country]} to compare with; this country was run once with the full method. The
          reference shown is Cornell&apos;s own coding ({isHist ? '2020' : '2023'}). {changed} answers {test === 'update' ? 'change from 2023 to 2026' : 'change between 2000 and 2015'}.
        </> : isHist ? <>
          Same answer as {other} on <b>{dateSame} of {dateTotal}</b> date-answers (each question on {qs[0]?.ours_dates?.length} dates).
        </> : test === 'dossier' ? <>
          Same answer as Cornell&apos;s coders on <b>{qs.length - differ.length} of {qs.length}</b>. Claude alone, doing all the research
          itself: <b>{aloneSame} of {qs.length}</b>.
        </> : <>
          Same 2026 answer as {other} on <b>{qs.length - differ.length} of {qs.length}</b>.
        </>}
      </p>
      {test === 'dossier' && <p className="note">About 80% is the most any model reached against the coders: most of the remaining differences are answers every model gave differently, and some may be the coders&apos; mistakes.</p>}

      {differ.length > 0 && <>
        <h2>Where the answers differ ({differ.length})</h2>
        {differ.map(r => <Q key={r.id} r={r} test={test} other={other} />)}
      </>}
      <h2>{differ.length > 0 ? `The other ${rest.length} questions` : 'Every question'}</h2>
      {rest.map(r => <Q key={r.id} r={r} test={test} other={other} />)}
    </main>
  )
}

function Q({ r, test, other }: { r: Row; test: string; other: string }) {
  const impl = (a?: string | null, i?: string | null) => a ? `${a}${i ? ` · ${i}` : ''}` : '—'
  return (
    <section className="q" id={`q${r.id}`}>
      <div className="topic">{r.topic} · question {r.id}</div>
      <div className="text">{r.question}</div>
      {test === 'history' ? (
        <table className="dates">
          <thead><tr><th>Date</th><th>Inkling + Opus</th>{r.key_dates && <th>{other}</th>}</tr></thead>
          <tbody>
            {(r.ours_dates || []).map((x, i) => {
              const k = r.key_dates?.[i]
              return <tr key={x.date}><td>{x.date}</td><td className={k && k.answer !== x.answer ? 'differs' : ''}>{x.answer}</td>{r.key_dates && <td>{k?.answer ?? '—'}</td>}</tr>
            })}
            {r.start && <tr className="ref"><td>2020</td><td colSpan={r.key_dates ? 2 : 1}>{r.start} (Cornell)</td></tr>}
          </tbody>
        </table>
      ) : (
        <dl>
          {test === 'update' && <><dt>2023, Cornell</dt><dd>{r.start ?? '—'}</dd></>}
          <dt>{test === 'update' ? '2026, Inkling + Opus' : 'Inkling + Opus'}</dt>
          <dd className={r.same === false ? 'differs' : ''}>{impl(r.ours, r.ours_impl)}</dd>
          {r.key !== undefined && r.key !== null && <><dt>{test === 'update' ? `2026, ${other}` : other}</dt><dd>{impl(r.key, r.key_impl)}</dd></>}
          {test === 'dossier' && <><dt>Claude alone</dt><dd className={r.alone && r.key && r.alone !== r.key ? 'differs' : ''}>{impl(r.alone, r.alone_impl)}</dd></>}
        </dl>
      )}
      <details>
        <summary>Reasoning and laws</summary>
        {r.reason && <p>{r.reason}</p>}
        {r.change && <p>{r.change}</p>}
        {r.sources.length > 0 && (
          <ul>
            {r.sources.map((s, i) => <li key={i}>{s.url ? <a href={s.url} target="_blank" rel="noreferrer">{s.name}</a> : s.name}{s.note ? `: ${s.note}` : ''}</li>)}
          </ul>
        )}
        {r.missing && <p className="note">Still missing: {r.missing}</p>}
      </details>
    </section>
  )
}
