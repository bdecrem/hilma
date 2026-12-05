# CASBS Quest accounts (2026-11-12)

Everyone signs in before they play: **first name + passcode**. The first passcode is your
study number (Bart: `bart` / `16`); your own square in the dock at the bottom left is the one
place to change it to four digits of your own (it shows a dot until you have). All 49 people are
seeded, so nobody signs up. Bart is the first admin.

## The staff (2026-12-02)

The 13 staff are characters like the fellows (schema 004): a line and a look each in `FELLOWS` /
`LOOKS` (from their CASBS staff page; Janzen Alejo has no page, so a generic look), an office you
can walk into, a sign-in. Eight have a number on the door (002, 003, 005, 21, 22, 24, 25, 060) and
it is their first passcode. Five work in a room with a name: Cooper (`reception`), Janzen
(`office`, the one past 002), Jason and Fatma (`library`, shared), Jeremy (`kitchen`). For them
`study` holds that name and the first passcode is **000** (`firstPasscode` in auth.ts). The words
for a room come from `placeOf` in index.html and `placeName` in rooms.ts; keep the two alike.

## Server (src/lib/semibart, no Next imports: movable to the game's own project)

- `sessionUser(req: Request): Promise<SemibartUser | null>` in `auth.ts` is the one function
  every route needs. `SemibartUser` = `{ id (uuid), character, name, study, role: 'user' | 'admin' }`.
  `userByCharacter(slug)` answers "who owns this room".
- A user owns exactly one **character**: the game's lowercase slug (`bart`, `daniel`, `inbal`),
  which is also the room key. Same study number = same room (27, 28, 29 and 016 are shared;
  the room key is the host: kevin, jacqueline, ian, toussaint).
- Session: cookie `semibart_session`, HMAC-signed with `SEMIBART_SESSION_SECRET`. Changing a
  passcode bumps `session_version`, which ends every other session.
- Passcodes: scrypt; null hash = still the study number ("016" and "16" both open 016).
  Six tries lock a name for five minutes; each attempt is counted and the lock checked in one
  statement (`semibart_try_login`, schema 003) before the passcode is looked at, so parallel guesses
  can't slip past it.
