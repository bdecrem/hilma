import { LandingView } from '../view'

// The other looks of the landing page, reached as ?alt=0 to 7 (a rewrite in next.config.ts).
export const dynamicParams = false
export function generateStaticParams() {
  return ['0', '1', '2', '3', '4', '5', '6', '7'].map((alt) => ({ alt }))
}

export default async function Alt({ params }: { params: Promise<{ alt: string }> }) {
  const { alt } = await params
  return <LandingView alt={alt} />
}
