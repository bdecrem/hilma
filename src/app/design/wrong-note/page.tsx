import { BackRoomIcon, BackRoomKeys, IndigoIcon, IndigoCloth, ChartIcon, ChartLoop, CHART_BARS } from './art'

type Swatch = { name: string; hex: string }
type Face = { name: string; role: string; sample: string; cls: string }
type Direction = {
  slug: string
  name: string
  tagline: string
  why: string
  Icon: (p: { size: number; id: string }) => React.ReactElement
  Hero: () => React.ReactElement
  palette: Swatch[]
  type: Face[]
}

function BackRoomHero() {
  return (
    <div className="hero br">
      <div className="br-mark">Wrong Note</div>
      <h3 className="br-head">Every blues starts with a wrong note.</h3>
      <p className="br-sub">Blues piano for grown-ups. A year of it, starting with twelve bars in C.</p>
      <span className="br-btn">Join the beta</span>
      <BackRoomKeys />
    </div>
  )
}

function IndigoHero() {
  return (
    <div className="hero in">
      <IndigoCloth />
      <div className="in-text">
        <div className="in-name">wrong note</div>
        <div className="in-stitch" />
        <p className="in-tag">Blues piano, learned by hand.</p>
        <p className="in-sub">Twelve bars in C, then F, then G. A year to make them yours.</p>
        <span className="in-btn">Start with C</span>
      </div>
    </div>
  )
}

function ChartHero() {
  const rows = [0, 1, 2]
  return (
    <div className="hero ch">
      <div className="ch-title">Wrong Note</div>
      <div className="ch-meta">blues in C · medium shuffle</div>
      <div className="ch-chart">
        {rows.map((r) => (
          <div className="ch-row" key={r}>
            {CHART_BARS.slice(r * 4, r * 4 + 4).map((c, i) => (
              <div className="ch-bar" key={i}>
                <span className="ch-chord">{c}</span>
                <span className="ch-slash">/ / / /</span>
              </div>
            ))}
          </div>
        ))}
        <ChartLoop />
      </div>
      <div className="ch-foot">
        <p className="ch-tag">The blues, twelve bars at a time.</p>
        <p className="ch-sub">A year of blues piano for grown-ups. The first chart is in C.</p>
        <span className="ch-btn">Start in C</span>
      </div>
    </div>
  )
}

const DIRECTIONS: Direction[] = [
  {
    slug: 'back-room',
    name: 'Back Room',
    tagline: 'Every blues starts with a wrong note.',
    why: 'The last set of the night, in a room with one lamp. Near-black blue, one brass line, and a single key knocked out of place that catches the light: E flat, the blue note in C. The name is said once, small. The joke is only in the tagline, and the tagline is also true: the blue note is the note that sounds wrong.',
    Icon: BackRoomIcon,
    Hero: BackRoomHero,
    palette: [
      { name: 'After hours', hex: '#0B0D1A' },
      { name: 'Smoke', hex: '#8C90A8' },
      { name: 'Ivory key', hex: '#ECE6D6' },
      { name: 'Brass', hex: '#C9A45C' },
      { name: 'Blue light', hex: '#3F6DFF' },
    ],
    type: [
      { name: 'IM Fell English italic', role: 'Headlines', sample: 'Every blues starts', cls: 'f-fell' },
      { name: 'Barlow Condensed', role: 'Name, labels, body', sample: 'TWELVE BARS IN C', cls: 'f-barlow' },
    ],
  },
  {
    slug: 'indigo',
    name: 'Indigo',
    tagline: 'Blues piano, learned by hand.',
    why: 'The blues came out of cotton country, and indigo was the other crop. Undyed white lines on deep indigo, the edges soft where the dye crept in, and one line that runs into a note. Daylight instead of nightclub; patient, warm, made by hand, which is what a year of practice is.',
    Icon: IndigoIcon,
    Hero: IndigoHero,
    palette: [
      { name: 'Indigo', hex: '#1D2A5C' },
      { name: 'Deep dye', hex: '#121A3D' },
      { name: 'Faded', hex: '#9AA6D0' },
      { name: 'Cotton', hex: '#EBE9E2' },
      { name: 'Madder thread', hex: '#C0553A' },
    ],
    type: [
      { name: 'Bowlby One', role: 'Name and headlines', sample: 'wrong note', cls: 'f-bowlby' },
      { name: 'DM Sans', role: 'Body and buttons', sample: 'Twelve bars in C, then F.', cls: 'f-dmsans' },
    ],
  },
  {
    slug: 'chart',
    name: 'Chart',
    tagline: 'The blues, twelve bars at a time.',
    why: 'The sheet on the music stand at a session: chord names in a quick hand, four slashes to a bar, and one bar circled in blue pencil by whoever is teaching you. It is the closest of the three to the app itself, where the bars of a chart light up as you play them.',
    Icon: ChartIcon,
    Hero: ChartHero,
    palette: [
      { name: 'Chart paper', hex: '#F4F4F0' },
      { name: 'Ink', hex: '#17181C' },
      { name: 'Slash grey', hex: '#A3A5AB' },
      { name: 'Blue pencil', hex: '#2350D8' },
    ],
    type: [
      { name: 'Permanent Marker', role: 'Name on the chart', sample: 'Wrong Note', cls: 'f-marker' },
      { name: 'Patrick Hand', role: 'Chord names', sample: 'C7  F7  G7', cls: 'f-hand' },
      { name: 'Inter Tight', role: 'Everything you read', sample: 'Start in C', cls: 'f-tight' },
    ],
  },
]

export default function Page() {
  return (
    <main className="wn">
      <header className="wn-top">
        <h1>Wrong Note</h1>
        <p>Three directions for the blues piano app. Each has an icon, the top of the landing page on a phone, a palette and its type. I&rsquo;d go with Back Room.</p>
        <p className="wn-doc">The year-one curriculum: <a href="/design/wrong-note/curriculum.md">curriculum.md</a></p>
      </header>

      {DIRECTIONS.map((d) => (
        <section className="wn-dir" id={d.slug} key={d.slug}>
          <div className="wn-head">
            <h2>{d.name}</h2>
            <p className="wn-tagline">{d.tagline}</p>
          </div>
          <div className="wn-grid">
            <div className="wn-icons">
              <div className="wn-icon-big"><d.Icon size={176} id={`${d.slug}-big`} /></div>
              <div className="wn-springboard">
                <div className="wn-app"><div className="wn-icon-small"><d.Icon size={60} id={`${d.slug}-sm`} /></div><span>Wrong Note</span></div>
              </div>
            </div>
            <div className="wn-phone-slot">
              <div className="wn-phone"><d.Hero /></div>
            </div>
            <div className="wn-notes">
              <p className="wn-why">{d.why}</p>
              <ul className="wn-palette">
                {d.palette.map((s) => (
                  <li key={s.hex}><span className="wn-chip" style={{ background: s.hex }} /><span className="wn-chip-name">{s.name}</span><span className="wn-chip-hex">{s.hex}</span></li>
                ))}
              </ul>
              <ul className="wn-type">
                {d.type.map((t) => (
                  <li key={t.name}><span className={`wn-sample ${t.cls}`}>{t.sample}</span><span className="wn-face">{t.name}<em>{t.role}</em></span></li>
                ))}
              </ul>
            </div>
          </div>
        </section>
      ))}
    </main>
  )
}
