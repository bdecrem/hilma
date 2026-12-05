/* CASBS Quest, a ghost band in the seminar room (2026-12-05). Rides on the game through window.quest.
   Bart: "Seminar Room: when a revived ghosts bangs the gong, the room is emptied and they are starting a
   band, they can pick what instrument to play and choose between Jazz, Blues, Rocky, Heavy Metal music,
   then the band just plays - all ghosts. Party in the seminar room and a message is sent to everyone in the
   game at that time."
   - A revived ghost (an account of kind 'ghost') clicks the gong. It says one line and picks what it plays
     (Guitar, Bass, Drums, Keys, Sax), says another and picks the music (Jazz, Blues, Rock, Heavy Metal).
     gong.js rings with both; the server makes the band (src/lib/semibart/gong.ts, `band`, schema 035): the
     ringer, every other revived ghost that has signed in (up to four), and grey ghosts the game makes up,
     five players, one to an instrument.
   - The room is emptied (gong.js sends the seminar's people out, the chairs go here) and the lights go down.
     The seminar table is the stage: four players on it, the ringer in front on the floor, under the ceiling
     lamp, which is its spotlight. A beam from the ceiling on each player, changing color on the beat; the
     lamp flashes; notes rise off the instruments. Everything moves in steps on the beat, nothing eases.
   - The music is made here, on the game's own audio (quest.sound(), silent when muted): one arrangement per
     genre, the ringer's instrument in front of the mix and on the tune when it can carry one, scheduled ahead
     on the audio clock. Every game in the room counts it from the server's start time (sticks two seconds
     after the bang, then the downbeat), so they play roughly together. The theme (music.js) is off while
     the band plays and comes back after.
   - Everyone in the game gets the gong's one wire line, "Gong. The ghost of <Name> is starting a band."
     (ticker.js); its control brings them in to watch. No line to type on during a band.
   - It ends as a gong ends: the ringer leaves, the room is empty for three minutes, or thirty minutes.
   Loaded by notes.js after gong.js. */
(() => {
'use strict';
const q = window.quest;
if (!q || !q.hooks || !q.hooks.seminarMid || !q.gfx || window.questBand) return;
const G = q.gfx, g = G.g, S = q.S, R = (x, y, w, h, c) => G.rect(g, x, y, w, h, c);
const INK = '#141414';
const me = () => (q.me && q.me.character) || '';
const now = () => performance.now() / 1000;
const INSTR = ['guitar', 'bass', 'drums', 'keys', 'sax'], INSTR_LABEL = ['Guitar', 'Bass', 'Drums', 'Keys', 'Sax'];
const GENRE = ['jazz', 'blues', 'rock', 'metal'], GENRE_LABEL = ['Jazz', 'Blues', 'Rock', 'Heavy Metal'];
const NAME_OF = { guitar: 'guitar', bass: 'bass', drums: 'drums', keys: 'keys', sax: 'sax' };

/* ================= the music ================= */
const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
const BPM = { jazz: 144, blues: 96, rock: 132, metal: 168 };
const SWING = { jazz: 0.64, blues: 0.67, rock: 0.5, metal: 0.5 };
// who carries the tune when the ringer's instrument cannot (drums, bass)
const TUNE = { jazz: 'sax', blues: 'guitar', rock: 'guitar', metal: 'guitar' };
const VOL = 0.5, LEAD = 1.55, AHEAD = 0.3, LEAD_S = 2;
// each genre brought to about the theme's loudness, a little over it (measured offline, band-check.mjs --sound)
const TRIM = { jazz: 0.72, blues: 0.44, rock: 0.46, metal: 0.56 };
// a bar of a line: eight eighths, a number starts a note, '-' holds it, '.' rests, a trailing b bends into it
const parse = rows => rows.map(r => { const tk = r.trim().split(/\s+/), ev = []; tk.forEach((x, i) => { const m = /^(\d+)(b?)$/.exec(x); if (!m) return; let n = 1; while (tk[i + n] === '-') n++; ev.push({ i, m: +m[1], n, bend: !!m[2] }); }); return ev; });

// Jazz: a ii-V-I in C with the turnaround, medium swing. Walking bass, ride and hi-hat on 2 and 4, the piano
// on the Charleston, the guitar four to the bar, a bebop head and then a busier chorus.
const JAZZ = {
  ch: ['Dm7', 'G7', 'Cmaj7', 'A7', 'Dm7', 'G7', 'Cmaj7', 'C6'],
  piano: { Dm7: [53, 57, 60, 64], G7: [53, 57, 59, 64], Cmaj7: [52, 55, 59, 62], A7: [55, 58, 61, 64], C6: [52, 57, 62, 67] },
  shell: { Dm7: [50, 53, 60], G7: [43, 47, 53], Cmaj7: [48, 52, 59], A7: [45, 49, 55], C6: [48, 52, 57] },
  guide: [65, 65, 64, 61, 65, 65, 64, 64],
  bass: [[38, 41, 45, 44], [43, 47, 50, 49], [48, 47, 45, 43], [45, 49, 52, 51], [50, 48, 45, 42], [43, 45, 47, 49], [48, 52, 55, 52], [48, 43, 40, 37]],
  tune: parse([
    '. 69 - 67 65 64 62 60', '59 62 65 69 68 - 67 65', '64 - - 67 71 - 69 67', '73 - 72 70 69 67 64 61',
    '62 - 65 69 72 - 74 72', '71 - 69 67 65 64 62 59', '60 64 67 71 72 - - -', '. . 76 - 74 72 69 67',
    '62 65 69 72 74 72 69 65', '67 71 74 77 76 74 71 67', '64 67 71 74 72 - 71 69', '67 - 64 61 58 61 64 67',
    '69 - 72 - 74 - 77 -', '76 74 73 71 69 67 65 64', '72 - - - 71 - 67 -', '69 - - - . . . .',
  ]),
};
// Blues: twelve bars in A, a shuffle. Boogie bass, the guitar's five-six on the shuffle, licks with bends.
const BLUES = {
  ch: ['A7', 'D7', 'A7', 'A7', 'D7', 'D7', 'A7', 'A7', 'E7', 'D7', 'A7', 'E7'],
  bass: { A7: 45, D7: 38, E7: 40 }, gtr: { A7: 45, D7: 50, E7: 52 },
  piano: { A7: [61, 64, 67], D7: [60, 62, 66], E7: [62, 64, 68] },
  guide: { A7: 61, D7: 60, E7: 62 },
  tune: parse([
    '69 72 - 74 75 76b - .', '72 - 69 - . . . .', '. . 76b - 74 72 69 -', '67 69 - - . . . .',
    '74 - 77 - 74 72 - .', '69 - 72 74 72 - 69 -', '76 - 79b - 76 74 72 74', '69 - - - . . 64 67',
    '71 - 74 - 76b - 74 -', '74 - 72 - 69 - 72 -', '69 72 76 - 75 74 72 69', '68 - - - 71 - 76 -',
  ]),
};
// Rock: A, straight eighths, power chords palm-muted between the accents, backbeat, a stop and a fill to go round.
const ROCK = {
  ch: [['A', 'A'], ['A', 'A'], ['G', 'D'], ['A', 'A'], ['A', 'A'], ['A', 'A'], ['F', 'G'], ['A', 'A']],
  root: { A: 45, G: 43, D: 50, F: 41, E: 40 },
  organ: { A: [57, 61, 64], G: [55, 59, 62], D: [57, 62, 66], F: [57, 60, 65], E: [56, 59, 64] },
  tune: parse([
    '69 - 69 - 72 - 69 67', '69 - - - . . 64 67', '74 - 74 - 72 - 69 -', '72 69 - - . . . .',
    '76 - 76 - 79b - 76 74', '76 - - - 74 72 69 67', '72 - 72 - 74 - 74 -', '76b - - - - - . .',
  ]),
};
// Heavy metal: E minor, fast. A palm-muted gallop on the low E, double kick, open chords, the tritone at the end.
const METAL = {
  plan: [
    [['g', 40], ['g', 40], ['g', 40], ['g', 40]], [['g', 40], ['g', 40], ['g', 40], ['p', 41, 43]],
    [['c', 48], null, ['c', 50], null], [['g', 40], ['g', 40], ['g', 40], ['g', 40]],
    [['g', 40], ['g', 40], ['g', 43], ['g', 42]], [['g', 40], ['g', 40], ['g', 40], ['g', 40]],
    [['c', 43], null, ['c', 45], null], [['c', 46], null, ['c', 47], null],
  ],
  pad: [[[64, 67, 71]], [[64, 67, 71]], [[60, 64, 67], [62, 66, 69]], [[64, 67, 71]], [[64, 67, 71]], [[64, 67, 71]], [[62, 67, 71], [64, 69, 72]], [[62, 65, 70], [63, 66, 71]]],
  tune: parse([
    '76 - 79 - 78 - 76 -', '74 - 71 - 72 - 71 -', '72 - - - 74 - - -', '76 - - - . . . .',
    '83 - 81 - 79 - 78 -', '79 - 78 - 76 - 75 -', '74 - 79 - 76 - 81 -', '82 - - - 83b - - -',
  ]),
};
const SONG = { jazz: JAZZ, blues: BLUES, rock: ROCK, metal: METAL };
const BARS = { jazz: 16, blues: 12, rock: 8, metal: 8 };

function impulse(ac, sec) {
  const n = Math.ceil(ac.sampleRate * sec), b = ac.createBuffer(2, n, ac.sampleRate);
  for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3.2); }
  return b;
}
function curve(k) { const n = 1024, c = new Float32Array(n); for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1; c[i] = (1 + k) * x / (1 + k * Math.abs(x)); } return c; }

