import { ImageResponse } from 'next/og'
import { ogFont } from '@/lib/og-fonts'

export const runtime = 'nodejs'
export const alt = 'MRD: the whole project on a budget'
export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'

const PAPER = '#f5f1e8', INK = '#1a1712', MUTE = '#7a7366', BLUE = '#3d3bff'

// the cost per item, Inkmini + Claude against Claude alone (API dollars, from the report)
const BARS = [
  { label: 'New dossier, coding', a: 5, b: 20 },
  { label: 'Update to 2026', a: 11.6, b: 31 },
  { label: 'History to 2000', a: 20.7, b: 38 },
]

export default async function Image() {
  const black = await ogFont('inter-tight/InterTight-900.ttf')
  const semi = await ogFont('inter-tight/InterTight-600.ttf')
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', background: PAPER, color: INK, fontFamily: 'Inter Tight', padding: '64px 72px' }}>
        <div style={{ display: 'flex', fontSize: 26, fontWeight: 600, color: MUTE }}>Migrant Rights Database</div>
        <div style={{ display: 'flex', flexDirection: 'column', marginTop: 20, fontSize: 64, fontWeight: 900, lineHeight: 1.02, letterSpacing: -2 }}>
          <span>A free model researches,</span><span style={{ color: BLUE }}>Claude decides.</span>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', marginTop: 48, gap: 22 }}>
          {BARS.map(r => (
            <div key={r.label} style={{ display: 'flex', alignItems: 'center', fontSize: 24, fontWeight: 600 }}>
              <div style={{ display: 'flex', width: 300, flexShrink: 0, color: MUTE }}>{r.label}</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ display: 'flex', alignItems: 'center' }}><div style={{ display: 'flex', width: r.a * 16, height: 18, background: BLUE }} /><span style={{ marginLeft: 12 }}>${r.a.toFixed(2).replace('.00', '')}</span></div>
                <div style={{ display: 'flex', alignItems: 'center' }}><div style={{ display: 'flex', width: r.b * 16, height: 18, background: '#d8d0bf' }} /><span style={{ marginLeft: 12, color: MUTE }}>${r.b} Claude alone</span></div>
              </div>
            </div>
          ))}
        </div>
      </div>
    ),
    { ...size, fonts: [{ name: 'Inter Tight', data: black, weight: 900 }, { name: 'Inter Tight', data: semi, weight: 600 }] },
  )
}
