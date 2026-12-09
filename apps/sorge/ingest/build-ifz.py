# Builds ingest/manifests/ifz-editions.json: the West German Foreign Office records of November 1989 to October 1990
# from the Institut für Zeitgeschichte's free editions on open.ifz-muenchen.de, one manifest entry per document, each
# cut by page range (file_pages) out of the whole book (file_key), so every book is downloaded once.
#
#   python3 -I ingest/build-ifz.py <aapd1989.pdf> <aapd1990.pdf> <einheit2015.pdf> <diplomatie2011.pdf> [--list]
#
# The PDFs are the books as downloaded from the bitstream addresses below. Document starts are found in the text layer
# (pdftotext -layout): AAPD prints the document number alone, centred, above the title; Die Einheit prints "Dok. N";
# Diplomatie prints "Nr. N". A document runs to the page where the next one starts (that page included, so its first
# and last page may carry the end of the one before or the start of the one after).
# Which documents: all of Die Einheit and Diplomatie dated 1 Nov 1989 - 31 Oct 1990 (both editions are wholly on
# unification and German-Soviet relations); of the AAPD, which covers all foreign policy, those of the same span whose
# text is about the German question (score below), so the Gulf, development aid and trade drop out.
import json, re, subprocess, sys, os

BOOKS = {
  'aapd1989': dict(url='https://open.ifz-muenchen.de/server/api/core/bitstreams/4625dc7e-e4ee-4833-a8e5-c4fcedb4de4e/content',
                   landing='https://open.ifz-muenchen.de/handle/repository/8298', year=1989,
                   cite='Akten zur Auswärtigen Politik der Bundesrepublik Deutschland 1989, ed. for the Institut für Zeitgeschichte (Berlin/Boston: De Gruyter, 2020)'),
  'aapd1990': dict(url='https://open.ifz-muenchen.de/server/api/core/bitstreams/bb8d40bb-6eff-4b6a-8f58-e0ba71eb25df/content',
                   landing='https://open.ifz-muenchen.de/handle/repository/9151', year=1990,
                   cite='Akten zur Auswärtigen Politik der Bundesrepublik Deutschland 1990, ed. for the Institut für Zeitgeschichte (Berlin/Boston: De Gruyter, 2021)'),
  'einheit2015': dict(url='https://open.ifz-muenchen.de/server/api/core/bitstreams/24f47a4c-7496-41cc-ba59-c8b0e6e1f606/content',
                   landing='https://open.ifz-muenchen.de/handle/repository/9372',
                   cite='Heike Amos and Tim Geiger (eds.), Die Einheit. Das Auswärtige Amt, das DDR-Außenministerium und der Zwei-plus-Vier-Prozess (Göttingen: Vandenhoeck & Ruprecht, 2015), CC BY-NC-ND 4.0, doi:10.13109/9783666300769'),
  'diplomatie2011': dict(url='https://open.ifz-muenchen.de/server/api/core/bitstreams/605b988d-8412-4b54-936b-590543798f96/content',
                   landing='https://open.ifz-muenchen.de/handle/repository/4666',
                   cite='Andreas Hilger (ed.), Diplomatie für die deutsche Einheit. Dokumente des Auswärtigen Amts zu den deutsch-sowjetischen Beziehungen 1989/90 (München: Oldenbourg, 2011)'),
}
MONTHS = {m: i + 1 for i, m in enumerate(['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'])}
LO, HI = '1989-11-01', '1990-10-31'
# AAPD documents that Die Einheit prints too (same record, same date): taken from Die Einheit only
SAME = {('aapd1990', 257), ('aapd1990', 280)}

def text(pdf):
    return subprocess.run(['pdftotext', '-layout', pdf, '-'], capture_output=True, check=True).stdout.decode('utf-8').split('\f')

def clean(s):
    s = s.replace('﻿', '').replace('­', '').replace('­', '')
    s = re.sub(r'(\w)- (\w)', lambda m: m[1] + m[2] if m[2].islower() else m[1] + '-' + m[2], re.sub(r'\s+', ' ', s))
    return s.strip(' ,')