/** The band's sound on one AudioContext, into `out`: bar(k, t) plays bar k (any number, it loops) from time t. */
function makeBand(ac, out, genre, lead) {
  const BEAT = 60 / BPM[genre], BAR = BEAT * 4, SW = SWING[genre], SONGG = SONG[genre];
  const tune = lead === 'guitar' || lead === 'sax' || lead === 'keys' ? lead : TUNE[genre];
  const e8 = i => (Math.floor(i / 2) + (i % 2 ? SW : 0)) * BEAT;   // where eighth i of a bar falls, swung
  const d8 = (i, n) => e8(i + n) - e8(i);
  // the mix: a bus per instrument, the ringer's louder, all of it into a small room
  const trim = ac.createGain(); trim.gain.value = TRIM[genre]; trim.connect(out); out = trim;
  const room = ac.createConvolver(), wet = ac.createGain();
  room.buffer = impulse(ac, 1.2); wet.gain.value = 0.14; room.connect(wet).connect(out);
  const LEVEL = { drums: 0.9, bass: 0.9, guitar: 0.8, keys: 0.8, sax: 0.85 }, bus = {};
  INSTR.forEach(k => { const b = ac.createGain(); b.gain.value = LEVEL[k] * (k === lead ? LEAD : 1); b.connect(out); const s = ac.createGain(); s.gain.value = k === 'drums' ? 0.35 : 0.8; b.connect(s).connect(room); bus[k] = b; });
  // the guitar's amp: clean for jazz, a little hair for the blues, more for rock, a lot for metal
  const DRIVE = { jazz: 0, blues: 5, rock: 16, metal: 45 }[genre];
  const amp = ac.createGain(), cab = ac.createBiquadFilter(), post = ac.createGain();
  cab.type = 'lowpass'; cab.frequency.value = genre === 'jazz' ? 2400 : genre === 'metal' ? 3400 : 4200; cab.Q.value = 0.8;
  if (DRIVE) { const sh = ac.createWaveShaper(); sh.curve = curve(DRIVE); sh.oversample = '2x'; amp.connect(sh).connect(cab); post.gain.value = genre === 'metal' ? 0.16 : genre === 'rock' ? 0.22 : 0.4; }
  else { amp.connect(cab); post.gain.value = 1; }
  cab.connect(post).connect(bus.guitar);
  const noise = (() => { const b = ac.createBuffer(1, ac.sampleRate, ac.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return b; })();

  /* drums */
  function hiss(t, dur, v, f, type, dest, Q) {
    const s = ac.createBufferSource(), fl = ac.createBiquadFilter(), gn = ac.createGain();
    s.buffer = noise; fl.type = type; fl.frequency.value = f; fl.Q.value = Q || 0.8;
    gn.gain.setValueAtTime(0.0001, t); gn.gain.exponentialRampToValueAtTime(v, t + 0.003); gn.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(fl).connect(gn).connect(dest || bus.drums); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
  }
  function tone(t, type, f0, f1, glide, dur, v, dest) {
    const o = ac.createOscillator(), gn = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + glide);
    gn.gain.setValueAtTime(0.0001, t); gn.gain.exponentialRampToValueAtTime(v, t + 0.003); gn.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(gn).connect(dest || bus.drums); o.start(t); o.stop(t + dur + 0.02);
  }
  const kick = (t, v) => { const tight = genre === 'metal'; tone(t, 'triangle', tight ? 170 : 140, 46, tight ? 0.05 : 0.09, tight ? 0.15 : 0.26, v); tone(t, 'sine', 90, 42, 0.1, tight ? 0.16 : 0.3, v * 0.7); if (tight) hiss(t, 0.012, v * 0.3, 3500, 'highpass'); };
  const snare = (t, v) => { hiss(t, 0.17, v, 1800, 'bandpass'); tone(t, 'triangle', 200, 160, 0.06, 0.08, v * 0.5); };
  const ghost = (t, v) => hiss(t, 0.06, v, 2600, 'bandpass');
  const tom = (t, f, v) => { tone(t, 'sine', f * 1.5, f, 0.12, 0.3, v); hiss(t, 0.05, v * 0.25, f * 5, 'bandpass'); };
  // cymbals: six detuned squares through a highpass, the way the old drum machines made metal
  function metal(t, v, dur, hp) {
    const fl = ac.createBiquadFilter(), gn = ac.createGain();
    fl.type = 'highpass'; fl.frequency.value = hp;
    gn.gain.setValueAtTime(0.0001, t); gn.gain.exponentialRampToValueAtTime(v, t + 0.002); gn.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    fl.connect(gn).connect(bus.drums);
    [205.3, 304.4, 369.6, 522.7, 540, 800].forEach(f => { const o = ac.createOscillator(); o.type = 'square'; o.frequency.value = f * 1.7; o.connect(fl); o.start(t); o.stop(t + dur + 0.02); });
  }
  const hat = (t, v, open) => metal(t, v * 0.5, open ? 0.24 : 0.04, 7500);
  const ride = (t, v) => { metal(t, v * 0.32, 0.5, 5200); hiss(t, 0.35, v * 0.14, 8000, 'highpass'); };
  const crash = (t, v) => { hiss(t, 1.3, v, 5000, 'highpass'); metal(t, v * 0.3, 0.9, 4000); };
  const stick = (t, v) => { tone(t, 'square', 1900, 0, 0, 0.025, v * 0.4); hiss(t, 0.03, v, 3200, 'bandpass'); };

  /* bass */
  function bass(t, m, len, v) {
    const f = mtof(m), o = ac.createOscillator(), fl = ac.createBiquadFilter(), gn = ac.createGain();
    o.type = genre === 'jazz' ? 'triangle' : genre === 'blues' ? 'square' : 'sawtooth'; o.frequency.value = f;
    fl.type = 'lowpass'; fl.frequency.setValueAtTime(genre === 'jazz' ? 1100 : 1400, t); fl.frequency.exponentialRampToValueAtTime(genre === 'jazz' ? 500 : 650, t + 0.12); fl.Q.value = 1;
    const sus = genre === 'jazz' ? 0.25 : 0.6;
    gn.gain.setValueAtTime(0.0001, t); gn.gain.exponentialRampToValueAtTime(v, t + 0.006); gn.gain.exponentialRampToValueAtTime(v * sus, t + Math.min(len, 0.14)); gn.gain.setValueAtTime(v * sus, t + len); gn.gain.exponentialRampToValueAtTime(0.0001, t + len + 0.05);
    o.connect(fl).connect(gn).connect(bus.bass); o.start(t); o.stop(t + len + 0.08);
    if (genre === 'jazz') { const o2 = ac.createOscillator(), g2 = ac.createGain(); o2.type = 'sawtooth'; o2.frequency.value = f; g2.gain.value = 0.25; o2.connect(g2).connect(fl); o2.start(t); o2.stop(t + len + 0.08); }
  }

  /* guitar: chords and the lead, all through the amp */
  function chord(t, ms, len, v, mute) {
    const gn = ac.createGain(), fl = ac.createBiquadFilter();
    fl.type = 'lowpass'; fl.frequency.value = mute ? 750 : genre === 'jazz' ? 1800 : 3200; fl.Q.value = mute ? 2 : 0.7;
    gn.gain.setValueAtTime(0.0001, t); gn.gain.exponentialRampToValueAtTime(v, t + 0.005); gn.gain.exponentialRampToValueAtTime(v * (mute ? 0.3 : 0.7), t + len); gn.gain.exponentialRampToValueAtTime(0.0001, t + len + 0.06);
    ms.forEach((m, i) => { const o = ac.createOscillator(); o.type = genre === 'jazz' ? 'triangle' : genre === 'blues' ? 'square' : 'sawtooth'; o.frequency.value = mtof(m); o.detune.value = (i - 1) * 5; o.connect(gn); o.start(t + i * 0.006); o.stop(t + len + 0.08); });
    gn.connect(fl).connect(amp);
  }
  function vibrato(t, len, oscs, cents) {
    if (len < 0.3) return;
    const l = ac.createOscillator(), d = ac.createGain();
    l.frequency.value = 5.4; d.gain.setValueAtTime(0, t); d.gain.linearRampToValueAtTime(0, t + 0.16); d.gain.linearRampToValueAtTime(cents, t + 0.3);
    l.connect(d); oscs.forEach(o => d.connect(o.detune)); l.start(t); l.stop(t + len + 0.1);
  }
  function leadGuitar(t, m, len, v, bend) {
    const f = mtof(m), gn = ac.createGain(), oscs = [];
    (genre === 'jazz' ? [['triangle', 1, 0], ['sine', 2, 0]] : [['sawtooth', 1, -6], ['square', 1, 6]]).forEach(([type, k, det]) => {
      const o = ac.createOscillator(); o.type = type; o.detune.value = det;
      if (bend) { o.frequency.setValueAtTime(f * k * 0.891, t); o.frequency.linearRampToValueAtTime(f * k, t + 0.1); } else o.frequency.setValueAtTime(f * k, t);
      o.connect(gn); o.start(t); o.stop(t + len + 0.1); oscs.push(o);
    });
    gn.gain.setValueAtTime(0.0001, t); gn.gain.exponentialRampToValueAtTime(v, t + 0.006); gn.gain.exponentialRampToValueAtTime(v * 0.75, t + len); gn.gain.exponentialRampToValueAtTime(0.0001, t + len + 0.07);
    vibrato(t, len, oscs, genre === 'jazz' ? 6 : 18);
    gn.connect(amp);
  }

  /* keys: piano for jazz and the blues, organ for rock, a synth for metal */
  function piano(t, ms, len, v) {
    ms.forEach(m => { const f = mtof(m); [['triangle', 1, 1], ['sine', 2, 0.3]].forEach(([type, k, w]) => {
      const o = ac.createOscillator(), gn = ac.createGain(); o.type = type; o.frequency.value = f * k;
      gn.gain.setValueAtTime(0.0001, t); gn.gain.exponentialRampToValueAtTime(v * w, t + 0.004); gn.gain.exponentialRampToValueAtTime(v * w * 0.35, t + 0.22); gn.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(len, 0.15) + 0.25);
      o.connect(gn).connect(bus.keys); o.start(t); o.stop(t + len + 0.3);
    }); });
  }
  function organ(t, ms, len, v) {
    const gn = ac.createGain(), oscs = [];
    gn.gain.setValueAtTime(0.0001, t); gn.gain.linearRampToValueAtTime(v, t + 0.012); gn.gain.setValueAtTime(v, t + len); gn.gain.linearRampToValueAtTime(0.0001, t + len + 0.06);
    ms.forEach(m => [[0.5, 0.5], [1, 1], [1.5, 0.45], [2, 0.5], [3, 0.2]].forEach(([k, w]) => {
      const o = ac.createOscillator(), wg = ac.createGain(); o.type = 'sine'; o.frequency.value = mtof(m) * k; wg.gain.value = w / ms.length;
      o.connect(wg).connect(gn); o.start(t); o.stop(t + len + 0.1); oscs.push(o);
    }));
    vibrato(t, len + 1, oscs, 9);
    gn.connect(bus.keys);
  }
  function synth(t, ms, len, v) {
    const gn = ac.createGain(), fl = ac.createBiquadFilter();
    fl.type = 'lowpass'; fl.frequency.value = 2200; fl.Q.value = 1.2;
    gn.gain.setValueAtTime(0.0001, t); gn.gain.linearRampToValueAtTime(v, t + 0.06); gn.gain.setValueAtTime(v, t + len); gn.gain.linearRampToValueAtTime(0.0001, t + len + 0.3);
    ms.forEach(m => [-8, 8].forEach(det => { const o = ac.createOscillator(), wg = ac.createGain(); o.type = 'sawtooth'; o.frequency.value = mtof(m); o.detune.value = det; wg.gain.value = 0.5 / ms.length; o.connect(wg).connect(fl); o.start(t); o.stop(t + len + 0.35); }));
    fl.connect(gn).connect(bus.keys);
  }
  const keys = { jazz: piano, blues: piano, rock: organ, metal: synth }[genre];
  const leadKeys = (t, m, len, v) => keys(t, [m], len, genre === 'rock' ? v * 1.6 : genre === 'metal' ? v * 1.8 : v);

  /* the sax: a reed is a sawtooth and a square through a closing filter, with a breath of vibrato */
  function sax(t, m, len, v, bend) {
    const f = mtof(m), fl = ac.createBiquadFilter(), gn = ac.createGain(), oscs = [];
    [['sawtooth', 0, 1], ['square', 6, 0.45]].forEach(([type, det, w]) => {
      const o = ac.createOscillator(), wg = ac.createGain(); o.type = type; o.detune.value = det; wg.gain.value = w;
      if (bend) { o.frequency.setValueAtTime(f * 0.94, t); o.frequency.linearRampToValueAtTime(f, t + 0.08); } else o.frequency.setValueAtTime(f, t);
      o.connect(wg).connect(fl); o.start(t); o.stop(t + len + 0.12); oscs.push(o);
    });
    fl.type = 'lowpass'; fl.Q.value = 2.5; fl.frequency.setValueAtTime(700, t); fl.frequency.linearRampToValueAtTime(2600, t + 0.05); fl.frequency.exponentialRampToValueAtTime(1500, t + 0.3);
    gn.gain.setValueAtTime(0.0001, t); gn.gain.linearRampToValueAtTime(v, t + 0.03); gn.gain.setValueAtTime(v * 0.85, t + len); gn.gain.linearRampToValueAtTime(0.0001, t + len + 0.07);
    vibrato(t, len, oscs, 12);
    fl.connect(gn).connect(bus.sax);
    hiss(t, 0.05, v * 0.15, 1600, 'bandpass', bus.sax);
  }

  // the tune, on whichever instrument carries it
  const TV = { sax: 0.1, guitar: genre === 'jazz' ? 0.13 : 0.12, keys: 0.11 };
  const tunePlay = (t, m, len, bend) => tune === 'sax' ? sax(t, m, len, TV.sax, bend) : tune === 'guitar' ? leadGuitar(t, m, len, TV.guitar, bend) : leadKeys(t, bend ? m : m, len, TV.keys);
  const line = (evs, t) => evs.forEach(e => tunePlay(t + e8(e.i), e.m, Math.max(0.06, d8(e.i, e.n) - 0.03), e.bend));
  // the drummer's own fill when the ringer took the drums: the last two beats of every fourth bar
  const drumsLead = lead === 'drums', bassLead = lead === 'bass';
  function fill(t, swing) {
    if (swing) { for (let i = 0; i < 6; i++) snare(t + 2 * BEAT + i * BEAT / 3, 0.18 + i * 0.05); return; }
    [0, 1, 2, 3, 4, 5, 6, 7].forEach(i => tom(t + 2 * BEAT + i * BEAT / 4, [220, 220, 180, 180, 140, 140, 110, 110][i], 0.42));
  }

  const ARR = {
    jazz(b, t) {
      const J = JAZZ, bb = b % 8, c = J.ch[bb];
      for (let i = 0; i < 4; i++) ride(t + i * BEAT, i % 2 ? 0.2 : 0.26);
      ride(t + e8(3), 0.14); ride(t + e8(7), 0.14);
      hat(t + BEAT, 0.16); hat(t + 3 * BEAT, 0.16);
      kick(t, 0.16); kick(t + 2 * BEAT, 0.1);
      if (b % 2) ghost(t + e8(5), 0.08);
      if (b % 8 === 0) crash(t, 0.1);
      if (drumsLead && b % 4 === 3) fill(t, true);
      J.bass[bb].forEach((m, i) => bass(t + i * BEAT, m, BEAT * 0.9, 0.42));
      if (bassLead && b % 2) bass(t + e8(7), J.bass[(bb + 1) % 8][0] + 1, d8(7, 1) - 0.02, 0.32);
      const pv = tune === 'keys' ? 0.045 : 0.07;
      if (bb % 4 === 3) { keys(t + e8(1), J.piano[c], BEAT * 0.4, pv); keys(t + e8(5), J.piano[c], BEAT * 0.9, pv); }
      else { keys(t, J.piano[c], BEAT * 0.3, pv); keys(t + e8(3), J.piano[c], BEAT * 1.1, pv); }
      if (tune !== 'guitar') for (let i = 0; i < 4; i++) chord(t + i * BEAT, J.shell[c], BEAT * 0.32, i % 2 ? 0.075 : 0.06, false);
      if (tune !== 'sax' && b % 16 >= 8) sax(t, J.guide[bb], BAR - 0.12, 0.045, false);
      line(J.tune[b % 16], t);
    },
    blues(b, t) {
      const B = BLUES, bb = b % 12, c = B.ch[bb];
      for (let i = 0; i < 4; i++) { ride(t + i * BEAT, 0.2); ride(t + e8(2 * i + 1), 0.11); }
      hat(t + BEAT, 0.16); hat(t + 3 * BEAT, 0.16);
      kick(t, 0.5); kick(t + e8(3), 0.22); kick(t + 2 * BEAT, 0.45);
      snare(t + BEAT, 0.4); snare(t + 3 * BEAT, 0.42);
      if (bb === 0) crash(t, 0.16);
      if (bb === 11 || (drumsLead && bb % 4 === 3)) fill(t, true);
      const r = B.bass[c];
      [0, 4, 7, 9, 10, 9, 7, 4].forEach((s, i) => bass(t + e8(i), r + s, d8(i, 1) - 0.03, 0.3));
      if (bassLead) bass(t + e8(7), r + 12, d8(7, 1) - 0.03, 0.3);
      // the shuffle: root and a top note that walks five, six, flat seven, six
      const gr = B.gtr[c], top = [7, 7, 9, 9, 10, 10, 9, 9];
      for (let i = 0; i < 8; i++) {
        if (tune === 'guitar') keys(t + e8(i), [gr + 12, gr + 12 + top[i]], d8(i, 1) * 0.7, 0.05);
        else chord(t + e8(i), [gr, gr + top[i]], d8(i, 1) * 0.75, i % 2 ? 0.1 : 0.14, true);
      }
      if (tune !== 'keys' && tune !== 'guitar') { keys(t + e8(3), B.piano[c], BEAT * 0.25, 0.055); keys(t + e8(7), B.piano[c], BEAT * 0.25, 0.055); }
      if (tune !== 'sax') sax(t, B.guide[c], BAR - 0.12, 0.04, false);
      line(B.tune[bb], t);
    },
    rock(b, t) {
      const K = ROCK, bb = b % 8, ch = K.ch[bb], stop = bb === 7;
      for (let i = 0; i < 8; i++) if (!stop || i < 4) hat(t + e8(i), i % 2 ? 0.12 : 0.2);
      [0, 4, 5].forEach(i => { if (!stop || i < 4) kick(t + e8(i), 0.6); });
      snare(t + BEAT, 0.5); if (!stop) snare(t + 3 * BEAT, 0.52);
      if (bb === 0 || bb === 4) crash(t, 0.2);
      if (stop || (drumsLead && bb === 3)) fill(t, false);
      for (let i = 0; i < 8; i++) {
        if (stop && i > 4) break;
        const r = K.root[ch[i < 4 ? 0 : 1]], open = i === 0 || i === 3 || i === 6 || (stop && i === 4);
        const len = stop && i === 4 ? 2 * BEAT - 0.05 : open ? d8(i, 1) * 1.6 : d8(i, 1) * 0.6;
        chord(t + e8(i), [r, r + 7, r + 12], len, open ? 0.2 : 0.15, !open);
        bass(t + e8(i), r - 12, stop && i === 4 ? 2 * BEAT - 0.05 : d8(i, 1) - 0.03, 0.42);
        if (bassLead && i === 7) bass(t + e8(i), r, d8(i, 1) - 0.03, 0.3);
      }
      if (tune !== 'keys') { organ(t, K.organ[ch[0]], 2 * BEAT - 0.04, 0.06); if (!stop) organ(t + 2 * BEAT, K.organ[ch[1]], 2 * BEAT - 0.04, 0.06); }
      if (tune !== 'sax' && !stop) sax(t + e8(7), K.root[ch[1]] + 24, d8(7, 1) - 0.02, 0.05, false);
      line(K.tune[bb], t);
    },
    metal(b, t) {
      const M = METAL, bb = b % 8, plan = M.plan[bb];
      plan.forEach((p, beat) => {
        if (!p) return;
        const tb = t + beat * BEAT;
        if (p[0] === 'g') {   // the gallop: an eighth and two sixteenths, palm-muted
          [0, 0.5, 0.75].forEach((o, i) => { chord(tb + o * BEAT, [p[1], p[1] + 7], BEAT * 0.18, i ? 0.13 : 0.17, true); bass(tb + o * BEAT, p[1] - 12, BEAT * 0.2, 0.4); });
          for (let k = 0; k < 4; k++) kick(tb + k * BEAT / 4, k ? 0.32 : 0.45);
        } else if (p[0] === 'p') {   // two eighths up the neck
          [p[1], p[2]].forEach((r, i) => { chord(tb + i * BEAT / 2, [r, r + 7, r + 12], BEAT * 0.45, 0.2, false); bass(tb + i * BEAT / 2, r - 12, BEAT * 0.45, 0.42); kick(tb + i * BEAT / 2, 0.45); });
        } else {   // an open power chord for two beats, the crash with it
          chord(tb, [p[1], p[1] + 7, p[1] + 12], 2 * BEAT - 0.05, 0.22, false); bass(tb, p[1] - 12, 2 * BEAT - 0.05, 0.45);
          crash(tb, 0.18); for (let k = 0; k < 4; k++) kick(tb + k * BEAT / 2, 0.42);
        }
      });
      for (let i = 0; i < 8; i++) hat(t + i * BEAT / 2, i % 2 ? 0.1 : 0.15);
      snare(t + BEAT, 0.55); snare(t + 3 * BEAT, 0.55);
      if (bb === 0) crash(t, 0.2);
      if (drumsLead && bb % 4 === 3) fill(t, false);
      if (tune !== 'keys') { const pd = M.pad[bb]; pd.forEach((ch, i) => synth(t + i * BAR / pd.length, ch, BAR / pd.length - 0.05, 0.05)); }
      if (tune !== 'sax' && (bb === 2 || bb === 6 || bb === 7)) plan.forEach((p, beat) => { if (p) sax(t + beat * BEAT, p[1] + 12, 2 * BEAT - 0.1, 0.035, false); });
      line(M.tune[bb], t);
    },
  };
  return {
    BAR, BEAT,
    bar: (k, t) => ARR[genre](((k % BARS[genre]) + BARS[genre]) % BARS[genre], t),
    countIn: t => { for (let i = 0; i < 4; i++) stick(t + i * BEAT, i ? 0.35 : 0.45); },
  };
}

