# Who can be brought to life: how the call was made (2026-12-04)

This is a note for whoever works on the game. Nothing in the game shows it or links to it.

> **To the session on the M4 iMac that was making this list on Dec 4** (your Mac dropped off the network
> about 7:07 PM with `ghost-vital.json`, `ghost-vital.mjs` and `ghost-vital-known/` uncommitted): Bart had
> the list made again on the M1 and it is live. Your `git pull` will stop on those untracked files. Do not
> commit yours over these. Move yours aside, pull, and read "Two lists were made that day" below. Bart
> settled the names nothing decides as no link, so the only thing of yours still wanted is the result of
> your web search for the 1977 to 1999 names: add the ones it settled to
> `scripts/semibart/ghost-vital-known/overrides.json` with the source as the basis, run
> `node scripts/semibart/ghost-vital.mjs`, and say in the commit how many moved. The gate is already in
> `live-ghosts.ts`, `ghost-picks.ts` and `ghosts.js`: take these versions of those files, then put back
> anything of yours that is not the gate.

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
   Bart: "you're going to use LLM Training Data / model knowledge to whittle it down more". Claude (Fable
   5.2, knowledge to mid-2026) went through the names once: a scholar it knows, with no death known to
   it, counts as living and gets a link; a death it is sure of counts as deceased; anyone born before about
   1935, and anyone it cannot place or cannot say is still active, it left open. The file is
   `scripts/semibart/ghost-vital-known/hole-1977-1999.json` (`living`, `deceased`, `search`).
6. **Still not settled: no link.** Bart: "the 51 open ones don't get a link". Nobody searched the web for
   them; the names are the `search` list in that file, for whoever wants to settle one later.

When in doubt the answer is no link. A person wrongly left without a link loses nothing but a button; a
person wrongly given one could have a stranger signing in under a dead scholar's name.

## The numbers in the list the game uses (made Dec 4 on the M1 iMac)

Of 3,140: **1,643 can be sent a link, 1,497 cannot.**

| Rule | People | Link |
|---|---|---|
| 1. Recorded as dead (the Center's list 1,287, Wikidata 102) | 1,389 | no |
| 2. Alive per Wikidata | 1,030 | yes |
| 3. No record, 1976 or earlier | 54 | no |
| 4. No record, 2000 or later | 462 | yes |
| 5. 1977 to 1999, the model knows them as living | 151 | yes |
| 5. 1977 to 1999, the model is sure they died | 3 | no |
| 6. 1977 to 1999, not settled | 51 | no |

Every person with the rule that decided and on what (the Wikidata item, the year) is one line of
`scripts/semibart/ghost-vital-known/decisions.json`.

**A Wikidata match** needs all three: the name (as written, or without middle initials or middle names),
a birth year that puts them between 22 and 82 in the fellowship year, and the field in their Wikidata
occupation or description. Two possible matches that disagree settle nothing.

**Two lists were made that day.** The first, on the M4 iMac, came to 1,354 / 923 / 74 / 537 with 252 left for
rules 5 and 6 (it matched names only as written), settled 160 of them from model knowledge and sent 74 to a
web search. That Mac dropped off the network before its list and its search results were committed; only
this note was. The list here was made again from the rules on the M1 the same evening, and it is the one
the game reads. If the M4's files turn up, its web-search results for the 1977 to 1999 names are the part
worth keeping: put the settled ones in `overrides.json`.

## What was tried and dropped

- A first cut used the model's knowledge to mark 1,164 people living across all years. That was too
  generous (a known name is not evidence of being alive) and was thrown out; model knowledge now only
  decides inside rule 5.
- A web search at the moment someone presses the button. Bart: "i don't want 5 at all" (it was step 5 of
  an earlier draft). Every answer is fixed in the list; pressing the button never looks anyone up.
- A cutoff of 1965. Replaced by 1976.
- Counting a matching university alone as a Wikidata match. It let in a particle physicist for a historian
  of the same name and a British historian for a Harvard physician; the field is required now.
- A web search for the names rule 5 left open (rule 6 of the first draft, done on the M4 and lost with
  it). Bart settled it the short way: they get no link.

## How it shows in the game

A person with no link has no ghost control on their row of the card. The game says nothing about why:
for many of them we simply do not know. Asked by name, the Claude on the door frame says no link can be
made and guesses at no reason. The server refuses whatever the page shows (`activateGhost`), a link made
before the list existed for someone who gets none no longer opens (`redeemInvite`), and the card drops the
"brought back by" line for one who never signed in (`liveStates`).

## Known weak spots

- Rule 4 gives a link to anyone from 2000 on who has no death on record. A fellow from those years who
  has died without the Center's list or Wikidata noting it would get a button.
- Rule 5 rests on a model's memory as of mid-2026. Someone it knew as active may have died since.
- Rule 2 takes "no death date on Wikidata" as alive for anyone born 1930 or later. 115 of the 1,030 were
  born 1930 to 1938; Wikidata can be years behind for a quiet scholar of that age.
- Fixing one person: add `"<id>": { "link": false, "basis": "who told us, and when" }` to
  `scripts/semibart/ghost-vital-known/overrides.json`, run `node scripts/semibart/ghost-vital.mjs`, commit
  and push. If a family or the Center tells us someone has died, do that the same day; the link stops
  opening as soon as the list is live.

## Where things are

The list: `src/lib/semibart/ghost-vital.json` (the ids that may get a link). The script that makes it:
`scripts/semibart/ghost-vital.mjs` (it asks Wikidata; the answers are kept in `~/.cache/ghost-vital`, delete
that folder to ask again, which can move a few people). Its inputs and its full output:
`scripts/semibart/ghost-vital-known/`. The gate: `mayInvite` in `src/lib/semibart/ghost-picks.ts`, used by
`activateGhost`, `redeemInvite` and `liveStates` in `live-ghosts.ts` and by the card's rows (`inv`).
