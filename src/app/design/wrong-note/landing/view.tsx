import { KeyRow } from '../art'
import { GrittyKeys } from './gritty'
import { TipO } from './tip-o'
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

// alt 7 (the gritty look, tipped) is the landing page, at wrongnote.xyz; the other looks stay behind ?alt=1 to 6
// (?alt=0 is the first one, IM Fell italic). Every look is a static page: page.tsx is 7, [alt]/page.tsx the rest,
// and a rewrite in next.config.ts turns ?alt=N into /landing/N.
export function LandingView({ alt }: { alt: string }) {
  const gritty = alt === '6' || alt === '7'
  const tipped = alt === '7'
  const look = alt === '1' || alt === '2' || alt === '3' || alt === '4' || alt === '5' || alt === '6' || alt === '7' ? ` wl-alt${alt}` : ''
  return (
    <main className={`wl${look}`}>
      <section className="wl-hero">
        <span className="wl-mark">Wrong Note</span>
        <div className="wl-hero-text">
          <h1>{tipped ? <>You&rsquo;re already playing the <span className="wl-word">wr<TipO />ng</span> notes.</> : gritty ? <>You&rsquo;re already playing the <span className="wl-word"><span className="wl-nudge">w</span>rong</span> notes.</> : <>You&rsquo;re already playing the wrong notes.</>}</h1>
          <p className="wl-sub">So you&rsquo;re off to a great start. Wrong Note is a Mac app that teaches keyboard beginners to play the blues.</p>
          <a className="wl-btn" href="#beta">Get the beta</a>
        </div>
        {gritty ? <GrittyKeys /> : <WideKeys />}
      </section>

      <section className="wl-one" id="beta">
        <h2>One year. Twenty minutes a day.</h2>
        <p>Real piano lessons, as loose as the blues.</p>
        <a className="wl-btn" href="mailto:">Get the beta</a>
      </section>
    </main>
  )
}
