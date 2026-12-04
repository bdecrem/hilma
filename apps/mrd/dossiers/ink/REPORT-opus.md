# The Inkmini test (opus): results

Inkling 2 Mini on the Mac Studio, OLA-601. Written by `ink/grade.py` from `ink/results-opus/`.

## Chile: coded from scratch, against the MRD's hand coding (2023)

- Chunks finished: 18 of 18; indicators graded: 64 of 64; time 68 min; 296,431 tokens written.
- Cost at API prices: $19.55 for the country ($0.31 an answer); it ran on the plan's login.
- **Protection answer the same as the human coders: 50 of 64 (78%).** A know-nothing baseline (the most common answer among the other coded countries): 38 of 64 (59%).
  - indicators with 2 options: 34 of 43 (79%)
  - indicators with 3 options: 12 of 17 (71%)
  - indicators with 4 options: 4 of 4 (100%)
  - where it differs: Opus more generous to the country in 12, stricter in 2; mean distance over all indicators 20.3 points of 100.
- Implementation rating within half a step of the humans': 22 of 64 (34%); both answers right together: 20 of 64 (31%).
  - when Opus said confidence high: 14 of 17 (82%) right
  - when Opus said confidence medium: 31 of 40 (78%) right
  - when Opus said confidence low: 5 of 7 (71%) right
- Its citations, checked by script: 220 legal sources; with a URL 220 of 220 (100%); the page was opened in that session 220 of 220 (100%); the quoted original words are on a page it read: fully 219 of 220 (100%) (0 of them on another page of that session than the one cited), partly 0, not found 1.
  - indicators with no legal source at all: 0; indicators where every quote was found: 63 of 64 (98%).
- Cites at least one of the same laws as the human coders (by law number): 56 of 57 (98%).

| chunk | same answer | implementation | quotes found |
|---|---|---|---|
| Vulnerable migrants | 3/3 | 0/3 | 8/8 |
| Life: force at the border, trafficking | 1/3 | 1/3 | 11/11 |
| Liberty: consular access, detention | 3/3 | 2/3 | 6/6 |
| Liberty: review of detention, torture | 3/3 | 1/3 | 14/14 |
| Legal personhood: documents, birth registration | 2/4 | 1/4 | 12/12 |
| Due process and victims of crime | 5/6 | 4/6 | 23/23 |
| Expulsion: convictions, non-refoulement | 1/4 | 0/4 | 13/13 |
| Expulsion: asylum, chain refoulement, procedure | 4/4 | 2/4 | 15/15 |
| Nationality: naturalisation | 4/4 | 1/4 | 16/16 |
| Nationality: dual nationality, regularisation, statelessness | 1/3 | 0/3 | 10/10 |
| Family reunification | 3/4 | 3/4 | 14/14 |
| Religion, opinion, expression, association, assembly, equal protection | 5/6 | 3/6 | 23/23 |
| Civil and political life: voting, standing for election | 1/2 | 1/2 | 7/7 |
| Labor: pay, choice of employment, spouses, conditions, discrimination | 4/5 | 0/5 | 12/13 |
| Labor: status after job loss, settlement, contract redress | 4/4 | 2/4 | 14/14 |
| Labor: social security, unemployment benefits | 2/2 | 0/2 | 8/8 |
| Health care and housing | 2/2 | 1/2 | 7/7 |
| Education | 2/2 | 0/2 | 6/6 |

Where it differs from the human coders:

- q11 Right to be free from use of lethal force to prevent entry to territor: humans "No", Opus "Yes" (medium)
- q13 Right to be protected from trafficking or smuggling.: humans "Yes, the national law provides exemption", Opus "No, government may punish trafficked or smuggled migrants" (high)
- q27 Right not to have identity documents confiscated.: humans "Yes", Opus "No" (medium)
- q33 Right against destruction of document recognizing residency, work stat: humans "No", Opus "Yes" (low)
- q39 Right to government-provided interpretation in criminal proceedings.: humans "No", Opus "Yes" (medium)
- q47 Right to maintain immigration status after convictions.: humans "any conviction (even minor administrative offenses) can lead to loss o", Opus "only major convictions (e.g., criminal offenses) can lead to loss of r" (medium)
- q49 Right to not return to a risk of torture or inhumane treatment.: humans "No", Opus "Yes" (high)
- q53 Right to not return to a deprivations of fundamental human rights.: humans "No", Opus "Yes" (high)
- q71 Right to dual nationality.: humans "No, no migrants may obtain dual nationality by retaining their nationa", Opus "Yes, all migrants can obtain dual nationality by retaining their natio" (medium)
- q133 Right of irregular migrants to regularize their status.: humans "No, there is no opportunity for irregular migrant workers to regulariz", Opus "Yes, there is an opportunity to regularize after certain conditions ar" (medium)
- q75 Right to judicial remedy for denials of right to family reunification.: humans "Conditional", Opus "Yes" (medium)
- q87 Right to freedom of association.: humans "No", Opus "Yes" (medium)
- q91 Right of regular migrants to vote in local and/or regional elections.: humans "No right to vote in any election", Opus "Right to vote in national elections" (medium)
- q99 Right of spouse/partner of principal migrant to work.: humans "No", Opus "Yes, unrestricted right to work" (low)