- Handlers (`handlers.ts`, plain `Request -> Response`), mounted one line each in
  `src/app/api/semibart/<name>/route.ts`:
  - `GET /api/semibart/me` → `{ user: { character, name, study, role, passcodeIsDefault } | null }`
  - `POST /api/semibart/login { name, passcode }` (first name, nickname, full name or slug)
  - `POST /api/semibart/logout`
  - `POST /api/semibart/passcode { current, next }` (signed in; next = four digits)
  - `POST /api/semibart/notify { email, on }` (signed in): your notifications; `/me` carries `notify: { email, on }`
  - `GET /api/semibart/notes?for=a,b` · `POST { to, body }` · `DELETE ?id=` (signed in).
    **The rule: a note on a desk is readable by any signed-in fellow** (Bart's call, 2026-11-12).
    The game reads desks through `/api/semibart/desk` (social.ts, same rule); this GET agrees.
    Writes go through `leaveNote` / `removeNote` either way. 140 characters, 30 a day per author;
    the reader, the author or an admin can take a note down.
  - `GET /api/semibart/admin/users`, `POST /api/semibart/admin/reset { character }` (admin)
- Env: `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `SEMIBART_SESSION_SECRET` (in `.env.local`,
  Vercel `hilma` production, and the ops vault).

## Tables (apps/semibart/schema; accounts own 001-009, rooms 010+)

- `001_semibart_users.sql`: `semibart_users` (+ the seed of all 49, Bart admin).
- `002_semibart_notes.sql`: `semibart_notes` (sticky notes, soft-deleted with `removed_at`).
- `003_semibart_login_attempts.sql`: `semibart_try_login(user)`, the atomic attempt counter.
- `031_semibart_ghost_invites.sql`: `invite_hash`, `invite_expires`: a live ghost's invite link (good 14 days unopened, then 24 hours from its first opening).
  A ghost with no passcode signs in only by that link (`POST /api/semibart/invite`), then sets one with no current passcode.
- `030_semibart_live_ghosts.sql`: `kind` ('person' | 'ghost'), `ghost_id`, `activated_by` on `semibart_users`.
  A live ghost is a row of kind 'ghost' (character = login, e.g. `bruceghost`; study = its old study);
  `SemibartUser` carries `kind` and `quiet` (check accounts, demobart, and a ghost one of them activated).
  SOCIAL.md, "Live ghosts".
- `029_semibart_notify.sql`: `email`, `notify` on `semibart_users` (email notifications, SOCIAL.md).
  Not in `FULL` on purpose: only `notify.ts` reads the address, and only the owner's `/me` returns it.
- Row-level security on, no policies; only server code with the service key touches them.
- Apply: `supabase db query --linked -f apps/semibart/schema/<file>` (if the CLI's login has
  expired, prefix `SUPABASE_ACCESS_TOKEN` from the ops vault).

## Browser (public/semibart/accounts.js)

- The title card asks for name + passcode before Start; you start at your own door.
- `window.quest.me` = the `/me` user or null (undefined until loaded); a `semibart:user` event
  fires on window whenever it changes. Your own room: `quest.occupants(S.room).includes(quest.me.character)`.
- Your square in the dock (bottom left, `ticker.js`) opens your menu: sound, full screen, your
  passcode ("Set your own passcode" and a dot while it's still the study number), sign out, and
  for admins the roster with a reset. There is no padlock in the
  rooms: one place for the account.

## Point of view (index.html)

Signed in, you are your character. You walk in your own colors (map sprite and room figure
colored from your seminar look). Your study opens without a knock and your chair is empty
until you sit (click it); sitting shows the room as everyone sees it, you at your desk, and
clicking yourself, the floor or the door stands you up. Other studies keep their fellow at
the desk: their stand-in while they're away. In the seminar you're never at the table twice.
`quest.S.seated` and a `semibart:seated` event; a rider's `roomHide` name `person:<slug>`
hides one person; `gfx.person` and `roomPersonAt` skip you while your own study waits for you.

## Riding on the game (public/semibart/index.html)

Files that add to the game push functions into `window.quest.hooks` instead of editing it:
`roomBack(roomKey, t)` (after the room's light, before people), `roomMid` (before you are
drawn), `roomFront` (after you), all in room coordinates inside the OY translate, in the
person rooms and Bart's; `roomSpots(roomKey) -> hotspots` (prepended in those rooms);
`keyBlock(e) -> true` holds the game's keys while an overlay is open. `quest.gfx` has the
pixel helpers. `quest.desks(room)` lists every desk in a room (one per person in the shared studies, see
ROOMS.md) and `quest.plan(room)` says `'duo'`, `'trio'` or null. Script tags, in order: accounts.js, rooms.js (rooms agent), notes.js (desk notes UI).

Check: `set -a; source .env.local; set +a; node scripts/semibart/accounts-check.mjs <dir>`
against `next dev -p 3277`. It signs in with the check-only admin account (`check`, its long
passcode in `.env.local` as SEMIBART_CHECK_NAME / SEMIBART_CHECK_PASS and in the ops vault;
recreate with `node scripts/semibart/make-check-account.mjs`), never a real fellow, and changes
no passcode; the point-of-view part pretends in the page to be Inbal, Mikael and a seminar speaker.

## Checks against the live site (2026-12-03)

The live site's session secret is not on any dev machine, so a cookie signed locally opens only
localhost. `scripts/semibart/check-session.mjs` is how a headless check signs in: on localhost it
signs a cookie for `check` / `check2`; on a live URL it goes through the real sign-in as `check2`
and `check3` (role user, study 0, off the roster), whose passcodes it makes the first time and
keeps in `.env.local` (`SEMIBART_CHECK2_PASS`, `SEMIBART_CHECK3_PASS`). It never touches `check`,
whose passcode other machines hold. Any account named `check`, `check2`, ... may pick ghosts in any
study, rings the gong on the check channel and puts nothing on the wire. So both run on the live
game after a deploy: `ghosts-check.mjs <dir> https://ola.cx/semibart` and
`gong-check.mjs <dir> https://ola.cx/semibart`.

## Decided (2026-11-12): sign-in strength stays as is, for now

Names and study numbers are public in the game, and most accounts still use the study number as
their passcode, so anyone with the link can sign in as a fellow who hasn't set their own code.
Bart's call: fine as is for now. If it changes, the proposal was a shared word given out at the
seminar, required only while an account still uses its study number, plus choosing your own four
digits at that first sign-in (accounts.js and src/lib/semibart/auth.ts; index.html doesn't change).

## Signing in on localhost without a passcode (2026-11-30)

`node scripts/semibart/local-signin.mjs demobart [port, default 3277]` opens the local game signed in
as that account: it signs a cookie with this machine's own `SEMIBART_SESSION_SECRET` (it adds one to
`.env.local` the first time; the live site's secret is not on this iMac, so the cookie opens only
localhost). Start the dev server with the database key from `.env.local` given explicitly
(`SUPABASE_SERVICE_KEY="$GOOD" npx next dev --turbopack -p 3277`): a dev server that inherited the
shell's old key answers 500 on every `/api/semibart/*` call that reads the database, which is what the
one on port 3000 did that day.

