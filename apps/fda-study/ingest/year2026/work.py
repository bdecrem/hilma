"""Shared by the 2026 steps: where the working folder is, the progress page's file, a polite fetch."""
import json, os, time, subprocess, datetime, urllib.parse, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
WORK = os.environ.get('FDA_2026_WORK', os.path.expanduser('~/fda-study-2026'))
DOSSIER = os.path.join(WORK, 'dossier')
STATUS = os.path.join(WORK, 'dash', 'status.json')
API = 'https://clinicaltrials.gov/api/v2/studies'
UA = 'fda-study/1.0 (research; clinicaltrials.gov API v2)'


def now():
    return datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')


def slug(s):
    import re
    return re.sub(r'[^a-z0-9]+', '-', s.lower()).strip('-')


def load(path, default=None):
    try:
        return json.load(open(path))
    except FileNotFoundError:
        return default


def dump(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=os.path.dirname(path))
    with os.fdopen(fd, 'w') as f:
        json.dump(data, f, indent=1, ensure_ascii=False)
    os.replace(tmp, path)


def drugs():
    c = load(os.path.join(HERE, 'conditions.json'))
    out = load(os.path.join(DOSSIER, 'drugs.json'))
    for d in out:
        d.update(c[str(d['no'])])
        d['id'] = slug(d['name'])
        d['folder'] = os.path.join(DOSSIER, 'searches', f"{d['no']:02d}-{d['id']}")
    return out


def get(url, params=None, tries=5):
    """curl, because clinicaltrials.gov turns away Python's own client. Returns the body as text."""
    if params:
        url += '?' + urllib.parse.urlencode(params)
    for i in range(tries):
        r = subprocess.run(['curl', '-s', '-A', UA, '--max-time', '90', '-w', '\n%{http_code}', url], capture_output=True, text=True)
        body, _, code = r.stdout.rpartition('\n')
        if code == '200':
            return body
        time.sleep(2 + 3 * i)
    raise RuntimeError(f'{code} from {url}')


def step(i, state=None, detail=None):
    """Set step i (0-based) on the progress page. state 'now' marks every earlier step done."""
    s = load(STATUS)
    if state:
        s['steps'][i]['state'] = state
        if state == 'now':
            for x in s['steps'][:i]:
                x['state'] = 'done'
    if detail is not None:
        s['steps'][i]['detail'] = detail
    s['updated'] = now()
    dump(STATUS, s)


def page(fn):
    """Change the progress page's file with fn(status)."""
    s = load(STATUS)
    fn(s)
    s['updated'] = now()
    dump(STATUS, s)
