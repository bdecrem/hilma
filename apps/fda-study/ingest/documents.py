"""FDA's documents on each drug's original approval, page by page, into study.db (documents, pages, full-text index).
  python ingest/documents.py [--only <drug id>] [--year <approval year>] [--all] [--keep] [--limit n]
For each drug with an application: the approval letter, the label as approved, and the review package FDA posted
(drugs@FDA "Review": a contents page that lists one PDF per kind of review). Taken by default: summary review,
clinical, statistical, multi-discipline and integrated reviews, cross-discipline team leader review, office director
memo, clinical pharmacology, clinical microbiology, risk assessment, other reviews, other action letters (earlier
refusals). Left out unless --all: product quality (chemistry), non-clinical (animal) reviews, proprietary name
reviews, the officer list, administrative correspondence, REMS.
The text comes from the PDF's own text layer (pdftotext); a page without one is read by OCR when tesseract is
installed, and is otherwise stored empty and counted in the document's notes. The PDF is deleted after its text is
stored (--keep leaves it in <data>/docs/): source_url is the file on FDA's site.
Run again at any time: a file already added, or one FDA does not have, is skipped. Stops after 8 failures in a row."""
import os, re, shutil, subprocess, sys, tempfile
from concurrent.futures import ThreadPoolExecutor
from common import CACHE, DATA, connect, fetch, now, source

args = sys.argv[1:]
only = args[args.index('--only') + 1] if '--only' in args else None
limit = int(args[args.index('--limit') + 1]) if '--limit' in args else None
year = int(args[args.index('--year') + 1]) if '--year' in args else None
take_all, keep = '--all' in args, '--keep' in args
os.environ['PATH'] = '/opt/homebrew/bin:/usr/local/bin:' + os.environ.get('PATH', '')
OCR = shutil.which('tesseract') and shutil.which('pdftoppm')

# the review package's files, by the suffix FDA gives them: (kind, taken by default)
KINDS = {
    'sumr': ('summary review', True), 'medr': ('clinical review', True), 'statr': ('statistical review', True),
    'multidiscipliner': ('multi-discipline review', True), 'integratedr': ('integrated review', True),
    'crossr': ('cross-discipline team leader review', True), 'memo': ('office director memo', True),
    'odmemo': ('office director memo', True), 'clinpharmr': ('clinical pharmacology review', True),
    'micror': ('clinical microbiology review', True), 'riskr': ('risk assessment review', True),
    'otherr': ('other reviews', True), 'otheractionltrs': ('other action letters', True),
    'approv': ('approval letter', False), 'lbl': ('label', False),   # the same two files drugs@FDA links directly
    'chemr': ('product quality review', False), 'pharmr': ('non-clinical review', False),
    'namer': ('proprietary name review', False), 'oelist': ('officer and employee list', False),
    'admincorres': ('administrative correspondence', False), 'rems': ('REMS', False), 'remsr': ('REMS review', False),
    'rems1': ('REMS program', False),
}
words = lambda t: len(re.findall(r'[A-Za-z]{3,}', t))
tidy = lambda t: re.sub(r'\n{3,}', '\n\n', re.sub(r'[ \t]+$', '', t, flags=re.M)).strip()


def ocr_page(pdf, p):
    tmp = tempfile.mkdtemp(prefix='fda-ocr-')
    try:
        subprocess.run(['pdftoppm', '-r', '300', '-gray', '-f', str(p), '-l', str(p), '-png', pdf, os.path.join(tmp, 'p')], check=True, capture_output=True)
        img = next(f for f in os.listdir(tmp) if f.endswith('.png'))
        return tidy(subprocess.run(['tesseract', os.path.join(tmp, img), '-', '--psm', '6'], capture_output=True, check=True).stdout.decode('utf8', 'replace'))
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def pdf_pages(pdf):
    """The text of every page, and how many pages had none and how many of those OCR read."""
    out = subprocess.run(['pdftotext', '-layout', pdf, '-'], capture_output=True, check=True).stdout.decode('utf8', 'replace')
    pages = [tidy(p) for p in out.split('\f')]
    if pages and not pages[-1]:
        pages.pop()
    bare = [i for i, p in enumerate(pages) if words(p) < 25]
    read = 0
    if OCR and bare:
        with ThreadPoolExecutor(int(os.environ.get('OCR_JOBS', 4))) as pool:
            for i, text in zip(bare, pool.map(lambda i: ocr_page(pdf, i + 1), bare)):
                if words(text) > words(pages[i]):
                    pages[i] = text
                    read += 1
    return pages, len(bare), read


