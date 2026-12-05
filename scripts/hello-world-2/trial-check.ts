// npx tsx scripts/hello-world-2/trial-check.ts
// The dog trial's rules, offline: who gets which page, who is counted, what the API accepts.
import assert from 'node:assert/strict';
import { CHECK, LIVE, MAX_TAPS_PER_POST, enrol, parseEvent, signs, tallyText, tapCounts } from '../../src/lib/hello-world-2/trial';
import { STOLEN, TEXT } from '../../src/app/hello-world-2/sprite';

const go = (search: string, byte = 0, reducedMotion = false) => enrol({ search, reducedMotion, byte });

// The coin is fair: of the 256 bytes, exactly half give the dog, and every flip counts.
const flips = Array.from({ length: 256 }, (_, b) => go('', b));
assert.equal(flips.filter((p) => p.arm === 'dog').length, 128);
assert.equal(flips.filter((p) => p.arm === 'plain').length, 128);
assert.ok(flips.every((p) => p.counted && p.exp === LIVE));
assert.equal(go('', 127).arm, 'dog');
assert.equal(go('', 128).arm, 'plain');

// Reduced motion: no arm, never counted, whatever the address says.
assert.deepEqual(go('', 3, true), { arm: null, counted: false, exp: LIVE });
assert.deepEqual(go('?dog=1', 3, true), { arm: null, counted: false, exp: LIVE });
assert.deepEqual(go('?dog=1&trial=check', 3, true), { arm: null, counted: false, exp: CHECK });

// A forced version is shown and not counted in the live trial; the coin is ignored.
assert.deepEqual(go('?dog=1', 200), { arm: 'dog', counted: false, exp: LIVE });
assert.deepEqual(go('?dog=0', 5), { arm: 'plain', counted: false, exp: LIVE });
// Anything else in ?dog is not a force.
assert.deepEqual(go('?dog=yes', 5), { arm: 'dog', counted: true, exp: LIVE });
// Other parameters (a share link's tracking) change nothing.
assert.deepEqual(go('?utm_source=discord&trial=other', 200), { arm: 'plain', counted: true, exp: LIVE });

// The check experiment: counted there, forced or not, and never in the live one.
assert.deepEqual(go('?trial=check', 5), { arm: 'dog', counted: true, exp: CHECK });
assert.deepEqual(go('?trial=check&dog=0', 5), { arm: 'plain', counted: true, exp: CHECK });

// What the API accepts.
assert.deepEqual(parseEvent({ exp: LIVE, arm: 'dog', visits: 1, taps: 0 }), { exp: LIVE, arm: 'dog', visits: 1, taps: 0 });
assert.deepEqual(parseEvent({ exp: CHECK, arm: 'plain', taps: 3 }), { exp: CHECK, arm: 'plain', visits: 0, taps: 3 });
assert.equal(parseEvent({ exp: LIVE, arm: 'dog', visits: 2 }), null); // one visit per load
assert.equal(parseEvent({ exp: LIVE, arm: 'dog', visits: 0, taps: 0 }), null); // nothing to add
assert.equal(parseEvent({ exp: LIVE, arm: 'dog', taps: MAX_TAPS_PER_POST + 1 }), null);
assert.equal(parseEvent({ exp: LIVE, arm: 'dog', taps: -1 }), null);
assert.equal(parseEvent({ exp: LIVE, arm: 'dog', taps: 1.5 }), null);
assert.equal(parseEvent({ exp: LIVE, arm: 'dog', taps: '3' }), null);
assert.equal(parseEvent({ exp: LIVE, arm: 'cat', visits: 1 }), null);
assert.equal(parseEvent({ exp: 'other', arm: 'dog', visits: 1 }), null);
assert.equal(parseEvent({ exp: LIVE, arm: null, visits: 1 }), null); // a reduced-motion visit cannot post
assert.equal(parseEvent(null), null);
assert.equal(parseEvent('dog'), null);

// The names and the sign: as loaded it is the scene the page always had; swapped, Luke
// is on the sign and the dog steals it for Bart. Both names are as long as each other,
// which the letter-by-letter flip counts on.
assert.deepEqual(signs(false), { names: ['Bart', 'Luke'], carried: TEXT, stolen: STOLEN });
assert.deepEqual(signs(true), { names: ['Luke', 'Bart'], carried: 'luke was here', stolen: 'bart was here' });
assert.equal(signs(true).carried.indexOf(' '), signs(true).stolen.indexOf(' '));

// A tap counts until the names are clicked, in both groups; a visit that was never
// counted (forced, reduced motion) stays uncounted.
assert.equal(tapCounts(go('', 0), 0), true);
assert.equal(tapCounts(go('', 200), 0), true);
assert.equal(tapCounts(go('', 0), 1), false);
assert.equal(tapCounts(go('', 200), 1), false); // the no-dog visit that called the dog
assert.equal(tapCounts(go('', 200), 2), false); // swapping back does not reopen it
assert.equal(tapCounts(go('?dog=1', 0), 0), false);
assert.equal(tapCounts(go('', 0, true), 0), false);
assert.equal(tapCounts(go('?trial=check&dog=0', 0), 0), true);

// The line.
assert.deepEqual(tallyText({ dog: { visits: 1, taps: 1 }, plain: { visits: 0, taps: 0 } }), {
  dog: 'dog 1 visit, 1 tap',
  plain: 'no dog 0 visits, 0 taps',
});
assert.equal(tallyText({ dog: { visits: 1200, taps: 3401 }, plain: { visits: 2, taps: 0 } }).dog, 'dog 1,200 visits, 3,401 taps');

console.log('trial-check: all passed');
