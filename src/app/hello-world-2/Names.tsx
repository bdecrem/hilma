'use client';

import { useState } from 'react';
import { signs } from '@/lib/hello-world-2/trial';

// "Bart & Luke" in the dedication. A click swaps the two names and plays the dog chase
// with the sign in the new order (Trial.tsx hears `hw2:swap` and runs it); a click again
// swaps them back and plays it again. It is a button, so Blast.tsx leaves the headline
// alone and the click is not a tap. A reload starts from "Bart & Luke".
export default function Names() {
  const [swapped, setSwapped] = useState(false);
  const [clicks, setClicks] = useState(0);
  const [first, second] = signs(swapped).names;

  const swap = () => {
    const next = !swapped;
    setSwapped(next);
    setClicks((n) => n + 1);
    window.dispatchEvent(new CustomEvent('hw2:swap', { detail: { swapped: next } }));
  };

  // The keys change with every click, so each name comes in afresh from where the other was.
  return (
    <button type="button" className="hw2-names" data-hw2-names onClick={swap} title="Swap them">
      <span key={`a${clicks}`} className={clicks ? 'hw2-from-right' : undefined}>
        {first}
      </span>{' '}
      &amp;{' '}
      <span key={`b${clicks}`} className={clicks ? 'hw2-from-left' : undefined}>
        {second}
      </span>
    </button>
  );
}
