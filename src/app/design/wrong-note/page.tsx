import { ChordChartMock, PianoRollMock, BothMock, GhostKeysMock } from './play-ui'
import { handSvg, type HandOptions } from '@/lib/wrongnote/hand'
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

const PLAY = [
  { title: '1. The chord chart.', Mock: ChordChartMock, text: 'The whole song on one screen, four bars to a row, and it never moves. The bar you are in lights up, and its four dots light one by one with the click; on the fourth, the light jumps to the next bar. Four dots mean hit the chord on every beat, one long bar means play it once and hold. The app hears you over MIDI and marks a chord that came in early or late.' },
  { title: '2. The melody.', Mock: PianoRollMock, text: 'Like a MIDI clip in Ableton: each note is a bar, higher notes sit higher, longer notes are longer, and time runs left to right under a moving line. The same layout as written music, so reading the staff comes easier later.' },
  { title: '3. Both at once.', Mock: BothMock, text: 'From lesson 4, chords in the left hand and melody in the right. The melody strip sits right under the chord rows and one line sweeps through both, so you follow one thing. Around month 4 the strip turns into treble-clef notation.' },
  { title: '4. The keys.', Mock: GhostKeysMock, text: 'A keyboard along the bottom. The next chord glows faintly before it is due; keys you get right turn green, wrong ones red. The glow is training wheels: on, only when you hesitate, or off for songs you know.' },
]


type HandCase = { title: string; text: string; o: HandOptions }
const HAND_CASES: HandCase[] = [
  { title: 'At rest.', text: 'The right hand over the keys, fingers numbered 1 to 5.', o: {} },
  { title: 'Finger 3 down, 4 next.', text: 'The finger you play turns brass; the one after it is outlined in blue.', o: { down: 3, next: 4 } },
  { title: 'Thumb tucked.', text: 'The thumb passes under the palm: a dashed thumb where it goes, the number in brass.', o: { tuck: true, down: 1 } },
  { title: 'Left hand, finger 2 down.', text: 'The same drawing, mirrored. The numbers stay upright.', o: { right: false, down: 2 } },
]
const HAND_STYLES = [
  { style: 'ink' as const, name: 'Ink', text: 'A dark hand drawn with a brush in the label colour, for the play screen.' },
  { style: 'woodcut' as const, name: 'Woodcut', text: 'A bone hand cut like the song covers, for teaching pages and the course map.' },
]

function Hand({ o, seed }: { o: HandOptions; seed: number }) {
  return <div className="hd-svg" dangerouslySetInnerHTML={{ __html: handSvg({ ...o, seed }) }} />
}

export default function Page() {
  return (
    <main className="wn">
      <header className="wn-top">
        <h1>Wrong Note</h1>
        <p>Three directions for the blues piano app. Each has an icon, the top of the landing page on a phone, a palette and its type. We&rsquo;re going with Back Room.</p>
        <p className="wn-doc">The year-one curriculum: <a href="/design/wrong-note/curriculum.md">curriculum.md</a>. How the screen looks while you play: <a href="#play">the play screen</a>. The hand that shows the fingering: <a href="#hand">the hand</a>.</p>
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

      <section className="wn-dir pl" id="play">
        <div className="wn-head">
          <h2>The play screen</h2>
          <p className="wn-tagline">What you see in the first chapters while you play the MIDI keyboard, in Back Room&rsquo;s colours.</p>
        </div>
        <div className="pl-grid">
          {PLAY.map((p) => (
            <figure className="pl-item" key={p.title}>
              <p.Mock />
              <figcaption><strong>{p.title}</strong> {p.text}</figcaption>
            </figure>
          ))}
        </div>
      </section>

      <section className="wn-dir hd" id="hand">
        <div className="wn-head">
          <h2>The hand</h2>
          <p className="wn-tagline">A drawn piano hand that shows which finger plays, in two styles.</p>
        </div>
        {HAND_STYLES.map((st, si) => (
          <div className="hd-style" key={st.style}>
            <p className="hd-style-name"><strong>{st.name}.</strong> {st.text}</p>
            <div className="hd-grid">
              {HAND_CASES.map((c, ci) => (
                <figure className="hd-item" key={c.title}>
                  <Hand o={{ ...c.o, style: st.style }} seed={100 + si * 10 + ci} />
                  <figcaption><strong>{c.title}</strong> {c.text}</figcaption>
                </figure>
              ))}
            </div>
            <div className="hd-small">
              <div className="hd-small-row">
                {[120, 80, 64].map((w, wi) => (
                  <div key={w} style={{ width: w }}><Hand o={{ style: st.style, small: true, down: 3, next: 4 }} seed={200 + si * 10 + wi} /></div>
                ))}
              </div>
              <p className="hd-small-text">Small, at 120, 80 and 64 pixels wide: heavier lines, no wrinkles, bigger numbers.</p>
            </div>
          </div>
        ))}
        <p className="hd-files">Every state as an SVG file, 240 by 200: <a href="/design/wrong-note/hand/index.html">the list of files</a>. They are drawn by <code>src/lib/wrongnote/hand.ts</code>; <code>scripts/wrongnote/hand-export.ts</code> writes them again.</p>
      </section>
    </main>
  )
}
