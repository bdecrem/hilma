import type { Metadata, Viewport } from 'next'
import localFont from 'next/font/local'

// Headline alternatives: ?alt=1 Alfa Slab One, ?alt=2 Anton, ?alt=4 Caprasimo, ?alt=5 Geist Serif (Vercel, OFL, from the geist npm package 1.10.0; licence beside it). ?alt=3 uses Barlow Condensed from the parent layout.
const alfa = localFont({ src: '../../../../fonts/alfa-slab-one/AlfaSlabOne-400.woff2', weight: '400', variable: '--f-wl-alfa', preload: false })
const caprasimo = localFont({ src: '../../../../fonts/caprasimo/Caprasimo-400.woff2', weight: '400', variable: '--f-wl-capra', preload: false })
const geistSerif = localFont({ src: './fonts/GeistSerifVF.woff2', weight: '400', variable: '--f-wl-geist', preload: false })
const anton = localFont({ src: '../../../../fonts/anton/Anton-400.woff2', weight: '400', variable: '--f-wl-anton', preload: false })

export const metadata: Metadata = {
  title: 'Wrong Note',
  description: 'Blues piano for grown-ups. A year of it, starting with twelve bars in C.',
  robots: { index: false, follow: false },
}

export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#0b0d1a' }

export default function Layout({ children }: { children: React.ReactNode }) {
  return <div className={`${alfa.variable} ${anton.variable} ${caprasimo.variable} ${geistSerif.variable}`}>{children}</div>
}
