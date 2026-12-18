import * as I from './Icons'

// Every account, post, place and outlet below is invented.

type Who = { name: string; handle: string; time: string; color: string; initials: string }

const dana: Who = { name: 'Dana Okafor', handle: 'danaokafor', time: '1h', color: '#d9a441', initials: 'DO' }
const scanner: Who = { name: 'Marlow Scanner', handle: 'marlowscanner', time: '4m', color: '#3f6f8f', initials: 'MS' }
const priya: Who = { name: 'Priya Raman', handle: 'priyabuilds', time: '12m', color: '#7b9a5b', initials: 'PR' }
const theo: Who = { name: 'Theo Lindqvist', handle: 'theol', time: '2h', color: '#b5654a', initials: 'TL' }
const insider: Who = { name: 'Marlow Insider', handle: 'marlowinsider', time: '25m', color: '#5d6b78', initials: 'MI' }
const rick: Who = { name: 'Rick Dorsey', handle: 'realtalkrick', time: '38m', color: '#8a6d5a', initials: 'RD' }

function Actions({ counts }: { counts: [string, string, string, string] }) {
  return (
    <div className="x-actions">
      <span><I.Reply />{counts[0]}</span>
      <span><I.Repost />{counts[1]}</span>
      <span><I.Like />{counts[2]}</span>
      <span><I.Views />{counts[3]}</span>
      <span className="x-actions-end"><I.Bookmark /><I.Share /></span>
    </div>
  )
}

function Post({ who, children, extra, counts, dim }: { who: Who; children: React.ReactNode; extra?: React.ReactNode; counts: [string, string, string, string]; dim?: boolean }) {
  return (
    <article className={dim ? 'x-post x-post-dim' : 'x-post'}>
      <div className="x-av" style={{ background: who.color }}>{who.initials}</div>
      <div className="x-main">
        <div className="x-head">
          <b>{who.name}</b>
          <span>@{who.handle} · {who.time}</span>
          <span className="x-more"><I.More /></span>
        </div>
        <div className="x-text">{children}</div>
        {extra}
        <Actions counts={counts} />
      </div>
    </article>
  )
}

function Tabs() {
  return (
    <div className="x-tabs">
      <span className="on">For you</span>
      <span>Following</span>
    </div>
  )
}

function Muted({ handle, why }: { handle: string; why: string }) {
  return (
    <div className="x-muted-row">
      <div className="cf-muted">
        <I.EyeOff />
        <span className="cf-muted-text">Muted <b>@{handle}</b> · {why}</span>
        <span className="cf-link">Show</span>
      </div>
    </div>
  )
}

function Flag({ kind, word, rest, open }: { kind: 'no' | 'wait' | 'ctx'; word: string; rest: string; open?: boolean }) {
  const icon = kind === 'no' ? <I.Cross /> : kind === 'wait' ? <I.Clock /> : <I.Info />
  return (
    <div className={`cf-flag cf-${kind}`}>
      {icon}
      <span><b>{word}</b> · <span className="cf-flag-rest">{rest}</span></span>
      {open ? <I.ChevronUp /> : <I.Chevron />}
    </div>
  )
}

function Checking() {
  return (
    <div className="cf-checking">
      <span className="cf-spin" aria-hidden="true" />
      <span>Checking this claim…</span>
    </div>
  )
}

function Appear({ pick }: { pick: 'line' | 'dim' | 'gone' }) {
  const opts: { k: 'line' | 'dim' | 'gone'; label: string }[] = [
    { k: 'line', label: 'One line' },
    { k: 'dim', label: 'Dimmed' },
    { k: 'gone', label: 'Gone' },
  ]
  return (
    <div className="cf-appear" role="radiogroup" aria-label="Muted posts appear as">
      {opts.map((o) => (
        <div key={o.k} className={o.k === pick ? 'cf-appear-opt on' : 'cf-appear-opt'} role="radio" aria-checked={o.k === pick}>
          <div className="cf-thumb">
            <i className="t-post" />
            {o.k === 'line' && <i className="t-line" />}
            {o.k === 'dim' && <i className="t-post t-faint" />}
            <i className="t-post" />
            {o.k === 'gone' && <i className="t-post" />}
          </div>
          <span>{o.label}</span>
        </div>
      ))}
    </div>
  )
}

