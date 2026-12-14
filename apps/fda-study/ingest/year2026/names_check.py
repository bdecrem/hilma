"""Step 3a: for each candidate other name of a drug, what the same condition returns under it that the ingredient
search missed, shown with sponsor and interventions so a person can accept or reject the name.
  python3 names_check.py            prints; nothing is stored"""
import json, os, sys
from work import drugs, load
from search import search, nct  # noqa (search.py runs nothing on import: see its guard)

CAND = {
 1: ['CUTX-101'], 2: ['OPA-15406', 'MM36'], 3: ['VHX-896'], 4: ['AEB1102'], 5: ['TransCon CNP'], 6: ['GSK2330672'],
 7: ['JNJ-77242113', 'JNJ-2113'], 8: ['DNL310'], 9: ['CORT125134'], 10: ['NNC0148-0287', 'insulin 287'],
 11: ['LY3502970'], 12: ['MK-8591A'], 13: ['ARV-471', 'PF-07850327'], 14: ['BGB-11417'], 15: ['CIN-107', 'RO6836191'],
 16: ['GS-4438', 'Myrcludex B'], 17: ['IMGN632'], 18: ['WCK 5222', 'WCK5222'], 19: ['S-217622'], 20: ['HSK3486', 'ciprofol'],
 21: ['BAY 1747846', 'BAY1747846'], 22: ['SPR994'], 23: ['VRDN-001'], 24: ['VT-001'], 25: ['PF-05212384', 'PKI-587'],
 26: ['MK-0616'], 27: ['NVL-520'], 28: ['ONS-5010'], 29: ['EB-1020'], 30: ['TAK-861'], 31: ['MK-6240', 'XTR006'],
 32: ['CC-220', 'BMS-986382'], 33: ['REGN2477'], 34: ['RMC-6236'], 35: ['PF-06700841'], 36: ['PTG-300', 'TAK-121'],
 37: ['ION373'], 38: ['AZD9833'], 39: ['SRK-015'], 40: ['fluoroethyl-L-tyrosine', 'FET-PET', '18F-FET', 'TLX101-CDx'],
 41: ['LY3209590', 'basal insulin Fc'], 42: ['RLY-4008'], 43: ['PF-06649751', 'CVL-751'], 44: ['INCB000928'], 45: ['Triac'],
 46: ['AIC316'], 47: ['GSK3228836', 'ISIS 505358'], 48: ['BAY 2433334', 'BAY2433334'], 49: ['ABSK021'], 50: ['ALXN1720'],
 51: ['GDC-9545', 'RO7197597', 'RG6171'], 52: ['NVL-655'], 53: ['VTS-270'], 54: ['GZ402671', 'SAR402671'], 55: ['ALN-CC5'],
 56: ['BBP-418'], 57: ['CGT9486', 'PLX9486'], 58: ['ONO-4059', 'GS-4059'], 59: [],
}
for d in drugs():
    have = set(load(os.path.join(d['folder'], 'query.json'))['studies'])
    for code in CAND[d['no']]:
        got = search(d['condition'], f'"{code}"')
        new = [s for s in got if nct(s) not in have]
        print(f"\n{d['no']} {d['name']} ({d['drug']} / {d['condition']}): \"{code}\" returns {len(got)}, {len(new)} new", flush=True)
        for s in new[:6]:
            p = s['protocolSection']
            iv = '; '.join(i.get('name', '') + (' [' + ', '.join(i.get('otherNames', [])[:4]) + ']' if i.get('otherNames') else '') for i in (p.get('armsInterventionsModule') or {}).get('interventions', []))
            print(f"   {nct(s)} {p['sponsorCollaboratorsModule']['leadSponsor']['name'][:28]:<28} {p['identificationModule']['briefTitle'][:70]} || {iv[:170]}")
