"""Step 5 and 7: check what was collected, then write the 2026 report from it.
  ~/fda-study-2026/venv/bin/python report.py
Reads only the dossier (FDA's page, each search's own CSV download, each study's full record). Writes
dossier/checks.json, and in dossier/report/: report.json (everything the page and the loader use),
FDA novel drugs 2026.xlsx and index.html.
The counts per drug are the ones the 2016-2024 spreadsheet has, under the same column names: a date is "before"
when it is on or before the drug's approval date; a date with no day (2025-03) is read as the first of the month;
a study with no such date is in neither count. RCT = the study's design says Allocation: RANDOMIZED."""
import csv, datetime, io, json, os, sys
from work import DOSSIER, HERE, drugs, load, dump, now, step, page

OUT = os.path.join(DOSSIER, 'report')
os.makedirs(OUT, exist_ok=True)
CSV_COLS = None


def day(s):
    if not s:
        return None
    s = s.strip()
    if len(s) == 7:
        s += '-01'
    try:
        return datetime.date.fromisoformat(s[:10])
    except ValueError:
        return None


def side(d, approved):
    """1 = on or before the approval, 2 = after it, None = no date: the sheet's own coding."""
    d = day(d)
    return None if d is None else (1 if d <= approved else 2)


def struct(m, key):
    return (m.get(key) or {}).get('date')


problems, all_drugs, rows = [], drugs(), []
step(4, 'now', 'comparing each download against the full records')
for d in all_drugs:
    q = load(os.path.join(d['folder'], 'query.json'))
    text = open(os.path.join(d['folder'], 'results.csv'), newline='').read()
    table = list(csv.DictReader(io.StringIO(text)))
    CSV_COLS = CSV_COLS or list(table[0].keys()) if table else CSV_COLS
    approved = datetime.date.fromisoformat(d['approved'])
    if len(table) != q['found'] or sorted(r['NCT Number'] for r in table) != q['studies']:
        problems.append(f"{d['name']}: the download has {len(table)} rows, the search said {q['found']}")
    by_name = set(q['by_ingredient_name'])
    studies = []
    for r in table:
        nct = r['NCT Number']
        rec = load(os.path.join(DOSSIER, 'studies', nct + '.json'))
        if not rec:
            problems.append(f"{d['name']}: {nct} is in the download but its record is missing")
            continue
        st = rec['protocolSection']['statusModule']
        for col, key in (('Primary Completion Date', 'primaryCompletionDateStruct'), ('Completion Date', 'completionDateStruct'),
                         ('Results First Posted', 'resultsFirstPostDateStruct'), ('Start Date', 'startDateStruct')):
            if (r[col] or None) != struct(st, key):
                problems.append(f"{d['name']}: {nct} {col} is {r[col] or 'empty'} in the download and {struct(st, key)} in the record")
        rct = 'Allocation: RANDOMIZED' in (r['Study Design'] or '')
        pc, cc, rp = side(r['Primary Completion Date'], approved), side(r['Completion Date'], approved), side(r['Results First Posted'], approved)
        gap = lambda a, b: (day(a) - day(b)).days if day(a) and day(b) else None
        studies.append(dict(r, **{
            'Study Design Filtered': 'Randomized' if rct else '',
            'PrimCompBeforeAfterApproved': pc, 'CompBeforeAfterApproved': cc, 'ResultsPostedBeforeAfterApproved': rp,
            'DaysFromPostedToPrimComp': gap(r['Results First Posted'], r['Primary Completion Date']),
            'DaysFromPostedToComp': gap(r['Results First Posted'], r['Completion Date']),
            'Found by the ingredient name': 'Yes' if nct in by_name else 'No',
        }))
    studies.sort(key=lambda s: (s['Primary Completion Date'] or '9999', s['NCT Number']))
    n = lambda key, v, only_rct=False: sum(1 for s in studies if s[key] == v and (not only_rct or s['Study Design Filtered']))
    counts = {
        'NumberOfTrials': len(studies),
        'NumPrimCompBeforeApproved': n('PrimCompBeforeAfterApproved', 1), 'NumPrimCompAfterApproved': n('PrimCompBeforeAfterApproved', 2),
        'NumCompBeforeApproved': n('CompBeforeAfterApproved', 1), 'NumCompAfterApproved': n('CompBeforeAfterApproved', 2),
        'NumResultsPostedBefore': n('ResultsPostedBeforeAfterApproved', 1), 'NumResultsPostedAfter': n('ResultsPostedBeforeAfterApproved', 2),
        'NumberOfRCT': sum(1 for s in studies if s['Study Design Filtered']),
        'NumPrimCompBeforeApprovedRCT': n('PrimCompBeforeAfterApproved', 1, True), 'NumPrimCompAfterApprovedRCT': n('PrimCompBeforeAfterApproved', 2, True),
        'NumCompBeforeApprovedRCT': n('CompBeforeAfterApproved', 1, True), 'NumCompAfterApprovedRCT': n('CompBeforeAfterApproved', 2, True),
        'NumResultsPostedBeforeRCT': n('ResultsPostedBeforeAfterApproved', 1, True), 'NumResultsPostedAfterRCT': n('ResultsPostedBeforeAfterApproved', 2, True),
    }
    if not studies:
        problems.append(f"{d['name']}: no study found")
    rows.append(dict(
        no=d['no'], id=d['id'], name=d['name'], ingredient=d['ingredient'], approved=d['approved'], use=d['use'],
        condition=d['condition'], other_terms=q['other_terms'], other_names=q['other_names'], why=d.get('why'),
        link=q['on_the_website'], asked_at=q['asked_at'], by_ingredient_name=q['found_by_the_ingredient_name'],
        without_condition=q['found_without_the_condition'], counts=counts, studies=studies))

