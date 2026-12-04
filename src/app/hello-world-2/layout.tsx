import type { Metadata, Viewport } from 'next';

export const metadata: Metadata = {
  metadataBase: new URL('https://hilma-nine.vercel.app'),
  title: 'Hello, world.',
  description: 'A hello world page, built by Strays from Discord.',
};

export const viewport: Viewport = {
  themeColor: '#fff6ea',
};

export default function HelloWorld2Layout({ children }: { children: React.ReactNode }) {
  return children;
}
