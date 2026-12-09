#!/usr/bin/env python3
"""Builds ingest/manifests/bush-memcons.json: the George H.W. Bush Library's presidential memcons and telcons from
November 1989 to October 1990 with the leaders who mattered for German unification.

Two inputs, both public:
1. The library's own index of the collection ("Memcons and Telcons", 1,512 rows: date, type, participants, country,
   release status, NAID), read from the table on
   https://www.bush41library.gov/digital-research-room/about-textual-collections/memcons-and-telcons
   (the page loads it from /nara-datatable/page-data; one request).
2. NARA's catalogue descriptions of those items (title, date, file unit, the PDF's address, the PDF's extracted text),
   from NARA's open dataset on AWS (s3://nara-national-archives-catalog, collection GB-NSC). Fetch them first with
   scan-nara.sh, which writes hits.jsonl (only the lines of the memcon and telcon series).

The PDF is downloaded through the library's own document viewer on bush41library.gov, which serves the file.
catalog.archives.gov asks robots not to read it (robots.txt: Disallow /), so nothing is fetched from there.

  python3 ingest/build-bush-memcons.py <hits.jsonl> [index.json] > ingest/manifests/bush-memcons.json
"""
import html, json, re, sys, urllib.parse, urllib.request

UA = 'Mozilla/5.0 (compatible; research-library-fetcher/1.0)'
PAGE = 'https://www.bush41library.gov/digital-research-room/about-textual-collections/memcons-and-telcons'
SERIES = {321498039: 'Presidential Memcon Files', 321498139: 'Presidential Telcon Files'}
# who: the leaders and ministers whose conversations with the President bear on Germany in 1989-90
COUNTRIES = {'Germany (FRG)', 'Germany (DDR)', 'Germany (GDR)', 'Germany', 'Soviet Union', 'NATO', 'France', 'United Kingdom', 'Poland'}
FIRST, LAST = '1989-11-01', '1990-10-31'


def get(url, accept='text/html'):
    req = urllib.request.Request(url, headers={'User-Agent': UA, 'Accept': accept})
    return urllib.request.urlopen(req, timeout=60).read().decode('utf-8')


def index_rows(path=None):
    if path:
        return json.load(open(path))
    page = get(PAGE)
    attrs = html.unescape(re.search(r'data-render-attrs="([^"]*)"', page).group(1))
    table = re.search(r'data-table-id="([^"]+)"', page).group(1)
    rev = re.search(r'data-revision-id="(\d+)"', page).group(1)
    q = urllib.parse.urlencode(dict(table_id=table, page='1', items_per_page='5000', search='', render_attrs=attrs, revision_id=rev))
    d = json.loads(get('https://www.bush41library.gov/nara-datatable/page-data?' + q, 'application/json'))
    rows = []
    for tr in re.findall(r'<tr>(.*?)</tr>', d['html'], re.S):
        c = [html.unescape(re.sub('<[^>]*>', '', x)).strip() for x in re.findall(r'<td[^>]*>(.*?)</td>', tr, re.S)]
        if c:
            rows.append(c)
    return rows


def iso(us):
    m = re.match(r'(\d+)/(\d+)/(\d{4})$', us)
    return f'{m[3]}-{int(m[1]):02d}-{int(m[2]):02d}' if m else ''


def person(last_first):
    # "Kohl, Helmut" -> "Helmut Kohl"; leaves anything else alone
    parts = [p.strip() for p in last_first.split(',')]
    return f'{parts[1]} {parts[0]}' if len(parts) == 2 else last_first


def block(text, start, ends):
    """The PARTICIPANTS block of a memcon as printed, lines joined."""
    m = re.search(start + r'\s*(.*?)\n\s*(?:' + '|'.join(ends) + ')', text, re.S)
    return re.sub(r'\s+', ' ', m.group(1)).strip() if m else ''


