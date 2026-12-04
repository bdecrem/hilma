# The Inkmini test: results

Inkling 2 Mini on the Mac Studio, OLA-601. Written by `ink/grade.py` from `ink/results/`.

## Chile: coded from scratch, against the MRD's hand coding (2023)

- Chunks finished: 18 of 18; indicators graded: 64 of 64; time 65 min; 226,815 tokens written.
- **Protection answer the same as the human coders: 48 of 64 (75%).** A know-nothing baseline (the most common answer among the other coded countries): 38 of 64 (59%).
  - indicators with 2 options: 33 of 43 (77%)
  - indicators with 3 options: 11 of 17 (65%)
  - indicators with 4 options: 4 of 4 (100%)
  - where it differs: Inkmini more generous to the country in 13, stricter in 3; mean distance over all indicators 22.7 points of 100.
- Implementation rating within half a step of the humans': 19 of 64 (30%); both answers right together: 18 of 64 (28%).
  - when Inkmini said confidence high: 16 of 21 (76%) right
  - when Inkmini said confidence medium: 29 of 38 (76%) right
  - when Inkmini said confidence low: 3 of 5 (60%) right
- Its citations, checked by script: 135 legal sources; with a URL 135 of 135 (100%); the page was opened in that session 115 of 135 (85%); the quoted original words are on a page it read: fully 126 of 133 (95%) (12 of them on another page of that session than the one cited), partly 2, not found 5.
  - indicators with no legal source at all: 0; indicators where every quote was found: 57 of 64 (89%).
- Cites at least one of the same laws as the human coders (by law number): 57 of 57 (100%).

| chunk | same answer | implementation | quotes found |
|---|---|---|---|
| Vulnerable migrants | 3/3 | 0/3 | 6/6 |
| Life: force at the border, trafficking | 2/3 | 2/3 | 4/4 |
| Liberty: consular access, detention | 3/3 | 1/3 | 5/5 |
| Liberty: review of detention, torture | 3/3 | 1/3 | 9/11 |
| Legal personhood: documents, birth registration | 2/4 | 1/4 | 4/5 |
| Due process and victims of crime | 5/6 | 3/6 | 7/9 |
| Expulsion: convictions, non-refoulement | 1/4 | 0/4 | 8/9 |
| Expulsion: asylum, chain refoulement, procedure | 3/4 | 1/4 | 9/9 |
| Nationality: naturalisation | 4/4 | 1/4 | 13/13 |
| Nationality: dual nationality, regularisation, statelessness | 0/3 | 1/3 | 6/6 |
| Family reunification | 3/4 | 1/4 | 6/6 |
| Religion, opinion, expression, association, assembly, equal protection | 5/6 | 4/6 | 12/12 |
| Civil and political life: voting, standing for election | 1/2 | 1/2 | 3/4 |
| Labor: pay, choice of employment, spouses, conditions, discrimination | 4/5 | 0/5 | 10/10 |
| Labor: status after job loss, settlement, contract redress | 4/4 | 2/4 | 10/10 |
| Labor: social security, unemployment benefits | 2/2 | 0/2 | 5/5 |
| Health care and housing | 2/2 | 0/2 | 5/5 |
| Education | 1/2 | 0/2 | 4/4 |

Where it differs from the human coders:

- q13 Right to be protected from trafficking or smuggling.: humans "Yes, the national law provides exemption", Inkmini "No, government may punish trafficked or smuggled migrants" (high)
- q27 Right not to have identity documents confiscated.: humans "Yes", Inkmini "No" (low)
- q33 Right against destruction of document recognizing residency, work stat: humans "No", Inkmini "Yes" (medium)
- q39 Right to government-provided interpretation in criminal proceedings.: humans "No", Inkmini "Yes" (low)
- q47 Right to maintain immigration status after convictions.: humans "any conviction (even minor administrative offenses) can lead to loss o", Inkmini "only major convictions (e.g., criminal offenses) can lead to loss of r" (medium)
- q49 Right to not return to a risk of torture or inhumane treatment.: humans "No", Inkmini "Yes" (medium)
- q53 Right to not return to a deprivations of fundamental human rights.: humans "No", Inkmini "Yes" (medium)
- q57 Right to be protected from chain refoulement.: humans "No", Inkmini "Yes" (high)
- q71 Right to dual nationality.: humans "No, no migrants may obtain dual nationality by retaining their nationa", Inkmini "Yes, all migrants can obtain dual nationality by retaining their natio" (medium)
- q133 Right of irregular migrants to regularize their status.: humans "No, there is no opportunity for irregular migrant workers to regulariz", Inkmini "Yes, there is an opportunity to regularize after certain conditions ar" (medium)
- q137 Right to citizenship for stateless migrants.: humans "Yes", Inkmini "No" (high)
- q75 Right to judicial remedy for denials of right to family reunification.: humans "Conditional", Inkmini "Yes" (high)
- q87 Right to freedom of association.: humans "No", Inkmini "Yes" (medium)
- q91 Right of regular migrants to vote in local and/or regional elections.: humans "No right to vote in any election", Inkmini "Right to vote in national elections" (high)
- q99 Right of spouse/partner of principal migrant to work.: humans "No", Inkmini "Yes, unrestricted right to work" (medium)
- q127 Right to equal access to public adult education institutions.: humans "Yes, but only for certain visa types and migrant statuses (e.g., econo", Inkmini "Yes (including irregular migrants)" (medium)

## Argentina: coded from scratch, against the MRD's hand coding (2023)

- Chunks finished: 18 of 18; indicators graded: 63 of 64; time 67 min; 223,337 tokens written.
- **Protection answer the same as the human coders: 52 of 63 (83%).** A know-nothing baseline (the most common answer among the other coded countries): 46 of 63 (73%).
  - indicators with 2 options: 37 of 43 (86%)
  - indicators with 3 options: 11 of 16 (69%)
  - indicators with 4 options: 4 of 4 (100%)
  - where it differs: Inkmini more generous to the country in 8, stricter in 3; mean distance over all indicators 13.5 points of 100.
- Implementation rating within half a step of the humans': 38 of 63 (60%); both answers right together: 37 of 63 (59%).
  - when Inkmini said confidence high: 14 of 16 (88%) right
  - when Inkmini said confidence medium: 38 of 44 (86%) right
  - when Inkmini said confidence low: 0 of 3 (0%) right
- Its citations, checked by script: 157 legal sources; with a URL 157 of 157 (100%); the page was opened in that session 143 of 157 (91%); the quoted original words are on a page it read: fully 148 of 157 (94%) (2 of them on another page of that session than the one cited), partly 3, not found 6.
  - indicators with no legal source at all: 0; indicators where every quote was found: 55 of 63 (87%).
- Cites at least one of the same laws as the human coders (by law number): 57 of 58 (98%).

| chunk | same answer | implementation | quotes found |
|---|---|---|---|
| Vulnerable migrants | 1/3 | 0/3 | 9/9 |
| Life: force at the border, trafficking | 2/3 | 2/3 | 5/7 |
| Liberty: consular access, detention | 3/3 | 2/3 | 9/9 |
| Liberty: review of detention, torture | 2/3 | 0/3 | 7/10 |
| Legal personhood: documents, birth registration | 2/4 | 1/4 | 8/8 |
| Due process and victims of crime | 5/6 | 4/6 | 8/10 |
| Expulsion: convictions, non-refoulement | 4/4 | 4/4 | 10/10 |
| Expulsion: asylum, chain refoulement, procedure | 4/4 | 3/4 | 11/11 |
| Nationality: naturalisation | 4/4 | 4/4 | 8/8 |
| Nationality: dual nationality, regularisation, statelessness | 3/3 | 2/3 | 7/7 |
| Family reunification | 3/4 | 4/4 | 9/10 |
| Religion, opinion, expression, association, assembly, equal protection | 6/6 | 2/6 | 18/18 |
| Civil and political life: voting, standing for election | 0/2 | 0/2 | 6/6 |
| Labor: pay, choice of employment, spouses, conditions, discrimination | 5/5 | 3/5 | 18/18 |
| Labor: status after job loss, settlement, contract redress | 4/4 | 4/4 | 7/7 |
| Labor: social security, unemployment benefits | 2/2 | 1/2 | 3/4 |
| Health care and housing | 1/2 | 1/2 | 3/3 |
| Education | 1/1 | 1/1 | 2/2 |

