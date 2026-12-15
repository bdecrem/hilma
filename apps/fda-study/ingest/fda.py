"""FDA's own records for the drugs in study.db.
  python ingest/fda.py
1. FDA's list of every new molecular entity and new biologic approved since 1985 (fda_approvals): receipt date,
   priority review, orphan, accelerated approval, breakthrough, fast track. Its years before 2016 are the baseline.
2. openFDA's drugs@FDA file: for each drug, its application, every submission under it and the documents FDA posted
   (applications, submissions, application_docs), and on the drug its application number, sponsor and review priority.
Both files are downloaded once into the cache folder (delete them there to fetch fresh ones). Safe to run again.
Needs openpyxl."""
import datetime, json, os, re, zipfile
import openpyxl
from common import CACHE, clean, connect, fetch, iso, source

LIST_URL = 'https://www.fda.gov/media/135307/download'
OPENFDA_URL = 'https://download.open.fda.gov/drug/drugsfda/drug-drugsfda-0001-of-0001.json.zip'

db = connect()


def cached(url, name):
    dest = os.path.join(CACHE, name)
    if not os.path.exists(dest):
        code, _ = fetch(url, dest=dest, timeout=300)
        if code != 200:
            raise SystemExit(f'HTTP {code} from {url}')
    return dest


# ---- 1. FDA's list since 1985
rows = list(openpyxl.load_workbook(cached(LIST_URL, 'fda-nme-list.xlsx'), read_only=True, data_only=True).worksheets[0].iter_rows(values_only=True))
head = [clean(h) for h in rows[0]]
col = lambda r, name: next((clean(v) if not isinstance(v, (datetime.date, datetime.datetime)) else v
                            for h, v in zip(head, r) if h and h.startswith(name)), None)
db.execute('DELETE FROM fda_approvals')
n = 0
for r in rows[1:]:
    if not col(r, 'Proprietary') and not col(r, 'Active Ingredient'):
        continue
    approved = iso(col(r, 'FDA Approval Date'))
    year = col(r, 'Approval Year')
    db.execute('''INSERT INTO fda_approvals (name, active_ingredient, applicant, application_type, application_number,
      application_number_2, application_number_3, dosage_form, route, receipt_date, approval_date, approval_year,
      indication_short, approved_use, review_designation, orphan, accelerated_approval, breakthrough, fast_track, qidp,
      prv_issued, prv_redeemed, notes) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)''', (
        col(r, 'Proprietary'), col(r, 'Active Ingredient'), col(r, 'Applicant'), col(r, 'NDA/BLA'),
        col(r, 'Application Number(1)'), col(r, 'Application Number(2)'), col(r, 'Application Number(3)'),
        col(r, 'Dosage Form(1)'), col(r, 'Route of Administration(1)'), iso(col(r, 'FDA Receipt Date')), approved,
        int(float(year)) if year and re.match(r'\d{4}', str(year)) else (int(approved[:4]) if approved else None),
        col(r, 'Abbreviated Indication'), col(r, 'Approved Use'), col(r, 'Review Designation'), col(r, 'Orphan'),
        col(r, 'Accelerated Approval'), col(r, 'Breakthrough'), col(r, 'Fast Track'), col(r, 'Qualified Infectious'),
        col(r, 'Issued a Priority'), col(r, 'Redeemed a Priority'), col(r, 'Notes')))
    n += 1
span = db.execute('SELECT min(approval_year) a, max(approval_year) b FROM fda_approvals').fetchone()
source(db, 'fda-compilation', 'Compilation of CDER New Molecular Entity (NME) Drug and New Biologic Approvals',
       'FDA, Center for Drug Evaluation and Research', LIST_URL, f'{n} approvals, {span["a"]} to {span["b"]}.')
print(f'FDA list: {n} approvals, {span["a"]}-{span["b"]}')

# ---- 2. openFDA drugs@FDA
with zipfile.ZipFile(cached(OPENFDA_URL, 'openfda-drugsfda.json.zip')) as z:
    apps = json.loads(z.read(z.namelist()[0]))['results']
norm = lambda s: re.sub(r'[^a-z0-9]', '', (s or '').lower())
by_name, by_number = {}, {}
for a in apps:
    by_number[a['application_number']] = a
    names = {p.get('brand_name') for p in a.get('products', [])} | set(a.get('openfda', {}).get('brand_name', []))
    for b in names:
        by_name.setdefault(norm(b), []).append(a)


def original(a):
    """The application's first approved original submission: (date, submission)."""
    o = [s for s in a.get('submissions', []) if s.get('submission_type') == 'ORIG' and s.get('submission_status') == 'AP'
         and s.get('submission_status_date')]
    o.sort(key=lambda s: s['submission_status_date'])
    return (iso(o[0]['submission_status_date']), o[0]) if o else (None, None)


def days(a, b):
    d = lambda s: datetime.date.fromisoformat(s)
    return abs((d(a) - d(b)).days)


listed = {}   # FDA's list by application number and by name
for r in db.execute('SELECT * FROM fda_approvals'):
    for k in (r['application_number'], r['application_number_2'], r['application_number_3']):
        if k:
            listed.setdefault(re.sub(r'\D', '', k), r)
    if r['name']:
        listed.setdefault('name:' + norm(r['name']), r)

