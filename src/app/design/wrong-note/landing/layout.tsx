import type { Metadata, Viewport } from 'next'
import localFont from 'next/font/local'

// Headline alternatives: ?alt=1 Alfa Slab One, ?alt=2 Anton, ?alt=4 Caprasimo, ?alt=5 Geist Serif (Vercel, OFL, from the geist npm package 1.10.0; licence beside it). ?alt=3 uses Barlow Condensed from the parent layout.
const alfa = localFont({ src: '../../../../fonts/alfa-slab-one/AlfaSlabOne-400.woff2', weight: '400', variable: '--f-wl-alfa', preload: false })
const caprasimo = localFont({ src: '../../../../fonts/caprasimo/Caprasimo-400.woff2', weight: '400', variable: '--f-wl-capra', preload: false })
const geistSerif = localFont({ src: './fonts/GeistSerifVF.woff2', weight: '400', variable: '--f-wl-geist', preload: false })
const anton = localFont({ src: '../../../../fonts/anton/Anton-400.woff2', weight: '400', variable: '--f-wl-anton', preload: false })

const DESCRIPTION = 'A Mac app that teaches keyboard beginners to play the blues. One year, twenty minutes a day.'

// The landing page lives at wrongnote.xyz (a host rewrite in next.config.ts); ola.cx/design/wrong-note/landing serves the same page.
export const metadata: Metadata = {
  metadataBase: new URL('https://wrongnote.xyz'),
  title: 'Wrong Note',
  description: DESCRIPTION,
  alternates: { canonical: '/' },
  openGraph: { title: 'Wrong Note', description: DESCRIPTION, url: 'https://wrongnote.xyz', siteName: 'Wrong Note', type: 'website' },
  twitter: { card: 'summary_large_image', title: 'Wrong Note', description: DESCRIPTION },
  robots: { index: true, follow: true },
}

export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#0b0d1a' }

export default function Layout({ children }: { children: React.ReactNode }) {
  return <div className={`${alfa.variable} ${anton.variable} ${caprasimo.variable} ${geistSerif.variable}`}>{children}</div>
}
