import { ImageResponse } from 'next/og'
import { ogFont } from '@/lib/og-fonts'

export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'
export const alt = 'Calm Filter for X: a timeline with one post folded to a line and one news claim marked Unconfirmed'

// Left: the name. Right: a slice of the timeline (520 wide), drawn as on the page.
export default async function OgImage() {
  const semi = await ogFont('inter-tight/InterTight-600.ttf')
  const black = await ogFont('inter-tight/InterTight-900.ttf')
  const row = { display: 'flex', gap: 14, padding: '20px 24px', borderBottom: '1px solid #eff3f4' } as const
  const av = (c: string) => ({ width: 48, height: 48, borderRadius: 24, background: c, flexShrink: 0 }) as const
  const bar = (w: number, c = '#cfd9de') => ({ width: w, height: 12, borderRadius: 6, background: c }) as const
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', background: '#eceff1', fontFamily: 'Tight', color: '#0f1419', padding: 64, gap: 56 }}>
        <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', flex: 1 }}>
          <div style={{ display: 'flex', fontSize: 76, lineHeight: 1, fontWeight: 900, letterSpacing: -2 }}>Calm Filter</div>
          <div style={{ display: 'flex', fontSize: 76, lineHeight: 1.05, fontWeight: 900, letterSpacing: -2, color: '#536471' }}>for X</div>
          <div style={{ display: 'flex', marginTop: 28, fontSize: 28, lineHeight: 1.35, color: '#3a4651', fontWeight: 600 }}>Flags shaky news claims. Folds away posts written to make you angry.</div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', width: 520, alignSelf: 'center', background: '#fff', borderRadius: 20, border: '1px solid #dfe4e8', overflow: 'hidden' }}>
          <div style={row}>
            <div style={av('#d9a441')} />
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, paddingTop: 4 }}><div style={bar(160, '#0f1419')} /><div style={bar(380)} /><div style={bar(300)} /></div>
          </div>
          <div style={row}>
            <div style={av('#3f6f8f')} />
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, paddingTop: 4 }}>
              <div style={bar(180, '#0f1419')} /><div style={bar(390)} /><div style={bar(260)} />
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 6, fontSize: 22, color: '#a15c00' }}>
                <div style={{ display: 'flex', width: 18, height: 18, borderRadius: 9, border: '2.5px solid #a15c00' }} />
                <span style={{ fontWeight: 900 }}>Unconfirmed</span>
                <span style={{ color: '#536471' }}>· no reliable outlet yet</span>
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', padding: '20px 24px', borderBottom: '1px solid #eff3f4' }}>
            <div style={{ display: 'flex', flex: 1, alignItems: 'center', background: '#f7f9f9', borderRadius: 14, padding: '14px 18px', fontSize: 22, color: '#536471' }}>
              <span>Muted · hostile, name-calling</span>
              <span style={{ marginLeft: 'auto', color: '#0f1419', fontWeight: 900 }}>Show</span>
            </div>
          </div>
          <div style={row}>
            <div style={av('#7b9a5b')} />
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, paddingTop: 4 }}><div style={bar(150, '#0f1419')} /><div style={bar(360)} /></div>
          </div>
        </div>
      </div>
    ),
    { ...size, fonts: [{ name: 'Tight', data: semi, weight: 600, style: 'normal' }, { name: 'Tight', data: black, weight: 900, style: 'normal' }] },
  )
}