def de_date(s, year=None):
    m = re.search(r'(\d{1,2})\.\s*(%s)\s*(19\d\d)?' % '|'.join(MONTHS), s)
    if m and (m[3] or year): return f'{int(m[3] or year):04d}-{MONTHS[m[2]]:02d}-{int(m[1]):02d}'
    return None

# the German question in a document's text: unification words weigh most
TERMS = [(r'Wiedervereinigung|Vereinigung Deutschlands|deutsche[nr]? Einheit|Einigung Deutschlands|vereinte[nms]? Deutschland|deutsche[nr]? Frage|Deutschlandfrage|Deutschlandpolitik', 3),
         (r'2\s?\+\s?4|Zwei-plus-Vier|Vier Mächte|Vier-Mächte|Oder-Neiße|Westgrenze Polens|Grenzfrage|Bündniszugehörigkeit|NATO-Mitgliedschaft', 3),
         (r'\bDDR\b|Modrow|de Maizière|Ost-Berlin|Berlin', 1), (r'Stationierung|sowjetische[nr]? Truppen|Streitkräfte in der DDR|Westgruppe', 1)]
def score(t):
    return sum(len(re.findall(p, t)) * w for p, w in TERMS)

def aapd(key, P):
    year = BOOKS[key]['year']
    docs, n = [], 1
    for i, p in enumerate(P):
        L = p.split('\n')
        for j, l in enumerate(L[1:], 1):
            if re.fullmatch(r'\s{15,}%d\s*' % n, l) and j < len(L) - 3:
                rest = [x for x in L[j + 1:j + 12]]
                if not any(x.strip() for x in rest[:5]) or not re.match(r'\s*[A-ZÄÖÜ]', next(x for x in rest if x.strip())): continue
                title, k = [], 0
                while k < len(rest) and not rest[k].strip(): k += 1
                while k < len(rest) and rest[k].strip(): title.append(rest[k].strip()); k += 1
                head = L[0]
                t = re.split(r'\s(?=VS-|Aufgabe:|Geheim\b|Streng geheim|Vertraulich\b|Fernschreiben Nr|\d{3}-\d)', clean(' '.join(title)))[0]
                docs.append(dict(n=n, page=i + 1, title=t, head=head)); n += 1
    return docs

def einheit(P):
    # the list of documents (Verzeichnis der Dokumente): "N. dd.mm.yyyy  who/kind ...  page" + subject lines
    toc = {}
    for p in P[56:75]:
        cur = None
        for l in p.split('\n'):
            m = re.match(r'\s*(\d{1,3})\.\s+(\d\d)\.(\d\d)\.(\d{4})\s+(.*?)\s{3,}(\d{1,3})\s*$', l)
            if m:
                cur = toc[int(m[1])] = dict(date=f'{m[4]}-{m[3]}-{m[2]}', kind=m[5].strip(), subj=[], page=int(m[6])); continue
            if cur is not None and l.strip() and not re.search(r'Verzeichnis der Dokumente|Vandenhoeck|doi\.org', l):
                cur['subj'].append(l.strip())
    docs, n = [], 1
    for i, p in enumerate(P):
        L = p.split('\n')
        for j, l in enumerate(L):
            if re.fullmatch(r'\s*Dok\. %d\s*' % n, l.replace('﻿', '')):
                t, k = [], j + 1
                while k < len(L) and L[k].strip() and len(t) < 6:
                    t.append(L[k].strip()); k += 1
                    if re.search(r'\d{4}\s*$', t[-1]): break
                docs.append(dict(n=n, page=i + 1, title=clean(' '.join(t)), toc=toc.get(n))); n += 1
    return docs

def diplomatie(P):
    # Dokumentenverzeichnis at the back: "Nr. N" then the title lines
    toc, cur = {}, None
    for p in P[264:272]:
        for l in p.split('\n'):
            m = re.fullmatch(r'\s*Nr\. (\d+)\s*', l)
            if m: cur = toc[int(m[1])] = []; continue
            if cur is not None and l.strip() and 'Dokumentenverzeichnis' not in l: cur.append(l.strip())
    docs, n = [], 1
    for i, p in enumerate(P[:264]):
        for l in p.split('\n')[1:]:
            if re.fullmatch(r'\s*Nr\. %d\s*' % n, l):
                docs.append(dict(n=n, page=i + 1, title=clean(' '.join(toc.get(n, []))))); n += 1
    return docs