// the sound of the band in this game: started at the server's time, one bar ahead on the audio clock
const A = { ac: null, out: null, band: null, t0: 0, next: 0, timer: 0 };
function audioStart() {
  const s = q.sound && q.sound(); if (!s || !s.ac || !s.master) return;
  const ac = s.ac;
  A.ac = ac; A.out = ac.createGain(); A.out.gain.value = 0; A.out.connect(s.master);
  A.band = makeBand(ac, A.out, B.genre, B.lead);
  A.t0 = ac.currentTime + (B.startMs - Date.now()) / 1000;   // the audio clock's time of the first downbeat
  A.next = A.t0 + Math.ceil((ac.currentTime - A.t0) / A.band.BAR - 1e-6) * A.band.BAR;
  A.timer = setInterval(tick, 50); tick();
}
function tick() {
  if (!A.ac) return;
  const ac = A.ac, t = ac.currentTime, quiet = (q.isMuted && q.isMuted()) || document.hidden;
  A.out.gain.setTargetAtTime(quiet ? 0 : S.line ? VOL * 0.7 : VOL, t, 0.08);
  while (A.next < t + AHEAD) {
    const k = Math.round((A.next - A.t0) / A.band.BAR);
    // a bar whose start has passed (a throttled tab) is skipped; so is everything while muted, in step
    if (A.next > t - 0.05 && !quiet) { if (k === -1) A.band.countIn(A.next); else if (k >= 0) A.band.bar(k, A.next); }
    A.next += A.band.BAR;
  }
}
function audioStop() {
  if (A.timer) clearInterval(A.timer); A.timer = 0;
  if (A.out && A.ac) { const o = A.out; o.gain.setTargetAtTime(0, A.ac.currentTime, 0.05); setTimeout(() => { try { o.disconnect(); } catch (e) {} }, 1500); }
  A.ac = null; A.out = null; A.band = null;
}
/** For a check without ears: `sec` seconds of a genre through the game's levels, offline. Peak and RMS. */
async function render(genre, lead, sec) {
  const sr = 44100, ac = new OfflineAudioContext(2, Math.ceil(sr * (sec || 8)), sr);
  const master = ac.createGain(); master.gain.value = 0.55; master.connect(ac.destination);   // the game's master (index.html)
  const out = ac.createGain(); out.gain.value = VOL; out.connect(master);
  const band = makeBand(ac, out, genre, lead);
  for (let k = 0, t = 0.02; t < sec; k++, t += band.BAR) band.bar(k, t);
  const buf = await ac.startRendering();
  let peak = 0, sum = 0, n = 0;
  for (let c = 0; c < buf.numberOfChannels; c++) { const d = buf.getChannelData(c); for (let i = 0; i < d.length; i++) { const v = Math.abs(d[i]); if (v > peak) peak = v; sum += d[i] * d[i]; n++; } }
  return { genre, lead, peak: +peak.toFixed(3), rms: +Math.sqrt(sum / n).toFixed(4) };
}

