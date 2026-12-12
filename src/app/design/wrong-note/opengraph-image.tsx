import { ImageResponse } from 'next/og'
import { ogFont } from '@/lib/og-fonts'

export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'
export const alt = 'Wrong Note: three brand directions, Back Room, Indigo and Chart'

// Three panels, one per direction, each drawn from its own palette.
export default async function OgImage() {
  const tight = await ogFont('inter-tight/InterTight-600.ttf')
  const panel = { display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', flex: 1, position: 'relative', padding: '0 40px 44px', overflow: 'hidden' } as const
  const label = { display: 'flex', fontSize: 34, letterSpacing: -0.5 } as const
  const keyW = 62
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', fontFamily: 'Tight' }}>
        <div style={{ ...panel, background: '#0b0d1a', color: '#ece6d6' }}>
          <div style={{ position: 'absolute', left: 0, right: 0, top: 150, height: 5, background: '#b8914a' }} />
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} style={{ position: 'absolute', top: 155, left: -20 + i * (keyW + 4), width: keyW, height: 520, background: '#e4ded0', borderRadius: 4 }} />
          ))}
          {/* Keys C D E F G A from the left; the black key after D (E flat, the blue note) is knocked out of line. */}
          {[0, 3, 4].map((i) => (
            <div key={`b${i}`} style={{ position: 'absolute', top: 155, left: -20 + i * (keyW + 4) + keyW + 2 - 18, width: 36, height: 200, background: '#080a14', borderRadius: 3 }} />
          ))}
          <div style={{ position: 'absolute', top: 155, left: -20 + (keyW + 4) + keyW + 2 - 18, width: 36, height: 200, background: '#05060c', opacity: 0.5, borderRadius: 3 }} />
          <div style={{ position: 'absolute', top: 165, left: -20 + (keyW + 4) + keyW + 2 - 18, width: 36, height: 200, background: '#14182f', border: '2px solid #7d9dff', borderRadius: 3, transform: 'rotate(10deg)', transformOrigin: 'top center', boxShadow: '0 0 18px 6px #3f6dff' }} />
          <div style={{ ...label, position: 'relative', background: '#0b0d1a', padding: '10px 14px', alignSelf: 'flex-start', color: '#c9a45c' }}>Back Room</div>
        </div>
        <div style={{ ...panel, background: '#1d2a5c', color: '#ebe9e2' }}>
          {[24, 104, 300].map((x) => <div key={x} style={{ position: 'absolute', top: 0, left: x, width: 34, height: 400, background: '#ebe9e2' }} />)}
          <div style={{ position: 'absolute', top: 0, left: 228, width: 26, height: 290, background: '#ebe9e2' }} />
          <div style={{ position: 'absolute', top: 262, left: 168, width: 88, height: 62, borderRadius: 999, background: '#ebe9e2', transform: 'rotate(-24deg)' }} />
          <div style={label}>Indigo</div>
        </div>
        <div style={{ ...panel, background: '#f4f4f0', color: '#17181c' }}>
          {[150, 176, 202, 228, 254].map((y) => <div key={y} style={{ position: 'absolute', left: 0, right: 0, top: y, height: 2, background: '#17181c' }} />)}
          <div style={{ position: 'absolute', top: 236, left: 150, width: 34, height: 26, borderRadius: 999, background: '#17181c', transform: 'rotate(-22deg)' }} />
          <div style={{ position: 'absolute', top: 186, left: 236, width: 34, height: 26, borderRadius: 999, background: '#17181c', transform: 'rotate(-22deg)' }} />
          <div style={{ position: 'absolute', top: 160, left: 180, width: 3, height: 86, background: '#17181c' }} />
          <div style={{ position: 'absolute', top: 110, left: 266, width: 3, height: 86, background: '#17181c' }} />
          <div style={{ position: 'absolute', top: 96, left: 196, width: 120, height: 170, borderRadius: 999, border: '6px solid #2350d8', transform: 'rotate(8deg)' }} />
          <div style={label}>Chart</div>
        </div>
      </div>
    ),
    { ...size, fonts: [{ name: 'Tight', data: tight, weight: 600 }] },
  )
}
