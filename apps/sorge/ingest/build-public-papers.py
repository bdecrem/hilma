"""Builds ingest/manifests/public-papers.json: Bush Public Papers items on German unification, Nov 1989 - Oct 1990.

  python3 -I ingest/build-public-papers.py listing   # reads listing pages 22-48 into WORK/listing.json
  python3 -I ingest/build-public-papers.py fetch     # reads every chosen item page (and the general Q&A pages) into WORK/items/
  python3 -I ingest/build-public-papers.py build     # keyword-checks the Q&A pages, writes the manifest

WORK defaults to ~/sorge-scout/public-papers/work (downloaded pages are data, never kept in the repo).
Polite: one request every 2.5 s, a plain User-Agent, stops at the first 429/503 or challenge page.
"""
import html, json, os, re, sys, time, urllib.request, urllib.error

UA = 'Mozilla/5.0 (compatible; research-library-fetcher/1.0)'
BASE = 'https://www.bush41library.gov'
LIST = BASE + '/digital-research-room/finding-aid/public-papers'
WORK = os.environ.get('PP_WORK', os.path.expanduser('~/sorge-scout/public-papers/work'))
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'manifests', 'public-papers.json')
FROM, TO = '1989-11-01', '1990-10-31'

_last = [0.0]
def get(url):
    wait = _last[0] + 2.5 - time.time()
    if wait > 0: time.sleep(wait)
    _last[0] = time.time()
    req = urllib.request.Request(url, headers={'User-Agent': UA})
    try:
        with urllib.request.urlopen(req, timeout=60) as r: body = r.read().decode('utf-8', 'replace')
    except urllib.error.HTTPError as e:
        if e.code in (429, 503): sys.exit(f'STOP: {e.code} from {url}')
        raise
    if re.search(r'cf-challenge|captcha|Just a moment\.\.\.|Access denied', body[:5000], re.I):
        sys.exit(f'STOP: challenge page at {url}')
    return body

# the same stripping as htmlPages() in ingest.mjs, so markers are checked against what ingest sees
def strip(s):
    s = re.sub(r'<(script|style|nav|header|footer)[\s\S]*?</\1>', '', s, flags=re.I)
    s = re.sub(r'</(p|div|h\d|li|tr|blockquote)>|<br\s*/?>', '\n\n', s, flags=re.I)
    s = re.sub(r'<[^>]+>', '', s)
    for a, b in [('&nbsp;', ' '), ('&amp;', '&'), ('&lt;', '<'), ('&gt;', '>'), ('&quot;', '"')]: s = s.replace(a, b)
    s = re.sub(r"&#0?39;|&rsquo;|&lsquo;", "'", s); s = re.sub(r'&ldquo;|&rdquo;', '"', s)
    s = s.replace('&mdash;', '—').replace('&ndash;', '–')
    return re.sub(r'&#(\d+);', lambda m: chr(int(m.group(1))), s)

def iso(mdy): m, d, y = mdy.split('/'); return f'{y}-{m}-{d}'

def listing():
    rows = []
    for p in range(22, 49):
        body = get(f'{LIST}?page={p}')
        for m in re.finditer(r'field-public-papers-id">(\d+)\s*</td>\s*<td[^>]*><a href="([^"]+)"[^>]*>(.*?)</a>\s*</td>\s*<td[^>]*>([\d/]+)', body, re.S):
            rows.append({'id': int(m[1]), 'url': BASE + m[2], 'title': html.unescape(m[3]).strip(), 'date': iso(m[4].strip())})
        print(p, len(rows), file=sys.stderr)
    json.dump(rows, open(os.path.join(WORK, 'listing.json'), 'w'), indent=1)

# ---- selection -------------------------------------------------------------------------------------------------
# core: chosen by title (Germany, NATO, Two Plus Four, the Soviet summits, the named leaders), checked by hand
CORE_RX = re.compile(r'German|Germany|Kohl|Genscher|Maizi|North Atlantic|\bNATO\b|Two[- ]Plus[- ]Four|Malta|Gorbachev|Shevardnadze|Soviet|'
                     r'Thatcher|Mitterrand|Andreotti|Mazowiecki|Brussels|Berlin|Europe|Helsinki|Camp David|Final Settlement|'
                     r'Conference on Security and Cooperation|CSCE|Warsaw Pact|Poland|Polish|Prime Minister|Chancellor|President of France|'
                     r'Economic Summit|Houston', re.I)
