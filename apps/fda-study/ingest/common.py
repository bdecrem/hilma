"""Shared by the loaders: where the data lives, the database, fetching, small text helpers."""
import datetime, json, os, re, sqlite3, subprocess, time

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.environ.get('FDA_STUDY_DATA') or os.path.expanduser('~/fda-study')
CACHE = os.path.join(DATA, 'cache')
UA = ('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) '
      'Version/17.0 Safari/605.1.15')


def connect():
    """Open study.db and make sure every table exists."""
    os.makedirs(CACHE, exist_ok=True)
    db = sqlite3.connect(os.path.join(DATA, 'study.db'), timeout=30)
    db.row_factory = sqlite3.Row
    db.execute('PRAGMA journal_mode = WAL')
    db.execute('PRAGMA busy_timeout = 30000')
    with open(os.path.join(HERE, '..', 'db', 'schema.sql')) as f:
        db.executescript(f.read())
    have = [c[1] for c in db.execute('PRAGMA table_info(drugs)')]
    for col, kind in (('listed_approval_date', 'TEXT'), ('boxed_at_approval', 'INTEGER'), ('boxed_warning_about', 'TEXT')):
        if col not in have:   # a database made before the column was added to schema.sql
            db.execute(f'ALTER TABLE drugs ADD COLUMN {col} {kind}')
    return db


def now():
    return datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')


def source(db, id, name, holder, url, notes):
    db.execute('''INSERT INTO sources (id, name, holder, url, notes, fetched_at) VALUES (?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET name = excluded.name, holder = excluded.holder, url = excluded.url,
      notes = excluded.notes, fetched_at = excluded.fetched_at''', (id, name, holder, url, notes, now()))


def clean(v):
    """A cell as text: no-break spaces and stray ends removed; empty becomes None."""
    if v is None:
        return None
    s = str(v).replace('\xa0', ' ').strip()
    return s or None


def slug(s):
    return re.sub(r'[^a-z0-9]+', '-', s.lower()).strip('-')


def iso(v):
    """A date in any of the forms the sources use, as YYYY-MM-DD (or YYYY-MM when that is all there is)."""
    if v is None:
        return None
    if isinstance(v, (datetime.datetime, datetime.date)):
        return v.strftime('%Y-%m-%d')
    s = str(v).strip()
    if re.fullmatch(r'\d{8}', s):
        return f'{s[:4]}-{s[4:6]}-{s[6:]}'
    m = re.match(r'(\d{4}-\d{2}(-\d{2})?)', s)
    if m:
        return m.group(1)
    m = re.match(r'(\d{1,2})/(\d{1,2})/(\d{4})', s)
    if m:
        return f'{m.group(3)}-{int(m.group(1)):02d}-{int(m.group(2)):02d}'
    return None


_last = {}


def fetch(url, dest=None, pause=1.0, timeout=120):
    """Get a URL with curl. Returns (status, body) or, with dest, (status, None) and the file at dest.
    One request at a time per host with a pause between them."""
    host = url.split('/')[2]
    wait = _last.get(host, 0) + pause - time.time()
    if wait > 0:
        time.sleep(wait)
    _last[host] = time.time()
    out = dest + '.part' if dest else '-'
    cmd = ['curl', '-sL', '--max-time', str(timeout), '-A', UA, '-w', '\n%{http_code}', '-o', out, url]
    if not dest:
        cmd = ['curl', '-sL', '--max-time', str(timeout), '-A', UA, '-w', '\n%{http_code}', url]
    r = subprocess.run(cmd, capture_output=True)
    tail = r.stdout.rsplit(b'\n', 1)
    code = int(tail[-1] or 0) if tail[-1].strip().isdigit() else 0
    if dest:
        if code == 200 and os.path.exists(out):
            os.replace(out, dest)
        elif os.path.exists(out):
            os.remove(out)
        return code, None
    return code, tail[0] if len(tail) > 1 else b''


def fetch_json(url, **kw):
    code, body = fetch(url, **kw)
    if code != 200:
        raise RuntimeError(f'HTTP {code} from {url}')
    return json.loads(body)


def _date(m, key):
    return (m.get(key) or {}).get('date')


def save_trial(db, study):
    """One study from clinicaltrials.gov into trials, trial_records and trial_results. Returns its NCT number."""
    p = study.get('protocolSection', {})
    ident, status, design = p.get('identificationModule', {}), p.get('statusModule', {}), p.get('designModule', {})
    spons, out = p.get('sponsorCollaboratorsModule', {}), p.get('outcomesModule', {})
    info = design.get('designInfo', {})
    nct = ident.get('nctId')
    if not nct:
        return None
    measures = lambda k: ' | '.join(o.get('measure', '') + (f" ({o['timeFrame']})" if o.get('timeFrame') else '') for o in out.get(k, [])) or None
    db.execute('''INSERT OR REPLACE INTO trials (nct_id, title, official_title, acronym, status, why_stopped, study_type, phases,
      allocation, intervention_model, masking, primary_purpose, enrollment, enrollment_type, sponsor, sponsor_class, collaborators,
      start_date, primary_completion_date, completion_date, first_posted, results_first_posted, last_update_posted, has_results,
      conditions, interventions, primary_outcomes, secondary_outcomes, brief_summary, fetched_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)''', (
        nct, ident.get('briefTitle'), ident.get('officialTitle'), ident.get('acronym'), status.get('overallStatus'),
        status.get('whyStopped'), design.get('studyType'), '|'.join(design.get('phases', [])) or None,
        info.get('allocation'), info.get('interventionModel'), (info.get('maskingInfo') or {}).get('masking'),
        info.get('primaryPurpose'), (design.get('enrollmentInfo') or {}).get('count'), (design.get('enrollmentInfo') or {}).get('type'),
        (spons.get('leadSponsor') or {}).get('name'), (spons.get('leadSponsor') or {}).get('class'),
        ' | '.join(c.get('name', '') for c in spons.get('collaborators', [])) or None,
        _date(status, 'startDateStruct'), _date(status, 'primaryCompletionDateStruct'), _date(status, 'completionDateStruct'),
        _date(status, 'studyFirstPostDateStruct'), _date(status, 'resultsFirstPostDateStruct'), _date(status, 'lastUpdatePostDateStruct'),
        1 if study.get('hasResults') else 0,
        ' | '.join((p.get('conditionsModule') or {}).get('conditions', [])) or None,
        ' | '.join(f"{i.get('type', '')}: {i.get('name', '')}" for i in (p.get('armsInterventionsModule') or {}).get('interventions', [])) or None,
        measures('primaryOutcomes'), measures('secondaryOutcomes'), (p.get('descriptionModule') or {}).get('briefSummary'), now()))
    results = study.get('resultsSection')
    db.execute('INSERT OR REPLACE INTO trial_records (nct_id, record) VALUES (?,?)',
               (nct, json.dumps({k: v for k, v in study.items() if k != 'resultsSection'})))
    if results:
        db.execute('INSERT OR REPLACE INTO trial_results (nct_id, results) VALUES (?,?)', (nct, json.dumps(results)))
    return nct