function Screen1() {
  return (
    <div className="x">
      <Tabs />
      <Post who={dana} counts={['14', '3', '212', '4.1K']}>
        Finally finished the bookshelf. Three weekends, one splinter, zero regrets.
      </Post>
      <Post who={scanner} counts={['48', '310', '402', '22K']} extra={<Flag kind="wait" word="Unconfirmed" rest="no reliable outlet reports this yet" />}>
        BREAKING: water main burst on Fifth Street, downtown Marlow is flooding. Avoid the area.
      </Post>
      <Muted handle="realtalkrick" why="hostile, name-calling" />
      <Post who={priya} counts={['9', '27', '133', '6.8K']} extra={<Checking />}>
        Bus ridership in Marlow is up 18% since fares went to zero in March.
      </Post>
      <Post who={theo} counts={['31', '6', '540', '9.2K']}>
        The best part of winter is soup. I will not be taking questions.
      </Post>
    </div>
  )
}

function Screen2() {
  return (
    <div className="x">
      <Post
        who={insider}
        counts={['122', '1.4K', '890', '61K']}
        extra={
          <>
            <Flag kind="no" word="Contradicted" rest="the school district says otherwise" open />
            <div className="cf-check">
              <p className="cf-claim">The claim: all Marlow public schools close Monday.</p>
              <p className="cf-verdict">The school district says every school is open Monday as usual. Two local outlets report the same; none report a closure.</p>
              <ul className="cf-sources">
                <li><b>Marlow Unified School District</b><span className="cf-src-h">Schools open as usual Monday</span><span className="cf-src-t">district website · 2h</span></li>
                <li><b>Harbor Wire</b><span className="cf-src-h">No school closures planned in Marlow, officials say</span><span className="cf-src-t">news wire · 1h</span></li>
                <li><b>Marlow Daily Ledger</b><span className="cf-src-h">Flu cases in county schools below last winter&rsquo;s level</span><span className="cf-src-t">local paper · 5h</span></li>
              </ul>
              <div className="cf-check-foot">
                <span>Checked 6 minutes ago</span>
                <span className="cf-link">Wrong? Tell us</span>
              </div>
            </div>
          </>
        }
      >
        Marlow is closing ALL public schools Monday because of the flu outbreak. Share before they delete this.
      </Post>
    </div>
  )
}

function Screen3() {
  return (
    <div className="x">
      <div className="cf-opened-bar">
        <span><I.EyeOff /> Muted for <b>hostile, name-calling</b></span>
        <span className="cf-link">Hide again</span>
      </div>
      <Post who={rick} counts={['211', '64', '389', '18K']}>
        @MarlowCouncil you absolute clowns. Not one of you could run a lemonade stand. Resign, every last one of you.
      </Post>
      <div className="cf-choices">
        <div className="cf-choice"><I.Eye /><div><b>Show posts like this</b><span>Stop muting name-calling</span></div></div>
        <div className="cf-choice"><I.UserCheck /><div><b>Always show @realtalkrick</b><span>Adds him to People I trust</span></div></div>
        <div className="cf-choice"><I.Mute /><div><b>Mute posts about the city council</b><span>Adds it to Topics that upset me</span></div></div>
      </div>
      <div className="cf-appear-wrap">
        <p>Muted posts appear as</p>
        <Appear pick="line" />
      </div>
    </div>
  )
}

