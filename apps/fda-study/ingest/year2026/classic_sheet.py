"""The 2026 drugs in the layout of the 2016-2024 sheet Robert has used, the same 75 columns in the same order (one
study's details, then the drug's counts, boxed warning, withdrawn, committee vote), as his two views, one tab each in one file:
- one row per study (every study of every drug; the drug's columns and counts repeat on each of its rows)
- one row per drug (the condensed view, like FDA_CompleteData2016To2024_with_AC_votes.xlsx)
Bart and Robert, 2026-12-17 ("one spreadsheet with two tabs, just for simplicity"): "the exact same organization for 2026 as ... the source spreadsheet"; "one has one row
for each study ... and then ... one row for each drug. And it just summarizes the multiple studies."

In the one-row-per-drug view the study on a drug's row is the first one in that drug's clinicaltrials.gov download (the site's own order): the old
sheet follows no rule that could be found (earliest completion, largest, earliest posted each match under a tenth of
its rows). Every other study of the drug is in the other spreadsheet's Studies tab. The counts cover all of them.
Columns the old sheet's people filled in by hand (Number of trials in approval, In FDA approval, Comment, Rank,
Funder Type Filtered, Study Randomized, URL, Cost, Highlighted) are left empty.

Runs on the mini, after load.py and boxed.py:
  FDA_2026_WORK=~/fda-study/2026 ~/fda-study/venv/bin/python ingest/year2026/classic_sheet.py
Writes ~/fda-study/reports/2026/FDA novel drugs 2026, Robert's layout.xlsx"""
import csv, os, sqlite3
import openpyxl
from openpyxl.styles import Font, Alignment, PatternFill
from work import DOSSIER, drugs, load

DATA = os.environ.get('FDA_STUDY_DATA', os.path.expanduser('~/fda-study'))
OUT = os.path.join(DATA, 'reports', '2026', "FDA novel drugs 2026, Robert's layout.xlsx")

HEAD = ['Year', 'Approval Order', 'Drug Name', 'Active Ingredient', 'Approval Date', 'Used for (directly from FDA website)',
        'Used for search terms in clinicaltrials.gov', 'Drug name search terms in clinicaltrials.gov', 'Number of trials in approval',
        'In FDA approval', 'Comment', 'Rank', 'NCT Number', 'Study Title', 'Study URL', 'Acronym', 'Study Status', 'Brief Summary',
        'Study Results', 'Conditions', 'Interventions', 'Primary Outcome Measures', 'Secondary Outcome Measures',
        'Other Outcome Measures', 'Sponsor', 'Collaborators', 'Sex', 'Age', 'Phases', 'Enrollment', 'Funder Type',
        'Funder Type Filtered', 'Study Type', 'Study Design', 'Study Design Filtered', 'Study Randomized', 'Other IDs', 'Start Date',
        'Primary Completion Date', 'Completion Date', 'First Posted', 'Results First Posted', 'Last Update Posted', 'Locations',
        'Study Documents', 'URL', 'Cost', 'Highlighted', 'PrimCompBeforeAfterApproved', 'CompBeforeAfterApproved',
        'ResultsPostedBeforeAfterApproved', 'DaysFromPostedToPrimComp', 'DaysFromPostedToComp', 'NumberOfTrials',
        'NumPrimCompBeforeApproved', 'NumPrimCompAfterApproved', 'NumCompBeforeApproved', 'NumCompAfterApproved',
        'NumResultsPostedBefore', 'NumResultsPostedAfter', 'NumberOfRCT', 'NumPrimCompBeforeApprovedRCT',
        'NumPrimCompAfterApprovedRCT', 'NumCompBeforeApprovedRCT', 'NumCompAfterApprovedRCT', 'NumResultsPostedBeforeRCT',
        'NumResultsPostedAfterRCT', 'Drug Name', 'boxed warning', 'Withdrawn', None, 'Drug Name', 'Advisory Committee Vote',
        'Advisory Committee Notes', 'AC Source']
assert len(HEAD) == 75

report = load(os.path.join(DOSSIER, 'report', 'report.json'))
folders = {d['id']: d['folder'] for d in drugs()}
db = sqlite3.connect(os.path.join(DATA, 'study.db'))
facts = {r[0]: r[1:] for r in db.execute('SELECT id, boxed_at_approval, withdrawn, ac_vote, ac_notes, ac_source FROM drugs')}



wb = openpyxl.Workbook()
wb.remove(wb.active)


def write(kind, pick):
    ws = wb.create_sheet(f'One row per {kind}')
    ws.append(HEAD)
    for c in ws[1]:
        c.font, c.fill, c.alignment = Font(bold=True), PatternFill('solid', fgColor='F0F2F4'), Alignment(wrap_text=True, vertical='top')
    n = 0
    for r in report['drugs']:
        boxed, withdrawn, vote, notes, source = facts[r['id']]
        fixed = {'Year': 2026, 'Approval Order': r['no'], 'Drug Name': r['name'], 'Active Ingredient': r['ingredient'],
                 'Approval Date': r['approved'], 'Used for (directly from FDA website)': r['use'],
                 'Used for search terms in clinicaltrials.gov': r['condition'],
                 'Drug name search terms in clinicaltrials.gov': r['other_terms'],
                 'boxed warning': boxed, 'Withdrawn': withdrawn if withdrawn is not None else 0,
                 'Advisory Committee Vote': vote, 'Advisory Committee Notes': notes, 'AC Source': source}
        for study in pick(r):
            row = []
            for h in HEAD:
                v = fixed[h] if h in fixed else r['counts'][h] if h in r['counts'] else study.get(h) if h else None
                row.append(v[:32000] if isinstance(v, str) else (None if v == '' else v))
            ws.append(row)
            n += 1
            for i in (HEAD.index('NCT Number'), HEAD.index('Study URL')):
                cell = ws.cell(ws.max_row, i + 1)
                cell.hyperlink, cell.font = study['Study URL'], Font(color='0B4F8A', underline='single')
    ws.freeze_panes = 'D2'
    ws.auto_filter.ref = ws.dimensions
    print(ws.title, n, 'rows')


def first(r):
    with open(os.path.join(folders[r['id']], 'results.csv'), newline='') as f:
        nct = next(csv.DictReader(f))['NCT Number']
    return [next(s for s in r['studies'] if s['NCT Number'] == nct)]


write('study', lambda r: r['studies'])
write('drug', first)
wb.save(OUT)
print('written:', OUT)
