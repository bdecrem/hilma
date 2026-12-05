// Hello World 2, the dog trial: the rules, as pure functions shared by the page, the
// API route and the check (scripts/hello-world-2/trial-check.ts).
//
// Every load of the page flips a coin. 'plain' is the page as it was; 'dog' adds a pixel
// dog that steals the runner's sign so it reads "luke was here". A visit is counted once
// per load, a tap each time it sets off the headline blast.

export type Arm = 'dog' | 'plain';
export const ARMS: Arm[] = ['dog', 'plain'];

// The live experiment, and a separate one the checks write to so they never touch it.
export const LIVE = 'dog-v1';
export const CHECK = 'check';
export const EXPERIMENTS = [LIVE, CHECK];

export const MAX_TAPS_PER_POST = 50;

export type Tally = Record<Arm, { visits: number; taps: number }>;
export type Plan = { arm: Arm | null; counted: boolean; exp: string };
export type TrialEvent = { exp: string; arm: Arm; visits: 0 | 1; taps: number };

// What this load gets and whether it counts.
// - Reduced motion: the page shows neither the runner nor the blast, so there is nothing
//   to compare. No arm, not counted.
// - ?dog=1 / ?dog=0 forces a version, for showing it. Never counted in the live trial.
// - ?trial=check writes to the check experiment (and there a forced arm does count, so a
//   check can try both arms on purpose).
// - Otherwise the coin: one random byte, the lower half is the dog.
export function enrol(input: { search: string; reducedMotion: boolean; byte: number }): Plan {
  const q = new URLSearchParams(input.search);
  const exp = q.get('trial') === CHECK ? CHECK : LIVE;
  if (input.reducedMotion) return { arm: null, counted: false, exp };
  const forced = q.get('dog');
  if (forced === '1' || forced === '0') {
    return { arm: forced === '1' ? 'dog' : 'plain', counted: exp === CHECK, exp };
  }
  return { arm: input.byte < 128 ? 'dog' : 'plain', counted: true, exp };
}

// A posted event, or null when it is not one we accept.
export function parseEvent(raw: unknown): TrialEvent | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.exp !== 'string' || !EXPERIMENTS.includes(r.exp)) return null;
  if (r.arm !== 'dog' && r.arm !== 'plain') return null;
  const visits = r.visits ?? 0;
  const taps = r.taps ?? 0;
  if (visits !== 0 && visits !== 1) return null;
  if (typeof taps !== 'number' || !Number.isInteger(taps) || taps < 0 || taps > MAX_TAPS_PER_POST) return null;
  if (visits === 0 && taps === 0) return null;
  return { exp: r.exp, arm: r.arm, visits, taps };
}

const n = (count: number, word: string) => `${count.toLocaleString('en-US')} ${word}${count === 1 ? '' : 's'}`;

// The two halves of the line at the bottom of the page.
export function tallyText(t: Tally): Record<Arm, string> {
  return {
    dog: `dog ${n(t.dog.visits, 'visit')}, ${n(t.dog.taps, 'tap')}`,
    plain: `no dog ${n(t.plain.visits, 'visit')}, ${n(t.plain.taps, 'tap')}`,
  };
}