def main():
    hits = {}
    for line in open(sys.argv[1]):
        r = json.loads(line)['record']
        hits[r['naId']] = r
    rows = index_rows(sys.argv[2] if len(sys.argv) > 2 else None)
    out, seen = [], {}
    for date_us, typ, who, country, status, naid in rows:
        d = iso(date_us)
        if not (FIRST <= d <= LAST) or country not in COUNTRIES and 'Germany' not in country and 'NATO' not in country:
            continue
        if status not in ('Full', 'Partial') or typ not in ('Memcon', 'Telcon'):
            continue
        r = hits.get(int(naid))
        if not r:
            print(f'no catalogue record for NAID {naid} ({d} {typ} {who})', file=sys.stderr)
            continue
        objs = [o for o in r.get('digitalObjects', []) if o.get('objectUrl', '').lower().endswith('.pdf')]
        if not objs:
            print(f'no PDF for NAID {naid} ({d} {typ} {who})', file=sys.stderr)
            continue
        o = objs[0]
        series = next((a for a in r['ancestors'] if a.get('levelOfDescription') == 'series'), {})
        unit = next((a for a in r['ancestors'] if a.get('levelOfDescription') == 'fileUnit'), {})
        text = o.get('completeExtractedText') or ''
        # from August 1990 most calls with London and Paris are about the Gulf: keep those only when they touch Germany
        if d >= '1990-08-01' and country in ('France', 'United Kingdom') and not re.search(r'German|unification|Two[- ]Plus[- ]Four|2\+4', text, re.I):
            print(f'left out (no mention of Germany): {d} {typ} {who}', file=sys.stderr)
            continue
        listed = block(text, r'PARTICIPANTS:', [r'DATE', r'DATE/TIME', r'DATE, TIME'])
        names = [person(n.strip()) for n in re.split(r';', who) if n.strip()]
        # the index squeezes the G7 table into one cell with a stray comma: keep it as printed
        if len(names) > 3:
            names = [who]
        base = f"bush-{typ.lower()}-{d}-{re.sub(r'[^a-z]+', '-', who.split(',')[0].lower()).strip('-')}"
        seen[base] = seen.get(base, 0) + 1
        ident = base if seen[base] == 1 else f'{base}-{seen[base]}'
        # the dataset gives NARA's storage address; the viewer takes the catalogue's address of the same file
        obj = re.sub(r'^https://s3[.a-z0-9-]*\.amazonaws\.com/NARAprodstorage/lz/', 'https://catalog.archives.gov/medialz/', o['objectUrl'])
        viewer = ('https://www.bush41library.gov/bush-finding-aids/digital-object-viewer?item_url='
                  + urllib.parse.quote(urllib.parse.quote(obj, safe=''), safe='') + f'&naid={naid}')
        notes = [f"The library's index lists this {typ.lower()} under {who} ({country}), released {'in full' if status == 'Full' else 'in part (redacted)'}."]
        if listed:
            notes.append(f'Participants as printed in the document: {listed}')
        out.append(dict(
            id=ident, repository_id='bush-library', title=r['title'],
            doc_type='memcon' if typ == 'Memcon' else 'telcon', doc_date=d,
            participants='; '.join(['George H.W. Bush'] + names),
            source_url=viewer, file_url=viewer, format='pdf',
            citation=(f"{'Memorandum of Conversation' if typ == 'Memcon' else 'Memorandum of Telephone Conversation'}, \"{r['title']}\", {d}, "
                      f"{unit.get('title', '')}, {series.get('title', SERIES.get(series.get('naId'), ''))}, "
                      f"Records of the National Security Council (George H. W. Bush Administration), George Bush Presidential Library, "
                      f"NAID {naid}, https://catalog.archives.gov/id/{naid}"),
            notes=' '.join(notes), collected='agent'))
    out.sort(key=lambda e: (e['doc_date'], e['id']))
    json.dump(out, sys.stdout, indent=2, ensure_ascii=False)
    print(f'{len(out)} entries', file=sys.stderr)


if __name__ == '__main__':
    main()
