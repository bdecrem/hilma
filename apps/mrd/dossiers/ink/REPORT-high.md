# The Inkmini test (high): results

Inkling 2 Mini on the Mac Studio, OLA-601. Written by `ink/grade.py` from `ink/results-high/`.

## Chile: coded from scratch, against the MRD's hand coding (2023)

- Chunks finished: 18 of 18; indicators graded: 64 of 64; time 101 min; 338,839 tokens written.
- **Protection answer the same as the human coders: 50 of 64 (78%).** A know-nothing baseline (the most common answer among the other coded countries): 38 of 64 (59%).
  - indicators with 2 options: 34 of 43 (79%)
  - indicators with 3 options: 12 of 17 (71%)
  - indicators with 4 options: 4 of 4 (100%)
  - where it differs: Inkmini more generous to the country in 11, stricter in 3; mean distance over all indicators 19.5 points of 100.
- Implementation rating within half a step of the humans': 26 of 64 (41%); both answers right together: 24 of 64 (38%).
  - when Inkmini said confidence high: 21 of 25 (84%) right
  - when Inkmini said confidence medium: 27 of 36 (75%) right
  - when Inkmini said confidence low: 2 of 3 (67%) right
- Its citations, checked by script: 168 legal sources; with a URL 168 of 168 (100%); the page was opened in that session 156 of 168 (93%); the quoted original words are on a page it read: fully 156 of 167 (93%) (12 of them on another page of that session than the one cited), partly 7, not found 4.
  - indicators with no legal source at all: 0; indicators where every quote was found: 53 of 64 (83%).
- Cites at least one of the same laws as the human coders (by law number): 55 of 57 (96%).

| chunk | same answer | implementation | quotes found |
|---|---|---|---|
| Vulnerable migrants | 3/3 | 1/3 | 9/9 |
| Life: force at the border, trafficking | 2/3 | 2/3 | 5/5 |
| Liberty: consular access, detention | 3/3 | 1/3 | 5/6 |
| Liberty: review of detention, torture | 3/3 | 0/3 | 10/11 |
| Legal personhood: documents, birth registration | 2/4 | 1/4 | 10/10 |
| Due process and victims of crime | 5/6 | 3/6 | 15/15 |
| Expulsion: convictions, non-refoulement | 1/4 | 0/4 | 15/15 |
| Expulsion: asylum, chain refoulement, procedure | 4/4 | 2/4 | 12/12 |
| Nationality: naturalisation | 4/4 | 3/4 | 10/10 |
| Nationality: dual nationality, regularisation, statelessness | 2/3 | 1/3 | 9/9 |
| Family reunification | 2/4 | 3/4 | 8/10 |
| Religion, opinion, expression, association, assembly, equal protection | 5/6 | 4/6 | 11/12 |
| Civil and political life: voting, standing for election | 1/2 | 1/2 | 7/8 |
| Labor: pay, choice of employment, spouses, conditions, discrimination | 4/5 | 0/5 | 10/12 |
| Labor: status after job loss, settlement, contract redress | 4/4 | 2/4 | 8/9 |
| Labor: social security, unemployment benefits | 2/2 | 0/2 | 5/6 |
| Health care and housing | 2/2 | 1/2 | 2/3 |
| Education | 1/2 | 1/2 | 5/5 |

Where it differs from the human coders:

- q13 Right to be protected from trafficking or smuggling.: humans "Yes, the national law provides exemption", Inkmini "No, government may punish trafficked or smuggled migrants" (high)
- q27 Right not to have identity documents confiscated.: humans "Yes", Inkmini "No" (medium)
- q33 Right against destruction of document recognizing residency, work stat: humans "No", Inkmini "Yes" (low)
- q39 Right to government-provided interpretation in criminal proceedings.: humans "No", Inkmini "Yes" (high)
- q47 Right to maintain immigration status after convictions.: humans "any conviction (even minor administrative offenses) can lead to loss o", Inkmini "only major convictions (e.g., criminal offenses) can lead to loss of r" (medium)
- q49 Right to not return to a risk of torture or inhumane treatment.: humans "No", Inkmini "Yes" (medium)
- q53 Right to not return to a deprivations of fundamental human rights.: humans "No", Inkmini "Yes" (medium)
- q133 Right of irregular migrants to regularize their status.: humans "No, there is no opportunity for irregular migrant workers to regulariz", Inkmini "Yes, there is an opportunity to regularize after certain conditions ar" (medium)
- q75 Right to judicial remedy for denials of right to family reunification.: humans "Conditional", Inkmini "Yes" (high)
- q79 Right to family reunification without resource conditions: humans "Yes", Inkmini "No" (high)
- q87 Right to freedom of association.: humans "No", Inkmini "Yes" (medium)
- q91 Right of regular migrants to vote in local and/or regional elections.: humans "No right to vote in any election", Inkmini "Right to vote in national elections" (medium)
- q99 Right of spouse/partner of principal migrant to work.: humans "No", Inkmini "Yes, unrestricted right to work" (medium)
- q127 Right to equal access to public adult education institutions.: humans "Yes, but only for certain visa types and migrant statuses (e.g., econo", Inkmini "Yes (including irregular migrants)" (medium)
