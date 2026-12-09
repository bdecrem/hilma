import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { TESTS, COUNTRY, load, type Row, type Src, type TestKey } from '../../data'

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
    <main className="wide pairs">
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

const impl = (a?: string | null, i?: string | null) => a ? `${a}${i ? ` · ${i}` : ''}` : '—'
const paras = (t?: string) => (t || '').split(/\n\n+/).filter(Boolean).map((x, i) => <p key={i}>{x}</p>)

function Side({ title, answer, dates, other, change, reason, sources, missing, differs }: {
  title: string; answer?: string; dates?: { date: string; answer: string }[]; other?: { date: string; answer: string }[] | null
  change?: string; reason?: string; sources?: Src[]; missing?: string; differs: boolean
}) {
  return (
    <div className="side">
      <div className="who">{title}</div>
      {dates ? (
        <table className="dates">
          <tbody>
            {dates.map((x, i) => {
              const o = other?.[i]
              return <tr key={x.date}><td>{x.date}</td><td className={o && o.answer !== x.answer ? 'differs' : ''}>{x.answer}</td></tr>
            })}
          </tbody>
        </table>
      ) : <div className={`ans${differs ? ' differs' : ''}`}>{answer}</div>}
      {change && <p className="change">{change}</p>}
      {paras(reason)}
      {sources && sources.length > 0 && <>
        <div className="laws">Laws</div>
        <ul>
          {sources.map((s, i) => <li key={i}>{s.url ? <a href={s.url} target="_blank" rel="noreferrer">{s.name}</a> : s.name}{s.note ? `: ${s.note}` : ''}</li>)}
        </ul>
      </>}
      {missing && <p className="note">Still missing: {missing}</p>}
    </div>
  )
}

function Q({ r, test }: { r: Row; test: string; other: string }) {
  const isHist = test === 'history'
  const hasAlone = test === 'dossier' ? r.alone != null : isHist ? !!r.key_dates : r.key != null
  const ref = test === 'dossier' ? impl(r.key, r.key_impl) : r.start
  const refLabel = test === 'dossier' ? "Cornell's coders, 2023" : test === 'update' ? 'Cornell, 2023' : 'Cornell, 2020'
  const aloneAns = test === 'dossier' ? impl(r.alone, r.alone_impl) : impl(r.key, r.key_impl)
  const oursDiff = test === 'dossier' ? r.key != null && r.ours !== r.key : r.same === false
  const aloneDiff = test === 'dossier' ? r.key != null && r.alone != null && r.alone !== r.key : false
  return (
    <section className="q" id={`q${r.id}`}>
      <div className="topic">{r.topic} · question {r.id}</div>
      <div className="text">{r.question}</div>
      {ref && <div className="ref">{refLabel}: {ref}</div>}
      <div className={hasAlone ? 'pair' : 'pair one'}>
        <Side title={test === 'update' ? 'Inkling + Opus, 2026' : 'Inkling + Opus'} answer={impl(r.ours, r.ours_impl)} dates={isHist ? r.ours_dates : undefined}
          other={r.key_dates} change={r.change} reason={r.reason} sources={r.sources} missing={r.missing} differs={oursDiff} />
        {hasAlone && <Side title={test === 'update' ? 'Claude alone, 2026' : 'Claude alone'} answer={aloneAns} dates={isHist ? r.key_dates || undefined : undefined}
          other={r.ours_dates} change={r.alone_change} reason={r.alone_reason} sources={r.alone_sources} differs={aloneDiff} />}
      </div>
    </section>
  )
}
