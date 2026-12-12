# Takt sound licenses

Every sound Takt plays is a recording under a permissive license, cut by
`apps/takt/scripts/sounds.py` from the sets `scripts/sounds-fetch.sh` downloads. No commercial
sample packs.

| Sound | Source | License |
|---|---|---|
| Piano (`pno-*`: the monitor and the KEYS channel) | "Upright Piano, Knight", sampled by Simon Dalzell (Ivy Audio) for VSCO 2; from the Versilian Community Sample Library (VCSL), github.com/sgossner/VCSL | CC0 1.0 |
| Tenor sax (`sax-*`, `saxl-*`: HORNS) | "Tenor Saxophone" (Brett), VCSL | CC0 1.0 |
| Hi-hat foot chick (`hatFoot-*`) | "Hi-Hat Cymbal", VCSL | CC0 1.0 |
| Bass (`bass-*`) | "Finger Bass YR", a Yamaha RBX recorded by Andrea Biasior, FreePats (freepats.zenvoid.org) | CC0 1.0 |
| Organ (`org-*`: your keys when Settings → Sound → Your instrument is Organ; `scripts/organ.py`) | "Percussive organ emulation", a Hammond with percussion through a Leslie rendered from the setBfree tonewheel emulator by the Strix SoundFont Team, FreePats version by Roberto (zenvoid.org), 2019 | CC0 1.0 |
| Rhodes (`rho-*`: your keys when Your instrument is Rhodes; `scripts/rhodes.py`) | **jRhodes3d by Jeff Learman** (github.com/sfzinstruments/jlearman.jRhodes3d), his 1977 Rhodes Mark I Stage 73, recorded from the harp connector | **CC BY-NC 4.0 for distribution in an application**; the author grants commercial licenses on request (jjlearman@gmail.com). Fine for the free TestFlight build; **a license from him is needed before Takt is sold** |
| Honky-tonk (`hnk-*`: your keys when Your instrument is Honky-tonk; `scripts/honky.py`) | Our own processing of the piano above: each sample mixed with two copies of itself a few cents sharp and flat. No new recording. | The piano's license |
| Guitar (`gtr-*`, `gmute-*`, `gperc-*`: Dockery's guitar, the dead strings and the knocks on its body; `scripts/guitar.py`) | **Shinyguitar by Karoryfer Lecolds / D. Smolken** (github.com/sfzinstruments/karoryfer.shinyguitar), an archtop guitar played acoustic, the microphone samples | CC0 1.0 ("royalty-free for all commercial and non-commercial use") |
| Electric guitar (`egt-*`, `egmute-*`: `eguitar` and `eguitarMute`, the notes and five muted strums; `scripts/eguitar.py`; recorded clean DI, the grit is the engine's amp, `Audio/GuitarAmp.swift`, a band's `amp`) | **Emilyguitar by Karoryfer Lecolds / D. Smolken** (github.com/sfzinstruments/karoryfer.emilyguitar), an Epiphone Emily the Strange solid body, both pickups direct | CC0 1.0 (the repo's LICENSE; KVR's GPL listing is wrong) |
| Drums (`kick`, `snare`, `xstick`, `hat`, `hatOpen`, `ride`, `rideBell`, `crash`, `tomHi`, `tomLo`) | **MuldjordKit by Lars Muldjord** (muldjord.com, drumgizmo.org), FreePats stereo version by Roberto (zenvoid.org) | **CC BY 4.0**: credit required |
| Band patterns (`Takt/Content/band-*.json`) | Written by `apps/takt/scripts/band.py` | Own work |
| Launch sound (`launch-<set>-<cue>.caf`: the count-in's cues, Settings → Sound → Launch sound) | Synthesized by `apps/takt/scripts/launch-sounds/render.py` (numpy, no samples; the count-in package of 2026-11-01) | Own work |
| Dub techno kits (`hs-*`: Halbschatten's one-shots, raw stab buffers, risers, noise bed and the two reverb impulses, 2026-11-09; `gz-*`: Gezeiten's kick, rim, toms, bass notes, stab buffers, riser and noise tile, 2026-11-10; Gezeiten plays Halbschatten's hats, shaker, clap and impulses) | Synthesized by `misc/halbschatten_reference.py` and `misc/gezeiten_reference.py` (numpy, no samples), cut by `apps/takt/scripts/halbschatten.py` and `apps/takt/scripts/gezeiten.py` | Own work |
| Techno kit (`gl-*`: Gegenlicht's kick, hats, ride, crash, shaker, clap, rim, toms, pings, risers, noise bed and the hall, room and rumble impulses, 2026-11-10) | Synthesized by `misc/gegenlicht_reference.py` (numpy, no samples), cut by `apps/takt/scripts/gegenlicht.py` | Own work |
| Electro kit (`rl-*`: Restlicht's kick and ghost kick, snares, hats, shakers, rim, toms, noise bed and the hall and room impulses, 2026-11-10) | Synthesized by `misc/restlicht_reference.py` (numpy, no samples), cut by `apps/takt/scripts/restlicht.py` | Own work |
| Melodic techno kit (`sl-*`: Streulicht's kick, claps, open hats, the closed hats' noise, noise bed, drift curves and the hall and room impulses, 2026-11-10) | Synthesized by `misc/streulicht_reference.py` (numpy, no samples), cut by `apps/takt/scripts/streulicht.py` | Own work |
| Melodic techno kit (`il-*`: Irrlicht's kick, claps, open hats, toms, the closed hats' noise, the shadow voice baked, noise bed, drift curves and the hall and room impulses, 2026-11-10) | Synthesized by `misc/irrlicht_reference.py` (numpy, no samples), cut by `apps/takt/scripts/irrlicht.py` | Own work |
| Call voice (`call-<word>.caf`: one…five, the twelve keys sharp and flat, tuck, over, no, done; Call on the Stage, 2026-11-05) | Rendered by `apps/takt/scripts/call-voice.py` on ElevenLabs (voice River, model eleven_turbo_v2) under our paid plan, which licenses the generated audio for commercial use | Generated, ours to use |
| Two 1920s records (`rec-texas-moaner.caf`: Texas Moaner Blues, Clarence Williams' Blue Five, OKeh 8171, recorded 1924-10-17; `rec-dipper-mouth.caf`: Dipper Mouth Blues, King Oliver's Jazz Band, Gennett 5132, recorded 1923-04-06; the Stage's record songs, 2026-12-10) | Transfers of the 78s: archive.org/details/78_texas-moaner-blues-clarence-williams-blue-five-armstrong (its MP3) and commons.wikimedia.org/wiki/File:Dippermouth_Blues_-_KING_OLIVER'S_JAZZ_BAND.flac. Mixed to mono, 24 kHz, ALAC; nothing else done to them | Public domain in the US: sound recordings published before 1926 (Music Modernization Act), compositions published before 1931. The Commons file is tagged public domain; the archive.org page carries no license field (free by its year). US only: not checked for other countries. `FREE-BLUES.md` has the rule |

**Attribution (CC BY 4.0), to show in the app's credits before release:**
"Drums: MuldjordKit by Lars Muldjord, CC BY 4.0 (creativecommons.org/licenses/by/4.0).
Trimmed and re-layered for Takt."

**Attribution (CC BY-NC 4.0, the Rhodes):** "Rhodes: jRhodes3 by Jeff Learman, CC BY-NC 4.0."

Adding a sound: record its source and license here in the same commit. CC0, CC BY (with the
credit line above), or our own; the Rhodes is the one exception (NC), taken 2026-11-01 because
no CC0 / CC BY recording of a real Rhodes exists, with the commercial license still to get.
