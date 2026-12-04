import { ImageResponse } from 'next/og';
import { ogFont } from '@/lib/og-fonts';
import { COLORS, DUST, FRAMES, INK, TEXT } from './sprite';

export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';
export const alt = 'Hello, world. For Bart & Luke. A little pixel runner carries the words "bart was here".';

// The page's runner, frozen mid-stride under the words. One sprite pixel = PX image pixels.
const PX = 8;

// 5-row pixel letters for the eight glyphs in "bart was here".
const GLYPHS: Record<string, string[]> = {
  b: ['xx.', 'x.x', 'xx.', 'x.x', 'xx.'],
  a: ['.x.', 'x.x', 'xxx', 'x.x', 'x.x'],
  r: ['xx.', 'x.x', 'xx.', 'x.x', 'x.x'],
  t: ['xxx', '.x.', '.x.', '.x.', '.x.'],
  w: ['x...x', 'x...x', 'x.x.x', 'x.x.x', '.x.x.'],
  s: ['.xx', 'x..', '.x.', '..x', 'xx.'],
  h: ['x.x', 'x.x', 'xxx', 'x.x', 'x.x'],
  e: ['xxx', 'x..', 'xx.', 'x..', 'xxx'],
  ' ': ['..', '..', '..', '..', '..'],
};

function Pixels({ rows, color }: { rows: string[]; color: (ch: string) => string | null }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column' }}>
      {rows.map((row, r) => (
        <div key={r} style={{ display: 'flex' }}>
          {row.split('').map((ch, c) => (
            <div key={c} style={{ width: PX, height: PX, background: color(ch) ?? 'transparent' }} />
          ))}
        </div>
      ))}
    </div>
  );
}

// Layout math, 1200 × 630. Words: eyebrow 31 + 20 + heading 160 + 28 + dedication 67 = 306,
// centred in the top 470 (paddingBottom 160) → 82 to 388. Runner strip: 96 tall (12 rows × 8),
// 70 above the bottom edge → 464 to 560. Margins: 82 above, 76 between, 70 below.
// Strip width: letters 51 px + gap 4 + sprite 9 = 64 px × 8 = 512, centred.
export default async function OgImage() {
  const black = await ogFont('inter-tight/InterTight-900.ttf');
  const semi = await ogFont('inter-tight/InterTight-600.ttf');
  return new ImageResponse(
    (
      <div
        style={{
          position: 'relative',
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          paddingBottom: 160,
          background: 'linear-gradient(180deg, #fff1dc 0%, #fff6ea 60%, #fdf0e3 100%)',
          fontFamily: 'Inter Tight',
        }}
      >
        <div style={{ display: 'flex', fontSize: 26, fontWeight: 600, letterSpacing: '0.2em', color: '#b8552c', marginBottom: 20 }}>
          A PAGE BY STRAYS
        </div>
        <div style={{ display: 'flex', fontSize: 168, fontWeight: 900, letterSpacing: '-0.04em', lineHeight: 0.95, color: INK }}>
          Hello, world.
        </div>
        <div style={{ display: 'flex', marginTop: 28, fontSize: 56, fontWeight: 600, color: '#b8552c' }}>
          for Bart &amp; Luke
        </div>

        <div
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 70,
            height: 12 * PX,
            display: 'flex',
            alignItems: 'flex-end',
            justifyContent: 'center',
          }}
        >
          {TEXT.split('').map((ch, i) => {
            // The same wave the page uses, so the letters bob behind the runner.
            const dy = Math.round(Math.sin(i * 0.7));
            return (
              <div key={i} style={{ display: 'flex', marginRight: PX, marginBottom: (2 - dy) * PX }}>
                <Pixels rows={GLYPHS[ch]} color={(c) => (c === 'x' ? INK : null)} />
              </div>
            );
          })}
          <div style={{ display: 'flex', alignItems: 'flex-end', marginLeft: 3 * PX }}>
            <Pixels rows={['.x', 'x.', '..']} color={(c) => (c === 'x' ? DUST : null)} />
            <div style={{ display: 'flex', marginLeft: PX }}>
              <Pixels rows={FRAMES[0]} color={(c) => COLORS[c] ?? null} />
            </div>
          </div>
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
