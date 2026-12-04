# The Inkmini test (packet): results

Inkling 2 Mini on the Mac Studio, OLA-601. Written by `ink/grade.py` from `ink/results-packet/`.

## Chile: coded from scratch, against the MRD's hand coding (2023)

- Chunks finished: 18 of 18; indicators graded: 64 of 64; time 12 min; 67,432 tokens written.
- Cost at API prices: $4.96 for the country ($0.08 an answer); it ran on the plan's login.
- Opus called the packet enough for 8 answers (7 of 8 (88%) right) and thin for 56 (43 of 56 (77%) right).
- **Protection answer the same as the human coders: 50 of 64 (78%).** A know-nothing baseline (the most common answer among the other coded countries): 38 of 64 (59%).
  - indicators with 2 options: 34 of 43 (79%)
  - indicators with 3 options: 12 of 17 (71%)
  - indicators with 4 options: 4 of 4 (100%)
  - where it differs: Opus on Inkmini's packets more generous to the country in 10, stricter in 4; mean distance over all indicators 20.3 points of 100.
- Implementation rating within half a step of the humans': 25 of 64 (39%); both answers right together: 23 of 64 (36%).
  - when Opus on Inkmini's packets said confidence high: 3 of 3 (100%) right
  - when Opus on Inkmini's packets said confidence medium: 25 of 34 (74%) right
  - when Opus on Inkmini's packets said confidence low: 22 of 27 (81%) right
- Its citations, checked by script: 122 legal sources; with a URL 122 of 122 (100%); the page was opened in that session 108 of 122 (89%); the quoted original words are on a page it read: fully 122 of 122 (100%) (12 of them on another page of that session than the one cited), partly 0, not found 0.
  - indicators with no legal source at all: 1; indicators where every quote was found: 63 of 64 (98%).
- Cites at least one of the same laws as the human coders (by law number): 55 of 57 (96%).

| chunk | same answer | implementation | quotes found |
|---|---|---|---|
| Vulnerable migrants | 3/3 | 1/3 | 6/6 |
| Life: force at the border, trafficking | 2/3 | 2/3 | 4/4 |
| Liberty: consular access, detention | 3/3 | 2/3 | 5/5 |
| Liberty: review of detention, torture | 3/3 | 1/3 | 9/9 |
| Legal personhood: documents, birth registration | 2/4 | 1/4 | 4/4 |
| Due process and victims of crime | 5/6 | 4/6 | 7/7 |
| Expulsion: convictions, non-refoulement | 1/4 | 0/4 | 8/8 |
| Expulsion: asylum, chain refoulement, procedure | 4/4 | 2/4 | 8/8 |
| Nationality: naturalisation | 4/4 | 2/4 | 12/12 |
| Nationality: dual nationality, regularisation, statelessness | 0/3 | 1/3 | 6/6 |
| Family reunification | 4/4 | 2/4 | 6/6 |
| Religion, opinion, expression, association, assembly, equal protection | 5/6 | 2/6 | 12/12 |
| Civil and political life: voting, standing for election | 1/2 | 1/2 | 3/3 |
| Labor: pay, choice of employment, spouses, conditions, discrimination | 4/5 | 0/5 | 9/9 |
| Labor: status after job loss, settlement, contract redress | 3/4 | 2/4 | 10/10 |
| Labor: social security, unemployment benefits | 2/2 | 0/2 | 5/5 |
| Health care and housing | 2/2 | 1/2 | 4/4 |
| Education | 2/2 | 1/2 | 4/4 |

Where it differs from the human coders:

- q13 Right to be protected from trafficking or smuggling.: humans "Yes, the national law provides exemption", Opus on Inkmini's packets "No, government may punish trafficked or smuggled migrants" (medium)
- q27 Right not to have identity documents confiscated.: humans "Yes", Opus on Inkmini's packets "No" (low)
- q33 Right against destruction of document recognizing residency, work stat: humans "No", Opus on Inkmini's packets "Yes" (low)
- q39 Right to government-provided interpretation in criminal proceedings.: humans "No", Opus on Inkmini's packets "Yes" (low)
- q47 Right to maintain immigration status after convictions.: humans "any conviction (even minor administrative offenses) can lead to loss o", Opus on Inkmini's packets "only major convictions (e.g., criminal offenses) can lead to loss of r" (low)
- q49 Right to not return to a risk of torture or inhumane treatment.: humans "No", Opus on Inkmini's packets "Yes" (medium)
- q53 Right to not return to a deprivations of fundamental human rights.: humans "No", Opus on Inkmini's packets "Yes" (medium)
- q71 Right to dual nationality.: humans "No, no migrants may obtain dual nationality by retaining their nationa", Opus on Inkmini's packets "Yes, all migrants can obtain dual nationality by retaining their natio" (medium)
- q133 Right of irregular migrants to regularize their status.: humans "No, there is no opportunity for irregular migrant workers to regulariz", Opus on Inkmini's packets "Yes, there is an opportunity to regularize after certain conditions ar" (medium)
- q137 Right to citizenship for stateless migrants.: humans "Yes", Opus on Inkmini's packets "No" (medium)
- q87 Right to freedom of association.: humans "No", Opus on Inkmini's packets "Yes" (medium)
- q91 Right of regular migrants to vote in local and/or regional elections.: humans "No right to vote in any election", Opus on Inkmini's packets "Right to vote in national elections" (medium)
- q99 Right of spouse/partner of principal migrant to work.: humans "No", Opus on Inkmini's packets "Yes, unrestricted right to work" (medium)
- q101 Right to maintain immigration status after loss of employment.: humans "Loss of employment does not affect immigration status", Opus on Inkmini's packets "Loss of employment implies loss of immigration status unless a new job" (low)