/* ================= the stage ================= */
const TOP = 95;                          // the table top: the back line plays on it
const FRONT = { x: 160, y: 141 };        // the ringer's spot, on the floor under the ceiling lamp
const SLOT = [96, 128, 192, 226];        // the back line, left to right
const RISE = { guitar: 21, bass: 21, sax: 21, keys: 26, drums: 40 };   // a back-line ghost's top above the table
const LAMP = { x: 140, y: -12, w: 22 };  // the ceiling light (index.html, makeRoomFull), in the room's coordinates
const LOOK = {
  jazz:  { beams: ['255,186,90', '120,170,255'], every: 4, spot: '255,222,170', lamp: '#ffd27a', note: '#ffd08a', dark: 'rgba(16,10,30,0.8)' },
  blues: { beams: ['80,110,255', '160,96,255'], every: 2, spot: '255,214,170', lamp: '#9fb2ff', note: '#a9c8ff', dark: 'rgba(6,8,34,0.8)' },
  rock:  { beams: ['255,72,52', '255,214,60', '255,255,255'], every: 1, spot: '255,250,232', lamp: '#fff3c4', note: '#ffe27a', dark: 'rgba(18,8,14,0.78)' },
  metal: { beams: ['255,36,28', '255,140,40'], every: 1, spot: '255,255,255', lamp: '#ff5a4a', note: '#ff6a5a', dark: 'rgba(14,4,6,0.82)' },
};
// the grey ghosts the game makes up, as gong.js draws them (see-through, cold)
const GH_TOP = ['.....wwwwww.....', '...wwwwwwwwww...', '..wwwwwwwwwwww..', '.wwwwwwwwwwwwws.', '.wwwwwwwwwwwwws.', 'wwwkkwwwwkkwwwss', 'wwwkkwwwwkkwwwss', 'wwwkkwwwwkkwwwss', 'wwwwwwwwwwwwwwss', 'wwwwwwwkkwwwwwss', 'wwwwwwwkkwwwwwss', 'wwwwwwwwwwwwwwss', 'wwwwwwwwwwwwwwss', 'wwwwwwwwwwwwwwss', 'wwwwwwwwwwwwwwss', 'wwwwwwwwwwwwwwss', 'wwwwwwwwwwwwwwss'];
const GH_HEM = [['wwwwwwwwwwwwwwss', 'www.wwww.wwww.ss', '.w...ww...ww...s'], ['wwwwwwwwwwwwwwss', 'w.wwww.wwww.wwss', '...ww...ww...ws.']];
const GPAL = { w: 'rgba(214,218,226,0.85)', s: 'rgba(160,166,180,0.85)', k: 'rgba(30,30,38,0.9)' };
const SKIN = { live: ['#fff6e0', '#efcf8c'], grey: ['#d6dae2', '#a0a6b4'] };
const line = (x0, y0, x1, y1, c) => { const n = Math.max(1, Math.abs(x1 - x0), Math.abs(y1 - y0)); for (let i = 0; i <= n; i++) R(Math.round(x0 + (x1 - x0) * i / n), Math.round(y0 + (y1 - y0) * i / n), 1, 1, c); };
const hand = (x, y, sk) => { R(x, y, 2, 2, sk[0]); R(x + 1, y + 1, 1, 1, sk[1]); };

