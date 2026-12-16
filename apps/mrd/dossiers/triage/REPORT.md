# Cheap triage on Chile: does it work?

December 16, 2026. 64 questions, coded from scratch for 2023, graded against Cornell.

**Not as designed. The hybrid ties Opus, but the flags do not find the hard questions.**

| | |
|---|---|
| Hybrid score | **50 of 64**, the same as Opus alone |
| Slipped through (wrong, but flagged EASY) | **10** of 45 EASY answers |
| Flagged IFFY | **19 of 64 (30%)** |
| Projected cost of the three jobs | **about $6,000** if EASY answers get no Claude check at all; about $16,600 if every check stays. Today's plan: $17,400 for the same jobs |

## What we learned

- **EASY answers are no safer than the rest.** They are right 35 of 45 times (78%). Opus is right on 15 of the 19 IFFY ones (79%).
- **The two cheap models rarely disagree:** 3 of 64 times. Inkling was wrong in all 3, and Opus fixed 2 of them.
- **The quote check found no wrong answers that Opus could fix.** It caused the other 16 flags, and on all 16 Opus gave the same answer as Inkling.
- **Opus would not have caught most of the 10 that slipped through.** It gives the same answer on 9 of them. The exception is q137.
- **The cheap models do about as well as Opus here.** With one country, gaps of one to three questions mean little.

| Against Cornell | Right |
|---|---|
| A: Inkling 2 Mini alone | 48 of 64 |
| B: DeepSeek on Inkling's passages | 51 of 64 |
| Opus alone | 50 of 64 |
| Hybrid | 50 of 64 |

**Suggestion:** do not use these flags to decide what Opus checks. Have Ian rule on the 14 answers below first. If Cornell is wrong on several, the cheap models are better than they look; if Cornell is right, all the models share the same blind spots, and paying for Opus does not fix that.

## Cost

**This run: $0.32** on Together (294,927 tokens in, 258,941 out), plus well under a cent for a connection test. No new Opus calls.

| Job | Today's plan | Triage, EASY answers not checked | Triage, all checks kept |
|---|---|---|---|
| 25 new countries | $5,875 | $1,860 | $5,910 |
| 46 updates | $3,730 | $1,390 | $3,660 |
| 77 histories | $7,790 | $2,720 | $7,050 |
| **Total** | **$17,400** | **$5,980** | **$16,620** |

- The $18,800 plan also has $1,400 for correcting the 6 test countries, which is not in this table.
- Prices are from UPDATE-2026-12-08.md: Opus alone at $20, $31 and $38 a country, and checks at $230, $70 and $80, each times 30%. DeepSeek is $0.32 a country, measured on new coding and assumed for the other two.
- The 30% was measured on Chile's new coding only. For updates and histories it is a guess, and there the checks already go only to answers that change, so skipping them is riskier.
- Nearly all the saving comes from skipping checks, not from cheaper coding.

## How it was run

- **A** is the existing Inkling run in `ink/results/`, reused. Opus's answers are the existing ones in `ink/results-opus/`.
- **B** is `deepseek-ai/DeepSeek-V4.1-Flash-1214`: a different lab, the newest DeepSeek on Together, and cheap ($0.24 and $0.96 per million tokens).
- B got Inkling's coding brief, answer options and answer format, but no web search. It saw Inkling's passages and its notes on practice, not its answers. So the two are not fully independent: if Inkling missed a law, B missed it too.
- **The quote check was the script in `ink/grade.py`, not the Inkling source check.** This computer is not set up to reach the Mac Studio. The script tests whether the quoted words are on the page, not whether they support the answer.
- **6 of the 19 flags are false alarms** (q59, q61, q81, q83, q85, q89): B repeated words that Inkling's earlier check had already found, but the copy of the page on this computer did not match. Without them, 13 of 64 (20%) are IFFY and the cost is about $4,100. The hybrid score and the 10 slipped through stay the same.

Every answer and flag is in `answers.csv`; `triage.py` reruns it.

## For Ian: the 14 answers that differ from Cornell

Opus alone gives the hybrid's answer on 13 of these; q137 is the exception. The English is a quick translation, and the comments are ours, not a legal opinion.

