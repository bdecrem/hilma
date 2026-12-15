import { GrittyKeys } from '../landing/gritty'
import '../landing/landing.css'

// The knocked-out E flat, as it is on the page and the version on trial, side by side at the same crop.
// Local look only (not linked from anywhere).
export const metadata = { title: 'E flat, two ways', robots: { index: false } }

const CROP = '600 20 300 400' // around the E flat, the tape on C and F in view
export default function EflatCompare() {
  return (
    <main style={{ background: '#0b0d1a', minHeight: '100dvh', padding: '40px 24px', color: '#c9c3b4', fontFamily: 'system-ui, sans-serif' }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 32, maxWidth: 1100, margin: '0 auto' }}>
        {(['lit', 'hole'] as const).map((v) => (
          <figure key={v} style={{ margin: 0 }}>
            <GrittyKeys eflat={v} view={CROP} className="ef-crop" />
            <figcaption style={{ marginTop: 12, fontSize: 15 }}>{v === 'lit' ? 'Now: outlined key in a blue halo' : 'New: an empty socket lit from inside, a plain key with a side and a shadow'}</figcaption>
          </figure>
        ))}
      </div>
      <div style={{ maxWidth: 1100, margin: '56px auto 0', display: 'grid', gap: 24 }}>
        {(['lit', 'hole'] as const).map((v) => <GrittyKeys key={v} eflat={v} className="ef-wide" />)}
      </div>
      <style>{`.ef-crop { display: block; width: 100%; height: auto; } .ef-wide { display: block; width: 100%; height: auto; }`}</style>
    </main>
  )
}
