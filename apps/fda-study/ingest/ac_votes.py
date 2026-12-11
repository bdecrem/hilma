"""Splits each advisory committee tally out of the sheet's notes into numbers on the drug:
ac_for (members who voted on the drug's side), ac_against, ac_abstain, and ac_vote_on (what the vote was on).
  python ingest/ac_votes.py        run after ingest/sheet.py
The notes are sentences ("voted 7-3 (3 abstentions) that the study did not provide substantial evidence"), and which
number is on the drug's side depends on how the question was put, so the split below was made by reading each note.
One vote per drug: the one the sheet's Favor / Opposed rests on. A meeting's other votes (a second indication, a
second dose, safety apart from efficacy) stay in ac_notes. The script checks every tally against the note it came
from and names any drug whose note no longer contains it."""
from common import connect

# drug id: (for, against, abstain, what the vote was on)
VOTES = {
    'cinqair': (11, 3, 0, 'safety in adults'),
    'nuplazid': (12, 2, 0, 'benefits outweigh risks'),
    'ocaliva': (17, 0, 0, 'accelerated approval'),
    'exondys-51': (3, 7, 3, 'substantial evidence of effectiveness'),
    'zinplava': (10, 5, 1, 'substantial evidence of safety and effectiveness'),
    'siliq': (18, 0, 0, 'approval'),
    'nerlynx': (12, 4, 0, 'positive benefit-risk'),
    'ozempic': (16, 0, 1, 'approval'),
    'rhopressa': (9, 1, 0, 'benefits outweigh risks'),
    'lucemyra': (11, 1, 0, 'approval'),
    'olumiant': (10, 5, 0, 'the 2 mg dose'),
    'zemdri': (15, 0, 0, 'complicated urinary tract infection'),
    'epidioloex': (13, 0, 0, 'approval for Lennox-Gastaut and Dravet syndromes'),
    'tpoxx': (17, 0, 0, 'benefits outweigh risks'),
    'krintafel': (13, 0, 0, 'efficacy'),
    'nuzyra': (17, 1, 0, 'skin infections (ABSSSI)'),
    'motegrity': (10, 0, 0, 'benefit-risk supports approval'),
    'zulresso': (17, 1, 0, 'benefits outweigh risks'),
    'evenity': (18, 1, 0, 'benefit-risk supports approval'),
    'xpovio': (5, 8, 0, 'accelerated approval now, or wait for the phase 3 results'),
    'turalio': (12, 3, 0, 'benefits outweigh risks'),
    'pretomanid': (14, 4, 0, 'efficacy and safety shown, with bedaquiline and linezolid'),
    'fetroja': (14, 2, 0, 'efficacy and safety support use'),
    'tepezza': (12, 0, 0, 'benefits outweigh risks'),
    'tazverik': (11, 0, 0, 'approval'),
    'blenrep': (12, 0, 0, 'benefits outweigh risks'),
    'olinvyk': (7, 8, 0, 'approval'),
    'lybalvi': (16, 1, 0, 'samidorphan meaningfully reduces olanzapine weight gain'),
    'aduhelm': (0, 10, 1, 'the EMERGE trial as primary evidence of effectiveness'),
    'tavneos': (10, 8, 0, 'benefit-risk supports approval'),
    'terlivaz': (8, 7, 0, 'approval'),
    'relyvrio': (7, 2, 0, 'the evidence is sufficient'),
    'tzield': (10, 7, 0, 'benefits outweigh risks'),
    'jesduvroq': (13, 3, 0, 'benefit outweighs risk in dialysis patients'),
    'qalsody': (9, 0, 0, 'the surrogate is reasonably likely to predict clinical benefit'),
    'xacduro': (12, 0, 0, 'favorable benefit-risk'),
    'paxlovid': (16, 1, 0, 'favorable benefit-risk'),
    'beyfortus': (21, 0, 0, 'infants in their first RSV season'),
    'sohonos': (11, 3, 0, 'benefits outweigh risks'),
    'exxua': (4, 9, 0, 'substantial evidence of effectiveness'),
    'lumisight': (16, 2, 1, 'favorable benefit-risk'),
    'rytelo': (12, 2, 0, 'benefits outweigh risks'),
    'kisunla': (11, 0, 0, 'benefits outweigh risks'),
    'miplyffa': (11, 5, 0, 'the evidence supports effectiveness'),
}

db = connect()
db.execute('UPDATE drugs SET ac_for = NULL, ac_against = NULL, ac_abstain = NULL, ac_vote_on = NULL')
off = []
for id, (yes, no, abstain, on) in VOTES.items():
    d = db.execute('SELECT name, ac_vote, ac_notes FROM drugs WHERE id = ?', (id,)).fetchone()
    if not d:
        off.append(f'{id}: not in the sheet'); continue
    note = d['ac_notes'] or ''
    if not any(t in note for t in (f'{yes}-{no}', f'{no}-{yes}', f'{no} no, {yes} yes')):
        off.append(f'{d["name"]}: the note no longer says {yes}-{no}')
    if (yes > no) != (d['ac_vote'] == 'Favor'):
        off.append(f'{d["name"]}: {yes} for and {no} against, but the sheet says {d["ac_vote"]}')
    db.execute('UPDATE drugs SET ac_for = ?, ac_against = ?, ac_abstain = ?, ac_vote_on = ? WHERE id = ?', (yes, no, abstain, on, id))
left = [r[0] for r in db.execute("SELECT name FROM drugs WHERE ac_vote IN ('Favor', 'Opposed') AND ac_for IS NULL")]
db.commit()
print(f'{len(VOTES)} tallies split')
for line in off:
    print('  CHECK', line)
if left:
    print('  no tally yet for:', ', '.join(left))