**q13. Right to be protected from trafficking or smuggling.** (EASY)
- Cornell: Yes, the national law provides exemption
- Hybrid (Inkling and DeepSeek): No, government may punish trafficked or smuggled migrants
- [Decreto Ley N° 1.094, Artículo 33 bis](<https://www.bcn.cl/leychile/navegar?idNorma=1024319>): "Las víctimas del delito previsto en el artículo 411 quáter del Código Penal, que no sean nacionales o residentes permanentes en el país, tendrán derecho a presentar una solicitud de autorización de una residencia temporal por un período mínimo de seis meses"
- English: Victims of the offence in art. 411 quater who are not nationals or permanent residents may apply for a temporary residence permit of at least six months.
- No quote settles it: this one gives trafficking victims a residence permit and says nothing about prosecution.

**q27. Right not to have identity documents confiscated.** (IFFY)
- Cornell: Yes
- Hybrid (Opus): No
- [Código Penal, Art. 470 No. 1](<https://www.leychile.cl/Consulta/obtxml?opt=7&idNorma=1984&idVersion=2023-12-31>): "A los que en perjuicio de otro se apropiaren o distrajeren dinero, efectos o cualquiera otra cosa mueble que hubieren recibido en depósito, comisión o administración, o por otro título que produzca obligación de entregarla o devolverla."
- English: Those who, to another's detriment, take or divert money, effects or any other movable thing received on deposit, commission or administration, or under another title that obliges them to hand it over or return it.
- Opus found no rule on confiscating documents; this general offence is the nearest. DeepSeek said Yes, like Cornell.

**q33. Right against destruction of document recognizing residency, work status, and identity.** (IFFY)
- Cornell: No
- Hybrid (Opus): Yes
- [Código Penal, Art. 470 No. 5](<https://www.leychile.cl/Consulta/obtxml?opt=7&idNorma=1984&idVersion=2023-12-31>): "5.° A los que cometieren defraudaciones sustrayendo, ocultando, destruyendo o inutilizando en todo o en parte algún proceso, expediente, documento u otro papel de cualquiera clase."
- English: Those who commit fraud by removing, hiding, destroying or disabling, in whole or in part, any case file, document or other paper of any kind.
- A general fraud offence, not a rule about migrants' documents.

**q39. Right to government-provided interpretation in criminal proceedings.** (EASY)
- Cornell: No
- Hybrid (Inkling and DeepSeek): Yes
- [Procedural Criminal Code, art. 291](<https://www.pjud.cl/docs/download/628>): "quienes no pudieren hablar o no lo supieren hacer en el idioma castellano, intervendrán por escrito o por medio de intérpretes"
- English: Those who cannot speak, or cannot do so in Spanish, shall take part in writing or through interpreters.
- Says interpreters take part, not who pays.

**q47. Right to maintain immigration status after convictions.** (IFFY)
- Cornell: any conviction (even minor administrative offenses) can lead to loss of residence status
- Hybrid (Opus): only major convictions (e.g., criminal offenses) can lead to loss of residence status
- [Ley N° 21.325, de Migración y Extranjería, Art. 32 No. 6](<https://www.leychile.cl/Consulta/obtxml?opt=7&idNorma=1158549&idVersion=2023-09-22>): "Hayan sido condenados en Chile por crimen o simple delito, cuya pena no esté prescrita, o no haya sido efectivamente cumplida"
- English: Have been convicted in Chile of a serious or mid-level offence whose sentence has not lapsed or has not actually been served.
- 'Simple delito' is a mid-level criminal offence. Is that Cornell's 'any conviction'?

**q49. Right to not return to a risk of torture or inhumane treatment.** (EASY)
- Cornell: No
- Hybrid (Inkling and DeepSeek): Yes
- [Ley 20.430, Establece disposiciones sobre protección de refugiados, Art. 3-4](<https://www.bcn.cl/leychile/navegar?idNorma=1012435&idVersion=2022-02-12>): "La protección de los solicitantes de la condición de refugiado y los refugiados se regirá por los principios de no devolución, incluida la prohibición de rechazo en frontera"
- English: The protection of asylum seekers and refugees is governed by the principles of non-return, including the ban on rejection at the border.
- Protects refugees and asylum seekers. Does that count as a general ban?

**q53. Right to not return to a deprivations of fundamental human rights.** (EASY)
- Cornell: No
- Hybrid (Inkling and DeepSeek): Yes
- [Ley 20.430, Establece disposiciones sobre protección de refugiados, Art. 4](<https://www.bcn.cl/leychile/navegar?idNorma=1012435&idVersion=2022-02-12>): "No procederá la expulsión o cualquier medida que tenga por efecto la devolución, incluyendo la prohibición de ingreso en frontera, de un solicitante de la condición de refugiado o refugiado al país donde su vida o libertad personal peligren"
- English: No expulsion, or any measure that has the effect of return, including refusal at the border, of an asylum seeker or refugee to a country where their life or personal freedom is in danger.
- Same law and same doubt as q49.

**q71. Right to dual nationality.** (EASY)
- Cornell: No, no migrants may obtain dual nationality by retaining their nationality of origin
- Hybrid (Inkling and DeepSeek): Yes, all migrants can obtain dual nationality by retaining their nationality of origin
- [Constitución Política de la República de Chile, Art. 10, N°3 and art. 11, N°1](<https://chile.justia.com/nacionales/constitucion-politica-de-la-republica-de-chile/capitulo-ii/>): "Los extranjeros que obtuvieren carta de nacionalización en conformidad a la ley"
- English: Foreigners who obtain a naturalisation letter in accordance with the law.
- The quote does not mention giving up the old nationality. Inkling noted that Decreto 5.142, art. 2 still has a sentence requiring it.

**q133. Right of irregular migrants to regularize their status.** (EASY)
- Cornell: No, there is no opportunity for irregular migrant workers to regularize
- Hybrid (Inkling and DeepSeek): Yes, there is an opportunity to regularize after certain conditions are met
- [Ley 21.325, Ley de Migración y Extranjería, Art. 155, N°8](<https://www.interior.gob.cl/transparencia/doc/new2021//01A652956BB6B3BD1A9/2023/11/LEY/21325-6E9D.pdf>): "Disponer, en concordancia con los objetivos de la Política Nacional de Migración y Extranjería, el establecimiento de mecanismos de regularización de extranjeros que se encuentren en condición migratoria irregular, fijando los requisitos correspondientes, los cuales deberán ser determinados prudencialmente con el objeto de [...]"
- English: Provide for mechanisms to regularise foreigners in an irregular migration situation, setting the requirements.
- Lets the government set up regularisation; it is not a standing right.

**q137. Right to citizenship for stateless migrants.** (EASY)
- Cornell: Yes
- Hybrid (Inkling and DeepSeek): No
- [Ley 21.325, Ley de Migración y Extranjería, Art. 155, N°10](<https://www.interior.gob.cl/transparencia/doc/new2021/6E019227B53D4EBDD4F/2023/11/8-2C62.pdf>): "Determinar la condición de apátrida de los extranjeros que lo solicitaren, previo informe técnico del Consejo para la determinación de la Apatridia"
- English: Determine the stateless status of foreigners who request it, after a technical report from the statelessness council.
- The only one Opus alone got right (Yes). The quote is about recognising statelessness, not granting citizenship.

**q75. Right to judicial remedy for denials of right to family reunification.** (EASY)
- Cornell: Conditional
- Hybrid (Inkling and DeepSeek): Yes
- [Ley de Migración y Extranjería, Art. 139–140 Ley 21.325; Ley 19.880](<https://www.interior.gob.cl/transparencia/doc/new2021//01A652956BB6B3BD1A9/2023/11/LEY/21325-6E9D.pdf>): "Los extranjeros afectados por alguno de los actos y o resoluciones establecidas en la presente ley, exceptuando la medida de expulsión, podrán interponer los recursos establecidos en la ley Nº 19.880"
- English: Foreigners affected by any act or decision under this law, except expulsion, may lodge the appeals set out in Law 19.880.
- These are administrative appeals. Are they a judicial remedy?

**q87. Right to freedom of association.** (IFFY)
- Cornell: No
- Hybrid (Opus): Yes
- [Ley N° 21.325 de Migración y Extranjería, Art. 14](<https://www.leychile.cl/Consulta/obtxml?opt=7&idNorma=1158549&idVersion=2023-09-22>): "Los extranjeros gozarán de los mismos derechos en materia laboral que los chilenos"
- English: Foreigners shall enjoy the same labour rights as Chileans.
- Cornell's No looks odd beside this text.

**q91. Right of regular migrants to vote in local and/or regional elections.** (EASY)
- Cornell: No right to vote in any election
- Hybrid (Inkling and DeepSeek): Right to vote in national elections
- [Constitución Política de la República de Chile, Art. 14](<https://chile.justia.com/nacionales/constitucion-politica-de-la-republica-de-chile/capitulo-ii/>): "Los extranjeros avecindados en Chile por más de cinco años, y que cumplan con los requisitos señalados en el inciso primero del artículo 13, podrán ejercer el derecho de sufragio en los casos y formas que determine la ley."
- English: Foreigners resident in Chile for more than five years who meet the requirements of art. 13, first paragraph, may exercise the right to vote in the cases and ways set by law.
- Cornell's No looks odd beside this text.

**q99. Right of spouse/partner of principal migrant to work.** (EASY)
- Cornell: No
- Hybrid (Inkling and DeepSeek): Yes, unrestricted right to work
- [Ley de Migración y Extranjería, Article 74](<https://www.interior.gob.cl/transparencia/doc/new2021//01A652956BB6B3BD1A9/2023/11/LEY/21325-6E9D.pdf>): "Los dependientes estarán habilitados para realizar actividades remuneradas. El reglamento establecerá las condiciones y restricciones a las que estarán sujetos los dependientes del número 2 del inciso anterior."
- English: Dependants shall be allowed to do paid work. The regulation shall set the conditions and restrictions for the dependants in number 2 of the previous paragraph.
- Cornell's No looks odd beside this text.