function Screen4() {
  return (
    <div className="br">
      <div className="br-bar">
        <span className="br-dots"><i /><i /><i /></span>
        <span className="br-url">x.com/home</span>
        <span className="br-ext"><I.Mark /></span>
      </div>
      <div className="br-page">
        <div className="br-behind" aria-hidden="true">
          <Post who={dana} counts={['14', '3', '212', '4.1K']}>Finally finished the bookshelf. Three weekends, one splinter, zero regrets.</Post>
          <Muted handle="realtalkrick" why="hostile, name-calling" />
          <Post who={theo} counts={['31', '6', '540', '9.2K']}>The best part of winter is soup. I will not be taking questions.</Post>
          <Post who={priya} counts={['9', '27', '133', '6.8K']}>Bus ridership in Marlow is up 18% since fares went to zero in March.</Post>
        </div>
        <div className="pop">
          <div className="pop-head">
            <b>Calm Filter</b>
            <span>12 muted, 2 flagged today</span>
          </div>
          <div className="pop-row">
            <div><b>Check news claims</b><span>Marks claims that don&rsquo;t hold up</span></div>
            <span className="sw on" role="switch" aria-checked="true" />
          </div>
          <div className="pop-row">
            <div><b>Mute inflammatory posts</b><span>Written to make you angry</span></div>
            <span className="sw on" role="switch" aria-checked="true" />
          </div>
          <div className="pop-block">
            <b>Muted posts appear as</b>
            <div className="pop-seg"><span className="on">One line</span><span>Dimmed</span><span>Gone</span></div>
          </div>
          <div className="pop-block">
            <b>Topics that upset me</b>
            <div className="pop-chips">
              <span className="chip">City council<I.X /></span>
              <span className="chip">Crypto<I.X /></span>
              <span className="chip chip-add"><I.Plus />Add</span>
            </div>
          </div>
          <div className="pop-block">
            <b>People I trust</b>
            <ul className="pop-people">
              <li><span>@danaokafor</span><I.X /></li>
              <li><span>@harborwire</span><I.X /></li>
              <li className="pop-add"><I.Plus />Add someone</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  )
}

const SCREENS = [
  {
    id: 'timeline',
    title: 'Your timeline, filter on',
    text: 'Most posts are left alone. A post written to make you angry folds into one line. A news claim that no reliable outlet backs gets one quiet line under it; a new claim reads “Checking…” for a few seconds.',
    mock: <Screen1 />,
  },
  {
    id: 'check',
    title: 'Opening a flag',
    text: 'The claim in one sentence, what reliable sources say, and the sources themselves. You judge; the extension never says “fake”.',
    mock: <Screen2 />,
    after: (
      <dl className="key">
        <div><dt className="cf-no"><I.Cross />Contradicted</dt><dd>Reliable sources say otherwise.</dd></div>
        <div><dt className="cf-wait"><I.Clock />Unconfirmed</dt><dd>No reliable outlet reports it yet, common in the first minutes of breaking news.</dd></div>
        <div><dt className="cf-ctx"><I.Info />Missing context</dt><dd>True but misleading, like an old photo shown as new.</dd></div>
        <div><dt className="key-none">No label</dt><dd>The claim checks out.</dd></div>
      </dl>
    ),
  },
  {
    id: 'muted',
    title: 'A muted post, opened',
    text: 'After Show, the post says why it was muted, and the fixes are right there: let this kind through, trust this person, or mute the whole topic.',
    mock: <Screen3 />,
  },
  {
    id: 'panel',
    title: 'The extension’s panel',
    text: 'Two switches, your topics and your people, and one line on what it did today.',
    mock: <Screen4 />,
  },
]

export default function Page() {
  return (
    <main className="cf">
      <header className="cf-intro">
        <h1>Calm Filter for X</h1>
        <p>Flags news claims that reliable sources contradict or have not reported, and folds away posts written to make you angry. Four screens.</p>
      </header>
      {SCREENS.map((s) => (
        <section key={s.id} className="cf-screen" id={s.id}>
          <div className="cf-copy">
            <h2>{s.title}</h2>
            <p>{s.text}</p>
            {s.after}
          </div>
          <div className="cf-mock">{s.mock}</div>
        </section>
      ))}
      <footer className="cf-foot">A design proposal for Calm Filter 2. Every account, post, place and outlet shown is invented.</footer>
    </main>
  )
}
