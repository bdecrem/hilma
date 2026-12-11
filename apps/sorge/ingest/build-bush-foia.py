#!/usr/bin/env python3
"""Builds a manifest from one FOIA finding aid of the George H.W. Bush Library: every folder the finding aid marks
"Online" becomes one document (the whole folder as the library scanned it). Folders marked "On Site" are printed to
stderr, for the list of materials not online.

  python3 ingest/build-bush-foia.py <finding-aid url> <FOIA number> <id prefix> > ingest/manifests/<name>.json
  e.g. .../finding-aid/foia/records-fall-berlin-wall-and-german-unification 2001-1166-F bush-foia-2001-1166

The PDF is fetched through the library's own document viewer on bush41library.gov (catalog.archives.gov asks robots
not to read it). One request per page of the finding aid, three seconds apart.
"""
import html, json, re, sys, time, urllib.parse, urllib.request

UA = 'Mozilla/5.0 (compatible; research-library-fetcher/1.0)'


def folders(base):
    rows, page = [], 0
    while True:
        s = urllib.request.urlopen(urllib.request.Request(f'{base}?page={page}', headers={'User-Agent': UA}), timeout=60).read().decode()
        m = s[s.find('<main'):]
        t = html.unescape(re.sub('<[^>]+>', '\n', re.sub(r'<(script|style).*?</\1>', '', m, flags=re.S)))
        L = [x.strip() for x in t.split('\n') if x.strip()]
        L = L[L.index('Series & File Units'):] if 'Series & File Units' in L else L
        n0, group, series = len(rows), None, None
        for k, x in enumerate(L):
            if x.startswith('Records of '):
                group = x
            if x == 'Container List':
                series = L[k - 1]
            if x == 'NAID':
                avail, url = '', ''
                for y in L[k + 1:k + 14]:
                    if y in ('Online', 'On Site'):
                        avail = y
                    if y.startswith('https://catalog.archives.gov/medialz'):
                        url = y
                        break
                    if y == 'NAID':
                        break
                rows.append(dict(group=group, series=series, title=L[k - 1], naid=L[k + 1],
                                 local_id=L[k + 3] if L[k + 2] == 'Local ID' else '', availability=avail, url=url))
        if len(rows) == n0 or f'?page={page + 1}' not in s:
            return rows
        page += 1
        time.sleep(3)


def date_in(title):
    m = re.search(r'\b(\d{1,2})/(\d{1,2})(?:-\d{1,2})?/(\d{2})\b', title)
    if m and int(m[1]) <= 12 and int(m[2]) <= 31:
        return f'19{m[3]}-{int(m[1]):02d}-{int(m[2]):02d}'
    m = re.search(r'\b(\d{1,2})/(8\d|9\d)\b', title)       # month/year, e.g. 11/89-6/90 or 9/90: the first one
    if m and int(m[1]) <= 12:
        return f'19{m[2]}-{int(m[1]):02d}'
    months = 'January February March April May June July August September October November December'.split()
    m = re.search(r'(' + '|'.join(months) + r')(?: (\d{1,2})(?:-\d{1,2})?,)? (\d{4})', title)
    if m:
        return f'{m[3]}-{months.index(m[1]) + 1:02d}' + (f'-{int(m[2]):02d}' if m[2] else '')
    return ''


def main():
    base, foia, prefix = sys.argv[1:4]
    out = []
    for f in folders(base):
        if f['availability'] != 'Online' or not f['url']:
            print(f"on site: {f['series']} | {f['local_id']} | {f['title']} | NAID {f['naid']}", file=sys.stderr)
            continue
        viewer = ('https://www.bush41library.gov/bush-finding-aids/digital-object-viewer?item_url='
                  + urllib.parse.quote(urllib.parse.quote(f['url'], safe=''), safe='') + f"&naid={f['naid']}")
        out.append(dict(
            id=f"{prefix}-{f['local_id'].lower() or f['naid']}", repository_id='bush-library', title=f['title'],
            doc_type='file folder', doc_date=date_in(f['title']), participants='', source_url=viewer, file_url=viewer, format='pdf',
            citation=f"\"{f['title']}\", {f['series']}, {f['group']}, George Bush Presidential Library, FOIA {foia}, "
                     f"{f['local_id']}, NAID {f['naid']}, https://catalog.archives.gov/id/{f['naid']}",
            notes=f"A whole file folder as the Bush Library scanned it for FOIA {foia} ({f['series']}); it holds several documents, "
                  f"usually with withdrawal sheets for items still classified. The date, where there is one, is from the folder title.",
            collected='agent'))
    json.dump(out, sys.stdout, indent=2, ensure_ascii=False)
    print(f'{len(out)} online folders', file=sys.stderr)


if __name__ == '__main__':
    main()