def package_files(html, base):
    """The PDFs a review package's contents page lists: [(url, kind key)]."""
    here = base.rsplit('/', 1)[0] + '/'
    name = re.search(r'var pdfBaseName\s*=\s*"([^"]+)"', html)
    if name:
        # the page FDA has used since about 2021 builds its links in the browser: one file name stem, a table of
        # which files exist (pdfFiles = { approv: 1, clinPharmR: 0, ... }) and a link template for each
        folder = re.search(r'var pdfBaseUrl\s*=\s*"([^"]*)"', html)
        table = re.search(r'pdfFiles\s*=\s*\{(.*?)\}', html, flags=re.S)
        there = {k.lower() for k, v in re.findall(r'(\w+)\s*:\s*(\d)', table.group(1) if table else '') if v == '1'}
        stem = ((folder.group(1) if folder else '') or here) + name.group(1)
        if not stem.startswith('http'):
            stem = here + stem.lstrip('./')
        return [(f'{stem}{suffix}.pdf'.replace('http://', 'https://'), suffix.lower())
                for suffix in dict.fromkeys(re.findall(r"pdfBaseName \+ '(\w+)\.pdf", html)) if suffix.lower() in there]
    names = set(re.findall(r'["\'>]([^"\'<>\s]+\.pdf)', html, flags=re.I))
    if 'pdfFiles' in html:   # a page that names its files in a table also carries bare link templates (SumR.pdf): not files
        names = {n for n in names if not re.fullmatch(r'[A-Za-z]+\d?\.pdf', n)}
    out = []
    for n in sorted(names):
        file = n.split('/')[-1]
        m = re.search(r's\d{3}_?([A-Za-z]+)\.pdf$', file, flags=re.I) or re.search(r'_?([A-Za-z]+)\.pdf$', file, flags=re.I)
        key = m.group(1).lower() if m else ''
        url = n if n.startswith('http') else base.rsplit('/', 1)[0] + '/' + n.lstrip('./')
        out.append((url.replace('http://', 'https://'), key))
    return out


db = connect()
status_of = lambda url: (db.execute('SELECT status FROM document_fetches WHERE url = ?', (url,)).fetchone() or [None])[0]
mark = lambda url, drug, status, note=None: db.execute('INSERT OR REPLACE INTO document_fetches VALUES (?,?,?,?,?)', (url, drug, status, note, now()))
tally = {'added': 0, 'missing': 0, 'failed': 0}
streak = 0


def add(d, url, kind, doc_date):
    """Download one PDF, store its pages. Returns False when the run should stop."""
    global streak
    if status_of(url) in ('added', 'missing'):
        return True
    file = url.split('/')[-1]
    id = f'{d["application_number"].lower()}-{re.sub(r"[^a-z0-9]+", "-", file[:-4].lower()).strip("-")}'
    dest = os.path.join(CACHE, id + '.pdf')
    code, _ = fetch(url, dest=dest, pause=1.5, timeout=900)
    if code == 404:
        mark(url, d['id'], 'missing'); db.commit(); tally['missing'] += 1
        return True
    try:
        if code != 200:
            raise RuntimeError(f'HTTP {code}')
        if open(dest, 'rb').read(5) != b'%PDF-':
            raise RuntimeError('not a PDF')
        pages, bare, read = pdf_pages(dest)
        if not pages:
            raise RuntimeError('no pages')
        note = None
        if bare:
            note = (f'{bare} of {len(pages)} pages have no text layer (scanned or redacted); '
                    + (f'{read} of them were read by OCR: rough, check against the PDF.' if read else 'they are stored empty.'))
        db.execute('INSERT OR REPLACE INTO documents VALUES (?,?,?,?,?,?,?,?,?,?)', (
            id, d['id'], d['application_number'], f'{d["name"]}: {kind[0].upper() + kind[1:]}', kind, doc_date, url, len(pages), now(), note))
        db.execute('DELETE FROM pages WHERE document_id = ?', (id,))
        db.executemany('INSERT INTO pages VALUES (?,?,?)', [(id, i + 1, t) for i, t in enumerate(pages)])
        mark(url, d['id'], 'added', f'{len(pages)} pages')
        db.commit()
        if keep:
            os.makedirs(os.path.join(DATA, 'docs'), exist_ok=True)
            shutil.move(dest, os.path.join(DATA, 'docs', id + '.pdf'))
        tally['added'] += 1; streak = 0
        print(f'  {id}: {len(pages)} pages' + (f', {bare} without text' if bare else ''), flush=True)
    except Exception as e:
        db.rollback()
        mark(url, d['id'], 'failed', str(e)[:300]); db.commit()
        tally['failed'] += 1; streak += 1
        print(f'  FAILED {file}: {e}', flush=True)
    finally:
        if os.path.exists(dest):
            os.remove(dest)
    return streak < 8