every = {s['NCT Number'] for r in rows for s in r['studies']}
on_disk = {f[:-5] for f in os.listdir(os.path.join(DOSSIER, 'studies')) if f.endswith('.json')}
if every != on_disk:
    problems.append(f'{len(every - on_disk)} studies missing on disk, {len(on_disk - every)} on disk that no search returned')
checks = dict(checked_at=now(), drugs=len(rows), drug_study_pairs=sum(len(r['studies']) for r in rows), studies=len(every),
              with_posted_results=sum(1 for n in every if load(os.path.join(DOSSIER, 'studies', n + '.json')).get('hasResults')),
              problems=problems)
dump(os.path.join(DOSSIER, 'checks.json'), checks)
print(json.dumps({k: v for k, v in checks.items() if k != 'problems'}), '\nproblems:', len(problems))
for p in problems[:40]:
    print('  ', p)
if problems and '--anyway' not in sys.argv:
    step(4, detail=f'{len(problems)} things to look at')
    sys.exit(1)
step(4, 'done', f"{checks['drug_study_pairs']} rows in the downloads, {checks['studies']} different studies, every one matches its full record")
step(6, 'now')

report = dict(made_at=now(), source='https://www.fda.gov/drugs/novel-drug-approvals-fda/novel-drug-approvals-2026',
              csv_columns=CSV_COLS, totals=checks, drugs=rows)
dump(os.path.join(OUT, 'report.json'), report)

# ---- the spreadsheet
import openpyxl
from openpyxl.styles import Font, Alignment, PatternFill
from openpyxl.utils import get_column_letter
wb = openpyxl.Workbook()
bold, wrap = Font(bold=True), Alignment(wrap_text=True, vertical='top')
grey = PatternFill('solid', fgColor='F0F2F4')
COUNTS = list(rows[0]['counts'].keys())


def sheet(ws, head, data, widths):
    ws.append(head)
    for c in ws[1]:
        c.font, c.fill, c.alignment = bold, grey, wrap
    for r in data:
        ws.append(r)
    ws.freeze_panes = 'D2' if len(head) > 6 else 'A2'
    ws.auto_filter.ref = ws.dimensions
    for i, h in enumerate(head, 1):
        ws.column_dimensions[get_column_letter(i)].width = widths.get(h, 14)


