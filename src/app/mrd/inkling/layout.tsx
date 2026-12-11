import type { Metadata, Viewport } from 'next'
import localFont from 'next/font/local'
import './inkling.css'

const sans = localFont({ src: '../../../fonts/inter-tight/InterTight.woff2', weight: '100 900', variable: '--font-inter-tight', display: 'swap' })

export const metadata: Metadata = {
  metadataBase: new URL('https://ola.cx'),
  robots: { index: false, follow: false },
}

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
    { media: '(prefers-color-scheme: dark)', color: '#111111' },
  ],
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return <div className={`ik ${sans.variable}`}>{children}</div>
}