drugs = db.execute('SELECT * FROM drugs WHERE application_number IS NOT NULL ORDER BY approval_date').fetchall()
going, n = True, 0
for d in drugs:
    if not going or (limit and n >= limit):
        break
    if (only and d['id'] != only) or (year and d['approval_year'] != year):
        continue
    docs = db.execute('''SELECT doc_type, url, doc_date FROM application_docs WHERE application_number = ?
      AND submission_type = 'ORIG' ORDER BY doc_type''', (d['application_number'],)).fetchall()
    todo, seen = [], set()
    for x in docs:
        if x['doc_type'] == 'Letter' and x['url'].lower().endswith('.pdf'):
            todo.append((x['url'], 'approval letter', x['doc_date']))
        elif x['doc_type'] == 'Label' and x['url'].lower().endswith('.pdf'):
            todo.append((x['url'], 'label', x['doc_date']))
        elif x['doc_type'] == 'Summary Review' and x['url'].lower().endswith('.pdf'):
            todo.append((x['url'], 'summary review', x['doc_date']))
        elif x['doc_type'] == 'Review':
            if x['url'].lower().endswith('.pdf'):
                todo.append((x['url'], 'review', x['doc_date']))
                continue
            if status_of(x['url']) == 'missing':
                continue
            code, body = fetch(x['url'], pause=1.5)
            if code != 200:
                mark(x['url'], d['id'], 'missing' if code == 404 else 'failed', f'contents page: HTTP {code}'); db.commit()
                print(f'{d["name"]}: review package contents page HTTP {code}', flush=True)
                continue
            for url, key in package_files(body.decode('utf8', 'replace'), x['url']):
                kind, default = KINDS.get(key, (f'review ({key})' if key else 'review', True))
                if default or (take_all and key not in ('approv', 'lbl')):
                    todo.append((url, kind, x['doc_date']))
    todo = [t for t in todo if not (t[0].split('/')[-1].lower() in seen or seen.add(t[0].split('/')[-1].lower()))]
    pending = [t for t in todo if status_of(t[0]) not in ('added', 'missing')]
    if not pending:
        continue
    n += 1
    print(f'{d["name"]} ({d["application_number"]}, {d["approval_date"]}): {len(pending)} files', flush=True)
    for url, kind, doc_date in pending:
        going = add(d, url, kind, doc_date)
        if not going:
            print('STOPPED: 8 failures in a row', flush=True)
            break

c = db.execute('SELECT count(*) d, count(DISTINCT drug_id) g, (SELECT count(*) FROM pages) p FROM documents').fetchone()
source(db, 'drugsatfda', 'Drugs@FDA approval packages', 'FDA', 'https://www.accessdata.fda.gov/scripts/cder/daf/',
       f'{c["d"]} documents ({c["p"]} pages) on {c["g"]} drugs: approval letters, labels and the reviews FDA posted for each original approval.')
db.commit()
print(f'\n{tally["added"]} added, {tally["missing"]} not on FDA\'s site, {tally["failed"]} failed')
print(f'library: {c["d"]} documents, {c["p"]} pages, {c["g"]} drugs')
