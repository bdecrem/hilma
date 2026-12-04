# Chile: Inkmini, Opus, and Opus on Inkmini's packets

OLA-601. Written by `ink/compare.py`. Graded against the MRD's hand coding of 2023. Cost is at API prices (the runs were on the plan's login; Inkmini runs on the Studio).

| who | answers the same as the coders | implementation within half a step | cost | minutes of model time |
|---|---|---|---|---|
| Inkmini alone | 48 of 64 (75%) | 19 of 64 (30%) | none (Studio) | 65 |
| Inkmini alone, more thinking | 50 of 64 (78%) | 26 of 64 (41%) | none (Studio) | 101 |
| Opus alone | 50 of 64 (78%) | 22 of 64 (34%) | $19.55 | 68 |
| Opus on Inkmini's packets | 50 of 64 (78%) | 25 of 64 (39%) | $4.96 | 12 |

## Question by question (64 answered by all three)

- Opus alone right, packet wrong: 2; packet right, Opus alone wrong: 2; both right 48; both wrong 12.
- Opus alone and the packet give the same answer for 60 of 64 (94%).
- Inkmini's own wrong answers: 16; of those the packet run corrected 3. Inkmini right and the packet run wrong: 1.
- Opus called the packet thin for 56; among the 14 packet answers that are wrong, 13 were marked thin.

## Where a packet falls short, with Opus's own run as the measure

- **Search.** Questions where none of the laws Opus rested on was cited by Inkmini: 2 of 62 (q11, q29; the packet run got 2 of them right, Opus alone 1).
- **Read.** Opus quoted 220 passages as decisive. Inside the packet's text: 122 of 220 (55%). Not inside, though Inkmini cited that law: 56 (it read the law and handed over another part). Not inside and the law not cited: 42.

| q | indicator | coders | Inkmini | Opus alone | Opus on packet | packet |
|---|---|---|---|---|---|---|
| 11 | Right to be free from use of lethal force to pre | No | ✓ No | ✗ Yes | ✓ No | thin |
| 13 | Right to be protected from trafficking or smuggl | Yes, the national law provides exempti | ✗ No, government may punish trafficked o | ✗ No, government may punish trafficked o | ✗ No, government may punish trafficked o | thin |
| 27 | Right not to have identity documents confiscated | Yes | ✗ No | ✗ No | ✗ No | thin |
| 33 | Right against destruction of document recognizin | No | ✗ Yes | ✗ Yes | ✗ Yes | thin |
| 39 | Right to government-provided interpretation in c | No | ✗ Yes | ✗ Yes | ✗ Yes | thin |
| 47 | Right to maintain immigration status after convi | any conviction (even minor administrat | ✗ only major convictions (e.g., criminal | ✗ only major convictions (e.g., criminal | ✗ only major convictions (e.g., criminal | thin |
| 49 | Right to not return to a risk of torture or inhu | No | ✗ Yes | ✗ Yes | ✗ Yes | thin |
| 53 | Right to not return to a deprivations of fundame | No | ✗ Yes | ✗ Yes | ✗ Yes | thin |
| 57 | Right to be protected from chain refoulement. | No | ✗ Yes | ✓ No | ✓ No | enough |
| 71 | Right to dual nationality. | No, no migrants may obtain dual nation | ✗ Yes, all migrants can obtain dual nati | ✗ Yes, all migrants can obtain dual nati | ✗ Yes, all migrants can obtain dual nati | thin |
| 133 | Right of irregular migrants to regularize their  | No, there is no opportunity for irregu | ✗ Yes, there is an opportunity to regula | ✗ Yes, there is an opportunity to regula | ✗ Yes, there is an opportunity to regula | thin |
| 137 | Right to citizenship for stateless migrants. | Yes | ✗ No | ✓ Yes | ✗ No | thin |
| 75 | Right to judicial remedy for denials of right to | Conditional | ✗ Yes | ✗ Yes | ✓ Conditional | thin |
| 87 | Right to freedom of association. | No | ✗ Yes | ✗ Yes | ✗ Yes | thin |
| 91 | Right of regular migrants to vote in local and/o | No right to vote in any election | ✗ Right to vote in national elections | ✗ Right to vote in national elections | ✗ Right to vote in national elections | enough |
| 99 | Right of spouse/partner of principal migrant to  | No | ✗ Yes, unrestricted right to work | ✗ Yes, unrestricted right to work | ✗ Yes, unrestricted right to work | thin |
| 101 | Right to maintain immigration status after loss  | Loss of employment does not affect imm | ✓ Loss of employment does not affect imm | ✓ Loss of employment does not affect imm | ✗ Loss of employment implies loss of imm | thin |
| 127 | Right to equal access to public adult education  | Yes, but only for certain visa types a | ✗ Yes (including irregular migrants) | ✓ Yes, but only for certain visa types a | ✓ Yes, but only for certain visa types a | thin |
