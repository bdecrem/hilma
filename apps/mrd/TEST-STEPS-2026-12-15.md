# MRD test: six versions on Chile and Argentina

December 15, 2026. **Status: on hold. Nothing has been started.**

## What we are testing

Three plans, each with and without Inkling, on the same two countries and all three jobs
(new country, update to January 2026, history back to 2000).

| Plan | What gets checked |
|---|---|
| **B-minus** | Every quote against its source. A second reader only on answers that changed. People settle disagreements. |
| **A-minus** | Every quote. A second reader tries to prove each answer wrong. Rejected answers are redone. People settle what is left. |
| **A** | Two independent readers on every answer. A lawyer on every answer that changed. |

The answers are researched once with Inkling and once without. All three plans then check those same
answers, so we pay for the research twice, not six times.

## The steps

| # | Step | Who does it | Time | Cost (API prices) |
|---|---|---|---|---|
| 1 | **Set up the Mac.** Tailscale on, Agent SDK installed, database settings copied from the M4 iMac, Studio reachable. | Claude session | 15 min | $0 |
| 2 | **Build what is missing.** The checks were built for new countries. They need to work on updates and histories, for Chile and Argentina, with the B-minus and A levels added. | Claude session | 45 min | small |
| 3 | **Try one group of questions** through every step, and fix what breaks. | All the models below | 1 to 2 hours | about $50 |
| 4 | **Research with Inkling**, all three jobs, both countries. Opus first lists the new laws. | Inkling 2 Mini, Opus 5.5 | about 11 hours on the Studio | about $7 |
| 5 | **Decide the answers** from Inkling's passages. | Opus 5.5 | about 2 hours | about $70 |
| 6 | **The all-Claude answers.** Most exist from earlier runs. Missing: Argentina as a new country, and one of the 18 question groups in Argentina's history. | Opus 5.5 | about 1 hour | about $25 |
| 7 | **Check every quote** against its source. | Inkling 2 Mini, or Sonnet 5.5 in the all-Claude versions | about 4 hours on the Studio | about $60 to $90 |
| 8 | **Second reader**, then a third one for Plan A. | Opus 5.5 | not measured | about $2,000 to $3,000 for steps 8 and 9 together, a rough guess |
| 9 | **Redo the rejected answers.** | Fable 5.2 | not measured | included in step 8 |
| 10 | **Grade all six versions** and list where they disagree. | Script, then a Claude session | 30 min | small |
| 11 | **People settle the disagreements**, and a lawyer reads the changed answers for Plan A. | The Cornell team, a lawyer | their schedule | not priced |
| 12 | **Write the result:** quality, cost and time for each version, and which one to use for the full project. | Claude session | 20 min | small |

Steps 4 to 9 partly run side by side. **Altogether: about two days, mostly unattended, and roughly
$2,000 to $3,500 of plan usage.** The cost of the checks on updates and histories has never been
measured, so step 3 gives the first real number.

## How it is graded

- **New country:** against Cornell's own 2023 answers.
- **Updates and histories:** against the earlier runs by Opus alone.

## Limits

- The 5-hour limit resets today at 3:50pm. The test needs roughly 7 to 11 of these 5-hour windows.
- The weekly limit resets Friday, December 18 at 11pm. 6% was used this morning.
- Fable has its own weekly limit, 10% used. Step 9 depends on it.
- The Studio handles one request at a time and also runs app.ola.cx.
- Results are saved as files only. Nothing goes into the database or on the website.

## To decide before starting

1. **Reuse the earlier all-Claude answers?** Suggested: yes. It saves about $160 and several hours.
2. **How to grade the all-Claude updates and histories.** The answer key is those same Opus runs, so
   they would be graded against themselves. Suggested: a person judges the answers where versions
   differ.
3. **What B-minus checks on a new country.** Its second reader only looks at answers that changed, and
   in a new country nothing has changed yet. Suggested: use it on low-confidence answers there.
4. **Who the lawyer is** for Plan A. Without one, we can test Plan A's two readers but not the whole plan.
5. **A spending stop.** Suggested: pause after step 3, show the measured cost, then continue on your yes.