/* the instruments: (x, gy) is the ghost's centre column and top row, fy the floor (or table) under it */
const GTR = { jazz: ['#c4621a', '#f0a848', '#5a2a0a'], blues: ['#a8241c', '#e0583e', '#4a1008'], rock: ['#d6402e', '#ff7a5a', '#5a1208'], metal: ['#d02a20', '#ff6a5a', '#000000'] };
function guitar(x, gy, fy, st, sk, isBass) {
  const [c, hi, edge] = isBass ? { blues: ['#6a3a1a', '#b87a3a', '#2a1408'], rock: ['#2b3fff', '#8a9aff', '#101860'], metal: ['#18181c', '#8a8f99', '#000000'], jazz: ['#6a3a1a', '#b87a3a', '#2a1408'] }[st.genre] : GTR[st.genre];
  const bx = x - 4, by = gy + 15;
  // the neck: from the body up to the right, a step up every two columns; a bass's is longer
  const L = isBass ? 19 : 15;
  for (let i = 0; i < L; i++) { R(bx + 3 + i, by - 2 - (i >> 1), 1, 1, '#3a2010'); R(bx + 3 + i, by - 1 - (i >> 1), 1, 1, '#6a4220'); }
  const hx = bx + 3 + L, hy = by - 2 - (L >> 1);
  R(hx, hy - 2, 3, 3, edge === '#000000' ? '#2a2a30' : edge); R(hx + 1, hy - 3, 1, 1, '#d8d8d8'); R(hx + 3, hy - 1, 1, 1, '#d8d8d8'); if (isBass) R(hx - 1, hy - 3, 1, 1, '#d8d8d8');
  if (st.genre === 'metal' && !isBass) {
    // a flying V, pointed down and to the left
    for (let i = 0; i < 9; i++) { R(bx + 1 - i, by - 2 - (i >> 2), 5, 4, edge); R(bx + 1 - i, by + (i >> 1), 5, 4, edge); }
    for (let i = 0; i < 9; i++) { R(bx + 2 - i, by - 1 - (i >> 2), 3, 2, c); R(bx + 2 - i, by + 1 + (i >> 1), 3, 2, c); }
    for (let i = 0; i < 9; i++) R(bx + 3 - i, by - 1 - (i >> 2), 1, 1, hi);
    R(bx - 1, by, 2, 1, '#d8d8d8');
  } else if ((st.genre === 'jazz' || st.genre === 'blues') && !isBass) {
    // a hollow body: one big round bout, the sunburst, two f-holes
    G.oval(g, bx + 3, by - 2, 4, 3, edge); G.oval(g, bx + 3, by - 2, 3, 2, c);   // the upper bout, so it reads as a guitar
    G.oval(g, bx, by + 1, 7, 5, edge); G.oval(g, bx, by + 1, 6, 4, c); G.oval(g, bx, by + 1, 3, 2, hi);
    R(bx - 4, by + 1, 1, 2, edge); R(bx + 4, by + 1, 1, 2, edge); R(bx - 1, by + 3, 3, 1, '#d8c8a0'); R(bx, by - 2, 1, 5, '#e8d8b0');
  } else {
    // a solid body: two bouts, a pickguard, a bridge
    G.oval(g, bx - 1, by + 2, 6, 3, edge); G.oval(g, bx + 1, by - 1, 4, 2, edge);
    G.oval(g, bx - 1, by + 2, 5, 2, c); G.oval(g, bx + 1, by - 1, 3, 1, c);
    R(bx - 3, by + 1, 3, 2, isBass ? '#f4f1ea' : '#fff7e6'); R(bx, by + 1, 1, 3, INK); R(bx - 5, by + 2, 1, 1, hi);
  }
  // the hands: one on the neck, one strumming, a step each eighth
  hand(bx + 3 + L - 6, by - 3 - ((L - 6) >> 1), sk);
  hand(bx - 1, by - 3 + (st.calm ? 0 : st.e8 % 2), sk);
}
function upright(x, gy, fy, st, sk) {
  // the double bass stands on its spike at the ghost's left, taller than the ghost
  const ux = x - 9, top = gy - 9, H = fy - top, bt = fy - Math.round(H * 0.58), lb = Math.round((fy - bt) * 0.32), ub = Math.round((fy - bt) * 0.2);
  R(ux + 2, top + 3, 2, bt - top - 1, '#1e120a');                     // the neck and fingerboard
  R(ux + 1, top, 3, 3, '#6a3a1a'); R(ux + 1, top, 1, 1, INK); R(ux + 4, top + 1, 1, 1, INK);   // the scroll, the pegs
  G.oval(g, ux + 2, fy - 2 - lb, 7, lb, '#3a1a08'); G.oval(g, ux + 2, bt + ub, 5, ub, '#3a1a08');
  G.oval(g, ux + 2, fy - 2 - lb, 6, lb - 1, '#9a5226'); G.oval(g, ux + 2, bt + ub, 4, ub - 1, '#9a5226');
  G.oval(g, ux + 2, fy - 2 - lb, 3, Math.max(1, lb - 3), '#c07a3a');
  R(ux - 1, fy - 2 - lb - 2, 1, 4, INK); R(ux + 5, fy - 2 - lb - 2, 1, 4, INK);   // f-holes
  R(ux + 2, bt + 1, 1, fy - bt - 4, '#e8d8b0');                        // the strings
  R(ux, fy - 2 - lb + 1, 5, 1, '#e8d8b0');                              // the bridge
  R(ux + 2, fy - 2, 1, 2, '#8a8f99');                                    // the spike
  hand(ux + 1, top + 6 + (st.calm ? 0 : (st.beatN % 2)), sk);           // the left hand walks
  hand(ux + 5, fy - 2 - lb - 4 + (st.calm ? 0 : st.e8 % 2), sk);        // the right hand plucks
}
const KEYCASE = { jazz: ['#18181c', '#4a4a55'], blues: ['#a8241c', '#d8503a'], rock: ['#7a4a26', '#a8703e'], metal: ['#18181c', '#c2412f'] };
function keyboard(x, gy, fy, st, sk) {
  const [c, hi] = KEYCASE[st.genre], kx = x - 13, ky = gy + 12;
  if (st.genre === 'rock') {
    // an organ: a wooden box, drawbars, two legs
    R(kx, ky - 3, 26, 8, '#4a2a12'); R(kx + 1, ky - 2, 24, 6, c); R(kx + 1, ky - 2, 24, 1, hi);
    ['#6a3a1a', '#6a3a1a', '#f4f1ea', '#f4f1ea', INK, INK, '#f4f1ea', '#6a3a1a'].forEach((col, i) => R(kx + 4 + i * 2, ky - 4 - (i % 3 === 0 ? 1 : 0), 1, 2, col));
    R(kx + 2, ky + 5, 2, fy - ky - 5, '#4a2a12'); R(kx + 22, ky + 5, 2, fy - ky - 5, '#4a2a12');
  } else {
    // a stage piano on an X: the case, the keys
    R(kx, ky, 26, 5, INK); R(kx + 1, ky, 24, 4, c); R(kx + 1, ky, 24, 1, hi);
    line(kx + 5, ky + 5, kx + 20, fy - 1, '#3b3d4a'); line(kx + 20, ky + 5, kx + 5, fy - 1, '#3b3d4a'); R(kx + 4, fy - 1, 3, 1, INK); R(kx + 19, fy - 1, 3, 1, INK);
    if (st.genre === 'metal') for (let i = 0; i < 6; i++) R(kx + 3 + i * 4, ky + 1, 1, 1, (Math.floor(st.beat * 2) + i) % 3 ? '#4a1410' : '#ff3b2f');
  }
  R(kx + 1, ky + 2, 24, 2, '#f4f1ea');
  [1, 2, 4, 5, 6, 8, 9, 11, 12, 13, 15, 16, 18, 19, 20, 22, 23].forEach(i => R(kx + 1 + i, ky + 2, 1, 1, INK));
  const k = st.calm ? 0 : st.e8 % 2;
  hand(x - 7 + k * 2, ky, sk); hand(x + 4 - k * 2, ky, sk);
}
const SHELL = { jazz: ['#d9c08a', '#8a6a3a'], blues: ['#b8322a', '#5a1208'], rock: ['#2b3fff', '#101860'], metal: ['#22222a', '#000000'] };
function drums(x, gy, fy, st, sk) {
  const [c, edge] = SHELL[st.genre], kb = gy + 40, BR = '#e2b23c', ST = '#8a8f99';
  const e = st.calm ? 0 : st.e8 % 2, hit = st.calm ? 0 : Math.floor(st.beat) % 2;
  if (fy > kb) { R(x - 8, kb, 1, fy - kb, ST); R(x + 8, kb, 1, fy - kb, ST); }   // on the floor, the kit stands on its spurs
  // the hi-hat at the left, the crash at the right, both on stands
  R(x - 17, kb - 20, 1, 20, ST); R(x - 20, kb - 20, 7, 1, BR); R(x - 20, kb - 22 + (e ? 1 : 0), 7, 1, BR);
  R(x + 18, kb - 24, 1, 24, ST); R(x + 14, kb - 25, 9, 1, BR); R(x + 15, kb - 26, 7, 1, BR);
  if (st.downbeat) { R(x + 13, kb - 27, 1, 1, '#fff7c0'); R(x + 23, kb - 26, 1, 1, '#fff7c0'); }
  // the sticks, between the snare and the cymbals on the eighths
  line(x - 6, gy + 13, e ? x - 12 : x - 10, e ? kb - 17 : gy + 8, '#e8d8b0');
  line(x + 6, gy + 13, hit ? x + 15 : x + 11, hit ? kb - 25 : gy + 7, '#e8d8b0');
  hand(x - 7, gy + 12, sk); hand(x + 5, gy + 12, sk);
  // the snare, the floor tom, the rack tom, the bass drum (two for metal)
  R(x - 15, kb - 16, 8, 4, edge); R(x - 14, kb - 15, 6, 2, c); R(x - 15, kb - 17, 8, 1, '#f4f1ea'); R(x - 11, kb - 12, 1, 12, ST);
  R(x + 9, kb - 14, 8, 9, edge); R(x + 10, kb - 13, 6, 7, c); R(x + 9, kb - 15, 8, 1, '#f4f1ea'); R(x + 10, kb - 5, 1, 5, ST); R(x + 15, kb - 5, 1, 5, ST);
  const kicks = st.genre === 'metal' ? [x - 5, x + 5] : [x];
  kicks.forEach(kx => { const r = st.genre === 'metal' ? 6 : 8; G.disc(g, kx, kb - r - 1, r + 1, edge); G.disc(g, kx, kb - r - 1, r, c); G.disc(g, kx, kb - r - 1, r - 2, '#f4f1ea'); R(kx - r + 2, kb - r - 2, 2 * r - 3, 2, st.genre === 'metal' ? '#c2412f' : edge); });
  G.oval(g, x + 1, kb - 19, 4, 2, edge); G.oval(g, x + 1, kb - 19, 3, 1, c); R(x - 2, kb - 21, 7, 1, '#f4f1ea');
}
// the sax: brass, the mouthpiece at the ghost's mouth, the bell up at its right; it tips up on 2 and 4
const SAX = ['kk..........', '.gg.........', '..gg...GGGGG', '..gkg...gHgg', '..ggg...gggg', '..gkg....gg.', '..ggg....gg.', '..gkg....gg.', '..gggg..ggg.', '...gggggggg.', '....gggggg..'];
const SAXPAL = { k: '#2a2016', g: '#e2b23c', G: '#fff0a0', H: '#8a5a10' };
function sax(x, gy, fy, st, sk) {
  const lift = st.calm ? 0 : (st.beatN % 2 ? -1 : 0);
  G.sprite(g, SAX, SAXPAL, x - 1, gy + 9 + lift);
  hand(x - 1, gy + 13 + lift, sk); hand(x, gy + 17 + lift, sk);
}
const INS = { guitar: (x, gy, fy, st, sk) => guitar(x, gy, fy, st, sk, false), bass: (x, gy, fy, st, sk) => st.genre === 'jazz' ? upright(x, gy, fy, st, sk) : guitar(x, gy, fy, st, sk, true), drums, keys: keyboard, sax };

