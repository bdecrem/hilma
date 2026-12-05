# CASBS Quest: the voice (2026-11-13)

Bart asked for one curator and a strong voice: in how the game looks, what it says, and how it
behaves. These are the rules every change is held to. When a new thing does not fit one of them,
the thing changes, not the rule.

## How it talks

- **Deadpan.** The game is a dry observer of academic life. Short declarative sentences. The joke
  is in the second sentence, which is shorter than the first. "Occupied. Of course."
- **It never explains the joke** and never announces one. No exclamation marks except for real
  alarm ("Gah!"). No winking, no emoji, no "pun intended".
- **The subject is the life of a scholar:** the book that is not finished, the seminar that runs
  long, the room that is always booked, reviewer two, tenure, the grant. A good new line could
  only have been written about this place.
- **Things escalate.** A place worth clicking twice has something else to say the second time
  (`again()` in `index.html`: the restrooms, the library, the small conference room), and settles
  on a last line.
- **The ghosts are not comedy.** A ghost in a study talks in the real voice of the scholar it
  was, seriously and plainly, from what is known of them; it does not do bits (Bart, 2026-12-03:
  "Conversational comedy doesn't work. I've tried."). The deadpan above is the game's own voice,
  not a voice put in real people's mouths.
- **Second person never.** The player's character says "I". Claude says what is now true ("Ten
  rats. One is already in your bookshelf."), not what it did.

## How it looks

- **The world speaks; the interface does not.** Everything anyone says, Claude included, is
  outlined pixel text floating by the speaker's head, in the speaker's colour. No speech boxes,
  no headers, no avatars beside text.
- **One of everything.** One typeface (Jersey 15). One accent for the interface (the yellow,
  `--hot`). One place for controls: the dock at the bottom left, three small squares (the wire,
  Who's where, you). One line to type on. Nothing in any other corner, ever.
- **Pictures before words.** A control is an icon; its words are in its `aria-label`. The
  interface itself never jokes.
- **A name appears only when you can do something.** Doors, people, Claude, notes, things that
  open. Scenery and the campus's small jokes have no hover name: clicking them is the discovery.
- **Pixels are honest.** No gradients, no soft shadows, no rounded corners, no easing: things
  move in steps. Translucency is for light, glass and shadow.
- **Diegetic first.** If something can live in the room (a note on a desk, a name plate, a stack
  of pages, a spark on the door frame), it lives in the room and not in a panel.

## How it behaves

- **You are one click from the game at all times.** Esc closes anything. Nothing opens by itself.
  One exception: gong time (2026-12-03). When someone bangs the gong in the seminar room, every open
  game shows one line on the wire, "Gong. <Name> is convening their ghosts.", with one yellow control
  that goes straight to the seminar room, until the gong ends. Bart asked for it in so many words: "we
  could send a message to anyone in the game at that time telling them it's gong time and if they click
  a button it takes them straight there. So it's like starting a group chat." It lives in the wire
  strip and uses the one accent; it is not a box in a new corner. Nothing else appears by itself.
- **Nothing asks twice.** No confirmations, no tutorials, no tips. The title card has four lines
  (the things worth doing: decorate, leave notes, talk to your ghosts, and since 2026-12-04 read the board
  by the cafeteria; the controls left it on 2026-11-13) and that is all the game ever explains, unless asked: the menu under your
  picture has one Help pane, four short things to do, and it never opens by itself (Bart,
  2026-11-13).
- **The game rewards looking around,** quietly: a grey spine on the shelf, a second line at a door.
  It never points at its own rewards.
- **Other people are the point.** What a fellow does shows up for everyone: on their desk, in
  their room, on the wire.

## On a phone (2026-12-03, `public/semibart/phone.js`)

Upright is the phone's mode (Bart tried both: sideways, Safari's own bars leave the game 481 x 271 points and
the keyboard covers what is left; an iPhone has no full screen for a web page). On a narrow upright screen:

- **The picture is close up**, twice the size, in a window at the top; you see half the room. It follows your
  character; a drag looks around. **Pinch in** for the whole room, small; **pinch out** for close up. Two
  sizes, nothing in between.
- **Press and hold is "look"** (a computer's right click), and a thing's name shows while a finger is on it.
  A tap just beside a small thing counts as a tap on it.
- **The dock and every line you type on sit right under the picture**, never at the bottom of the screen: the
  keyboard would cover them. While the keyboard is up the stage is only what is left above it and the picture
  shrinks to fit, so the reply and the room stay in view.
- **Every panel has a tall layout** (the one style block in `phone.js`, all under `html.tall`): type of 16
  points or more, buttons of 44. A new panel gets its tall rules there, and its height is never a percentage
  (inside a centring grid that puts the panel off the screen).
- Any field a finger types in is 16 points or more, upright and sideways: under that, Safari zooms the page
  in and leaves it there.
- The Help pane has a fifth line on a phone only (drag, pinch, press and hold). Full screen and the map's
  scroll bar are not offered there.

Look at it with `scripts/semibart/iphone-shots.mjs <dir> [base] [--files]` (pictures in WebKit, real touches in
Chromium). No headless browser has Safari's bars or its keyboard: after a change to the layout, the keyboard
and the pinch are tried on a real iPhone.

## The one collectible

Your book, written by your ghosts (2026-12-03; `books.js`, `ghost-book.ts`). Everyone at CASBS is
writing a book, and theirs gets written by the people who had their study before them. Pick five
from the Ghosts in the Study card on your door and really talk with each (three exchanges). Nothing
announces progress: beside your book's spine on the top shelf a thin grey spine appears for each
ghost you have really talked with. With the fifth, the five write the book together, in the
background, from the one line the game knows about your work and everything you told each of them:
one writes the preface, three write a chapter each in turn, each in their own ink, and write notes
in the margins of each other's chapters, and one draws every picture. A last page credits each as
"the ghost of <name> (<year>)". The book is sincere, not comedy: what these five would really make
of your work, in their own voices, nothing invented about real people. It leaves the shelf and stands
face-out on your desk: anyone can read it, the wire names it, and you can ask Claude on the door frame
to change it. Pick five others and really talk with all of them, and they write a new one that
replaces it. Admins can read every book from every desk. The other price is that you start to talk
like an author, more with every ghost you really talk with: footnotes, then hedges ("Arguably."),
then citing yourself ("Me, forthcoming."), then mentioning the book. It is the only thing to collect,
on purpose.

Before 2026-12-03 the book was written ahead of time, in a funny form for everyone, and its pages fell
as loose leaves under the oaks. No leaf falls any more. A book finished that way stays on its owner's
desk until their ghosts write a new one; an unfinished one stays a closed spine on the shelf.
