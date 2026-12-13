import { KeyRow } from '../art'
import { GrittyKeys, InkFilter } from './gritty'
import { PlayBar } from './play'
import './landing.css'

// The keyboard across the bottom of the first screen, drawn 1440 × 420 and cropped from the sides on narrower screens.
// Keys 70 wide with a 4 gap (74 a key), starting on G. Key i is a D when (i + 4) % 7 = 1: i = 4, 11, 18.
// Bend the one after key 11. Its gap is centred at startX + 11 × 74 + 70 + 2 = startX + 886; for x 720, startX = -166.
// 22 keys cover -166 .. 1462.
function WideKeys() {
  return (
    <svg className="wl-keys" viewBox="0 0 1440 420" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      <KeyRow id="wlk" width={1440} height={420} keyW={70} gap={4} startX={-166} firstNote={4} feltY={44} count={22} bentAfter={11} angle={11} drop={24} blackH={236} />
    </svg>
  )
}

export default async function Landing({ searchParams }: { searchParams: Promise<{ alt?: string }> }) {
  // alt 7 (the gritty look, tipped) is the landing page, at wrongnote.xyz; the other looks stay behind ?alt=1 to 6.
  const { alt = '7' } = await searchParams
  const gritty = alt === '6' || alt === '7'
  const tipped = alt === '7'
  const look = alt === '1' || alt === '2' || alt === '3' || alt === '4' || alt === '5' || alt === '6' || alt === '7' ? ` wl-alt${alt}` : ''
  return (
    <main className={`wl${look}`}>
      <section className="wl-hero">
        <div className="wl-top">
          <span className="wl-mark">Wrong Note</span>
          {gritty && <PlayBar />}
        </div>
        <div className="wl-hero-text">
          {gritty && <InkFilter />}
          <h1>{tipped ? <>You&rsquo;re already playing the <span className="wl-word">wr<span className="wl-tip">o</span>ng</span> notes.</> : gritty ? <>You&rsquo;re already playing the <span className="wl-word"><span className="wl-nudge">w</span>rong</span> notes.</> : <>You&rsquo;re already playing the wrong notes.</>}</h1>
          <p className="wl-sub">So you&rsquo;re off to a great start. Wrong Note is a Mac app that teaches keyboard beginners to play the blues.</p>
          <a className="wl-btn" href="#beta">Get the beta</a>
        </div>
        {gritty ? <GrittyKeys /> : <WideKeys />}
        {/* The whole keyboard is one control: play.tsx plays the wrong note, then the record. */}
        {gritty && <button type="button" id="wl-press" className="wl-press" aria-label="Play the piano" />}
      </section>

      <section className="wl-one" id="beta">
        <h2>One year. Twenty minutes a day.</h2>
        <p>Real piano lessons, as loose as the blues.</p>
        <a className="wl-btn" href="mailto:">Get the beta</a>
      </section>
    </main>
  )
}