/* ---------- the state, and the room as the band has it ---------- */
const B = { on: false, band: null, genre: 'rock', players: [], ringer: '', mine: false, t0: 0, startMs: 0, lead: 'guitar', rang: false };
let notes = [], lastBeat = -99, watcher = 0;
const live = () => B.on && S.scene === 'room' && S.room === 'seminar';
function beatNow() {
  const len = 60 / BPM[B.genre];
  if (A.ac && A.band) return (A.ac.currentTime - A.t0) / len;   // the same clock as the sound
  return (Date.now() - B.startMs) / 1000 / len;
}
// where each player is: the ringer in front (or wherever I am, if it is me), the rest on the table
function spot(i) {
  const p = B.players[i];
  if (i === 0) {
    if (B.mine) { const bob = G.calm ? 0 : Math.round(Math.sin(now() * 1.6) * 2); return { x: Math.round(S.x), gy: Math.round(S.y) - 46 + bob, fy: Math.round(S.y), me: true }; }   // drawGhostMe's numbers
    return { x: FRONT.x, gy: FRONT.y - 46, fy: FRONT.y };
  }
  return { x: SLOT[i - 1], gy: TOP - RISE[p.instrument], fy: TOP };
}
function stateAt(t) {
  const beat = beatNow(), L = LOOK[B.genre];
  return { genre: B.genre, beat, beatN: Math.floor(beat), e8: Math.floor(beat * 2), on: Math.floor(beat * 2) % 2 === 0, calm: G.calm, downbeat: !G.calm && beat >= 0 && beat % 4 < 0.25, L };
}
const shown = (i, st) => G.calm || !B.rang || i === 0 || st.beat >= -4 + (i - 1);   // on the count-in, one at a time
function beam(x0, y0, x1, y1, w0, w1, col, a) {
  for (let y = y0; y <= y1; y++) { const k = (y - y0) / (y1 - y0), w = Math.round(w0 + (w1 - w0) * k); R(Math.round(x0 + (x1 - x0) * k - w / 2), y, w, 1, `rgba(${col},${a})`); }
}