def ranges(docs, last):
    for a, b in zip(docs, docs[1:] + [None]):
        a['end'] = b['page'] if b else last
    return docs

def main():
    pdfs = [a for a in sys.argv[1:] if not a.startswith('--')]
    keys = ['aapd1989', 'aapd1990', 'einheit2015', 'diplomatie2011']
    out, listing = [], '--list' in sys.argv
    for key, pdf in zip(keys, pdfs):
        P, B = text(pdf), BOOKS[key]
        if key.startswith('aapd'):
            docs = ranges(aapd(key, P), len(P) - 1)
            # the last document runs only as far as its number stands in the running heads (the indexes follow)
            last = docs[-1]; e = last['page']
            while e < len(P) and re.search(r'\b%d\b' % last['n'], P[e].split('\n')[0]): e += 1
            last['end'] = e
            # the back matter (indexes) follows the last document; stop its range at the page before the indexes start
            for d in docs:
                d['date'] = de_date(d['head'], B['year']) or de_date(d['title'], B['year'])
        elif key == 'einheit2015':
            docs = ranges(einheit(P), len(P) - 1)
            for d in docs: d['date'] = (d['toc'] or {}).get('date') or de_date(d['title'])
        else:
            docs = ranges(diplomatie(P), 264)
            for d in docs:
                # the date of the conversation or letter, else of the record
                t = d['title']
                d['date'] = de_date(t[t.find(' über '):] if ' über ' in t else t) or de_date(t)
        for d in docs:
            if not d['date'] or not (LO <= d['date'] <= HI): continue
            body = '\n'.join(P[d['page'] - 1:d['end']])
            s = score(body)
            if key.startswith('aapd') and s < 12: continue
            if (key, d['n']) in SAME: continue
            if key.startswith('aapd'): label = f"AAPD {B['year']}, Dok. {d['n']}"
            elif key == 'einheit2015': label = f"Die Einheit, Dok. {d['n']}"
            else: label = f"Diplomatie für die deutsche Einheit, Nr. {d['n']}"
            title = d['title']
            if key == 'einheit2015' and d.get('toc'):
                title = f"{d['toc']['kind']}: {clean(' '.join(d['toc']['subj']))}" if not title else title
            if listing: print(key, d['n'], d['date'], s, d['page'], d['end'], title[:110])
            tl = title.lower()
            dtype = ('telcon' if 'telefon' in tl else 'record of conversation' if re.search(r'gespräch|unterredung|treffen|begegnung|konsultation', tl)
                     else 'cable' if re.search(r'fernschreiben|drahtbericht|drahterlass|runderla|an das auswärtige amt|telegramm', tl)
                     else 'letter' if re.search(r'schreiben|brief', tl) else 'memo' if re.search(r'aufzeichnung|vermerk|vorlage|niederschrift|ortez|information|aide-m', tl) else '')
            out.append(dict(
                id=f"ifz-{key}-{d['n']:03d}", repository_id='ifz-editions', title=f'{title} ({label})', doc_type=dtype,
                doc_date=d['date'], participants='', source_url=f"{B['url']}#page={d['page']}", file_url=B['url'], format='pdf',
                file_key=f'ifz-{key}', file_pages=f"{d['page']}-{d['end']}", ocr_lang='deu',
                citation=f"{title}. {B['cite']}, {'Dok.' if key != 'diplomatie2011' else 'Nr.'} {d['n']}, PDF pages {d['page']}-{d['end']}. {B['landing']}",
                notes=('In German. A record of the West German Foreign Office or of the GDR foreign ministry (MfAA), as published in the edition, with its editors\' notes.'
                       if key == 'einheit2015' else 'In German. A West German record as published in the edition, with its editors\' notes.')
                      + ' The first and last page may carry the end of the document before it or the start of the one after.',
                collected='agent'))
    if not listing:
        json.dump(out, open(os.path.join(os.path.dirname(__file__), 'manifests', 'ifz-editions.json'), 'w'), ensure_ascii=False, indent=2)
    print(len(out), 'entries', file=sys.stderr)

main()