ws = wb.active
ws.title = 'Drugs 2026'
head = ['Year', 'Approval Order', 'Drug Name', 'Active Ingredient', 'Approval Date', 'Used for (directly from FDA website)',
        'Used for search terms in clinicaltrials.gov', 'Drug name search terms in clinicaltrials.gov'] + COUNTS + \
       ['Found by the ingredient name alone', 'Found without the condition', 'Note', 'The search on clinicaltrials.gov']
sheet(ws, head, [[2026, r['no'], r['name'], r['ingredient'], datetime.date.fromisoformat(r['approved']), r['use'], r['condition'], r['other_terms']]
                 + [r['counts'][c] for c in COUNTS] + [r['by_ingredient_name'], r['without_condition'], r['why'] or '', r['link']] for r in rows],
      {'Drug Name': 16, 'Active Ingredient': 24, 'Approval Date': 13, 'Used for (directly from FDA website)': 60,
       'Used for search terms in clinicaltrials.gov': 34, 'Drug name search terms in clinicaltrials.gov': 34, 'Note': 60,
       'The search on clinicaltrials.gov': 40, 'Year': 7, 'Approval Order': 9})
for row in ws.iter_rows(min_row=2):
    row[4].number_format = 'yyyy-mm-dd'
    row[-1].hyperlink = row[-1].value
    row[-1].font = Font(color='0B4F8A', underline='single')

ws = wb.create_sheet('Studies')
EXTRA = ['Study Design Filtered', 'PrimCompBeforeAfterApproved', 'CompBeforeAfterApproved', 'ResultsPostedBeforeAfterApproved',
         'DaysFromPostedToPrimComp', 'DaysFromPostedToComp', 'Found by the ingredient name']
head = ['Year', 'Approval Order', 'Drug Name', 'Active Ingredient', 'Approval Date'] + CSV_COLS + EXTRA
clip = lambda v: v[:32000] if isinstance(v, str) else v
sheet(ws, head, [[2026, r['no'], r['name'], r['ingredient'], r['approved']] + [clip(s[c]) for c in CSV_COLS + EXTRA] for r in rows for s in r['studies']],
      {'Study Title': 50, 'Study URL': 38, 'Drug Name': 16, 'Active Ingredient': 22, 'Conditions': 30, 'Interventions': 30, 'Sponsor': 26, 'Year': 7, 'Approval Order': 9})
# each study's own page on clinicaltrials.gov, clickable from its number and its URL
link_cols = [head.index('NCT Number'), head.index('Study URL')]
for row in ws.iter_rows(min_row=2):
    url = row[link_cols[1]].value
    for i in link_cols:
        row[i].hyperlink = url
        row[i].font = Font(color='0B4F8A', underline='single')

ws = wb.create_sheet('How it was made')
ws.column_dimensions['A'].width = 120
for line in load(os.path.join(HERE, 'method.json'))['lines']:
    ws.append([line.format(**checks)])
    ws.cell(ws.max_row, 1).alignment = wrap
ws['A1'].font = bold
wb.save(os.path.join(OUT, 'FDA novel drugs 2026.xlsx'))

# ---- the page
slim = lambda s: {k: s[k] for k in ('NCT Number', 'Study Title', 'Study Status', 'Phases', 'Study Type', 'Enrollment', 'Sponsor', 'Funder Type',
                                    'Study Design Filtered', 'Start Date', 'Primary Completion Date', 'Completion Date', 'Results First Posted',
                                    'PrimCompBeforeAfterApproved', 'ResultsPostedBeforeAfterApproved', 'Found by the ingredient name')}
data = dict(made_at=report['made_at'], totals={k: v for k, v in checks.items() if k != 'problems'},
            method=[l.format(**checks) for l in load(os.path.join(HERE, 'method.json'))['lines']],
            drugs=[dict({k: v for k, v in r.items() if k != 'studies'}, studies=[slim(s) for s in r['studies']]) for r in rows])
html = open(os.path.join(HERE, 'report.html')).read().replace('/*DATA*/null', json.dumps(data, ensure_ascii=False).replace('</', '<\\/'))
open(os.path.join(OUT, 'index.html'), 'w').write(html)
step(6, detail='spreadsheet and page written')
print('written:', os.listdir(OUT))
