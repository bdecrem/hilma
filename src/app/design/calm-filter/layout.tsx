import type { Metadata, Viewport } from 'next'
import localFont from 'next/font/local'
import './calm.css'

const tight = localFont({ src: '../../../fonts/inter-tight/InterTight.woff2', weight: '100 900', variable: '--cf-display', display: 'swap' })
const inter = localFont({ src: '../../../fonts/inter/Inter.woff2', weight: '100 900', variable: '--cf-text', display: 'swap' })

const TITLE = 'Calm Filter for X'
const DESCRIPTION = 'Four screens: a timeline that flags news claims that do not hold up and folds away posts written to make you angry.'

export const metadata: Metadata = {
  metadataBase: new URL('https://ola.cx'),
  title: TITLE,
  description: DESCRIPTION,
  openGraph: { title: TITLE, description: DESCRIPTION, url: 'https://ola.cx/design/calm-filter', type: 'website' },
  twitter: { card: 'summary_large_image', title: TITLE, description: DESCRIPTION },
  robots: { index: false, follow: false },
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#eceff1',
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return <div className={`${tight.variable} ${inter.variable}`}>{children}</div>
}