db.execute('DELETE FROM submissions'); db.execute('DELETE FROM application_docs'); db.execute('DELETE FROM applications')
matched, unmatched = 0, []
for d in db.execute('SELECT * FROM drugs ORDER BY sheet_year, sheet_approval_order').fetchall():
    cands = list(by_name.get(norm(d['name']), []))
    # the same brand with more words after it in FDA's records: "Vyondys" is "VYONDYS 53"
    cands += [a for k, v in by_name.items() if k.startswith(norm(d['name'])) and k != norm(d['name']) for a in v if a not in cands]
    row = listed.get('name:' + norm(d['name']))
    if not cands and row and row['application_number']:   # the brand name is spelled differently: go by FDA's list
        for t in ('NDA', 'BLA'):
            a = by_number.get(t + row['application_number'].zfill(6))
            if a:
                cands = [a]
    best, how = None, None
    # the date to agree with: the sheet's, or for a drug that is not in the sheet the one on FDA's yearly list
    said, says = (d['sheet_approval_date'], 'the sheet') if d['sheet_approval_date'] else (d['listed_approval_date'], "FDA's list of the year's novel approvals")
    scored = [(original(a), a) for a in cands]
    scored = [(o, a) for o, a in scored if o[0]]
    if scored and said:
        scored.sort(key=lambda x: days(x[0][0], said))
        gap = days(scored[0][0][0], said)
        if gap <= 45:
            best, how = scored[0], 'brand name, and the approval dates agree' + ('' if gap == 0 else f' within {gap} days')
        else:
            # the sheet's date is off by whole years on a few rows (same day and month): FDA's date is taken
            same_day = [x for x in scored if x[0][0][4:] == said[4:] and 2016 <= int(x[0][0][:4]) <= 2024]
            if len(same_day) == 1:
                best, how = same_day[0], f'brand name; {says} says {said}, FDA\'s record says {same_day[0][0][0]} (the same day in another year)'
            else:
                how = f'not matched: the application under this name was approved {scored[0][0][0]}, {says} says {said}'
    elif scored:
        year = d['sheet_year'] or d['approval_year']
        near = [x for x in scored if year and abs(int(x[0][0][:4]) - year) <= 1]
        if len(near) == 1:
            best, how = near[0], 'brand name; the sheet has no approval date, FDA approved it in or next to the sheet\'s year'
        else:
            how = 'not matched: the sheet has no approval date and the name alone does not settle it'
    else:
        how = 'not matched: no approved application under this brand name in drugs@FDA'
    if not best:
        unmatched.append((d['name'], how))
        db.execute('UPDATE drugs SET fda_match = ? WHERE id = ?', (how, d['id']))
        continue
    (approved, orig), a = best
    num = a['application_number']
    row = listed.get(re.sub(r'\D', '', num)) or row
    of = a.get('openfda', {})
    db.execute('INSERT OR REPLACE INTO applications VALUES (?,?,?,?,?,?,?)', (
        num, d['id'], a.get('sponsor_name'), '; '.join(sorted({p.get('brand_name') for p in a.get('products', []) if p.get('brand_name')})),
        '; '.join(of.get('generic_name', [])), '; '.join(of.get('substance_name', [])), json.dumps(a.get('products', []))))
    for s in a.get('submissions', []):
        db.execute('INSERT OR REPLACE INTO submissions VALUES (?,?,?,?,?,?,?,?)', (
            num, s.get('submission_type'), s.get('submission_number'), s.get('submission_status'),
            iso(s.get('submission_status_date')), s.get('review_priority'), s.get('submission_class_code'),
            s.get('submission_class_code_description')))
        for doc in s.get('application_docs', []):
            db.execute('INSERT OR REPLACE INTO application_docs VALUES (?,?,?,?,?,?,?)', (
                doc.get('id'), num, s.get('submission_type'), s.get('submission_number'), doc.get('type'),
                (doc.get('url') or '').replace('http://', 'https://'), iso(doc.get('date'))))
    g = lambda k: row[k] if row else None
    db.execute('''UPDATE drugs SET application_number = ?, application_type = ?, sponsor = ?, fda_approval_date = ?,
      review_priority = ?, submission_class = ?, receipt_date = ?, orphan = ?, accelerated_approval = ?, breakthrough = ?,
      fast_track = ?, qidp = ?, prv_issued = ?, prv_redeemed = ?, fda_match = ? WHERE id = ?''', (
        num, num[:3], a.get('sponsor_name'), approved, orig.get('review_priority'),
        orig.get('submission_class_code_description'), g('receipt_date'), g('orphan'), g('accelerated_approval'),
        g('breakthrough'), g('fast_track'), g('qidp'), g('prv_issued'), g('prv_redeemed'), how, d['id']))
    matched += 1

db.execute('UPDATE drugs SET approval_date = COALESCE(fda_approval_date, sheet_approval_date, listed_approval_date)')
db.execute('UPDATE drugs SET approval_year = CAST(substr(approval_date, 1, 4) AS INTEGER) WHERE approval_date IS NOT NULL')
source(db, 'openfda', 'drugs@FDA, as published by openFDA', 'FDA', OPENFDA_URL,
       f'{len(apps)} applications in the file; {matched} matched to the study\'s drugs, with their submissions and document links.')
db.commit()
print(f'drugs@FDA: {matched} drugs matched, {len(unmatched)} not')
for name, how in unmatched:
    print(f'  {name}: {how}')
c = db.execute('SELECT count(*) s, (SELECT count(*) FROM application_docs) d FROM submissions').fetchone()
print(f'{c["s"]} submissions, {c["d"]} document links')
print('with the designations from FDA\'s list:', db.execute('SELECT count(*) FROM drugs WHERE orphan IS NOT NULL').fetchone()[0])
