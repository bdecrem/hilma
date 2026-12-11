#!/usr/bin/env python3
"""Builds a manifest from National Security Archive briefing books on nsarchive.gwu.edu: one entry per document of
US origin, with the title, date, source line and the Archive's description from the document's own page.

  python3 ingest/build-nsarchive.py [--foreign] [--skip <manifest.json> ...] <briefing-book url> [...] > ingest/manifests/nsarchive-<name>.json

By default only documents of US origin; documents of foreign origin (Soviet, British, German, French records) are
listed on stderr and left out. With --foreign it is the other way round: only the foreign records, each marked by
its origin (fifth batch). --skip leaves out the ids already in the given manifests.
One request per document page, three seconds apart.
"""
import html, json, re, sys, time, urllib.request

UA = 'Mozilla/5.0 (compatible; research-library-fetcher/1.0)'
BASE = 'https://nsarchive.gwu.edu'
MONTHS = {m: i + 1 for i, m in enumerate(['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'])}
# a document counts as US-origin when its source line or title names a US archive or office
US = re.compile(r'Bush (Presidential )?Library|George H\.? ?W\.? Bush|State Department|Department of State|FOIA|Freedom of Information|'
                r'National Security Council|Central Intelligence|CIA|White House|Department of Defense|U\.S\.|US Embassy|'
                r'Mandatory Declassification|National Archives|Baker|Scowcroft|Zoellick|Wolfowitz|Dobbins', re.I)
FOREIGN = re.compile(r'Gorbachev Foundation|Russian State|State Archive of the Russian|Archive of the President of the Russian|'
                     r'Soviet|Chernyaev|Mamaladze|Falin|Braithwaite|Mitterrand|Kohl|Genscher|British|UK |Foreign and Commonwealth|'
                     r'National Archives of the UK|Deutsche Einheit|Bundesarchiv|Archives nationales|Thatcher Foundation|Margaret Thatcher', re.I)