Where it differs from the human coders:

- q5 Right of women migrants to special protections.: humans "Yes", Inkmini "No" (medium)
- q7 Rights of migrants with disabilities to special protection.: humans "No", Inkmini "Yes" (low)
- q13 Right to be protected from trafficking or smuggling.: humans "No, government may punish trafficked or smuggled migrants", Inkmini "Yes, the national law provides exemption" (high)
- q25 Right to be free from torture and inhumane treatment.: humans "Yes, right to be free from torture but not cruel, inhumane, or degradi", Inkmini "Yes" (medium)
- q27 Right not to have identity documents confiscated.: humans "No", Inkmini "Yes" (low)
- q33 Right against destruction of document recognizing residency, work stat: humans "Yes", Inkmini "No" (medium)
- q41 Right to be protected from prosecution for unauthorized entry.: humans "No", Inkmini "Yes" (high)
- q73 Right of settled migrants to family reunification.: humans "Yes", Inkmini "Conditional" (medium)
- q91 Right of regular migrants to vote in local and/or regional elections.: humans "No right to vote in any election", Inkmini "Right to vote in local or regional elections" (medium)
- q93 Right of regular migrants to stand for election.: humans "No right to run for public office in any election", Inkmini "Right to run for public office in local or regional elections" (low)
- q123 Right of access to public housing programs.: humans "Yes, but only for certain visa types and migrant statuses (e.g., econo", Inkmini "Yes (including irregular migrants)" (medium)

## Costa Rica: the source check, against Sonnet 5.5's on the same answers

- Chunks finished: 18 of 18; indicators compared: 64; time 35 min; 149,547 tokens written.
- Legal sources (226): same call on what the page is 223 of 226 (99%); same call on whether the quote is there 213 of 226 (94%) (counting yes and partly as one: 226 of 226 (100%)).
  - of the 5 sources Sonnet found wrong (quote not there, or a secondary account), Inkmini also flagged 3 of 5 (60%).
- Evidence sources (147): same call on practice or law only 138 of 147 (94%); same call on whether it supports the claim 94 of 147 (64%) (yes and partly as one: 143 of 147 (97%)).
- **The verdict per answer (the script's pass or fail on each check): the same for 58 of 64 (91%).** Both pass 44, both fail 14; Sonnet fails and Inkmini passes 6 (a miss); Sonnet passes and Inkmini fails 0 (a false alarm).

Where the verdicts differ:

- q9 Right to be free from use of force to prevent entry to terri: Sonnet FAIL (L1 Ley General de Policía, N.º 7410 (General Police Law): read as a secondary account, not the text itself), Inkmini pass ()
- q11 Right to be free from use of lethal force to prevent entry t: Sonnet FAIL (L2 Ley General de Policía, N.º 7410 (General Police Law): read as a secondary account, not the text itself), Inkmini pass ()
- q39 Right to government-provided interpretation in criminal proc: Sonnet FAIL (implementation: the practice evidence is about other people than the rating speaks for (No source reports on interpretation in criminal proceedings for foreign ), Inkmini pass ()
- q81 Right of freedom of thought, conscience and religion or beli: Sonnet FAIL (implementation: the practice evidence is about other people than the rating speaks for (No source on religious freedom or belief practice for migrants (e.g. IRF), Inkmini pass ()
- q119 Right of access to health care services.: Sonnet FAIL (implementation: no source that was read shows practice), Inkmini pass ()
- q123 Right of access to public housing programs.: Sonnet FAIL (implementation: no source that was read shows practice), Inkmini pass ()
