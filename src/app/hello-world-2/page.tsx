import Blast from './Blast';
import Names from './Names';
import Trial from './Trial';

const BUILT_ON = '4 December 2026';

// Layout math (portrait phone, 390 wide): one centred column, max 36ch.
// Stack top to bottom: eyebrow (0.8rem) · 1.25rem gap · heading · 1.5rem gap ·
// serif line · 2rem gap · 1px rule 3rem wide · 2rem gap · the paragraph.
// Everything is centred with flex; the footer sits 1.25rem above the safe area and holds
// all the small print: when and how it was built, who built it, the tap hint, the tally
// (on a phone two lines of 0.75rem and the tally: about 3.6rem, so the column keeps 6rem).
const css = `
.hw2 { font-family: var(--font-inter-tight), system-ui, sans-serif; }
.hw2-serif { font-family: var(--font-instrument-serif), Georgia, serif; }
@keyframes hw2-rise { from { opacity: 0; transform: translateY(14px); } to { opacity: 1; transform: none; } }
.hw2 > * { animation: hw2-rise 0.7s cubic-bezier(.2,.7,.2,1) both; }
.hw2 > :nth-child(1) { animation-delay: 0.05s }
.hw2 > :nth-child(2) { animation-delay: 0.15s }
.hw2 > :nth-child(3) { animation-delay: 0.3s }
.hw2 > :nth-child(4) { animation-delay: 0.42s }
.hw2 > :nth-child(5) { animation-delay: 0.52s }
.hw2 > :nth-child(6) { animation-delay: 0.6s }
.hw2 > footer { animation-delay: 0.8s }
@media (prefers-reduced-motion: reduce) { .hw2 > * { animation: none } }
.hw2-link { color: #1a1714; text-decoration: none; border-bottom: 2px solid #b8552c; padding-bottom: 2px; transition: color .15s }
.hw2-link:hover { color: #b8552c }
.hw2 footer .hw2-link { color: #5a524a; border-bottom-width: 1px; padding-bottom: 1px }
.hw2 footer .hw2-link:hover { color: #b8552c }
.hw2-names { font: inherit; color: inherit; background: none; border: 0; padding: 0; margin: 0; cursor: pointer; -webkit-tap-highlight-color: transparent; touch-action: manipulation }
.hw2-names:focus-visible { outline: 2px solid #b8552c; outline-offset: 6px; border-radius: 4px }
.hw2-names span { display: inline-block }
@keyframes hw2-from-right { from { opacity: 0; transform: translateX(1.1em) } to { opacity: 1; transform: none } }
@keyframes hw2-from-left { from { opacity: 0; transform: translateX(-1.1em) } to { opacity: 1; transform: none } }
.hw2-names .hw2-from-right { animation: hw2-from-right .32s cubic-bezier(.2,.7,.2,1) both }
.hw2-names .hw2-from-left { animation: hw2-from-left .32s cubic-bezier(.2,.7,.2,1) both }
@media (prefers-reduced-motion: reduce) { .hw2-names span { animation: none !important } }
.hw2-tally { display: block; min-height: 1.2em; margin-top: 0.4rem; font-size: 0.7rem; letter-spacing: 0.02em; text-transform: none; font-variant-numeric: tabular-nums; }
.hw2-tally b { font-weight: 600; color: #5a524a; }
`;

export default function HelloWorld2Page() {
  return (
    <main
      className="hw2"
      style={{
        position: 'relative',
        minHeight: '100dvh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        background:
          'radial-gradient(120% 80% at 50% 0%, #fff1dc 0%, #fff6ea 55%, #fdf0e3 100%)',
        color: '#1a1714',
        padding:
          'calc(env(safe-area-inset-top) + 2rem) calc(env(safe-area-inset-right) + 1.5rem) calc(env(safe-area-inset-bottom) + 6rem) calc(env(safe-area-inset-left) + 1.5rem)',
        textAlign: 'center',
      }}
    >
      <style dangerouslySetInnerHTML={{ __html: css }} />
      <Blast />
      <p
        style={{
          margin: '0 0 1.25rem',
          fontSize: '0.8rem',
          letterSpacing: '0.2em',
          textTransform: 'uppercase',
          color: '#b8552c',
          fontWeight: 600,
        }}
      >
        A page by Strays
      </p>
      <h1
        style={{
          margin: '0 0 1.5rem',
          fontSize: 'clamp(3.5rem, 15vw, 9.5rem)',
          fontWeight: 900,
          lineHeight: 0.95,
          letterSpacing: '-0.04em',
          maxWidth: '8ch',
        }}
      >
        Hello,
        <br />
        world.
      </h1>
      <p
        className="hw2-serif"
        style={{
          margin: '0 0 2rem',
          fontStyle: 'italic',
          fontSize: 'clamp(1.75rem, 6.5vw, 3rem)',
          lineHeight: 1.15,
          color: '#b8552c',
        }}
      >
        for <Names />
      </p>
      <span aria-hidden style={{ display: 'block', width: '3rem', height: 1, background: '#d9c6b2', marginBottom: '2rem' }} />
      <p
        style={{
          margin: 0,
          maxWidth: '30ch',
          fontSize: 'clamp(1rem, 2.6vw, 1.2rem)',
          lineHeight: 1.5,
          color: '#5a524a',
        }}
      >
        The oldest program there is, as a web page. Asked for in Discord, built on a Mac mini,
        shipped in minutes.
      </p>
      <footer
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 'calc(env(safe-area-inset-bottom) + 1.25rem)',
          padding: '0 1.25rem',
          lineHeight: 1.7,
          textAlign: 'center',
          fontSize: '0.75rem',
          letterSpacing: '0.1em',
          textTransform: 'uppercase',
          color: '#a89e94',
        }}
      >
        built {BUILT_ON} from a phone
        <br />
        <a className="hw2-link" href="/hello-strays">
          Who built this?
        </a>
        <span data-hw2-hint hidden>
          {' '}
          &middot; tap anywhere
        </span>
        <Trial />
      </footer>
    </main>
  );
}
