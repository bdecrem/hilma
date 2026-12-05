'use client';

import { useEffect, useRef, useState } from 'react';
import BartWasHere from './BartWasHere';
import { enrol, signs, tallyText, tapCounts, type Arm, type Plan, type Tally } from '@/lib/hello-world-2/trial';

// The dog trial (Claudia's pick, 2026-12-04): every load flips a coin. Half get the page
// as it was; the other half get a pixel dog that steals the runner's sign so it reads
// "luke was here". The line this draws at the bottom keeps the count of visits and taps
// per group, so the page slowly reports whether the dog makes people tap more.
// The rules (who is counted, what the coin is) are in src/lib/hello-world-2/trial.ts.
const API = '/api/hello-world-2/trial';
const FLUSH_AFTER = 1200; // ms after the last tap

export default function Trial() {
  const [plan, setPlan] = useState<Plan | null>(null);
  const [tally, setTally] = useState<Tally | null>(null);
  const [pending, setPending] = useState(0); // this visit's taps not yet on the server
  const enrolled = useRef<Plan | null>(null); // one flip and one visit per load, also under StrictMode
  // A click on the names (Names.tsx): the dog chase again, in the order they now read.
  const [chase, setChase] = useState<{ swapped: boolean; n: number } | null>(null);
  const nameClicks = useRef(0);

  useEffect(() => {
    const onSwap = (e: Event) => {
      nameClicks.current++;
      const swapped = (e as CustomEvent<{ swapped: boolean }>).detail.swapped;
      setChase((c) => ({ swapped, n: (c?.n ?? 0) + 1 }));
    };
    window.addEventListener('hw2:swap', onSwap);
    return () => window.removeEventListener('hw2:swap', onSwap);
  }, []);

  useEffect(() => {
    const first = !enrolled.current;
    const p =
      enrolled.current ??
      enrol({
        search: window.location.search,
        reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
        byte: crypto.getRandomValues(new Uint8Array(1))[0],
      });
    enrolled.current = p;
    setPlan(p);

    let unsent = 0;
    let timer = 0;
    const take = (res: Response) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status))));
    const show = (body: { tally: Tally }, sent = 0) => {
      setTally(body.tally);
      setPending((n) => n - sent);
    };
    const post = (visits: 0 | 1, taps: number) =>
      fetch(API, { method: 'POST', body: JSON.stringify({ exp: p.exp, arm: p.arm, visits, taps }), keepalive: true })
        .then(take)
        .then((body) => show(body, taps))
        .catch(() => {}); // the page works without its tally

    if (first) {
      if (p.counted) post(1, 0);
      else
        fetch(`${API}?exp=${p.exp}`)
          .then(take)
          .then((body) => show(body))
          .catch(() => {});
    }
    if (!p.counted || !p.arm) return;

    const flush = () => {
      window.clearTimeout(timer);
      if (!unsent) return;
      const taps = unsent;
      unsent = 0;
      post(0, taps);
    };
    const onBlast = () => {
      if (!tapCounts(p, nameClicks.current)) return; // after a click on the names: see trial.ts
      unsent++;
      setPending((n) => n + 1);
      window.clearTimeout(timer);
      if (unsent >= 40) flush();
      else timer = window.setTimeout(flush, FLUSH_AFTER);
    };
    // Leaving: the last taps go out as a beacon, which survives the page closing.
    const onHide = () => {
      if (document.visibilityState !== 'hidden' || !unsent) return;
      window.clearTimeout(timer);
      navigator.sendBeacon(API, JSON.stringify({ exp: p.exp, arm: p.arm, visits: 0, taps: unsent }));
      unsent = 0;
    };
    window.addEventListener('hw2:blast', onBlast);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      window.removeEventListener('hw2:blast', onBlast);
      document.removeEventListener('visibilitychange', onHide);
      flush();
    };
  }, []);

  // The line counts this visit's own taps at once, before the server has them.
  const mine: Arm | null = plan?.counted ? plan.arm : null;
  const shown: Tally | null =
    tally && mine && pending > 0
      ? { ...tally, [mine]: { visits: tally[mine].visits, taps: tally[mine].taps + pending } }
      : tally;
  const text = shown ? tallyText(shown) : null;
  const half = (arm: Arm) => (text ? arm === plan?.arm ? <b>{text[arm]}</b> : text[arm] : null);

  return (
    <>
      {chase ? (
        <BartWasHere key={chase.n} dog carried={signs(chase.swapped).carried} stolen={signs(chase.swapped).stolen} delay={0} />
      ) : (
        plan?.arm && <BartWasHere dog={plan.arm === 'dog'} />
      )}
      <span
        className="hw2-tally"
        data-hw2-tally
        data-arm={plan?.arm ?? ''}
        title="A coin flip on every visit: half get a dog that steals the sign. Does the dog make people tap more?"
      >
        {text && (
          <>
            {half('dog')} &middot; {half('plain')}
          </>
        )}
      </span>
    </>
  );
}