QA_RX = re.compile(r"News Conference|Interview|Question-and-Answer|Exchange With Reporters", re.I)
# speeches whose titles name no country but that speak about Europe
EXTRA = {1144, 1212, 1492, 1853, 1898, 2280}
KW_RX = re.compile(r'\bGerman|\bKohl\b|two[- ]plus[- ]four|\bGenscher|reunification|unification', re.I)

def load_listing():
    rows = json.load(open(os.path.join(WORK, 'listing.json')))
    return [r for r in rows if FROM <= r['date'] <= TO]

def page_path(i): return os.path.join(WORK, 'items', f'pp-{i}.html')

def fetch():
    os.makedirs(os.path.join(WORK, 'items'), exist_ok=True)
    for r in load_listing():
        if not (CORE_RX.search(r['title']) or QA_RX.search(r['title']) or r['id'] in EXTRA): continue
        f = page_path(r['id'])
        if os.path.exists(f) and os.path.getsize(f) > 0: continue
        body = get(r['url'])
        open(f + '.part', 'w').write(body); os.replace(f + '.part', f)
        print(r['id'], r['title'][:80], file=sys.stderr)

def text_of(i):
    s = strip(open(page_path(i)).read())
    return s

def build():
    rows = {r['id']: r for r in load_listing()}
    sel = json.load(open(os.path.join(HERE, 'public-papers-selection.json')))
    out = []
    for sid, meta in sorted(sel.items(), key=lambda kv: int(kv[0])):
        i = int(sid); r = rows[i]
        t = text_of(i)
        m, d, y = r['date'][5:7], r['date'][8:10], r['date'][:4]
        start = f'{m}/{d}/{y}'
        k = t.find(start)
        if k < 0: sys.exit(f'pp-{i}: start marker missing')
        body = t[k + len(start):]
        if len(re.findall(r'[A-Za-z]{3,}', body)) < 30: sys.exit(f'pp-{i}: too little text after the marker')
        e = {
            'id': f'pp-{i}', 'repository_id': 'public-papers', 'title': r['title'], 'doc_type': meta['doc_type'],
            'doc_date': r['date'], 'participants': meta['participants'], 'source_url': r['url'], 'format': 'html',
            'selector_start': start,
            'citation': f'George Bush, "{r["title"]}", {month_day(r["date"])}. Public Papers of the Presidents of the United States: '
                        f'George H. W. Bush, {book(r["date"])}. Item {i} at the George H.W. Bush Presidential Library, {r["url"]}',
            'notes': meta['notes'], 'collected': 'agent',
        }
        out.append(e)
    out.append({
        'id': 'aei-101501', 'repository_id': 'aei-pitt',
        'title': 'A New Europe, A New Atlanticism: Architecture for a New Era (Address to the Berlin Press Club)',
        'doc_type': 'speech', 'doc_date': '1989-12-12', 'participants': 'James A. Baker III',
        'source_url': 'https://aei.pitt.edu/101501/', 'file_url': 'https://aei.pitt.edu/101501/1/1.pdf', 'format': 'pdf',
        'citation': 'James A. Baker III, "A New Europe, A New Atlanticism: Architecture for a New Era", address to the Berlin Press Club, '
                    'Berlin, December 12, 1989. U.S. Department of State, Bureau of Public Affairs, Current Policy No. 1233. '
                    'Archive of European Integration, University of Pittsburgh, https://aei.pitt.edu/101501/',
        'notes': "Baker's main public statement of the post-Wall architecture: a united Germany in NATO and the EC, a new role for the CSCE.",
        'collected': 'agent',
    })
    json.dump(out, open(OUT, 'w'), indent=2, ensure_ascii=False); open(OUT, 'a').write('\n')
    print(len(out), 'entries ->', OUT)

MONTHS = 'January February March April May June July August September October November December'.split()
def month_day(dt): y, m, d = dt.split('-'); return f'{MONTHS[int(m) - 1]} {int(d)}, {y}'
def book(dt):
    if dt < '1990-01-01': return '1989 Book II'
    return '1990 Book I' if dt < '1990-07-01' else '1990 Book II'

def candidates():
    """prints the candidates for selection.json: core titles, and Q&A pages with their keyword counts"""
    for r in load_listing():
        core = bool(CORE_RX.search(r['title'])); qa = bool(QA_RX.search(r['title']))
        if not (core or qa): continue
        n = len(KW_RX.findall(text_of(r['id']))) if os.path.exists(page_path(r['id'])) else -1
        print(f"{r['id']}\t{r['date']}\t{n}\t{'C' if core else ''}{'Q' if qa else ''}\t{r['title']}")

if __name__ == '__main__':
    {'listing': listing, 'fetch': fetch, 'build': build, 'candidates': candidates}[sys.argv[1]]()
