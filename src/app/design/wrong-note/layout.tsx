import type { Metadata, Viewport } from 'next'
import localFont from 'next/font/local'
import './wrong-note.css'

// Back Room: Barlow Condensed + IM Fell English italic.
// Indigo: Bowlby One + DM Sans.
// Chart: Permanent Marker + Patrick Hand + Inter Tight.
// The page around them uses Inter Tight.
const barlow = localFont({ src: [{ path: '../../../fonts/barlow-condensed/BarlowCondensed-500.woff2', weight: '500' }, { path: '../../../fonts/barlow-condensed/BarlowCondensed-600.woff2', weight: '600' }, { path: '../../../fonts/barlow-condensed/BarlowCondensed-700.woff2', weight: '700' }], variable: '--f-br-cond', preload: false })
const fell = localFont({ src: [{ path: '../../../fonts/im-fell-english/IMFellEnglish-400.woff2', weight: '400', style: 'normal' }, { path: '../../../fonts/im-fell-english/IMFellEnglish-400-Italic.woff2', weight: '400', style: 'italic' }], variable: '--f-br-fell', preload: false })
const bowlby = localFont({ src: '../../../fonts/bowlby-one/BowlbyOne-400.woff2', weight: '400', variable: '--f-in-display', preload: false })
const dmsans = localFont({ src: [{ path: '../../../fonts/dm-sans/DMSans.woff2', style: 'normal' }, { path: '../../../fonts/dm-sans/DMSans-Italic.woff2', style: 'italic' }], weight: '100 1000', variable: '--f-in-sans', preload: false })
const marker = localFont({ src: '../../../fonts/permanent-marker/PermanentMarker-400.woff2', weight: '400', variable: '--f-ch-marker', preload: false })
const patrick = localFont({ src: '../../../fonts/patrick-hand/PatrickHand-400.woff2', weight: '400', variable: '--f-ch-hand', preload: false })
const tight = localFont({ src: '../../../fonts/inter-tight/InterTight.woff2', weight: '100 900', variable: '--f-tight', preload: false })

const DESCRIPTION = 'Three brand directions for Wrong Note, a blues piano app: Back Room, Indigo and Chart.'

export const metadata: Metadata = {
  metadataBase: new URL('https://ola.cx'),
  title: 'Wrong Note · three directions',
  description: DESCRIPTION,
  openGraph: { title: 'Wrong Note · three directions', description: DESCRIPTION, url: 'https://ola.cx/design/wrong-note', type: 'website' },
  twitter: { card: 'summary_large_image' },
  robots: { index: false, follow: false },
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#121318',
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return <div className={[barlow, fell, bowlby, dmsans, marker, patrick, tight].map((f) => f.variable).join(' ')}>{children}</div>
}
