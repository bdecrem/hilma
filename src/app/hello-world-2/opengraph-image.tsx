import { ImageResponse } from 'next/og';
import { ogFont } from '@/lib/og-fonts';

export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';
export const alt = 'Hello, world. For Bart & Luke';

export default async function OgImage() {
  const black = await ogFont('inter-tight/InterTight-900.ttf');
  const semi = await ogFont('inter-tight/InterTight-600.ttf');
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'linear-gradient(180deg, #fff1dc 0%, #fff6ea 60%, #fdf0e3 100%)',
          fontFamily: 'Inter Tight',
        }}
      >
        <div style={{ display: 'flex', fontSize: 26, fontWeight: 600, letterSpacing: '0.2em', color: '#b8552c', marginBottom: 20 }}>
          A PAGE BY STRAYS
        </div>
        <div style={{ display: 'flex', fontSize: 168, fontWeight: 900, letterSpacing: '-0.04em', lineHeight: 0.95, color: '#1a1714' }}>
          Hello, world.
        </div>
        <div style={{ display: 'flex', marginTop: 28, fontSize: 56, fontWeight: 600, color: '#b8552c' }}>
          for Bart &amp; Luke
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: 'Inter Tight', data: black, weight: 900, style: 'normal' },
        { name: 'Inter Tight', data: semi, weight: 600, style: 'normal' },
      ],
    }
  );
}
