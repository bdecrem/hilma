import { LandingView } from './view'

// Static, so it is served from the CDN: it used to read ?alt= here, which made every visit run a function.
export default function Landing() {
  return <LandingView alt="7" />
}
