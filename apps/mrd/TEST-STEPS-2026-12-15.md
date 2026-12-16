# MRD test: 36 runs

December 15, 2026. **Status: running since 1:05pm, until the plan's 5-hour limit resets at 3:50pm.** Each line below fills
in as its checks finish: groups of questions done (of 18), answers the same as the key, answers that go to people, cost at API
prices (research + checks).

6 versions × 3 jobs × 2 countries = 36 runs.






























<!-- progress -->
## Progress at 7:24PM

Plan usage: 100% used · 3h 24m of 5h · resets Dec 15 at 9pm (America/Los_Angeles)

```
chile     dossier   ink    research 18/18 · quotes 18 · readerA 18 · readerB 8 · redo 6
chile     dossier   claude research 18/18 · quotes 18 · readerA 18 · readerB 16 · redo 2
chile     update    ink    research 18/18 · quotes 0 · readerA 0 · readerB 0 · redo 0
chile     update    claude research 18/18 · quotes 0 · readerA 0 · readerB 0 · redo 0
chile     backcheck ink    research 18/18 · quotes 0 · readerA 0 · readerB 0 · redo 0
chile     backcheck claude research 18/18 · quotes 0 · readerA 0 · readerB 0 · redo 0
argentina dossier   ink    research 18/18 · quotes 0 · readerA 0 · readerB 0 · redo 0
argentina dossier   claude research 15/18 · quotes 0 · readerA 0 · readerB 0 · redo 0
argentina update    ink    research 18/18 · quotes 0 · readerA 0 · readerB 0 · redo 0
argentina update    claude research 18/18 · quotes 0 · readerA 0 · readerB 0 · redo 0
argentina backcheck ink    research 18/18 · quotes 0 · readerA 0 · readerB 0 · redo 0
argentina backcheck claude research 17/18 · quotes 0 · readerA 0 · readerB 0 · redo 0
```
Checks run so far: 547 sessions, $95.1 at API prices.
<!-- /progress -->

## The six versions

| # | Version | Research | Checks |
|---|---|---|---|
| 1 | Cheap, with Inkling | Inkling 2 Mini, Opus decides | Quotes checked; second reader only on changed answers; people settle disagreements |
| 2 | Cheap, Claude only | Opus | Same as 1 |
| 3 | Medium, with Inkling | Inkling 2 Mini, Opus decides | Quotes checked; second reader on every answer; rejected answers redone by Fable; people settle what is left |
| 4 | Medium, Claude only | Opus | Same as 3 |
| 5 | Expensive, with Inkling | Inkling 2 Mini, Opus decides | Two independent readers on every answer; a lawyer on every changed answer |
| 6 | Expensive, Claude only | Opus | Same as 5 |

## The three jobs

- **Dossier:** code the country from scratch. Graded against Cornell's 2023 answers.
- **Update:** what changed from January 2023 to January 2026.
- **Backcheck:** the answers for 2000, 2005, 2010 and 2015.

## Country 1: Chile

### Dossier
- [x] 1 Cheap, with Inkling · 18 of 18 groups · same as Cornell: 50 of 64 · to people: 15 · $15 (checks $10)
- [x] 2 Cheap, Claude only · 18 of 18 groups · same as Cornell: 50 of 64 · to people: 4 · $22 (checks $4)
- [~] 3 Medium, with Inkling · 17 of 18 groups · same as Cornell: 47 of 58 · to people: 4 · $41 (checks $36)
- [~] 4 Medium, Claude only · 17 of 18 groups · same as Cornell: 48 of 60 · to people: 2 · $42 (checks $24)
- [~] 5 Expensive, with Inkling · 8 of 18 groups · same as Cornell: 23 of 28 · to people: 3 · to a lawyer: 3 · $36 (checks $31)
- [~] 6 Expensive, Claude only · 14 of 18 groups · same as Cornell: 43 of 52 · to people: 2 · to a lawyer: 2 · $52 (checks $34)

### Update
- [ ] 1 Cheap, with Inkling
- [ ] 2 Cheap, Claude only
- [ ] 3 Medium, with Inkling
- [ ] 4 Medium, Claude only
- [ ] 5 Expensive, with Inkling
- [ ] 6 Expensive, Claude only

### Backcheck
- [ ] 1 Cheap, with Inkling
- [ ] 2 Cheap, Claude only
- [ ] 3 Medium, with Inkling
- [ ] 4 Medium, Claude only
- [ ] 5 Expensive, with Inkling
- [ ] 6 Expensive, Claude only

## Country 2: Argentina

### Dossier
- [ ] 1 Cheap, with Inkling
- [ ] 2 Cheap, Claude only
- [ ] 3 Medium, with Inkling
- [ ] 4 Medium, Claude only
- [ ] 5 Expensive, with Inkling
- [ ] 6 Expensive, Claude only

### Update
- [ ] 1 Cheap, with Inkling
- [ ] 2 Cheap, Claude only
- [ ] 3 Medium, with Inkling
- [ ] 4 Medium, Claude only
- [ ] 5 Expensive, with Inkling
- [ ] 6 Expensive, Claude only

### Backcheck
- [ ] 1 Cheap, with Inkling
- [ ] 2 Cheap, Claude only
- [ ] 3 Medium, with Inkling
- [ ] 4 Medium, Claude only
- [ ] 5 Expensive, with Inkling
- [ ] 6 Expensive, Claude only

## Then

- [ ] Grade all 36 and put them side by side: quality, cost, time.
- [ ] Pick the version for the full project.

## How it is run

- **The research is reused.** Every "with Inkling" version starts from Opus deciding on Inkling's research; every "Claude only"
  version from Opus alone (Dec 3 to 8, and Nov 20 for updates and backchecks). New research today: Argentina's dossier, both
  ways. Its Inkling version is weaker than Chile's: Inkling's reading transcripts for Argentina are not on this Mac, so Opus saw
  the legal quotes but not the practice pages.
- **One set of checks serves all three plans.** Quotes: Sonnet 5.5 low. Reader A and reader B: Opus 5.5 high, each on its own.
  Redo: Fable 5.2 high. Cheap counts only the quote check and reader A on the answers that change (dossier: low-confidence ones),
  no redo. Medium adds reader A on everything and the redo. Expensive adds reader B. Costs are counted that way.
- **Today's shortcut:** in Expensive, an answer only reader B disputes goes to people instead of a redo (the redo runs at the
  same time as reader B to save time). No lawyer is available, so "to a lawyer" is a count.
- **The keys:** dossier against Cornell's 2023 answers; update and backcheck against Opus alone's earlier run, which makes
  the "Claude only" versions partly graded against themselves.
- Files: `dossiers/test6/` (`test6.py` builds the checks and grades, `results/` one file per check, `go.sh` the run).
