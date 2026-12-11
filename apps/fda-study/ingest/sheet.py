"""Loads the spreadsheet of 2016-2024 approvals into study.db: sheet_rows (every row as it is) and drugs.
  python ingest/sheet.py [path/to/sheet.xlsx]     default: $FDA_STUDY_DATA/incoming/FDA_CompleteData2016To2024_with_AC_votes.xlsx
Safe to run again: the sheet's rows and the sheet's columns of drugs are rewritten, what the other loaders added
to a drug (its FDA application, its trials) is kept. Needs openpyxl."""
import json, os, sys
import openpyxl
from common import DATA, clean, connect, iso, slug, source

path = sys.argv[1] if len(sys.argv) > 1 else os.path.join(DATA, 'incoming', 'FDA_CompleteData2016To2024_with_AC_votes.xlsx')
rows = list(openpyxl.load_workbook(path, read_only=True, data_only=True).worksheets[0].iter_rows(values_only=True))
headers, seen = [], {}
for i, h in enumerate(rows[0]):
    h = clean(h) or f'column {i + 1}'
    seen[h] = seen.get(h, 0) + 1
    headers.append(h if seen[h] == 1 else f'{h} ({seen[h]})')


def num(v):
    v = clean(v)
    try:
        return int(float(v)) if v is not None else None
    except ValueError:
        return None


def name_of(r):
    # the sheet's first name column carries web-page debris on a few rows ("VizimproExternal Link Disclaimer")
    n = clean(r.get('Drug Name'))
    if n:
        return n.replace('External Link Disclaimer', '').strip()
    # one row has no name (pretomanid, 2019): it goes by its ingredient
    ing = clean(r.get('Active Ingredient'))
    return ing[0].upper() + ing[1:] if ing else None


SHEET_COLS = {  # drugs column -> sheet header
    'sheet_trials': 'NumberOfTrials',
    'sheet_primary_done_before': 'NumPrimCompBeforeApproved', 'sheet_primary_done_after': 'NumPrimCompAfterApproved',
    'sheet_done_before': 'NumCompBeforeApproved', 'sheet_done_after': 'NumCompAfterApproved',
    'sheet_results_before': 'NumResultsPostedBefore', 'sheet_results_after': 'NumResultsPostedAfter',
    'sheet_rcts': 'NumberOfRCT',
    'sheet_rct_primary_done_before': 'NumPrimCompBeforeApprovedRCT', 'sheet_rct_primary_done_after': 'NumPrimCompAfterApprovedRCT',
    'sheet_rct_done_before': 'NumCompBeforeApprovedRCT', 'sheet_rct_done_after': 'NumCompAfterApprovedRCT',
    'sheet_rct_results_before': 'NumResultsPostedBeforeRCT', 'sheet_rct_results_after': 'NumResultsPostedAfterRCT',
}

# The sheet's boxed warning / withdrawn block carries its own drug name ("Drug Name (2)"), and from row 159 down
# it sits one row above the drug it belongs to. So the two values are taken by that name, never by row.
block = {}
for raw in rows[1:]:
    r = dict(zip(headers, raw))
    n = clean(r.get('Drug Name (2)'))
    if n:
        block[slug(n)] = (num(r.get('boxed warning')), num(r.get('Withdrawn')))

db = connect()
db.execute('DELETE FROM sheet_rows')
drugs, trials = {}, []
for n, raw in enumerate(rows[1:], start=2):
    r = {h: (clean(v) if not isinstance(v, (int, float)) else v) for h, v in zip(headers, raw)}
    name = name_of(r)
    if not name:
        db.execute('INSERT INTO sheet_rows (row, drug_id, data) VALUES (?,?,?)', (n, None, json.dumps(r)))
        continue
    id = slug(name)
    db.execute('INSERT INTO sheet_rows (row, drug_id, data) VALUES (?,?,?)', (n, id, json.dumps(r)))
    if r.get('NCT Number'):
        trials.append((id, r['NCT Number']))
    d = drugs.get(id)
    if d:  # a drug listed twice (approved late in December, counted under two years): the first row wins,
        d['sheet_rows'] += 1  # a later row fills only what the first left empty
        for k, v in list(d.items()):
            if v is None and k in ('active_ingredient', 'sheet_approval_date', 'indication', 'sheet_year', 'trials_in_approval'):
                d[k] = {'active_ingredient': r.get('Active Ingredient'), 'sheet_approval_date': iso(r.get('Approval Date')),
                        'indication': r.get('Used for (directly from FDA website)'), 'sheet_year': num(r.get('Year')),
                        'trials_in_approval': num(r.get('Number of trials in approval'))}[k]
        continue
    d = drugs[id] = {
        'id': id, 'name': name, 'active_ingredient': r.get('Active Ingredient'),
        'indication': r.get('Used for (directly from FDA website)'),
        'sheet_year': num(r.get('Year')), 'sheet_approval_order': num(r.get('Approval Order')),
        'sheet_approval_date': iso(r.get('Approval Date')), 'sheet_rows': 1,
        'trials_in_approval': num(r.get('Number of trials in approval')),
        'boxed_warning': block.get(id, (None, None))[0], 'withdrawn': block.get(id, (None, None))[1],
        'ac_vote': r.get('Advisory Committee Vote'), 'ac_notes': r.get('Advisory Committee Notes'),
        'ac_source': r.get('AC Source'), 'sheet_comment': r.get('Comment'),
    }
    for col, h in SHEET_COLS.items():
        d[col] = num(r.get(h))

for d in drugs.values():
    cols = list(d)
    db.execute(f'''INSERT INTO drugs ({', '.join(cols)}) VALUES ({', '.join('?' * len(cols))})
      ON CONFLICT(id) DO UPDATE SET {', '.join(f'{c} = excluded.{c}' for c in cols[1:])}''', [d[c] for c in cols])
# the approval date is FDA's own once ingest/fda.py has found the application, the sheet's until then
db.execute('UPDATE drugs SET approval_date = COALESCE(fda_approval_date, sheet_approval_date)')
db.execute("UPDATE drugs SET approval_year = CAST(substr(approval_date, 1, 4) AS INTEGER)")
db.execute('UPDATE drug_trials SET in_sheet = 0')
for id, nct in trials:
    db.execute('''INSERT INTO drug_trials (drug_id, nct_id, in_sheet) VALUES (?,?,1)
      ON CONFLICT(drug_id, nct_id) DO UPDATE SET in_sheet = 1''', (id, nct))
db.execute('DELETE FROM drug_trials WHERE in_sheet = 0 AND in_search = 0')
source(db, 'sheet', 'New drug approvals 2016-2024 with advisory committee votes (spreadsheet)', None, None,
       f'{os.path.basename(path)}: {len(rows) - 1} rows, {len(drugs)} drugs. Kept whole in sheet_rows.')
db.commit()
print(f'{len(rows) - 1} sheet rows, {len(drugs)} drugs, {len(trials)} trials named in the sheet')
for r in db.execute('SELECT approval_year, count(*) n FROM drugs GROUP BY 1 ORDER BY 1'):
    print(' ', r['approval_year'], r['n'])
