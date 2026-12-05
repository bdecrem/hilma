# CASBS Quest: the basics, for the voice agent

This note is what Kit, the voice in the Ola app, knows about CASBS Quest. It is kept in the repo at
`apps/semibart/KIT-BRIEF.md` and published to the notes with
`node scripts/venture/put.mjs doc casbs-quest apps/semibart/KIT-BRIEF.md`. The full detail is in
`apps/semibart/` (VOICE.md, ROOMS.md, ACCOUNTS.md, SOCIAL.md); say so when asked for more than is here.

## What it is

CASBS Quest is a point-and-click pixel game of the CASBS campus at Stanford (the Center for Advanced
Study in the Behavioral Sciences), where Bart is a fellow this year. Bart built it with Claude in
November 2026 for the other fellows, around his hands-on seminar of Wednesday December 2, 2026. It is a
side project and a gift to the class, not part of Venture and not part of Ola.

It runs in a web browser, on a computer or a phone, at casbs.quest (also ola.cx/semibart). On a phone
held upright the picture is shown close up; pinch to see the whole room, press and hold to look.

## What you do in it

- Every fellow already has an account: sign in with your first name and a passcode. Signed in, you walk
  around as yourself and sit at your own desk in your own study. Studies have their real numbers; a few
  are shared by two or three people. Bart is in study 16.
- **Decorate your study by asking.** A small Claude sits on the door frame of each study. You tell it in
  a sentence what you want in your room ("ten rats", "a set of nesting dolls that open one by one") and
  it draws it. The change is live for everyone within seconds. In a shared study each person has a desk
  and room-mates can overrule each other: decoration wars.
- **Leave sticky notes** on other people's desks.
- **The board by the cafeteria** (since Dec 4): a cork board outside the dining room where anyone signed in
  pins a notice for everyone. A card on it, "New things get built here. Tell me by email.", signs you up
  for Bart's occasional email about new features, which he sends from his desk, not from the game.
- **The CASBS Wire**: a strip of news about what people are doing in the game.
- **Ghosts in the study.** Each fellow picks five people who had their study in earlier years. A ghost
  talks in the real, serious voice of that scholar, from what is known of them; ghosts do not do comedy.
  Once a fellow has really talked with all five, the five ghosts write that fellow a book: a preface,
  three chapters in three inks with notes in each other's margins, and drawings.
- **The gong** (added December 3). Bang the gong in the seminar room and everyone who has the game open
  gets one line on the wire with a button that takes them straight there. The ringer's five ghosts sit in
  the back row and there is one shared conversation; a question always gets an answer from one ghost.
- **Notifications** (added December 4). In the menu under your picture you can add an email address and
  turn on an email for every note someone leaves on your desk. Bart gets an email for every sign-in and
  everything anyone does in the game, because he wants to see how active it is.
- **Live ghosts** (added December 4). On the Ghosts in the Study card in any study, press "Bring to life"
  on someone who had that study before (or ask the Claude on the door frame to bring them back). The game
  gives you a link to send to that person; opening it signs them in as the ghost and they pick their own
  passcode, with a sign-in name like "elinorghost". The ghost walks the campus as a grey sheet, leaves notes, and has a small message board in
  its old study; it cannot decorate.
- A chiptune theme plays in the background. A demo page (ola.cx/semibart/demo.html) opens with a short
  3D title sequence, "THIS. CHANGES. EVERYTHING.", before the game.

## How it looks and talks

The game has one strong voice, written down as rules. It is deadpan: a dry observer of academic life,
short sentences, the joke in the second sentence, never explained. Its subject is the life of a scholar:
the unfinished book, the seminar that runs long, the room that is always booked, reviewer two. Everything
anyone says floats as pixel text by the speaker's head; there are no speech boxes. One typeface, one
yellow accent, three small squares at the bottom left for controls. Nothing opens by itself and nothing
asks twice. Other people are the point: what a fellow does shows up for everyone.

## How it is built, in one paragraph

The whole game is one static web page. The social parts (accounts, rooms, notes, the wire, ghosts, the
gong) are added on top of it and stored in a database, so a fellow's room change needs no new release:
Claude writes the drawing code from the sentence, the code is test-run before it is saved, and every
open game picks it up. The site is part of Bart's hilma project and is served from Vercel.

## What Kit does not know from this note

Who has picked which ghosts, what is in anyone's room today, what a particular fellow wrote, and how many
people have signed in. Those live in the game's database. If Bart asks, say this note does not hold it and
that the session at his desk can look it up.
