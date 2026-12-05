import Blast from './Blast';
import Trial from './Trial';

const BUILT_ON = '4 December 2026';

// Layout math (portrait phone, 390 wide): one centred column, max 36ch.
// Stack top to bottom: eyebrow (0.8rem) · 1.25rem gap · heading · 1.5rem gap ·
// serif line · 2rem gap · 1px rule 3rem wide · 2rem gap · meta + link.
// Everything is centred with flex; the footer sits 1.25rem above the safe area.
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
          'calc(env(safe-area-inset-top) + 2rem) calc(env(safe-area-inset-right) + 1.5rem) calc(env(safe-area-inset-bottom) + 4rem) calc(env(safe-area-inset-left) + 1.5rem)',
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
        for Bart &amp; Luke
      </p>
      <span aria-hidden style={{ display: 'block', width: '3rem', height: 1, background: '#d9c6b2', marginBottom: '2rem' }} />
      <p
        style={{
          margin: '0 0 1.5rem',
          maxWidth: '30ch',
          fontSize: 'clamp(1rem, 2.6vw, 1.2rem)',
          lineHeight: 1.5,
          color: '#5a524a',
        }}
      >
        The oldest program there is, as a web page. Asked for in Discord, built on a Mac mini,
        shipped in minutes.
      </p>
      <p style={{ margin: 0, fontSize: '0.9rem', color: '#8a8078' }}>
        Built {BUILT_ON} &middot;{' '}
        <a className="hw2-link" href="/hello-strays">
          Who built this?
        </a>
      </p>
      <footer
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 'calc(env(safe-area-inset-bottom) + 1.25rem)',
          textAlign: 'center',
          fontSize: '0.75rem',
          letterSpacing: '0.1em',
          textTransform: 'uppercase',
          color: '#a89e94',
        }}
      >
        built from a phone
        <span data-hw2-hint hidden>
          {' '}
          &middot; tap anywhere
        </span>
        <Trial />
      </footer>
    </main>
  );
}
