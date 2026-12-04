# The Inkmini test (sonnet): results

Inkling 2 Mini on the Mac Studio, OLA-601. Written by `ink/grade.py` from `ink/results-sonnet/`.

## Chile: coded from scratch, against the MRD's hand coding (2023)

- Chunks finished: 18 of 18; indicators graded: 64 of 64; time 39 min; 249,984 tokens written.
- Cost at API prices: $8.25 for the country ($0.13 an answer); it ran on the plan's login.
- **Protection answer the same as the human coders: 47 of 64 (73%).** A know-nothing baseline (the most common answer among the other coded countries): 38 of 64 (59%).
  - indicators with 2 options: 32 of 43 (74%)
  - indicators with 3 options: 11 of 17 (65%)
  - indicators with 4 options: 4 of 4 (100%)
  - where it differs: Sonnet more generous to the country in 13, stricter in 4; mean distance over all indicators 23.4 points of 100.
- Implementation rating within half a step of the humans': 21 of 64 (33%); both answers right together: 20 of 64 (31%).
  - when Sonnet said confidence high: 2 of 2 (100%) right
  - when Sonnet said confidence medium: 34 of 46 (74%) right
  - when Sonnet said confidence low: 11 of 16 (69%) right
- Its citations, checked by script: 179 legal sources; with a URL 179 of 179 (100%); the page was opened in that session 172 of 179 (96%); the quoted original words are on a page it read: fully 175 of 179 (98%) (0 of them on another page of that session than the one cited), partly 3, not found 1.
  - indicators with no legal source at all: 0; indicators where every quote was found: 60 of 64 (94%).
- Cites at least one of the same laws as the human coders (by law number): 56 of 57 (98%).

| chunk | same answer | implementation | quotes found |
|---|---|---|---|
| Vulnerable migrants | 3/3 | 1/3 | 9/10 |
| Life: force at the border, trafficking | 1/3 | 1/3 | 5/5 |
| Liberty: consular access, detention | 2/3 | 1/3 | 9/9 |
| Liberty: review of detention, torture | 3/3 | 0/3 | 10/10 |
| Legal personhood: documents, birth registration | 2/4 | 1/4 | 12/12 |
| Due process and victims of crime | 5/6 | 4/6 | 15/15 |
| Expulsion: convictions, non-refoulement | 1/4 | 0/4 | 11/11 |
| Expulsion: asylum, chain refoulement, procedure | 4/4 | 3/4 | 12/12 |
| Nationality: naturalisation | 4/4 | 2/4 | 13/13 |
| Nationality: dual nationality, regularisation, statelessness | 1/3 | 0/3 | 11/11 |
| Family reunification | 1/4 | 1/4 | 12/12 |
| Religion, opinion, expression, association, assembly, equal protection | 5/6 | 4/6 | 14/14 |
| Civil and political life: voting, standing for election | 1/2 | 1/2 | 8/9 |
| Labor: pay, choice of employment, spouses, conditions, discrimination | 4/5 | 0/5 | 12/14 |
| Labor: status after job loss, settlement, contract redress | 4/4 | 2/4 | 10/10 |
| Labor: social security, unemployment benefits | 2/2 | 0/2 | 6/6 |
| Health care and housing | 2/2 | 0/2 | 3/3 |
| Education | 2/2 | 0/2 | 3/3 |

Where it differs from the human coders:

- q11 Right to be free from use of lethal force to prevent entry to territor: humans "No", Sonnet "Yes" (medium)
- q13 Right to be protected from trafficking or smuggling.: humans "Yes, the national law provides exemption", Sonnet "No, government may punish trafficked or smuggled migrants" (medium)
- q19 Right of migrants to be free from detention on the basis of migrant st: humans "No", Sonnet "Yes" (medium)
- q27 Right not to have identity documents confiscated.: humans "Yes", Sonnet "No" (low)
- q33 Right against destruction of document recognizing residency, work stat: humans "No", Sonnet "Yes" (low)
- q39 Right to government-provided interpretation in criminal proceedings.: humans "No", Sonnet "Yes" (medium)
- q47 Right to maintain immigration status after convictions.: humans "any conviction (even minor administrative offenses) can lead to loss o", Sonnet "only major convictions (e.g., criminal offenses) can lead to loss of r" (medium)
- q49 Right to not return to a risk of torture or inhumane treatment.: humans "No", Sonnet "Yes" (medium)
- q53 Right to not return to a deprivations of fundamental human rights.: humans "No", Sonnet "Yes" (medium)
- q71 Right to dual nationality.: humans "No, no migrants may obtain dual nationality by retaining their nationa", Sonnet "Conditional, depending on the country of origin or some other consider" (low)
- q133 Right of irregular migrants to regularize their status.: humans "No, there is no opportunity for irregular migrant workers to regulariz", Sonnet "Yes, there is an opportunity to regularize after certain conditions ar" (medium)
- q73 Right of settled migrants to family reunification.: humans "Yes", Sonnet "Conditional" (medium)
- q75 Right to judicial remedy for denials of right to family reunification.: humans "Conditional", Sonnet "Yes" (medium)
- q79 Right to family reunification without resource conditions: humans "Yes", Sonnet "No" (low)
- q87 Right to freedom of association.: humans "No", Sonnet "Yes" (medium)
- q91 Right of regular migrants to vote in local and/or regional elections.: humans "No right to vote in any election", Sonnet "Right to vote in national elections" (medium)
- q99 Right of spouse/partner of principal migrant to work.: humans "No", Sonnet "Yes, unrestricted right to work" (low)