// the chairs go: the band stands where the seminar sat
q.hooks.seminarBack.push(() => {
  if (!live() || !G.seminarBare) return;
  q.seminar.seats().forEach(a => g.drawImage(G.seminarBare, a.x + 1, 58, 27, 37, a.x + 1, 58, 27, 37));
});

q.hooks.seminarMid.push(t => {
  if (!live()) return;
  const st = stateAt(t), L = st.L, k = Math.floor(st.beat / L.every);
  const since = now() - B.t0, fade = !B.rang || G.calm ? 3 : Math.min(3, Math.floor(since / 0.2));
  // the lights go down in three steps; on the backbeat the room flashes (rock), on 1 and 3 it strobes (metal)
  const flash = !G.calm && st.beat >= 0 && ((B.genre === 'rock' && st.beatN % 2 === 1 && st.beat % 1 < 0.12) || (B.genre === 'metal' && st.beatN % 2 === 0 && st.beat % 1 < 0.1));
  const darks = ['rgba(0,0,0,0)', 'rgba(14,10,24,0.26)', 'rgba(14,10,24,0.52)', L.dark];
  R(0, -G.OY, G.W, G.FH, darks[fade]);
  if (flash) R(0, -G.OY, G.W, G.FH, B.genre === 'metal' ? 'rgba(255,240,235,0.14)' : 'rgba(255,250,230,0.1)');
  if (fade < 3) return drawPlayers(st);
  // spots of colored light on the back wall, jumping to a new place on the beat
  const jump = G.calm ? 0 : Math.max(0, Math.floor(st.beat / L.every));
  for (let i = 0; i < 3; i++) {
    const r = G.rng(Math.imul(jump + 1, 2654435761) ^ Math.imul(i + 1, 40503)); r();
    G.oval(g, Math.round(48 + r() * 240), Math.round(14 + r() * 56), 9 + Math.round(r() * 5), 6 + Math.round(r() * 3), `rgba(${L.beams[(i + jump) % L.beams.length]},0.3)`);
  }
  // a beam from the ceiling on each player in the back line, the colors stepping round on the beat
  for (let i = 1; i < B.players.length; i++) {
    if (!shown(i, st)) continue;
    const p = spot(i), col = L.beams[(G.calm ? i : k + i) % L.beams.length];
    R(p.x - 3, -10, 6, 4, INK); R(p.x - 2, -6, 4, 1, `rgb(${col})`);
    beam(p.x, -5, p.x, TOP, 4, 26, col, 0.24);
    G.oval(g, p.x, TOP + 2, 14, 2, `rgba(${col},0.5)`);
  }
  // the ceiling lamp is the ringer's spotlight; it swings a pixel on the beat and flashes
  const p0 = spot(0), sw = G.calm || st.beat < 0 ? 0 : (st.beatN % 2 ? 1 : -1) * (B.genre === 'rock' || B.genre === 'metal' ? 2 : 1);
  if (st.beat >= 0 || G.calm) {
    beam(LAMP.x + 11 + sw, LAMP.y + 6, p0.x, p0.fy, 8, 36, L.spot, 0.2);
    G.oval(g, p0.x, p0.fy, 18, 3, `rgba(${L.spot},0.42)`);
  }
  drawPlayers(st);
  // notes off the instruments: one a beat from the tune's player, one a bar from the others
  if (!G.calm && st.beat >= 0 && st.beatN !== lastBeat) {
    lastBeat = st.beatN;
    const tuneAt = B.players.findIndex(p => p.instrument === (B.lead === 'guitar' || B.lead === 'sax' || B.lead === 'keys' ? B.lead : TUNE[B.genre]));
    const from = [tuneAt >= 0 ? tuneAt : 0]; if (st.beatN % 4 === 0) from.push(1 + (Math.floor(st.beatN / 4) % 4));
    from.forEach(i => { const s = spot(i); notes.push({ x: s.x + 6 + (st.beatN % 3) * 2, y: s.gy - 4, t0: now(), dbl: st.beatN % 3 === 1 }); });
    if (notes.length > 24) notes.splice(0, notes.length - 24);
  }
  notes = notes.filter(n => now() - n.t0 < 1.6);
  notes.forEach(n => { const a = now() - n.t0, y = n.y - 3 * Math.floor(a * 6), x = n.x + (Math.floor(a * 3) % 2); noteGlyph(x, y, n.dbl, L.note); });
  // the lamp, lit: brighter on the beat
  const lit = G.calm || st.beat < 0 ? L.lamp : st.beat % 1 < 0.3 ? '#ffffff' : L.lamp;
  R(150, -18, 2, 6, '#3b3d4a'); R(LAMP.x + sw - 1, LAMP.y - 1, LAMP.w + 2, 7, INK); R(LAMP.x + sw, LAMP.y, LAMP.w, 5, st.beat >= 0 || G.calm ? lit : '#5a5040'); R(LAMP.x + sw, LAMP.y, LAMP.w, 1, '#ffffff');
});
function noteGlyph(x, y, dbl, c) {
  if (dbl) { R(x, y + 4, 3, 2, c); R(x + 5, y + 4, 3, 2, c); R(x + 2, y, 1, 5, c); R(x + 7, y, 1, 5, c); R(x + 2, y, 6, 1, c); return; }
  R(x, y + 4, 3, 2, c); R(x + 2, y, 1, 5, c); R(x + 3, y + 1, 1, 1, c); R(x + 4, y + 2, 1, 2, c);
}
function drawPlayers(st) {
  for (let i = 1; i < B.players.length; i++) if (shown(i, st)) drawPlayer(i, st);
  if (!B.mine) drawPlayer(0, st);
}
function drawPlayer(i, st) {
  const p = B.players[i], s = spot(i), bob = st.calm || st.beat < 0 ? 0 : ((st.beatN + i) % 2 ? -1 : 0), frame = st.calm ? 0 : (Math.max(0, st.beatN) + i) % 2;
  const gy = s.gy + (s.me ? 0 : bob);
  if (!s.me) {
    if (p.character) G.liveGhost(g, s.x - 8, gy, frame, p.style || ''); else G.sprite(g, GH_TOP.concat(GH_HEM[frame]), GPAL, s.x - 8, gy);
  }
  INS[p.instrument](s.x, gy, s.fy, st, p.character ? SKIN.live : SKIN.grey);
}
// if the ringer is me, the game draws me (drawGhostMe), and the instrument goes on top
q.hooks.seminarFront.push(t => { if (live() && B.mine && B.players[0]) drawPlayer(0, stateAt(t)); });