def get(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': UA}), timeout=60).read().decode('utf-8', 'replace')


def text_of(s):
    s = re.sub(r'<(script|style)[\s\S]*?</\1>', '', s)
    s = html.unescape(re.sub(r'<[^>]+>', '\n', s))
    return re.sub(r'\n\s*\n+', '\n', s)


def field(t, name, stop):
    m = re.search(r'\n' + name + r'\n(.*?)\n(?:' + '|'.join(stop) + r')\n', t, re.S)
    return re.sub(r'\s+', ' ', m.group(1)).strip() if m else ''


def iso(d):
    m = re.match(r'([A-Z][a-z]{2})[a-z]* (\d{1,2}), (\d{4})', d)
    if m:
        return f'{m[3]}-{MONTHS[m[1]]:02d}-{int(m[2]):02d}'
    m = re.match(r'([A-Z][a-z]{2})[a-z]* (\d{4})', d)
    if m:
        return f'{m[2]}-{MONTHS[m[1]]:02d}'
    m = re.match(r'(\d{4})', d)
    return m[1] if m else ''


def kind(title):
    t = title.lower()
    for k, v in [('telephone conversation', 'telcon'), ('telcon', 'telcon'), ('memorandum of conversation', 'memcon'), ('memcon', 'memcon'),
                 ('cable', 'cable'), ('telegram', 'cable'), ('letter', 'letter'), ('estimate', 'estimate'), ('notes', 'notes'),
                 ('memorandum', 'memo'), ('memo', 'memo'), ('report', 'report'), ('talking points', 'talking points')]:
        if k in t:
            return v
    return ''


ORIGINS = [('Soviet', r'Gorbachev Foundation|Russian State|State Archive of the Russian|Archive of the President of the Russian|Soviet|'
                      r'Chernyaev|Mamaladze|Falin|Shakhnazarov|Yakovlev|Russian'),
           ('British', r'British|UK |Foreign and Commonwealth|National Archives of the UK|Thatcher|Braithwaite|Hurd|TNA'),
           ('French', r'Mitterrand|Archives nationales|French'),
           ('East German', r'SAPMO|SED|GDR|East German|Stasi|BStU|DDR'),
           ('Polish', r'Polish|Poland|Warsaw|Jaruzelski|Mazowiecki'),
           ('West German', r'Deutsche Einheit|Bundesarchiv|Bundeskanzleramt|Auswärtig|Kohl|Genscher|Teltschik|German')]


def origin_of(source, title):
    for name, rx in ORIGINS:
        if re.search(rx, source, re.I):
            return name
    for name, rx in ORIGINS:
        if re.search(rx, title, re.I):
            return name
    return 'foreign'


def main():
    args = sys.argv[1:]
    foreign = '--foreign' in args
    args = [a for a in args if a != '--foreign']
    skip = set()
    while '--skip' in args:
        i = args.index('--skip')
        skip |= {e['id'] for e in json.load(open(args[i + 1]))}
        del args[i:i + 2]
    out = []
    for book in args:
        page = get(book)
        bt = re.search(r'<title>(.*?)\s*\|', page)
        book_title = html.unescape(bt.group(1)).strip() if bt else book
        docs = list(dict.fromkeys(re.findall(r'href="(/document/\d+[^"]*)"', page)))
        print(f'{book_title}: {len(docs)} documents', file=sys.stderr)
        for path in docs:
            time.sleep(3)
            s = get(BASE + path)
            main_html = s[s.find('<main'):] if '<main' in s else s
            t = text_of(main_html)
            h1 = re.search(r'<h1[^>]*>(.*?)</h1>', main_html, re.S)
            title = re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', '', h1.group(1)))).strip() if h1 else ''
            pdf = re.search(r'href="([^"]+\.pdf)"', main_html)
            date = field(t, 'Date', ['Description', 'Source', 'Author', 'Document published in following posting\\(s\\):'])
            source = field(t, 'Source', ['Document published in following posting\\(s\\):', 'Description', 'Date'])
            desc = field(t, 'Description', ['Source', 'Document published in following posting\\(s\\):'])
            origin = f'{title} {source}'
            us = bool(US.search(origin)) and not (FOREIGN.search(source) and not re.search(r'Bush|State Department|Department of State|FOIA|CIA', source, re.I))
            if not pdf:
                print(f'  no PDF: {title}', file=sys.stderr)
                continue
            if us == foreign:
                print(f'  left out ({"US" if us else "not US"}-origin by its source line): {title} | {source}', file=sys.stderr)
                continue
            num = re.search(r'/document/(\d+)', path).group(1)
            if f'nsa-{num}' in skip:
                print(f'  left out (already held): {title}', file=sys.stderr)
                continue
            org = origin_of(source, title) if foreign else ''
            lang = 'The PDF holds the record as the Archive publishes it: an English translation where it offers one, the original where it does not. ' if foreign else ''
            print(f'  in: {iso(date)} [{org or "US"}] {title} | {source}', file=sys.stderr)
            url = pdf.group(1) if pdf.group(1).startswith('http') else BASE + pdf.group(1)
            out.append(dict(
                id=f'nsa-{num}', repository_id='nsarchive', title=title, doc_type=kind(title), doc_date=iso(date), participants='',
                source_url=url, file_url=url, format='pdf',
                citation=f'{title}, {date or "undated"}. Source: {source or "not stated"}. Published in the National Security Archive briefing book "{book_title}", {BASE}{path}',
                notes=(f'A {org} record. ' if org else '') + lang + (f'Source as the National Security Archive gives it: {source or "not stated"}. The Archive\'s description (its words, not the document\'s): {desc}' if desc else f'Source as the National Security Archive gives it: {source or "not stated"}.'),
                collected='agent'))
    seen, uniq = set(), []
    for e in out:
        if e['id'] not in seen:
            seen.add(e['id']); uniq.append(e)
    json.dump(uniq, sys.stdout, indent=2, ensure_ascii=False)
    print(f'{len(uniq)} entries', file=sys.stderr)


if __name__ == '__main__':
    main()
