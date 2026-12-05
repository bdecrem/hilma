# Who can be brought to life: how the call was made (2026-12-04)

This is a note for whoever works on the game. Nothing in the game shows it or links to it.

## What it covers, and what it does not

Since Dec 4, 2026 a fellow can press "Bring to life" beside a past fellow on a study's "Ghosts in the
Study" card and get a one-time link, so a real person can sign in as that ghost. Bart, the same day:
"MOST casbs ghosts are probably deceased ... i think we should not let those ghosts be revived -
insensitive".

So each of the 3,140 past fellows on the Center's list has one fixed answer: an invite link can be made
for them, or it cannot. **That answer is only about invite links.** Bart: "this is JUST for invite codes -
people can of course add deceased ghosts to the Council Of Ghosts". Anyone on the list, living or dead,
can still be picked as one of a fellow's five ghosts, talked with, convened at the gong, and can help
write the book.

## The rules, in order. The first that fits decides.

1. **The Center's own list, or Wikipedia's data (Wikidata), records that they died: no link.**
2. **Wikidata shows them alive** (a confident match on name, field and era, a birth date, no death date;
   someone born before about 1930 with no death date is not counted as alive, because Wikidata often
   lacks the date): **link.** Bart: "make sure if wikipedia says alive, you're in".
3. **Not settled by 1 or 2, and the fellowship year is 1976 or earlier: no link.** Bart's arithmetic: a
   fellow is about 35 at CASBS and presumed dead at 85, so 2026 - (85 - 35) = 1976.
4. **Not settled by 1 or 2, and the fellowship year is 2000 or later: link.**
5. **Not settled, 1977 to 1999: what the language model knows decides, where it knows anything.**
   Bart: "for the 252 remaining: if we have LLM data, then use that to resolve a bunch more." Claude
   (Fable 5.2, knowledge to June 2026) went through the names once: an active scholar it knows of, with no
   death known to it, counts as living; a death it is sure of counts as deceased; older or unplaced names
   were left for rule 6. The file is `scripts/semibart/ghost-vital-known/hole-1977-1999.json`.
6. **Still not settled: one web search each, done once on Dec 4** (not when the button is pressed).
   An obituary or memorial: no link. Positive recent evidence of being alive (a current page, something
   dated 2023 or later): link. Nothing found: no link. The file, with a source for each, is
   `scripts/semibart/ghost-vital-known/search-1977-1999.json`.

When in doubt the answer is no link. A person wrongly left without a link loses nothing but a button; a
person wrongly given one could have a stranger signing in under a dead scholar's name.

## The numbers when the rules were set (Dec 4, before the search came back)

Of 3,140: 1,354 recorded as dead (rule 1), 923 alive per Wikidata (rule 2), 74 from 1976 or earlier
(rule 3), 537 from 2000 or later (rule 4), and 252 from 1977 to 1999 with no record. Of those 252, the
earlier knowledge pass had 18 as dead; of the remaining 234, rule 5 settled 160 (156 living, 4 dead) and
74 went to the search. The final tally is in `SOCIAL.md` with the list script.

## What was tried and dropped

- A first cut used the model's knowledge to mark 1,164 people living across all years. That was too
  generous (a known name is not evidence of being alive) and was thrown out; model knowledge now only
  decides inside rule 5.
- A web search at the moment someone presses the button. Bart: "i don't want 5 at all" (it was step 5 of
  an earlier draft). Every answer is fixed in the list; pressing the button never looks anyone up.
- A cutoff of 1965. Replaced by 1976.

## How it shows in the game

A person with no link has no ghost button on the card. Where the list says they died, the game may show
their years quietly; where we simply do not know, it says nothing about death at all. The server refuses
the invite whatever the page shows.

## Known weak spots

- Rule 4 gives a link to anyone from 2000 on who has no death on record. A fellow from those years who
  has died without the Center's list or Wikidata noting it would get a button.
- Rule 5 rests on a model's memory as of mid-2026. Someone it knew as active may have died since.
- Fixing one person: `node scripts/semibart/ghost-vital.mjs --recheck <id>`, or add the id to a file in
  `scripts/semibart/ghost-vital-known/` and rerun the script. If a family or the Center tells us someone
  has died, do that the same day, and remove an unused invite for them.

## Where things are

The list: `src/lib/semibart/ghost-vital.json`. The script that makes it: `scripts/semibart/ghost-vital.mjs`.
The gate: `activateGhost` in `src/lib/semibart/live-ghosts.ts`.
