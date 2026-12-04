import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';

const interTight = localFont({
  src: '../../fonts/inter-tight/InterTight.woff2',
  weight: '100 900',
  variable: '--font-inter-tight',
  display: 'swap',
});
const instrumentSerif = localFont({
  src: [
    { path: '../../fonts/instrument-serif/InstrumentSerif-400.woff2', weight: '400', style: 'normal' },
    { path: '../../fonts/instrument-serif/InstrumentSerif-400-Italic.woff2', weight: '400', style: 'italic' },
  ],
  variable: '--font-instrument-serif',
  display: 'swap',
});

export const metadata: Metadata = {
  metadataBase: new URL('https://ola.cx'),
  title: 'Hello, world. For Bart & Luke',
  description: 'A hello world page for Bart & Luke, built by Strays from Discord.',
};

export const viewport: Viewport = {
  themeColor: '#fff6ea',
};

export default function HelloWorld2Layout({ children }: { children: React.ReactNode }) {
  return <div className={`${interTight.variable} ${instrumentSerif.variable}`}>{children}</div>;
}
