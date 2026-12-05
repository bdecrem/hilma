# CASBS Quest: notes, the Claude on the door frame, the wire

Social features (2026-11-12, the flame war 2026-11-13), all riding on the game through `window.quest` (the hook
registry in `public/semibart/index.html`), next to accounts (`ACCOUNTS.md`) and rooms as data
(`ROOMS.md`). `index.html` loads `notes.js`; `notes.js` loads `ticker.js` and `claude.js`.

## Sticky notes (`public/semibart/notes.js`)

Every desk has a pad of sticky notes and a pen. Click it in someone's study and write (140
characters); the note is pinned to the message board on their wall, and anyone who walks in can
click it, or the board, and read it close up. In a shared study you pick who it is for (one
board for the room, a pad on every desk). Its reader, its author and an admin can peel a note
off. New notes for you wiggle and carry a red dot until you have opened the board, and the
wire tells you when you arrive ("Check pinned a note to Daniel's board").

**The message boards** (2026-11-13, Bart: "in ALL ROOMS we need a message board on the wall,
where the notes people leave will go"). Every study has one: a walnut frame with a lit top
edge, speckled cork, a little brass plate underneath, the notes held by colored pushpins, and a
few pins waiting in the cork while it is empty; a full board ends in a stack. Where it hangs
(`BOARD_AT` and `BOARDS` in notes.js, repeated in `room-agent.ts` for the decorator): over the
desk in a desk room (x 160-216, y 12-47, four by two and then a stack: the first boards were 76 x 44 and were the biggest, brightest thing in every room), over Frances's armchair, low under the
window sill in Joseph's room (his wall is all monitors), above the second desk in a shared
study (Ian's at the far right, beside his map), Inbal's upper right over her monitor to balance the rat palace, Kevin's between the poster and the arcade
cabinet. The board is drawn behind the people (roomBack), so heads and monitors stay in front.
The decorator is told where the board is and keeps it clear; a room's code can take it down
(hide name `board`) and then its notes go back on the front of the desk (`PLACES`, and the wall
under the window when the desk is hidden too). `node scripts/semibart/study-sheet.mjs <dir>`
shoots every study on one sheet.

Bart's study had the first one (2026-11-13, his ask): a pinboard on the wall, so his notes
are pinned there, three by three (`BOARD` in notes.js; the board is painted empty in
`makeRoomBg`, x 155-194, y 12-49), the close-up is cork, and the wire says "pinned a note to
Bart's board". The pad stays on his desk. If his room's code hides the wall things (`extras`),
the notes go back to the desk.

Study 27 has a board too (2026-11-13): its wall is Kevin's dial-up den, so the notes for all
three of them are pinned to one cork board between the tour poster and the arcade cabinet
(`BOARDS` in notes.js: a room, a frame, the slots, a look line). notes.js draws that board over
the room's own decoration, each desk keeps its pad, and the decorator is told to keep the
rectangle clear (`EXTRAS.kevin` in room-agent.ts). Another room gets a board by adding a line
to `BOARDS` and one to `EXTRAS`.

The pad and pen are the one thing on a desk that does something, so `drawPad` marks them as a
control in the game's own terms (VOICE.md: honest pixels, one accent): a full ink outline, the
pen in orange, and a three-frame twinkle at the pen's cap every 3.6 seconds, still when motion
is reduced. `node scripts/semibart/notes-shots.mjs <dir> [base] [bart-room-code.js]` shoots one
room of each kind with mocked notes and prints the note and pad hotspots.

- `GET /api/semibart/desk?room=mary` → `{ notes }`, `POST { to, body }` and `DELETE ?id=`, all
  signed in only: "anyone who walks in" means anyone in the game, not anyone with curl. Reads are `deskNotes` in `src/lib/semibart/social.ts`; writes go
  through the accounts session's `leaveNote` / `removeNote` (`notes.ts`, table 002).
- The older `/api/semibart/notes` hides a note's text from everyone but its reader and author.
  The game does not use it: Bart's call was that a note on a desk is in plain view.

**Notes on a door** (2026-12-04, Bart: "a sticky note on the outside of my door"). A note has a
`place` (schema `028_semibart_door_notes.sql`): `desk` (the board inside, everything above) or `door`.
A door note is left out of the desk and the board; `GET /api/semibart/desk?doors=1` (signed in) gives
every live one with its room (`doorNotes` in social.ts). On the campus map a row study's door with a
note goes dark wood with a bright 4 x 4 note stuck on it, leaning, its corner folded (Bart: "on the
door and make it a clearly contrasting cute note"; one per door); a wing's door gets a 3 x 3 square on
the wall beside it (`doorSpot`).

**A door with a note is a two-click study** (Bart, Dec 4: "since my door has stuff on it now, like
Lana's, it needs to be a two-tap/click study: first click or tap shows you the door, and then you tap
or click again to enter"). Any study with at least one door note, from the data alone: the first click
on its door, or on the note, walks you up to the door close up (index.html, "a door with notes on it":
`NOTE_DOOR`, `toNoteDoor`, `noteDoorSpots`, `drawNoteDoor`), with the study number on a brass plate,
who is in it on a card, and up to three notes painted on the door as real sticky notes in the game's
pixel letters (words wrapped at 13 letters when they fit, lines of writing when not; a pixel-stepped
lean, tape, shadow, folded corner, the name in blue pen with a thumbs up). A note there reads close up, as
a desk note reads; its reader, its author and an admin can peel it off. The door enters as the map
door did (`h.enter`: your own study is `enterMine`); the walk on the left goes back to the map by the
door. A study with no door note still opens in one click; Lana's door (49) keeps its own scene. Nothing in the game writes one
yet: they are put in the data (`semibart_notes` with `place = 'door'`, author = the fellow it is from),
and that writes no wire line and sends nothing. The first is Bryn's on Bart's door, "Keep on
reticulating!".

## Claude on the door frame (`public/semibart/claude.js`, `src/lib/semibart/social-agent.ts`)

A small clay spark sits on the door frame of your own study, and only there (the character
from `/claude`, at pixel size); in anyone else's study there is nothing to see or click. An admin
is the exception and has one in every study (Bart, 2026-11-12, both rules). Click it and type: "add ten cute rats", "make it pink", "I'm on
the couch taking a nap", "make me grumpy today". It answers in a speech bubble; the input is a
bar along the bottom, so the room stays in view while it changes.

`POST /api/semibart/agent { room, messages }` runs Claude (Opus 5.5, low effort) with tools:

- `change_room` hands one complete sentence to the decorator through `changeRoom()`
  (`room-change.ts`, the rooms session's single way in). Anything a visitor sees goes here,
  including where the occupant is and the floor plan; what the decorator can actually draw is
  its business and it says so in its own line.
- `set_lines` rewrites a character's lines (`semibart_personas`): `look`, `come` (through the
  door), `hello`, `lines` (when talked to), `doing`. claude.js lays them over the game's own.
- `undo_room` steps the drawing back; `announce` (admins) puts a line on the wire.

Each message to the chat counts against 60 a day per person (`semibart_agent_turns`, schema
021; `countTurn` in social.ts); past that Claude says so and no model is called. Room changes
have their own cap inside `changeRoom`.

Two levels. A fellow: their own study, their own lines. An admin (Bart): any study he is
standing in, anyone's lines in it, and announcements on the wire.

## The wire (`public/semibart/ticker.js`)

A slide-out widget along the bottom (since 2026-11-13): the yellow CASBS WIRE tab sits at the
bottom left and a dark strip slides out of it to the right. Click the tab to shut it or open it
again; it starts open and the choice is kept on the device (`localStorage` `semibart:wire`). Open,
each new announcement scrolls across ("Bart just added ten cute rats to their study." "Inbal left
a note on Mary's desk.") and the day's last few come round again, dimmer, while it is quiet. Shut,
the tab counts what arrived unseen. Rows live in `semibart_events` (written by the desk route, the
agent's tools, admins); `GET /api/semibart/events?after=ID`, polled every 12 s, held by the CDN
for 4. The whole widget stays out of the way of dialog choices, the slides, and any open box.
Check: `node scripts/semibart/wire-shots.mjs <dir>` (the events API answered locally). Each new row is also a
`semibart:event` on `window`, which is how an open room picks up a new note or new lines.
`questTicker.local(text)` scrolls a line only this player sees. `/api/semibart/events` and
`/api/semibart/personas` answer without a session on purpose: they are lines meant for the
whole campus and hold nothing a visitor to the game would not be shown.

## Tables, checks

Schema `apps/semibart/schema/020_semibart_social.sql` (`semibart_events`,
`semibart_personas`) and `021_semibart_agent_turns.sql`, applied 2026-11-12. The Supabase CLI login on the iMac was stale that
day; it ran with `SUPABASE_ACCESS_TOKEN` from the ops vault in the command's environment.

`source ./.env.local && node scripts/semibart/social-check.mjs <dir> [url] [notes|chat|all]`
against a dev server (or `https://ola.cx/semibart`) drives it in a browser as the check-only
admin `check` (it mints that account's session cookie; never a real fellow): writes a note on
Daniel's desk, reads and peels it, watches the wire, reads a note on Bart's desk as a visitor,
confirms there is no spark in someone else's study, and asks the agent one question that
changes nothing. It deletes the notes and announcements it made. `social-shots.mjs` shoots rooms.

## The dock and the chat line (2026-11-13, the design pass)

The rules behind these are in `VOICE.md`.

- **The dock** (`ticker.js`): three squares at the bottom left and nothing in any other corner:
  the wire (an antenna; click to slide the strip shut or open), Who's where (map only), and you
  (your own face; opens the menu `accounts.js` draws: sound, full screen, passcode, sign out).
  The old Who's where button, the name chip and the sound and full-screen buttons are gone from
  the corners.
- **Talking to Claude** (`claude.js`): Claude answers in floating clay-coloured text by the door
  frame, like every character. You type on one prompt line along the bottom: Enter sends, Esc
  leaves, what you asked stays on the line while Claude works, and the empty line suggests one
  thing to ask, a different one each time. No suggestion buttons, no speech box.
- **Hover names** appear only for doors, people and things that open something; scenery and the
  small jokes (anything whose only verb is look, and hotspots marked `quiet`) show none.
- **Loose leaves** (2026-11-13 to 2026-12-03): no leaf falls any more; books are written by the
  ghosts (below). `semibart_pages` and `semibart_pick_leaf` (schema 022) are kept as they were and
  only read: ten pages there still means a finished book.

Checks: `design-shots.mjs` (every screen on one sheet), `wire-shots.mjs`; both answer the APIs locally.

## Books (2026-11-13; written by the ghosts since 2026-12-03)

The rules are in `VOICE.md`, "The one collectible". A fellow's book is written by their five ghosts
once they have had a real talk with each (`src/lib/semibart/ghost-book.ts`, schema
`026_semibart_ghost_books.sql`, applied 2026-12-03).

- **When.** The line that completes a real talk with the last of a player's five (the ghost route)
  calls `startIfDue`: if all five of their picks in their own study have three exchanges and their
  book is not already by those five, it claims a row in `semibart_ghost_books` and the writing runs
  after the answer has gone out (`after()`, the route's `maxDuration` is 800). An owner's view of
  their own study (`GET /api/semibart/ghosts`) does the same, which also picks up a job that failed
  or stopped for five minutes. Changing picks and really talking with all of a new five writes a new
  book, saved as a new version that replaces the old.
- **How.** Opus 5.5, one call per contribution, each step stored in `semibart_ghost_books.work` as
  it is done so a run that dies resumes where it stopped: `plan` (the five's jobs by fit, the title,
  three chapters with briefs), three `chapter` calls in turn (each ghost writes in its own voice from
  its note and what the player told it, reading the chapters before), `notes` (the three chapter
  writers in parallel, one margin note on each other chapter, anchored on a few of its words),
  `preface` (having read the chapters), `drawings` (four in parallel: one per chapter and a plate
  with a caption, the pixel format below). The credits are put together in code. Nine pages:
  preface, two a chapter (a drawing and an opening; the argument with the margin notes), the plate,
  the credits. Inks: `INKS` (#2b3fff, #7d2e2e, #2f6b45, the cover's blue and two spine colours).
- **Stored** in `semibart_books` like every book, with `ghosts` (who did what, with their ink) and
  page fields `head`, `ink`, `notes` (`{ by, ink, on, text }`) and `lines` (the credits). `ghosts`
  null is a book written ahead of time.
- **Where it is** (`public/semibart/books.js`, `window.questBooks`): until it is finished, the book is
  the first spine on the top shelf of its owner's bookshelf (one group per person in a shared study),
  drawn like the books around it, and beside it a thin grey spine for each ghost really talked with
  (`GET /api/semibart/pages` → `{ pages, done, talked }`; `talked` is the SQL function
  `semibart_real_talks`). It has no name and does nothing when clicked, except for an admin, who can
  read it whole (`GET /api/semibart/books/:who`, `visibleBook` in `social-handlers.ts`). Finished, it
  leaves a gap on the shelf and stands face-out on its owner's desk, where anyone can read it. The
  reader shows a ghosts' book a little wider, with headings, each chapter in its writer's ink, the
  margin notes in theirs (the words a note answers underlined in its ink), and the credits. Its own
  page, ola.cx/semibart/book/<share>, shows the inks and notes too.
- **Changing:** its owner asks the door-frame Claude; `change_book` calls `reviseGhostBook` (each
  part stays with its ghost, drawings kept unless asked) or, for an old book, `reviseBook`;
  `undo_book` steps back. An admin may change anyone's book in the study they stand in.
- The wire names it: `Alison's five ghosts wrote Alison's book: "…".` The check account's book stays off it.
- **The old books** (2026-11-13): written ahead of time by `books.ts` (`BOOK_SYSTEM`, a funny form
  for everyone) with `scripts/semibart/books-generate.ts`; finished by ten loose leaves. They stay on
  their owners' desks until the ghosts write a new one.

**Writing one book from the shell.** Run a dev server on 3277 with the env loaded, then
`set -a; source ./.env.local; set +a; node scripts/semibart/ghost-book-check.mjs <dir> [url] [--look] [--clean]`:
as the check-only account it picks five in Study 36, waits for their notes, has three exchanges with
each through the API, waits for the book, prints its text, time and tokens, and shoots the cover,
preface, a chapter with margin notes, a drawing, the plate, the credits and a shelf. `--look` only
opens the check account's existing book; `--clean` takes its picks, turns, book and job out again.

Other checks: `npx tsx scripts/semibart/books-test.ts` (who reads what, the parser; offline);
`node scripts/semibart/books-check.mjs <dir> [base] [room]` (an admin reads a real book from a
desk; a fellow's unfinished book and a visitor, with the APIs answered locally).

## The demo page and the music (2026-11-13)

- **ola.cx/semibart/demo.html** (`src/app/semibart/demo.html/route.ts`) is the game page with the
  trailer's opening in front of it: the route adds a pinned three.js import map and
  `public/semibart/intro.js`. A dark floor under a night sky and "Click to begin. Sound on." (no sound
  before a click), then THIS. / CHANGES. / EVERYTHING. as 3D metal (`intro3d.js`, shared with the
  trailer render in `apps/semibart-trailer`) with braams and glitter; the frame freezes and crumbles
  into the game's palette, and on the jingle the game's own `start()` runs, so a signed-in player skips
  the title card and the live game steps out of the mosaic. Signed out, the intro ends on the sign-in
  card. Esc or a click skips. Its clock is the game's AudioContext. Check: `SEMIBART_DEMO_PASS=… node
  scripts/semibart/demo-check.mjs <dir> [base]` (without the demo passcode it runs as the check-only
  account and skips the two demobart-only lines).
- **The look of the 3D act** (redone 2026-11-13, after "a little flat"): one color to a word. THIS. is
  cold steel under an ultramarine light; CHANGES. lands as steel and a white-hot line crosses it and
  leaves it copper (two meshes and a clipping plane, with a sear in the score); EVERYTHING. is gold.
  Each word is slammed onto a black mirror floor, a light comes up behind it and shines through the
  letters (an occlusion pass smeared away from the light), the camera drifts low around it and swings
  to the other side in the dark between words. The metal looks like metal because of what it reflects:
  three painted studio panoramas (`room()` in `intro3d.js`) with a white horizon that crosses the
  letters. To change it, look first: `node scripts/semibart/intro-shots.mjs <dir> [--times 2.2,4.3]`
  renders any moment without the game (`--tune '{"sun":0,"bloom":0}'` shows the bare metal, `--browser
  webkit` is Safari's engine, `--size 390x844` a phone), and `--perf` times a frame: 11 ms at 1080p on
  the M1 iMac, so `intro.js` caps the picture at about 1080p of pixels however big the window is.
  Two things cost half the frame until they were moved: post passes writing into the multisampled
  buffer, and the floor drawing its mirror image in the middle of the scene. `node
  scripts/semibart/intro-listen.mjs [base]` plays the page and prints its loudness a quarter second at
  a time (exit 1 if anything reaches full scale).
- **The demo account**: `demobart`, an admin with no study (study `0`), who walks as Bart with spiky
  hair and a pink T-shirt (`DEMO_LOOK` in index.html). `scripts/semibart/make-demo-account.mjs
  <passcode>` creates it or resets its passcode; the passcode is never in the repo. Someone without a
  study starts with the visitor's lines ("CASBS. Fifty-four studies.").
- **Music** (`public/semibart/music.js`): the trailer's chiptune theme, a 32-second loop, is the game's
  background music on every page. It comes in after the start jingle, sits under the sound effects,
  dips while anyone talks, and is silent when sound is off (your menu) or the tab is hidden.

## The chaos at the seminar (`public/semibart/flamewar.js`, `src/lib/semibart/flamewar.ts`, `src/lib/semibart/seminar.ts`)

Bart, 2026-11-13: a floor mic stands in the Margaret Levi Meeting Room, between the end of the
table and the presenter. Click it: the mic goes live (red light, a squeal), the presenter asks for
questions at the end, and a line opens along the bottom: type a comment (it is never a question),
or press **Stir up some stuff for me**. You say "It's more of a comment than a question." and the
room goes silent while the scene is written: every head turns, the clock ticks louder and faster,
the presenter starts to steam, a mug rattles, somebody half rises (no murmured lines). Then all
hell breaks loose.

**Physical comedy, not debate** (Bart, 2026-11-14: the first version was "a bunch of boring
conversation"), **at level 9** (the same evening: "correct direction but it's at level 3"). Two
lines at most between your comment and the first move, four lines in all, at least four moves and
at least two that leave a mess. Nobody sits back down: the scene ends with everyone where the
chaos left them. The moves are a fixed vocabulary, each animated in flamewar.js:

| move | what happens | what stays |
|---|---|---|
| `rise` / `slam` | stands bolt upright / a fist on the table, the room shakes, papers jump | |
| `throw` | the whole stack of papers into the air; it rains paper, most of it lands on the table | paper on the table and the floor |
| `spill` | the mug tips, coffee floods along the table and drips on the floor, the neighbors leap up | coffee, a tipped mug |
| `smash` | the mug through the window: glass everywhere, wind blows in and lifts the paper off the table | a hole and cracks, glass on the floor |
| `kick` | walks out from behind the table and kicks the trash can across the room; it hits the far wall, bounces, rolls; garbage everywhere | the can on its side, garbage |
| `screen` | yanks the projector screen; it comes down and swings, hanging by one end of its rod | the screen hanging |
| `jump` | onto the table | footprints on the table |
| `storm` | walks out; the door swings open as they reach it. `style="slam"`: slammed so hard the clock falls off the wall; `"open"`: left swinging | the clock on the floor / the door open |
| `faint` | slides under the table (and can still talk from there; a hand waves now and then) | |
| `clap` | a slow clap the whole room picks up, faster and faster | |
| `spin` | spins in the chair | |
| `music` | disco, tango or polka (WebAudio, the game's own music stops); disco brings a ball and lights | the mirror ball |
| `dance` / `conga` | everyone left dances / dances out the door in a line, leaving the player alone | the door open |
| `alarm` | fire alarm, red light, sprinklers, papers held over heads | puddles, soggy paper |
| `lights` | a blackout with only eyes, crashes; lights up with that person on the table, paper everywhere, the ceiling light hanging by one chain, flickering, the room dimmed | the light hanging, flickering |
| `freeze` / `turkey` | dead silence and a cricket / the wild turkey walks in (and may gobble lines) | the turkey stays |

Each grab of the mic is handed one of `SHAPES` at random (paper storm, coffee, the window, table
dance, fire drill, blackout, walkout, the turkey, escalation, slow clap, tango), which the model
follows or bends, so no two seminars go alike. A new move needs a line in `MOVES` (server), a
function in `MOVE` (flamewar.js), and, if it leaves something behind, a line in `buildWreck` and
`WRECK_MOVES`; a new shape is one sentence in `SHAPES`.

**The mess stays for the next visitor.** Every scene's moves are stored (`semibart_seminar`,
schema `024_semibart_seminar.sql`, one row `room`; the check account has its own row `check`, so
checks never wreck or sweep the fellows' room; `flamewar-try.ts` stores nothing). Whoever walks in
next, any fellow, finds the room empty and wrecked the way those moves wreck it (`buildWreck`; paper
and garbage fall in the same places for everyone, seeded by the time), says "Where is everybody?"
and that the commenter had a comment, and finds a broom leaning by the screen. The mic refuses until
someone sweeps. Sweeping walks you across the room with the broom (the mess goes where it has been),
puts everything back one thing at a time (the can, the screen, the clock, the light, the glass, the
door; the turkey leaves), clears the row for everyone (the wire: "X swept up the seminar room.
Mostly.") and brings next week's seminar in.

- `POST /api/semibart/flamewar { comment?, cast, topic }` (signed in) runs one Claude call (Opus
  5.5, effort low; 4 to 10 seconds) that returns `<comment>`, `<line who>` and `<do act who style>`
  tags and a wire headline. The scene is checked before it plays (known moves and people, at most
  four lines of at most 70 characters, at most two before the first move, four moves at least and
  two that leave a mess, music before any dance or conga, nobody acts after leaving, the turkey
  speaks only once it is in, no he/she: the cast are real colleagues) and written again once if it
  fails. It counts against the day's Claude turns (`countTurn`, shared with the door frame), and
  stores the wreck.
- `GET /api/semibart/seminar` -> `{ wreck }` (null when tidy); `POST` (signed in) is the broom.
- The prompt keeps it something everyone in it would show a friend: ridiculous, never humiliated
  or hurt, and no real colleague put on a side of a real political fight or made to talk about a
  public figure; such a comment becomes its academic proxy.
- Who is who comes from `roster.json`'s `fellows` table, plus anyone's changed lines from their persona.
- The game's side (index.html): from the moment you speak, flamewar.js draws the six people itself.
  `S.sem.pose[k]` tells the game to leave a body alone, `S.sem.at[k]` is where its lines float.
  `HOOKS.seminarWall` draws on the walls, window, door and ceiling (behind everybody),
  `seminarBack` behind the table (standing people, the table hides their legs), `seminarMid` /
  `seminarFront` on and in front of it; `HOOKS.seminarEnter` lets flamewar.js fetch the wreck before
  you walk in and play the entrance; `S.sem.wild` makes leaving bring next week. `gfx.bust`,
  `gfx.turkey` and `gfx.seminarBare` (the walls with nothing on them, for what falls off) are
  exposed for it, and `quest.walkTo` for the broom.
- The wire gets the headline. The check account's scenes and `flamewar-try.ts` stay off it.
- Checks: `npx tsx scripts/semibart/flamewar-try.ts [--shape N] [--as c] [--cast a,b,c,d,e,f] ["comment"]`
  prints one scene; `node scripts/semibart/chaos-check.mjs <dir> [base] [--no-live] [--only paper,coffee,persist]`
  plays seven hand-written scenes that use every move (no Claude call, a sheet of frames each),
  draws a wreck with every lasting move and sweeps it (`persist`), then clicks the mic as the check
  account, stirs once, checks it plays to the end, refuses a second grab and resets when you leave,
  walks back in through the door to find the check account's wreck waiting, and sweeps it off the
  server. Its sheets are drawn by Playwright, not ffmpeg.

## For the seminar of Dec 2 (changed 2026-11-30, at Bart's desk, each tried once)

Bart shows the game from `demobart` on the big screen and wants no waiting. All of it is in
`public/semibart/index.html` unless a file is named.

- **The crumble in the opening runs 3 seconds** (`CRUMBLE: [8.4, 11.4]` in `intro.js`; it was 0.65 s),
  and its sounds stretch with it.
- **A conversation can be cut short** (`cutTalk`, `canCutTalk`, `S.ff`, `S.next`): a click on a thing
  that opens something (a hotspot with `href`), or a double click anywhere, ends the talk. The script
  is not thrown away half-way: `S.ff` runs the rest with every line unsaid and every pause at zero, so
  whatever it sets is still set; it stops at a menu of choices; `S.next` is done afterwards. One click
  on a study's `door` leaves at any moment. On the map, a click on a lit study goes there even during
  the opening lines. The seminar room is left out (the question mic is its own way in).
- **Lit studies open straight away**: no "Knock, knock.", no "Come in!" (`enterPerson`,
  `knockAndEnter`; the `come` lines are still in `PEOPLE`, unused). A click up to 9 px outside a study
  you can enter counts as a click on it (`nearDoor`, `lit` on the map spot).
- **Bart's monitor opens the slides with nothing said** before or after (`presentTalk`). A slide shows
  its title and first bullet; each step forward adds a bullet, each step back takes one away
  (`DECK.b`, `showBullets`). The slides are `public/semibart/talk.md`, which Bart edits himself.
- **Frances sits behind a standard desk** (Bart: the reading chair was "not a super flattering look");
  the Almanac is an open book on it and still opens almanac.tunn3l.sh. `readingScene` is still there
  for anyone who wants the chair. `roster.json` was rebuilt.
- **Two new things that open a page**: three law books on the right end of Ian's desk (ola.cx/mrd; the
  wall map still opens the story), and a clipboard with ticks on Bart's desk (bartin16.xyz/seminar).
- **Walking into study 29 you stop at the left end of Ian's desk**, facing him (`enterPerson`, x = his desk's
  centre minus 34), so Ian and the law books stay in view; every other study still stops at its plan's `enterX`.
- To sign a browser in on localhost without a passcode: `ACCOUNTS.md`, last section.

## The look: set_look (2026-12-02)

The door-frame Claude has a third thing it changes besides the room and the lines: the person's own
figure. `set_look` (social-agent.ts) takes the parts `bust()` can draw (skin, hair color and style,
top and its color, glasses, beard, stubble, moustache, earrings), `cleanAvatar` (social.ts) keeps
only those and adds the shades, and it is stored as `avatar` inside the person's row in
`semibart_personas`. The browser (claude.js, `applyLook`) lays it over the same `LOOKS` object the
game draws from, so the desk figure, the map walker and the seminar seat all change, for everyone.
The agent is told how each person looks now from `roster.json` `looks` (roster.mjs writes it).
Anything a figure cannot wear (a hat, a costume) the agent offers to draw in the room instead.
Bart at his desk is hand-drawn and keeps its colors; his walker changes.

One real message without a browser: `npx tsx scripts/semibart/agent-try.ts <character> "<message>"
[--clean]` (it takes its own ticker lines down; `--clean` puts lines, look and room back). Measured
Dec 2 on Janzen's account: a look change 9 s, new lines 7 s, a room change 35 s.

## The ghosts in the studies (2026-12-02; picked by the fellows since 2026-12-03)

Outside every real study at CASBS hangs a list of the fellows who had it before: the Ghosts in
the Study. In the game they drift through the studies as plain grey sheet ghosts
(`public/semibart/ghosts.js`, loaded by notes.js). They all look alike and their hover name is
"ghost": you tell them apart by what they say, and they give their name only when asked or guessed.

**The card.** Every numbered study on the Center's list has a "Ghosts in the Study" card pinned to
the inside of its door (x 13-26, y 37-47). Click it and it opens as a sheet: everyone who had the
study, by year, with their field. The people of that study tick up to five each (in a shared study
each room-mate has their own five; the sheet shows the others' ticks with their names) and can
change them any time; anyone else sees the ticks and cannot change them. Esc closes it. Rooms with
no number on the Center's list (the 00x offices, 060, the named staff rooms) have no card. Bart's
study, 16, has one (his account's study is `16`, the list's key is `16`, and ghosts.js maps his room
to `16`).
The list is `src/lib/semibart/ghost-roster.json`, 3,140 fellows in 54 studies, built from the
Center's own data by `node scripts/semibart/ghosts-build.mjs` (id `lastname-firstname-startyear`).

**The note.** The first time anyone picks a given person, the server writes a note about them once,
for everyone (`writeNote` in `src/lib/semibart/ghost-picks.ts`: Sonnet 5.5 with the
`web_search_20250305` tool, about 15-20 s): who they are, field, best-known work, real views, manner,
era, whether and when they died, two opening lines, the sources. Only what the search found; a
fellow with little public record gets `record: "thin"` and speaks modestly from field, institution
and year. The pick is saved at once and the note is written after the answer has gone out
(`after()` in `src/app/api/semibart/ghosts/route.ts`); until it is ready that ghost does not drift
in. A failed note, or one stuck writing for ten minutes, is written again the next time one of its
pickers opens the study.

**The voice.** Every ghost talks on Haiku 5.5 (`ghostReply` in `src/lib/semibart/ghosts.ts`), fed
its note: first person, one or two sentences, plain text, accurate, nothing invented, not for laughs
(VOICE.md). A fellow who has died speaks as now and knows nothing after. A living fellow's ghost is
what they left behind in the study in their fellowship year: it knows its work up to then, knows the
living person went on, and does not speak for them. The ten hand-written ghosts (Parsons, Koopmans,
Foot and Riker in 36, Friedman, Bronfenbrenner and Wallerstein in 51, Feferman in 47, Brodbeck in
11, Shannon in 50; `GHOSTS` in both files) still haunt any study whose people have picked nobody,
and which of them you have met is still kept in the browser (`localStorage` `semibart:ghosts`).

**Who drifts where.** In your own study, four to seven seconds after you walk in, one of your five
drifts through, the ones you have not really talked with first, and another half a minute after it
goes. In someone else's study, one of its people's picks on about one visit in four. A study whose
people have picked nobody behaves as before (the ten). Nothing drifts in a numbered study until the
server has answered.

**Memory.** Every player's conversation with every ghost is kept on the server, and the ghost sees
the earlier turns (the last 40) when the player comes back. Three exchanges with one of your own five
is a "real talk"; the server counts them, and the player says so when the chat closes ("Two of my
five ghosts. Real conversations."). Each line counts against the same daily allowance as the
door-frame Claude (`countTurn`).

**Tables** (schema `025_semibart_ghosts.sql`, applied 2026-12-03 with `supabase db query --linked -f`):
`semibart_ghost_picks` (character, study, ghost_id), `semibart_ghost_notes` (ghost_id, status
writing / ready / failed, note jsonb), `semibart_ghost_turns` (character, ghost_id, role user /
ghost, text). The check account may pick in any study under its own name; everyone else only in
their own (`canPickIn`).

**Routes.** `GET /api/semibart/ghosts?study=36` → `{ canPick, max, list, mine, owners: [{ character,
name, picks }], ready: { id: { openers } }, exchanges, talked, writing }`; `POST { study, picks }`
saves the viewer's picks and answers the same. `POST /api/semibart/ghost { ghost, text, opener? }`
→ `{ reply, talked?, of?, real? }` (`opener`: the line the ghost opened this visit with, stored before
the player's line).

**A ghost's line** asks for 140 characters; one that still runs past 180 is cut at the end of its
last whole sentence (`trimLine` in `ghosts.ts`), never mid-word.

**For the book and the gong** (functions in `ghost-picks.ts` unless noted): `picksOf(character,
study?)` a player's five; `ghostNote(id)` the note or null; `conversation(character, ghostId)` the
turns, oldest first; `realTalks(user, study)`; `rosterGhost(id)` and `studyList(study)`;
`ghostSays(id, prompt)` and `ghostReply(id, turns)` in `ghosts.ts`, one line in the ghost's voice
(no allowance, nothing stored).

**Trying it.** One conversation from the shell: `set -a; source ./.env.local; set +a;
npx tsx scripts/semibart/ghost-try.ts gordon-deborah-2001 check "who are you?"` (a roster ghost
must be picked by someone; the ten work always, e.g. `friedman`); `ghost-try.ts --note <id>` writes
and prints a note without storing it. In a browser:
`node scripts/semibart/ghosts-check.mjs <dir>` against `next dev -p 3277` signs in as `check`, opens
the card in Study 36, picks a ghost, waits for the note, lets it drift in, talks three lines, shoots
the card and the ghost, and takes its picks and turns out again.

## The gong (2026-12-03)

Bart: "we want a Gong feature in the seminar room. Where you bang the gong (that's how we start each
seminar)." "I like that you're convening all 5. Also, we could send a message to anyone in the game at
that time telling them it's gong time and if they click a button it takes them straight there. So it's
like starting a group chat." And: "We won't need a chat log. That's a little creepy."

- **The gong** (`public/semibart/gong.js`, loaded by notes.js): brass on a dark stand right of the
  screen (disc at 309, 101). Click it and you bang it: a synthesized tam-tam (inharmonic partials and a
  noise bloom, no audio file), the music stops, the seminar's six leave the table (`S.sem.gone`), the
  mic refuses ("The gong has the floor.") and no wreck is shown. The ringer's five ghosts come through
  the left wall one after another and take the back row (grey sheets above the chairs). One gong at a
  time per channel (a partial unique index); one ring per person in ten minutes.
- **Gong time, for everyone.** The events feed answers `{ events, gong }`; `ticker.js` shows the one
  message in the wire strip (it opens the strip even if shut) with one yellow control, and
  `questGong.go()` stops whatever is playing and runs `enterSeminar` from anywhere. In the try the
  second game had it 4.3 s after the bang (the poll is every 12 s, the CDN holds 4). It goes when a
  poll finds no gong. VOICE.md has this as the one thing that appears by itself.
- **The room during a gong.** Everyone who came sits at the table as themselves (in order of arrival,
  five seats; a sixth is not drawn). One line to type on (claude.js's `.cl-panel`, a gold edge); Esc
  closes it, clicking the gong, a ghost or a person opens it again. Each line floats over its speaker
  for a few seconds, people in their own colour, ghosts in grey; the newest sits by its speaker and an
  older one in its way moves up or goes. Games in the room ask `GET /api/semibart/gong?after=` every
  2 s, not through the CDN (it also marks them there).
- **The ghosts in the conversation.** After a person's line, `after()` runs one Haiku 5.5 call that
  answers a number (which ghost, or 0); most lines get 0. The line itself is `ghostSays` with the last
  few lines the speaker's game sent along (`recent`, at most 8, never stored). It counts against the
  day of the person it answers (`countTurn`, room `gong:<id>`). Ghost lines are stored as `g0`..`g4`,
  the seat, so no game is told a ghost's id.
- **No log.** A line is deleted about 30 s after it was said (on the next poll), and all lines and the
  list of who was there go when the gong ends. Nothing reaches `semibart_ghost_turns`, the books or the
  wire, except "<Name> rang the gong in the seminar room."
- **The end.** The ringer leaves the room (the game posts `leave`; a closed tab stops polling and
  counts as leaving after 90 s), the room has been empty for three minutes, or thirty minutes. Checked
  lazily whenever anyone asks (`liveGong`). The ghosts go back through the wall; those still in the room
  hear "Quiet again."; the next person to walk in finds the ordinary seminar.
- **Server** `src/lib/semibart/gong.ts` (`ring`, `room`, `say`, `leave`, `liveGong`, `gongForFeed`),
  handler `gong` in `social-handlers.ts`, route `src/app/api/semibart/gong/route.ts`: `GET ?after=ID`
  -> `{ gong, people, lines }`; `POST { action: 'ring' | 'say' | 'leave', text?, recent? }`.
- **Tables** (schema `027_semibart_gong.sql`, applied 2026-12-03): `semibart_gongs` (channel, ringer,
  name, ghosts, started_at, ended_at, end_reason), `semibart_gong_people`, `semibart_gong_lines`.
- **Check accounts ring on their own channel.** Any account named `check` or `check<N>` rings on
  channel `check`; only those games add `&ch=check` to the events poll, so a real player's game never
  hears a check gong, and a check gong puts nothing on the wire. `check2` (role user, study 0, a random
  passcode nobody knows, not in the game's roster or Who's where) was made for the second player.
- **Trying it**: `set -a; source ./.env.local; set +a; node scripts/semibart/gong-check.mjs <dir>`
  against `next dev -p 3277`: two games as `check` and `check2`, `check` picks five in Study 36 and
  bangs the gong with a real click, `check2` gets the message on the map and clicks through, both type a
  line (one to Parsons), a ghost answers, `check` walks out of the door and it ends; then it confirms
  no line or person row is left and nothing went on the wire, shoots `gong-message.png` and
  `gong-room-A.png` / `-B.png`, and takes `check`'s picks out again.

## Notifications by email (2026-12-04, `src/lib/semibart/notify.ts`)

Bart: "It's gonna live in people's profile, and they can toggle it on and add their email address. And
the default behavior will be that it sends you an email ... when somebody leaves a message for you on
your board in your room. And then for me, Bart, it will have an additional notification each time
somebody does something in the app, and even each time somebody uses the app and signs in."

- **Where:** the menu under your picture has Notifications: a line for the address and an On/Off
  switch. Off until there is an address; saving a new address turns it on. The address is private:
  only your own `/me` carries it (`notify: { email, on }`); `POST /api/semibart/notify { email, on }`
  saves it, an empty address turns it off.
- **Everyone:** one email per note someone else leaves for you (`noteForYou`), subject `A note from
  <Name> on your desk`, the note's words, the link to casbs.quest. Never for your own note.
- **Bart** (`bart`, set for him in schema 029): one email (`forBart`) for every sign-in, note, room
  change or undo, new lines, new look, book change, line to a ghost, ghost picks, gong rung, line said
  at the gong, flame war, broom, book written by the ghosts, passcode set, and ghost activated or
  signed in (live ghosts). **No names and nothing anyone wrote** (Bart, Dec 4: 'i get messages that say
  stuff like "Amy left a note for Brian" - that's creepy. Don't email me that level of detail (just
  "someone left a note for someone!" or some such)'): the subject is `Quest: someone <what>` ("someone
  left a note for someone", "someone talked with a ghost", "someone changed a study", "someone signed
  in"), the body the time and the link. The one kind that still names who and gives a line of detail
  (`forBartNamed`) is a live ghost brought back or signing in for the first time: the card and the wire
  show the same to everyone, and it is the kind he may have to undo. No digest, no rate
  limit. His own actions, `check`, `check2`, `check3` and `demobart` never send one, of either kind.
- **How:** SendGrid by fetch, `SENDGRID_API_KEY`, from `CASBS Quest <quest@kochitolabs.com>`, plain text.
  A route hands the email to `soon()`, which runs it after the answer through next/server's `after()`;
  the route registers that by importing `src/app/api/semibart/later.ts` (a new route that can cause an
  email must import it, or notify.ts logs that nothing was sent). A failed send is logged, never thrown.
- Proof (Dec 4): the two kinds sent once to Bart by calling the functions directly, 202 and 202.

## Live ghosts (2026-12-04, `src/lib/semibart/live-ghosts.ts`, schema 030)

Bart: "ghosts can be live in the app ... by clicking on the icon for Claude in their room, they can just
type the name of a ghost and ask for that ghost to be activated, and then that user will specify a login
code ... They will live in this virtual way in their old study with a little message board presence, and
they'll be able to leave notes on message boards and otherwise participate in the app, except they don't
have a full office that they can decorate and so on."

- **Bringing one back** (the invite-link way, decided the same evening; Bart: "we need a ui for picking
  someone to revive"). The Ghosts in the Study card opens in every numbered study for anyone signed in;
  each row has a small yellow sheet-ghost control, "Bring to life" (ghosts.js `liveCell`). Pressing it
  (`POST /api/semibart/ghosts { study, revive: id }` -> `activateGhost`) makes the row (first name +
  `ghost`; taken, + last initial) with no passcode and a token (sha256 in `invite_hash`, 14 days
  in `invite_expires`, schema 031) and shows https://casbs.quest/?ghost=<token> under the row with Copy and
  "Send it to whoever should be <Name>. It keeps working for a day after it is first opened." The card's GET carries `live: { id: { login, by,
  byName, signedIn, mine, again } }`: the row says who brought them back, and for that person, until the ghost
  has set a passcode, the control is "Copy the link again" (a fresh token; the old one dies). After that,
  only the state. (Until Dec 4 the cut was the first sign-in: a ghost who opened the link and closed the tab
  before setting a passcode was locked out, the link spent and no new one to be had.) The door-frame Claude's `activate_ghost` tool ("bring back Elinor Ostrom") runs the same code and
  answers with the link. A ghost of a study with no room in the game (3, 17-20, 23, 26) is refused.
- **A ghost leans** (Dec 5, `public/semibart/lean.js`, `src/lib/semibart/lean.ts`, schema 033). Bart: "A ghost can
  cause trouble in their study: they can click on items and that moves them slightly out of place ... We don't
  want to fat finger this too easily ... we don't want MASSIVE MESSES just 'something's a little off'." A live
  ghost in its old study clicks a thing, hears its usual line, and one control appears where choices do,
  "Lean on it" (gone at the next click). Pressing it (`POST /api/semibart/lean { room, thing, r }`) makes the
  thing give by a pixel or two for everyone: a thing on the wall tilts, a thing lower down leans. The room's
  own drawing is not touched; lean.js copies the thing's rectangle off the picture in three bands, each a pixel
  further over. Limits: one lean a day per ghost (California's day), one thing off per study (a new lean
  replaces the old), only things that stand nearly clear of other things, never a person, the door or the
  window. Nothing is announced. A fellow of that study who clicks the thing says "This is not how I left it."
  and it goes back (`{ room, right: 1 }`); left alone it is back after two days. What is off rides on the
  rooms poll (`GET /api/semibart/rooms` -> `off`). Check: `lean-check.mjs <dir>`.
- **How a revived ghost looks, and what it wears** (Dec 5). Bart: "Revived ghosts should look different from
  regular ghosts. A different color shade and / or shape." The ghosts the game makes up are cold grey and
  see-through; a revived one is warm cream and solid, with a glint in each eye, cheeks, a small smile and a
  curl on top (`liveGhost` in index.html, `quest.gfx.liveGhost(ctx, x, y, frame, style)`; anything that draws
  a revived ghost uses it). And: "Ghosts can trick themselves out from their claude/chat icon. But make it
  super simple. Let them pick between a sticker, a tattoo, a mark (scar?), a hat. Make it button operated".
  A ghost's click on the Claude of its old study opens the box of things (`wardrobe.js`): four buttons, Hat,
  Sticker, Tattoo, Mark, each a picture of the ghost wearing what that kind is set to; a press goes to the next
  of three, then none (keys 1 to 4 too). Saved as four digits in `semibart_users.ghost_style` (schema 034,
  `POST /api/semibart/style`), sent with `/me` and with a study's ghost boards (`style`).
- **A ghost's note** (Dec 5) is a scrap of the sheet: pale, violet ink, the scalloped hem as its bottom edge,
  on boards, desks, doors, the cafeteria board and the card you read (`from.ghost` from the server;
  `PAPER.ghost`, `.nb-ghost` in notes.js). And a ghost's board is first in the room's list of things, so a
  click on it is never taken by something the room's own code drew at that spot (it was, in Study 16).
- **A ghost's band** (Dec 5; Bart: "when a revived ghosts bangs the gong, the room is emptied and they are
  starting a band, they can pick what instrument to play and choose between Jazz, Blues, Rocky, Heavy Metal
  music, then the band just plays - all ghosts. Party in the seminar room"). A revived ghost's bang asks what
  it plays (Guitar, Bass, Drums, Keys, Sax) and what kind of music; the server makes the band (`band` on the
  gong, schema 035, `gong.ts`): the ringer in front under the ceiling lamp, up to four other revived ghosts
  that have signed in on the table, grey made-up ghosts for the rest. The lights go down, a beam on each
  player steps through the genre's colors, spots jump on the wall, notes rise; the music is made in the game
  (`band.js`, one arrangement per genre, the ringer's instrument in front), counted from the server's start
  time so every game in the room plays together, and the theme is off until it ends. The wire says "Gong. The
  ghost of <Name> is starting a band."; no line to type on. It ends as a gong ends. A ghost a check account
  brought back rings on the check channel. Check `band-check.mjs` (`--look` draws a made-up band, `--sound`
  measures the four genres offline).
- **Who can be brought back** (the same evening; Bart: "MOST casbs ghosts are probably deceased ... i think we
  should not let those ghosts be revived - insensitive"). 1,643 of the 3,140 can be sent a link; a past
  fellow recorded or presumed dead cannot, and has no control on the card. The rules, the numbers and how to
  fix one person are in `GHOST-INVITES.md`; the list is `src/lib/semibart/ghost-vital.json`, the gate
  `mayInvite` in `ghost-picks.ts`. It is only about links: everyone can still be picked as a ghost.
- **The link.** accounts.js sees `?ghost=`, posts it to `POST /api/semibart/invite` (`redeemInvite`: the
  ghost is signed in, and the link keeps working for 24 hours from that first opening, as often as it is
  opened; Bart, Dec 4, after John Markoff's link was spent by a look at it before John got there: "this
  sounds too brittle ... it should just work for 24 hours after first opened or some such"), puts the
  visitor in its old study beside the board and, while the ghost has no passcode, opens the
  passcode pane, with the sign-in name and no current passcode (a ghost without a passcode can only
  come in by its link; `passcodeMatches` refuses it otherwise). That first sign-in instantiates it.
- **Signed in**, the ghost walks the campus as the grey sheet (`drawGhostMe` in index.html; on the map a
  5 x 8 sheet), knocks at its old study like a visitor, leaves notes on any desk and any ghost's board, has
  the menu with a passcode and Notifications, and shows in Who's where as "<Name> (ghost)" (GET
  `/api/semibart/desk?ghosts=1`). Its first sign-in puts "The ghost of <Name> is back in Study N." on the wire.
- **The board.** From its first sign-in, a small cork board in the room of its old study (notes.js
  `ghostFrames`: 30 x 32, between the window and the room's own board; in Bart's study between the framed
  record and the bookshelf; a second ghost of one study under the first), with a brass plate carrying its
  last name. The desk GET returns `ghosts: [{ character, name, notes }]` beside `notes`. Click it to read;
  "Leave a note" (anyone) or "Post on my board" (the ghost itself) opens the pad.
  The room's own pad (the sticky notes on the desk, "Leave a note" on the room's board) lists the
  study's live ghosts beside the people who have it, "John Markoff (ghost)", the way a shared study
  lists its room-mates (Bart, Dec 4: "That should work the same way it works for people who split
  offices: you can choose who the message is for"); a note for a ghost goes on the ghost's board.
- **No room.** `mayDecorate` and `canPickIn` refuse a ghost account; the spark in its old study answers
  "Ghosts do not decorate. The study belongs to the living now." without a model call.
- **The AI ghosts are untouched**: picks, conversations, the gong and the books work as before.
- **Quiet:** a ghost brought back by `check`, `check2`, `check3` or `demobart` (`activated_by`) is quiet like
  them: no wire line, no email to Bart, and it is left out of Who's where.
- **Check:** `node scripts/semibart/live-ghost-check.mjs <dir> [base]` presses Bring to life on Franklin
  Zimring's row (Study 1, Daniel's room; shot `ghost-picker-<host>.png`), opens the link in a fresh
  browser, sets a passcode in the pane, signs in again with it, sees the link dead, posts on his board, leaves him a note from the second
  check account, reads and shoots the board, sees a room change refused, then deletes the account and its
  notes. Base `https://casbs.quest` runs it with `check2` and `check3`.


## The announcement board (2026-12-04, `public/semibart/board.js`, `src/lib/semibart/board.ts`, schema 032)

Bart: "Add an announcement board to Casper's Quest ... Put it in front of the cafeteria, because that's
where our real announcement board lives ... let anybody be able to post to it and write on it." And of the
checkbox, the same day: "not simply what's pinned here, but it's to be emailed periodic updates on new
features."

- **On the map** it stands in the court outside the dining room's door (world x 214, y 311; board.js
  draws it in `mapOver`): two posts, a little roof, cork, three papers. Its hover name is "Announcement
  board". When the newest notice is newer than the last one you saw there (`localStorage`
  `semibart:board-seen:<you>`), the left paper is the yellow accent; nothing else announces it.
- **Close up** (index.html, "the announcement board": `BOARD_ROOM`, `toBoard`, `boardLayout`,
  `drawBoardRoom`): the dining room's wall and the court, a free-standing cork board under a roof. The
  notices are the door's sticky notes (`drawDoorNote`: tape, lean, folded corner, the name in blue pen),
  their words in the door's letters, 13 to a line, at most five lines (a longer one ends in "..."),
  with how long ago in grey pencil where the name leaves room. Newest first, six to a page, two rows of
  three. The right column: the printed card with the pixel checkbox, a blank sheet with a pin and a pen
  ("Pin a notice"), and paper tabs "OLDER" / "NEWEST" for paging. A notice clicked reads large in the
  notes' close-up; its author or an admin can take it down there. The walk on the left goes back.
- **Pinning:** anyone signed in (fellows, live ghosts, Bart), 280 characters, the notes' pad. A notice is a
  `semibart_notes` row with `place = 'board'` and no `to_user`; 30 notes of any kind a day per person.
  A real account's notice puts "<Name> pinned something by the cafeteria." on the wire and sends Bart his
  `forBart` email; a check account's (and demobart's, and their ghosts') notices are seen only by
  check accounts, cause no wire line and no email. No email goes to anyone else for a notice.
- `GET /api/semibart/board[?before=<created_at>]` -> `{ notices, more, newest }`; `POST { body }`;
  `DELETE ?id=`. Signed in only.
- **The checkbox: news by email.** The card reads "New things get built here. Tell me by email." Ticking
  it with no address on the account asks for one on the game's typing line (`@` prompt, the yellow
  accent); the address is the one Notifications holds. Unticking turns it off and keeps the address. The
  same switch is the second one under Notifications in the menu, "News about new features, now and
  then". Stored as `news_mail` on `semibart_users` (`news` in `/me`'s `notify` and in
  `POST /api/semibart/notify`). Bart's is ticked.
- **Sending news** is done from the desk: `node scripts/semibart/send-update.mjs --subject "..." --file
  update.txt [--dry] [--again]` sends one plain-text email from `CASBS Quest <quest@kochitolabs.com>` to
  everyone ticked (never the check accounts or demobart), ending with how to stop, prints each first name
  with SendGrid's status, and records the send in `semibart_updates`; a subject already sent is refused
  without `--again`. `--dry` lists who and prints the email.
- **The first notice** is Bart's, put in the data with the schema: "This board is open. Pin what the
  others should know." No wire line, no email.
- **Check:** `node scripts/semibart/board-check.mjs <dir> [base]` walks up to the board from the map, pins
  a notice through the pad, reads it large, ticks the card with no address (typing one on the line),
  unticks it, sees the notice as the second check account (who cannot take it down), sees no wire line,
  and has the author take it down; it deletes what it pinned and puts the first account's address back.
  It sends nothing.