/* ---------- clicking the band ---------- */
const GREY = {
  drums: 'A ghost on drums. Nobody knows whose. Good time, though.',
  bass: 'A ghost on bass. Nobody asked who it was. Bass players are used to that.',
  keys: 'A ghost on keys. It plays like it has tenure.',
  guitar: 'A ghost on guitar. Too loud. Of course.',
  sax: 'A ghost on sax. It has waited decades for this solo.',
};
q.hooks.seminarSpots.push(() => {
  if (!live()) return [];
  const out = [];
  B.players.forEach((p, i) => {
    if (i === 0 && B.mine) return;
    const s = spot(i), wide = p.instrument === 'drums' || p.instrument === 'keys' ? 36 : 26;
    const r = [s.x - wide / 2, s.gy - 4, wide, s.fy - s.gy + 4], walk = { x: Math.max(40, Math.min(290, s.x)), y: 134 };
    if (p.character) out.push({ name: 'the ghost of ' + (p.name || 'someone'), r, walk, def: 'look', on: {
      look: i === 0 ? `The ghost of ${p.name}. Started all this. On ${NAME_OF[p.instrument]}.` : `The ghost of ${p.name}. On ${NAME_OF[p.instrument]}.`,
      talk: 'Better not. They are in the pocket.', use: 'No requests. I can tell from here.', pick: 'That is not my instrument.' } });
    else out.push({ name: 'ghost', quiet: true, r, walk, def: 'look', on: { look: GREY[p.instrument], talk: 'It does not take requests.', use: 'It does not take requests.', pick: 'That is not my instrument.' } });
  });
  return out;
});

/* ---------- starting and stopping ---------- */
async function ask() {
  await q.say('you', 'I always meant to start a band. Then there was the book.');
  const i = await q.choose(INSTR_LABEL);
  if (!INSTR[i]) return null;
  await q.say('you', 'Genre. My reviewers never agreed on mine.');
  const j = await q.choose(GENRE_LABEL);
  return GENRE[j] ? { instrument: INSTR[i], genre: GENRE[j] } : null;
}
// gong.js calls this when a band's gong begins in this game: rang, when this game banged it
function start(gong, rang) {
  stop(true);
  const band = gong && gong.band; if (!band || !Array.isArray(band.players) || !band.players.length) return;
  B.on = true; B.band = band; B.genre = LOOK[band.genre] ? band.genre : 'rock'; B.players = band.players.slice(0, 5).map(p => ({ ...p, instrument: INS[p.instrument] ? p.instrument : 'guitar' }));
  B.ringer = gong.ringer; B.mine = gong.ringer === me(); B.t0 = now(); B.rang = !!rang; B.lead = B.players[0].instrument;
  // the count-in bar starts two seconds after the bang; then the downbeat
  B.startMs = Date.parse(gong.at) + LEAD_S * 1000 + 240000 / BPM[B.genre];
  notes = []; lastBeat = -99;
  if (window.questMusic && window.questMusic.playing()) window.questMusic.stop();
  audioStart();
  if (B.mine && rang) q.walkTo([{ x: FRONT.x, y: FRONT.y }]).then(() => { if (B.on) S.face = 1; });
  if (!watcher) watcher = setInterval(() => { if (B.on && !(S.scene === 'room' && S.room === 'seminar')) stop(); }, 500);
}
function stop(quiet) {
  if (!B.on) return;
  B.on = false; B.band = null; B.players = []; notes = [];
  audioStop();
  if (!quiet && window.questMusic && !window.questMusic.playing() && S.started) window.questMusic.play();
}
// someone unmuting mid-band: the audio clock may not have been running; start it then
window.addEventListener('pointerdown', () => { if (B.on && !A.ac) audioStart(); }, true);

window.questBand = {
  ask, start, stop, render,
  state: () => ({ on: B.on, genre: B.genre, mine: B.mine, ringer: B.ringer, players: B.players.map(p => ({ instrument: p.instrument, character: p.character || null, name: p.name || null })), beat: B.on ? beatNow() : null, audio: !!A.timer }),
};
})();
