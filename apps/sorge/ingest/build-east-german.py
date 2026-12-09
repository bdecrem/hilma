#!/usr/bin/env python3
"""Builds ingest/manifests/east-german.json: East German records of November 1989 to October 1990.

  python3 -I ingest/build-east-german.py [--cache <dir>] > ingest/manifests/east-german.json

Four sources, one kind of entry each:
  a) Volkskammer, 10th term: the 38 session transcripts (PDF) on bundestag.de, found through the Volkskammer
     Mediathek list (an ajax list, four sessions a page) and each session's video page, which links its Protokoll.pdf
     and gives the agenda.
  b) The Stasi (MfS/ZAIG) reports to the SED leadership of November and December 1989 on ddr-im-blick.de, as HTML.
     robots.txt there disallows every URL with "?" (so the per-report PDF and the sitemaps are never used) and asks for
     a crawl delay of 30 s: this script waits 31 s between requests to that host, and ingest.mjs should be run with
     --pause 30 for these entries.
  c) chronik-der-mauer.de documents of November 1989 to October 1990, from the month lists under Material > Dokumente
     (robots: one page per 5 s). Records only, chosen by hand in CDM_KEEP below; a PDF where the page offers one,
     else the page's HTML between markers.
  d) GHDI (germanhistorydocs.org) text documents of 1989-90 in the chapters "Peaceful Revolution" and "Unification",
     English PDFs. The Two Plus Four treaty is left out (the library already holds its text).

HTML entries get selector_start / selector_end markers computed here by running the same text cleaning as
ingest.mjs's htmlPages() and taking exact substrings at the start and end of the record's own block.
Pages are cached (default ~/sorge-scout/east-german/work/cache); downloaded pages are data and are only read.
One request at a time, 5 s apart (31 s on ddr-im-blick.de), plain User-Agent; stops at a 429, a 503 or a challenge.
"""
import hashlib, html, json, os, re, sys, time, urllib.error, urllib.request

UA = 'Mozilla/5.0 (compatible; research-library-fetcher/1.0)'
args = sys.argv[1:]
CACHE = os.path.expanduser(args[args.index('--cache') + 1] if '--cache' in args else '~/sorge-scout/east-german/work/cache')
os.makedirs(CACHE, exist_ok=True)


def fetch(url, binary=False):
    p = os.path.join(CACHE, hashlib.sha1(url.encode()).hexdigest()[:16])
    if not os.path.exists(p):
        host = url.split('/')[2]
        stamp = os.path.join(CACHE, '.last-' + host)
        last = os.path.getmtime(stamp) if os.path.exists(stamp) else 0
        wait = last + (31 if 'ddr-im-blick' in host else 5) - time.time()
        if wait > 0:
            time.sleep(wait)
        open(stamp, 'w').close()
        try:
            b = urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': UA}), timeout=60).read()
        except urllib.error.HTTPError as e:
            if e.code in (429, 503):
                sys.exit(f'{e.code} from {host}: stopping')
            print(f'HTTP {e.code} {url}', file=sys.stderr)
            return None
        if re.search(rb'cf-challenge|captcha|Just a moment', b[:20000], re.I):
            sys.exit(f'challenge page from {host}: stopping')
        open(p, 'wb').write(b)
    b = open(p, 'rb').read()
    return b if binary else b.decode('utf-8', 'replace')


def text(s):
    s = re.sub(r'<(script|style)[\s\S]*?</\1>', '', s, flags=re.I)
    return re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', s))).strip()


# --- the text cleaning of ingest.mjs htmlPages(), before markers are applied -----------------------------------
def ingest_clean(s):
    s = re.sub(r'<(script|style|nav|header|footer)[\s\S]*?</\1>', '', s, flags=re.I)
    s = re.sub(r'</(p|div|h\d|li|tr|blockquote)>|<br\s*/?>', '\n\n', s, flags=re.I)
    s = re.sub(r'<[^>]+>', '', s)
    for a, b in [('&nbsp;', ' '), ('&amp;', '&'), ('&lt;', '<'), ('&gt;', '>'), ('&quot;', '"')]:
        s = s.replace(a, b)
    s = re.sub(r'&#0?39;|&rsquo;|&lsquo;', "'", s)
    s = re.sub(r'&ldquo;|&rdquo;', '"', s).replace('&mdash;', '—').replace('&ndash;', '–')
    return re.sub(r'&#(\d+);', lambda m: chr(int(m[1])), s)


def markers(raw, k1, k2):
    """Text markers for the block raw[k1:k2]: exact substrings of the cleaned page at the block's start and end, long
    enough that ingest.mjs (indexOf of the start, then indexOf of the end after it) finds these very places."""
    full = ingest_clean(raw)
    p1, p2 = len(ingest_clean(raw[:k1])), len(ingest_clean(raw[:k2]))
    assert full.startswith(ingest_clean(raw[:k1])[:200]), 'cleaning is not prefix-stable here'
    while full[p1].isspace():
        p1 += 1
    while full[p2].isspace():
        p2 += 1
    n = 20
    while full.find(full[p1:p1 + n]) != p1:
        n += 10
    start = full[p1:p1 + n]
    rest = full[p1:]
    m = 20
    while rest.find(full[p2:p2 + m]) != p2 - p1:
        m += 10
        if p2 + m > len(full):
            break
    end = full[p2:p2 + m]
    assert rest.find(end) == p2 - p1
    return start, end


MONTHS_DE = {m: i + 1 for i, m in enumerate(['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August',
                                              'September', 'Oktober', 'November', 'Dezember'])}
MONTHS_EN = {m: i + 1 for i, m in enumerate(['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August',
                                              'September', 'October', 'November', 'December'])}
WEEKDAY = {}


def iso_de(s):
    m = re.findall(r'(\d{1,2})\.\s*(?:\(\d+\.\)\s*)?(Januar|Februar|März|April|Mai|Juni|Juli|August|September|Oktober|November|Dezember)\s+(\d{4})', s)
    if m:
        m = ('',) + m[-1]
        return f'{m[3]}-{MONTHS_DE[m[2]]:02d}-{int(m[1]):02d}'
    m = re.search(r'(\d{1,2})\.(\d{1,2})\.(\d{4})', s)
    if m:
        return f'{m[3]}-{int(m[2]):02d}-{int(m[1]):02d}'
    m = re.search(r'(Januar|Februar|März|April|Mai|Juni|Juli|August|September|Oktober|November|Dezember)\s+(\d{4})', s)
    return f'{m[2]}-{MONTHS_DE[m[1]]:02d}-01' if m else ''


def iso_en(s):
    m = re.search(r'(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{1,2})(?:[-–]\d+)?,\s*(\d{4})', s)
    if m:
        return f'{m[3]}-{MONTHS_EN[m[1]]:02d}-{int(m[2]):02d}'
    m = re.search(r'(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{4})', s)
    if m:
        return f'{m[2]}-{MONTHS_EN[m[1]]:02d}-01'
    m = re.search(r'(\d{4})', s)
    return f'{m[1]}-01-01' if m else ''


def fmt_de(iso):
    y, m, d = iso.split('-')
    return f'{int(d)}. {list(MONTHS_DE)[int(m) - 1]} {y}'


# --- a) Volkskammer -----------------------------------------------------------------------------------------------
VK_LIST = 'https://www.bundestag.de/ajax/filterlist/de/parlament/geschichte/parlamentarismus/10_volkskammer/mediathek/442724-442724'
VK_MEDIATHEK = 'https://www.bundestag.de/parlament/geschichte/parlamentarismus/10_volkskammer/mediathek'


def volkskammer():
    sessions = {}
    for off in range(0, 40, 4):
        s = fetch(f'{VK_LIST}?offset={off}')
        for vid, t in re.findall(r'videoid=(\d+)[\s\S]*?(\d+\. Sitzung[^<]*)', s):
            n = int(t.split('.')[0])
            sessions.setdefault(n, (vid, t.strip()))
    out = []
    for n in sorted(sessions):
        vid, label = sessions[n]
        page_url = f'https://www.bundestag.de/mediathek/video?videoid={vid}'
        s = fetch(page_url) or ''
        pdf = re.findall(r'href="(https://www\.bundestag\.de/resource/blob/\d+/Protokoll\.pdf)"', s)
        main = s[s.find('<main'):] if '<main' in s else s
        rows = re.findall(r'<tr[^>]*>([\s\S]*?)</tr>', main)
        agenda = []
        for r in rows:
            cells = [text(c) for c in re.findall(r'<t[dh][^>]*>([\s\S]*?)</t[dh]>', r)]
            if len(cells) >= 2 and cells[0] not in ('TOP',):
                agenda.append(cells[1])
        date = iso_de(label)
        out.append(dict(n=n, vid=vid, label=label, date=date, pdf=pdf[0] if pdf else None, agenda=agenda,
                        page=page_url if vid != '100' else VK_MEDIATHEK))
    return out


# --- b) Stasi reports, ddr-im-blick.de ----------------------------------------------------------------------------
DIB = 'https://www.ddr-im-blick.de'


def stasi():
    out = []
    for month in ('november', 'dezember'):
        s = fetch(f'{DIB}/jahrgaenge/jahrgang-1989/report/{month}-1989-1/')
        for href, label in re.findall(r'href="(/jahrgaenge/jahrgang-1989/report/[^"?]*)"[^>]*>([\s\S]*?)</a>', s):
            label = text(label)
            if not re.match(r'(Info Nr\.|Bericht)', label):
                continue
            url = DIB + href
            raw = fetch(url)
            head = raw[raw.find('<div class="headline'):]
            h1 = text(re.search(r'<h1>([\s\S]*?)</h1>', head)[1])
            p = re.search(r'<p>([\s\S]*?)</p>', head)[1]
            bs = [text(x) for x in re.findall(r'<b>([\s\S]*?)</b>', p)]
            date_s, full_title = bs[0], ' '.join(bs[1:])
            aside = raw[raw.find('<aside'):raw.find('</aside>')]
            fields = {}
            for k, v in re.findall(r'<p><b>(Quelle|Serie|Verteiler|Vermerk|Bemerkungen)</b><br>([\s\S]*?)</p>', aside):
                fields[k] = re.sub(r' (?=[,;:./)])', '', text(v))
            k1 = raw.find('<div class="headline')
            navs = [m.start() for m in re.finditer(r'<ol class="doc-navigation">', raw)]
            k2 = navs[1] if len(navs) > 1 else raw.find('<div class="article-footer')
            start, end = markers(raw, k1, k2)
            num = re.match(r'(?:Info Nr\.|Bericht)\s*([A-Z] \d+/\d+|\S+)', label)[1]
            out.append(dict(url=url, label=label, h1=h1, date=iso_de(date_s), full_title=full_title, fields=fields,
                            num=num, start=start, end=end))
    return out


# --- c) chronik-der-mauer.de --------------------------------------------------------------------------------------
CDM = 'https://www.chronik-der-mauer.de'
# the records kept, by the site's number; everything else in the month lists (press clippings, Hans-Hermann Hertle's
# narrative chapters, the AP flash, Berlin crossings and wall dismantling, the 2+4 treaty text) is left out
CDM_KEEP = {
    178905, 180400, 180338, 180398, 180399, 180340, 178903, 178904, 178907, 178908, 178902, 178901, 180344, 178906,
    180401, 180402, 178900, 180619, 180978, 180979, 180980, 180981, 180982,
    178909, 180403,
    180404, 180405, 180406,
    180345, 180346, 180347, 180408,
    180409,
    178910, 180410,
    180411, 180412, 180413,
    180414, 180415, 180416, 178914,
    180418, 180417, 178915, 178916,
    180420, 180419, 178919,
    178920, 178921, 180421, 180423, 180424,
    180350, 178923, 180425, 180426, 180427, 180428, 180431,
}
CDM_MONTHS = [(1989, 11), (1989, 12)] + [(1990, m) for m in range(1, 11)]


def chronik():
    listed = {}
    for y, m in CDM_MONTHS:
        s = fetch(f'{CDM}/material/?mType=1&mFilter1={y}&mFilter2={m}&show=100')
        i = s.find("<div id='accordion'>")
        for h3, body in re.findall(r'<h3>([\s\S]*?)</h3>\s*<div>([\s\S]*?)</div>', s[i:]):
            link = re.findall(r"href='(/material/(\d+)/[^']*)'", body)
            if link:
                listed.setdefault(int(link[0][1]), (text(h3), CDM + link[0][0], f'{y}-{m:02d}'))
    out = []
    for num in sorted(CDM_KEEP):
        if num not in listed:
            print(f'chronik {num}: not in the month lists', file=sys.stderr)
            continue
        title, url, ym = listed[num]
        raw = fetch(url)
        k1 = raw.find("<div class='article'>")
        # the article block ends at its matching </div>
        depth, k = 0, k1
        for t in re.finditer(r'<(/?)div\b', raw[k1:]):
            depth += -1 if t[1] else 1
            if depth == 0:
                k = k1 + t.start()
                break
        art = raw[k1:k]
        pdf = re.findall(r'href="(/system/files/dokument_pdf/[^"]+\.pdf)"', art)
        src = re.findall(r'Quelle:\s*([\s\S]*?)(?:</div>|<br|$)', art)
        start, end = markers(raw, k1, k)
        date = iso_de(title) or (ym + '-01')
        out.append(dict(num=num, title=title, url=url, pdf=CDM + pdf[0] if pdf else None,
                        source=text(src[-1]) if src else '', date=date, start=start, end=end))
    return out


# --- d) GHDI ------------------------------------------------------------------------------------------------------
GHDI = 'https://germanhistorydocs.org'
GHDI_CHAPTERS = [GHDI + '/en/a-new-germany-1990-2023/peaceful-revolution', GHDI + '/en/a-new-germany-1990-2023/unification']
GHDI_SKIP = {'two-plus-four-treaty-on-germany-september-12-1990',      # text already held (nsa-16139)
             'helmut-kohl-s-welcome-in-dresden-december-19-1989',      # a retrospective account of 2005
             'draft-law-on-the-stasi-files-may-26-1991'}               # 1991


def ghdi():
    out = []
    for ch in GHDI_CHAPTERS:
        s = fetch(ch)
        for href, t, icon in re.findall(r'<h4><a href="([^"]+)">([^<]*)</a></h4>\s*<i class="icn icn-(\w+)', s):
            slug = href.rsplit('/', 1)[1]
            if icon != 'document' or slug in GHDI_SKIP:
                continue
            raw = fetch(GHDI + href)
            pdf = re.findall(r'href="([^"]+\.pdf)"', raw)
            body = text(raw)
            abstract = re.search(r'Abstract (.*?) Keywords', body)
            source = re.findall(r'Source: (.*?) Recommended Citation', body)
            link = re.search(r'(https://germanhistorydocs\.org/en/[^ ]*ghdi:document-\d+)', body)
            out.append(dict(slug=slug, title=html.unescape(t), url=GHDI + href, pdf=GHDI + pdf[0] if pdf else None,
                            abstract=abstract[1] if abstract else '', source=source[-1].strip() if source else '',
                            stable=link[1] if link else GHDI + href, chapter=ch.rsplit('/', 1)[1],
                            excerpt=bool(re.search(r'\. \. \.|\[…\]|\[\.\.\.\]|…', body)), date=iso_en(t)))
    return out


# --- catalogue text, written by hand ------------------------------------------------------------------------------
# Volkskammer: the main business of each session (short, in German) and why it matters
VK = {
    1: ('Konstituierung, Wahl der Präsidentin Sabine Bergmann-Pohl', 'The first freely elected East German parliament meets, elects its presidium and starts changing the GDR constitution.'),
    2: ('Wahl Lothar de Maizières zum Ministerpräsidenten und Wahl des Ministerrates; Gemeinsame Erklärung', 'The grand coalition government of Lothar de Maizière is elected; the joint declaration of all groups accepts German responsibility for the Holocaust and asks Israel and the Soviet Union for forgiveness.'),
    3: ('Regierungserklärung des Ministerpräsidenten Lothar de Maizière', 'De Maizière’s government program: unity "as quickly as possible, as well as necessary", by way of Article 23 and a monetary union.'),
    4: ('Aussprache zur Regierungserklärung', 'The parties debate the new government’s course to unity, monetary union and the Round Table’s constitution.'),
    5: ('Vorläufiges Grundgesetz, Volksabstimmung über eine Verfassung; Kontrolle der Treuhandanstalt', 'The chamber votes 179 to 167 not to send the Round Table’s draft constitution to committee, leaving unity to come through the Basic Law.'),
    6: ('Kommunale Selbstverwaltung; Aktuelle Stunde zum Staatsvertrag', 'First debate on the State Treaty with Bonn, days after its outline was agreed, and on vetting local councils for Stasi ties.'),
    7: ('Verfassungsänderungen; Koordinierungsausschuss für Deutsche Einheit', 'Constitutional changes to make way for the market economy and the founding of a committee for German unity.'),
    8: ('Staatsvertrag über die Währungs-, Wirtschafts- und Sozialunion (1. Lesung)', 'First reading of the State Treaty on monetary, economic and social union, signed three days earlier.'),
    9: ('Parteiengesetz; Sonderausschuss zur Kontrolle der Auflösung des MfS/AfNS', 'A special committee is set up to oversee the dissolution of the Stasi; party law and passport rules are adapted for unity.'),
    10: ('Inkraftsetzung von Rechtsvorschriften der BRD in der DDR; Haushaltsrecht', 'Laws to put West German law into force in the GDR ahead of the monetary union.'),
    11: ('Kontrolle der Auflösung des MfS/AfNS; Privatisierung des volkseigenen Vermögens (Treuhand)', 'Debate on the Treuhand law for privatizing state property and on the Stasi’s dissolution.'),
    12: ('Arbeitsförderung, Sozialhilfe, Arbeitsgesetzbuch; Aktuelle Stunde zur Lage der Ausländer', 'Social and labor law rewritten for the monetary union.'),
    13: ('Strafrecht, Zivilgesetzbuch, Landwirtschaftsanpassung', 'The GDR’s criminal and civil law brought into line with West German law before monetary union.'),
    14: ('Treuhandgesetz, Finanzordnung, Staatsbank, Umweltrahmengesetz', 'The Treuhand law on privatizing state property is passed, with the financial laws needed for monetary union.'),
    15: ('Antrag auf sofortigen Beitritt gemäß Artikel 23 GG; Verfassungsgrundsätze', 'The DSU’s motion for immediate accession under Article 23 is sent to committee; the constitutional principles law is passed.'),
    16: ('Staatsvertrag über die Währungs-, Wirtschafts- und Sozialunion; Erklärung zur polnischen Westgrenze', 'East Berlin ratifies the monetary union treaty and declares the Oder-Neisse border final, the same day as the Bundestag.'),
    17: ('Ländereinführung (Verfassungsgesetz zur Bildung von Ländern); Arbeitsgesetzbuch, Steuergesetze', 'First steps to re-create the eastern Länder and more laws for the monetary union.'),
    18: ('Rentenangleichung, Sozialversicherung und weitere Gesetze zur Währungsunion', 'Last laws before the monetary union of 1 July, among them the adjustment of pensions.'),
    19: ('Aktuelle Stunde zur Außenpolitik; Gesetze zur Währungsumstellung', 'A debate on foreign policy and the Two Plus Four talks, and last measures for the currency changeover.'),
    20: ('Sondersitzung: Bildung einer parlamentarischen Arbeitsgruppe', 'A short special session forming a parliamentary working group.'),
    21: ('Regierungserklärung zum zweiten Staatsvertrag; Verfassungsgericht, Treuhand-Verwaltungsrat', 'The government states its aims for the second state treaty (the Unification Treaty); the courts are rebuilt.'),
    22: ('Energiewirtschaft, Treuhand, Wahlen zu Landtagen', 'Debates on the energy sector and the Treuhand, and the law for state elections in the new Länder.'),
    23: ('Abtreibungsrecht (Fristenregelung), Geschäftsordnung, Schutz der Sorben', 'The chamber defends the GDR abortion law, one of the open questions of the Unification Treaty.'),
    24: ('Aktuelle Stunde: Vorbereitung des 2. Staatsvertrages; Haushaltsplan Juli bis Dezember 1990', 'Debate on the preparation of the Unification Treaty and the GDR’s last budget.'),
    25: ('Haushalt Juli bis Dezember 1990; Parteiengesetz', 'The GDR’s last budget and the party law.'),
    26: ('Verhandlungsdelegation zum Einigungsvertrag; Beitritt zum Geltungsbereich des Grundgesetzes; Rehabilitierungsgesetz', 'The chamber names its delegation for the Unification Treaty talks and debates the date of accession; an interim report on the Stasi’s dissolution.'),
    27: ('Ländereinführungsgesetz; Wahlen zu Landtagen; Haushaltsplan', 'The law re-creating the five eastern Länder from 14 October 1990 is passed.'),
    28: ('Beitritt zum Geltungsbereich des Grundgesetzes; gesamtdeutsche Wahl', 'Debate on the date of accession and on the electoral law for the first all-German election.'),
    29: ('Vorbereitung und Durchführung der ersten gesamtdeutschen Bundestagswahl', 'The election treaty for the first all-German Bundestag election, debated as the coalition broke up.'),
    30: ('Sondersitzung: Beschluss über den Beitritt der DDR zur Bundesrepublik Deutschland zum 3. Oktober 1990', 'The night vote on accession under Article 23 effective 3 October 1990: 294 yes, 62 no, 7 abstentions.'),
    31: ('Militärpolitische Leitsätze, Ausgleichszahlungen der BRD, Entlassung ehemaliger MfS-Angehöriger', 'Measures to wind up the GDR state, among them the dismissal of former Stasi staff.'),
    32: ('Personenbezogene Daten des ehemaligen MfS/AfNS; Vermögen der Parteien', 'The law keeping the Stasi files in the east, open to their victims, which the chamber pressed into the Unification Treaty.'),
    33: ('Länderwahlgesetz, Verfassungsgericht, Polizeiaufgaben', 'More laws to wind up the GDR before unity.'),
    34: ('Einigungsvertrag (1. Lesung)', 'First reading of the Unification Treaty signed on 31 August.'),
    35: ('Einigungsvertrag; Auflösung des MfS/AfNS; Parteiarchive der SED', 'Second debate of the Unification Treaty, with the fate of the Stasi files and of the SED party archives.'),
    36: ('Zustimmung zum Einigungsvertrag; Bericht über die Zwei-plus-Vier-Verhandlungen', 'The Volkskammer ratifies the Unification Treaty (299 to 80, with one abstention) and hears a report on the Two Plus Four treaty.'),
    37: ('Abschlussbericht zur Auflösung des MfS/AfNS; Stasi-Akten; offene Vermögensfragen; Entsendung von Abgeordneten in den Bundestag', 'The final report on the Stasi’s dissolution, and the 144 members the Volkskammer sends to the Bundestag.'),
    38: ('Letzte Sitzung: Erklärungen der Fraktionsvorsitzenden, Schlusswort der Präsidentin', 'The last session of the Volkskammer, on the eve of unification.'),
}


TR = 'In English translation from the German'
# GHDI: short id, type, who, language, why it matters
GHDI_META = {
    'the-hopes-of-east-german-refugees-august-8-1989': ('refugees-1989-08-08', 'newspaper report', 'Rüdiger Scheidges', f'{TR}.', 'East Germans on a refugee train to the West say why they left, in the summer exodus that began the GDR’s collapse.'),
    'founding-appeal-of-the-new-forum-september-9-1989': ('new-forum-1989-09-09', 'appeal', 'Neues Forum', f'{TR}.', 'The founding appeal of New Forum, the largest opposition group of the autumn of 1989.'),
    'erich-honecker-on-the-40th-anniversary-of-the-gdr-october-6-1989': ('honecker-1989-10-06', 'speech', 'Erich Honecker', f'{TR}.', 'Honecker’s last great speech, at the GDR’s 40th anniversary with Gorbachev present, defending the regime days before his fall.'),
    'a-dissident-describes-police-brutality-in-dresden-october-7-1989': ('dresden-1989-10-07', 'eyewitness account', 'Steffen Altmann', f'{TR}.', 'A detainee’s account of the police violence against the Dresden demonstrators in early October 1989.'),
    'the-triumph-of-nonviolence-in-leipzig-october-9-1989': ('leipzig-1989-10-09', 'retrospective account', 'Leipziger Demontagebuch', f'{TR}.', 'How the Leipzig demonstration of 9 October 1989 stayed peaceful, the turning point of the revolution; written in 1990.'),
    'call-for-an-open-dialogue-egon-krenz-s-government-program-october-24-1989': ('krenz-1989-10-24', 'government statement', 'Egon Krenz', f'{TR}.', 'Krenz’s program as head of state, offering "dialogue" and travel reform two weeks before the Wall opened.'),
    'mass-demonstration-on-alexanderplatz-in-east-berlin-november-4-1989': ('alexanderplatz-1989-11-04', 'speeches', 'Speakers at the Alexanderplatz rally', f'{TR}.', 'Speeches at the largest demonstration in East Berlin, five days before the Wall fell.'),
    'the-fall-of-the-berlin-wall-november-9-1989': ('wall-1989-11-09', 'newspaper report', 'Elmar Kraushaar; Gabriele Riedle (taz)', f'{TR}.', 'A reporter’s account of the night the border opened.'),
    'hans-modrow-s-reform-agenda-november-17-1989': ('modrow-1989-11-17', 'government statement', 'Hans Modrow', f'{TR}.', 'Modrow’s first government statement, proposing a "treaty community" with the Federal Republic instead of unity.'),
    'appeal-for-our-country-november-26-1989': ('fuer-unser-land-1989-11-26', 'appeal', 'Stefan Heym; Christa Wolf and others', f'{TR}.', 'The appeal to keep the GDR as a separate, socialist alternative to the Federal Republic.'),
    'helmut-kohl-s-ten-point-plan-for-german-unity-november-28-1989': ('kohl-ten-points-1989-11-28', 'speech', 'Helmut Kohl', f'{TR}.', 'Kohl’s Ten-Point Plan, the first program for German unity, presented in the Bundestag without consulting the allies.'),
    'u-s-president-george-herbert-walker-bush-s-conditions-for-unification-december-4-1989': ('bush-1989-12-04', 'press conference', 'George H. W. Bush', 'In English.', 'Bush’s four principles for unification, stated at the NATO summit in Brussels after Malta.'),
    'mikhail-gorbachev-s-concerns-about-reunification-december-5-1989': ('gorbachev-genscher-1989-12-05', 'memcon', 'Mikhail Gorbachev; Hans-Dietrich Genscher', 'In English translation from the Russian.', 'The Soviet record of Gorbachev’s angry talk with Genscher about Kohl’s Ten Points.'),
    'goals-of-the-central-round-table-december-7-1989': ('round-table-1989-12-07', 'resolution', 'Zentraler Runder Tisch', f'{TR}.', 'The self-understanding of the Central Round Table at its first session: free elections and a new constitution.'),
    'sed-pds-resolution-for-a-new-gdr-december-17-1989': ('sed-pds-1989-12-17', 'resolution', 'SED-PDS, Außerordentlicher Parteitag', f'{TR}.', 'The renamed ruling party commits to a separate, democratic-socialist GDR.'),
    'the-collapse-of-the-gdr-economy-january-11-1990': ('economy-1990-01-11', 'report', 'Neues Deutschland', f'{TR}.', 'The regime’s own disclosure of the GDR’s economic decline and debt.'),
    'the-storming-of-the-stasi-headquarters-january-16-1990': ('stasi-hq-1990-01-16', 'newspaper report', 'Klaus Morgenstern; Wolfgang Richter', f'{TR}.', 'The storming of the Stasi headquarters in East Berlin on 15 January 1990.'),
    'cdu-election-promises-january-22-1990': ('cdu-1990-01-22', 'party program', 'CDU der DDR', f'{TR}.', 'The East German CDU’s turn to unity and the market before the March election.'),
    'willy-brandt-on-the-international-implications-of-unification-february-5-1990': ('brandt-1990-02-05', 'interview', 'Willy Brandt', f'{TR}.', 'Brandt on unity as settled and on what it means for Germany’s neighbors.'),
    'election-victory-for-the-alliance-march-19-1990': ('alliance-1990-03-19', 'newspaper report', 'taz', f'{TR}.', 'The conservative Alliance for Germany’s victory in the March 1990 election, a vote for quick unity.'),
    'results-of-the-volkskammer-election-march-18-1990': ('election-1990-03-18', 'election results', 'taz-Journal', f'{TR}.', 'The results of the only free Volkskammer election, by party.'),
    'charles-powell-on-the-chequers-meeting-march-24-1990': ('powell-chequers-1990-03-24', 'memo', 'Charles Powell; Margaret Thatcher', 'In English.', 'Powell’s record of Thatcher’s seminar on the German character, the clearest record of British fears of a united Germany.'),
    'charles-krauthammer-on-international-fears-of-unification-march-26-1990': ('krauthammer-1990-03-26', 'article', 'Charles Krauthammer', 'In English.', 'An American columnist on the fears a united Germany raised abroad.'),
    'lothar-de-maiziere-s-government-program-april-19-1990': ('de-maiziere-1990-04-19', 'government statement', 'Lothar de Maizière', f'{TR}.', 'The first freely elected GDR government’s program: unity by Article 23, with monetary union first.'),
    'the-state-treaty-between-the-frg-and-the-gdr-on-the-creation-of-a-monetary-economic-and-social-union-may-18-1990': ('state-treaty-1990-05-18', 'treaty', 'Federal Republic of Germany; German Democratic Republic', 'In English (the federal government’s translation).', 'The first treaty of unification: the Deutschmark, the market economy and West German social law for the GDR from 1 July 1990.'),
    'results-of-the-kohl-gorbachev-talks-july-15-16-1990': ('kohl-gorbachev-1990-07-17', 'press statement', 'Helmut Kohl; Mikhail Gorbachev', f'{TR}.', 'The eight points agreed in Moscow and the Caucasus, among them a united Germany’s free choice of alliance.'),
    'heiner-mueller-on-the-sell-out-of-the-gdr-july-30-1990': ('mueller-1990-07-30', 'interview', 'Heiner Müller', f'{TR}.', 'The playwright’s bitter view of unification as a sell-out of the east.'),
    'the-volkskammer-decision-on-accession-august-24-1990': ('accession-1990-08-24', 'newspaper report', 'Frankfurter Allgemeine Zeitung', f'{TR}.', 'The Volkskammer’s night vote to join the Federal Republic on 3 October, with the reactions.'),
    'unification-treaty-august-31-1990': ('unification-treaty-1990-08-31', 'treaty', 'Federal Republic of Germany; German Democratic Republic', 'In English (the federal government’s translation).', 'The Unification Treaty that set the terms of the GDR’s accession.'),
    'richard-von-weizsaecker-on-the-meaning-of-unification-october-3-1990': ('weizsaecker-1990-10-03', 'speech', 'Richard von Weizsäcker', f'{TR}.', 'The federal president’s speech at the state ceremony on the day of unity.'),
    'differences-between-east-and-west-november-12-1990': ('spiegel-poll-1990-11-12', 'survey', 'Der Spiegel', f'{TR}.', 'A survey of how East and West Germans saw each other a month after unity.'),
}


# chronik-der-mauer.de: type, who, why it matters (the language is German unless CDM_LANG says otherwise)
CDM_META = {
    178905: ('memcon', 'Egon Krenz; Mikhail Gorbachev', 'The East German record of Krenz’s first talk with Gorbachev as party leader: the GDR’s debts laid bare and a plea for Soviet help.'),
    180400: ('decree', 'Ministerrat der DDR; Günter Schabowski', 'The Council of Ministers’ draft travel regulation that Schabowski read out at his press conference on 9 November, which opened the Wall.'),
    180338: ('draft law', 'Ministerium des Innern der DDR', 'The travel law draft of 6 November, whose limits angered the public and set off the crisis that opened the border.'),
    180398: ('letter', 'Alexander Schalck-Golodkowski; Egon Krenz', 'Schalck passes on Kohl’s answer, through Seiters, to East Berlin’s request for economic help, two days before the Wall fell.'),
    180399: ('government statement', 'Helmut Kohl', 'Kohl’s report on the state of the nation the day before the Wall fell, offering aid in return for reform.'),
    180340: ('memo', 'US Department of State; James A. Baker III', 'The State Department’s note to Baker on the evening the GDR announced it was opening its borders.'),
    178903: ('message', 'Mikhail Gorbachev; Helmut Kohl', 'Gorbachev’s oral message to Kohl the morning after, warning against destabilizing the GDR.'),
    178904: ('message', 'Mikhail Gorbachev; François Mitterrand; Margaret Thatcher; George H. W. Bush', 'Gorbachev asks the Western leaders to keep the situation in Berlin calm.'),
    178907: ('telegram', 'Egon Krenz; Mikhail Gorbachev', 'East Berlin justifies the opening of the border to Moscow and asks it to get the Western powers to keep order in West Berlin.'),
    178908: ('telcon', 'Egon Krenz; Helmut Kohl', 'The East German recording of the first Krenz-Kohl call after the Wall opened.'),
    178902: ('telcon', 'Mikhail Gorbachev; Helmut Kohl', 'Kohl assures Gorbachev he will not exploit the open border.'),
    178901: ('letter', 'An officer cadet of the GDR border troops', 'A border-troops cadet tells his family what the night of 9 November felt like from the other side.'),
    180344: ('statement', 'Neues Forum', 'New Forum’s response to the opening of the border: stay and rebuild the GDR.'),
    178906: ('letter', 'Heinz Keßler; Egon Krenz', 'The defense minister passes on a message from the Soviet forces in the GDR, sent the day after the border opened.'),
    180401: ('speech', 'Erich Mielke', 'The Stasi chief’s notorious "I love all people" speech to the Volkskammer, the regime’s loss of authority on display.'),
    180402: ('speech', 'Helmut Kohl', 'Kohl’s Ten-Point Plan for German unity in the Bundestag, in the original German.'),
    178900: ('appeal', 'Stefan Heym; Christa Wolf and others', 'The appeal "Für unser Land" for a separate, socialist GDR.'),
    180619: ('press conference', 'Günter Schabowski; Helga Labs; Gerhard Beil; Manfred Banaschak', 'The transcript of the press conference at which Schabowski announced the new travel rules, "immediately, without delay".'),
    180978: ('order', 'Nationaler Verteidigungsrat der DDR; Egon Krenz', 'The National Defense Council’s order of 1 November on security and order in East Berlin, in the days of the mass demonstrations.'),
    180979: ('order', 'Nationaler Verteidigungsrat der DDR; Egon Krenz', 'Another copy of the National Defense Council’s order of 1 November on security and order in East Berlin.'),
    180980: ('order', 'Nationaler Verteidigungsrat der DDR; Egon Krenz', 'The National Defense Council’s order of 3 November on security and order in the districts of the GDR.'),
    180981: ('letter', 'Alexander Schalck-Golodkowski; Egon Krenz', 'Schalck’s note on his informal talk with Seiters and Schäuble about Bonn’s terms for economic help.'),
    180982: ('telegram', 'Helmut Ziebart; Oskar Fischer', 'Prague tells the GDR ambassador it can no longer accept East Germans leaving for the West across Czechoslovakia, the day before the Wall fell.'),
    178909: ('letter', 'Alexander Schalck-Golodkowski; Werner Eberlein', 'Schalck hands the party’s control commission the accounts of the firms run for the SED Central Committee, on the eve of his flight.'),
    180403: ('minutes', 'Zentralkomitee der SED', 'The last session of the SED Central Committee, at which the Politbüro resigned.'),
    180404: ('resolution', 'Zentraler Runder Tisch', 'The Central Round Table’s decisions of 18 January 1990.'),
    180405: ('speech', 'Hans Modrow', 'Modrow’s statement to the Volkskammer after his talks with the opposition, which led to the Government of National Responsibility and the election of 18 March.'),
    180406: ('government statement', 'Helmut Kohl', 'Kohl on Bonn’s duty to help the people of the GDR.'),
    180345: ('government statement', 'Hans Modrow', 'Modrow’s plan "Germany, united fatherland": the GDR government’s own turn to unity, step by step and neutral.'),
    180346: ('government statement', 'Theo Waigel', 'The federal finance minister on an economic and monetary union with the GDR, the offer that changed the pace of unity.'),
    180347: ('statement', 'Helmut Kohl', 'Kohl’s message from Moscow after Gorbachev agreed that the Germans may decide on unity themselves.'),
    180408: ('resolution', 'Zentraler Runder Tisch', 'The Round Table’s position for Modrow’s visit to Bonn: a solidarity contribution, no hasty currency union, no NATO on GDR soil.'),
    180409: ('resolution', 'Zentraler Runder Tisch', 'The closing statement of the Central Round Table at its last session, before the March election.'),
    178910: ('non-paper', 'Government of the USSR; Lothar de Maizière', 'Moscow sets out its terms on German unity to the new de Maizière government, against a united Germany in NATO.'),
    180410: ('government statement', 'Bundesregierung', 'Bonn’s offer for the State Treaty: the exchange rates and terms of the monetary union.'),
    180411: ('joint statement', 'Bundesregierung; Regierung der DDR', 'The two governments agree on the terms of the monetary union, among them the exchange rates.'),
    180412: ('statement', 'Foreign ministers of the Two Plus Four', 'The closing statement of the first Two Plus Four foreign ministers’ meeting in Bonn.'),
    180413: ('treaty', 'Bundesrepublik Deutschland; Deutsche Demokratische Republik', 'The State Treaty on monetary, economic and social union, in the original German.'),
    180414: ('resolution', 'Deutscher Bundestag', 'The resolution on the German-Polish border, passed the same day in the same words by both German parliaments.'),
    180415: ('government statement', 'Bundesregierung', 'Bonn’s guarantee for a five-billion-mark credit to Moscow, part of the price of Soviet consent.'),
    180416: ('speech', 'Richard von Weizsäcker', 'The federal president in East Berlin on the eve of monetary union.'),
    178914: ('speech', 'Lothar de Maizière', 'De Maizière’s television address on the eve of the monetary union.'),
    180418: ('speech', 'Wolfgang Schäuble', 'The end of passport controls on the inner-German border on 1 July 1990.'),
    180417: ('speech', 'Helmut Kohl', 'Kohl’s television address on the day the monetary union took effect, with his promise of "blooming landscapes".'),
    178915: ('declaration', 'NATO heads of state and government', 'The London declaration on a transformed alliance, meant to make NATO membership of a united Germany acceptable to Moscow.'),
    178916: ('press statement', 'Helmut Kohl', 'Kohl’s statement after the Caucasus talks: Gorbachev accepts a united Germany in NATO.'),
    180420: ('government statement', 'Helmut Kohl', 'Kohl in the Bundestag on the Volkskammer’s vote to join the Federal Republic.'),
    180419: ('resolution', 'Volkskammer der DDR', 'The Volkskammer’s decision to accede to the Federal Republic on 3 October 1990.'),
    178919: ('treaty', 'Bundesrepublik Deutschland; Deutsche Demokratische Republik', 'The Unification Treaty, in the original German.'),
    178920: ('statement', 'Lothar de Maizière', 'The East German statement on signing the Two Plus Four treaty in Moscow.'),
    178921: ('statement', 'Helmut Kohl', 'Kohl’s statement on signing the Two Plus Four treaty.'),
    180421: ('letter', 'Hans-Dietrich Genscher; Lothar de Maizière', 'The two German governments’ joint letter to the four powers that came with the Two Plus Four treaty, on matters the treaty left out.'),
    180423: ('agreement', 'Bundesrepublik Deutschland; Deutsche Demokratische Republik', 'The agreement of 18 September on carrying out the Unification Treaty, which added rules on the Stasi files.'),
    180424: ('order', 'Rainer Eppelmann', 'The order dissolving the GDR border troops.'),
    180350: ('declaration', 'France; United Kingdom; United States; Soviet Union', 'The four powers suspend their rights over Berlin and Germany as a whole from 3 October.'),
    178923: ('letter', 'The three Western Allied commandants of Berlin; Walter Momper', 'The Western commandants take leave of West Berlin on the eve of unity.'),
    180425: ('speech', 'Helmut Kohl', 'Kohl’s address on the eve of unity.'),
    180426: ('speech', 'Lothar de Maizière', 'The last GDR prime minister’s address on the eve of unity.'),
    180427: ('message', 'Helmut Kohl', 'Kohl’s message to all governments on the day of unity.'),
    180428: ('agreement', 'Bundesrepublik Deutschland; Sowjetunion', 'Bonn’s payments to Moscow for the Soviet troops’ stay and withdrawal.'),
    180431: ('treaty', 'Bundesrepublik Deutschland; Sowjetunion', 'The treaty on the stay and withdrawal of the Soviet forces from eastern Germany by 1994.'),
}
CDM_LANG = {180340: 'In English.', 178903: 'In German translation from the Russian.', 178904: 'In German translation from the Russian.',
            178902: 'In German translation from the Russian.', 178910: 'In German translation from the Russian.'}


# ddr-im-blick.de: why each report matters (all in German)
STASI = {
    '486/89': 'Weekly count of West Germans paying the compulsory exchange at the border, a gauge of contact between the two states in the last days before the Wall opened.',
    '487/89': 'How the bloc parties allied to the SED were breaking away from it in the autumn of 1989.',
    'O/232': 'The Stasi’s picture of popular opinion on domestic problems in early November 1989, with the demand for travel and reform.',
    '496/89': 'The Stasi on New Forum and the other civic movements as they became a mass force.',
    '497/89': 'The extraordinary session of the Conference of Protestant Church Leaders, the churches’ stand in the crisis.',
    '499/89': 'Cross-border travel and transit in the third quarter of 1989, the months of the exodus through Hungary.',
    '500/89': 'Statistics of traffic across the GDR border in the third quarter of 1989.',
    '498/89': 'Visits and incidents of members of the three Western garrisons of Berlin in East Berlin and the GDR, a sign of the four-power status still in force.',
    '501/89': 'The compulsory exchange figures for the week before the Wall opened.',
    '502/89': 'The Stasi on the political situation in the East German CDU, the bloc party that went on to lead the first freely elected government.',
    'K 1/211': 'An inquiry into fascist and antisemitic slogans in Erfurt on the day the Wall fell.',
    'O/233': 'Popular reactions to the new SED Politbüro elected on 8 November, on the eve of the opening of the Wall.',
    '503/89': 'New Forum’s second meeting of spokespeople after the Wall opened: its course toward elections and the SED.',
    '504/89': 'The compulsory exchange figures for the week the Wall opened.',
    'K 2/42': 'How the Stasi’s own officers reacted to the collapse of the regime after the Wall opened.',
    '505/89': 'The Protestant church leaders’ conference of November 1989, after the Wall opened.',
    '506/89': 'The compulsory exchange figures for the first full week of open borders.',
    'O/234': 'Popular reactions to the Volkskammer session that elected Modrow head of government.',
    '515/89': 'The compulsory exchange figures for the week of Kohl’s Ten-Point Plan.',
    '516/89': 'Local demands to open more crossings on the border with the Federal Republic, and the Stasi’s fear of losing control of the border.',
    '517/89': 'How the regime read Bonn’s contacts with the opposition in the weeks after the Wall, Kohl and the SPD among them.',
    '518/89': 'New Forum’s conference on the economy and the relations between the two German states.',
    '519/89': 'The secret police reporting the occupation of its own district offices by citizens’ committees in December 1989.',
    '520/89': 'The last compulsory exchange report, for the week the SED leadership resigned.',
    '521/89': 'On plans to found a new party in the GDR, among the last reports before the Stasi was dissolved.',
}
STASI_UNDATED = {'502/89': '1989-11-01'}


def vk_entries(rows):
    out = []
    for r in rows:
        n = r['n']
        business, why = VK[n]
        date = r['date']
        title = f'Volkskammer der DDR, 10. Wahlperiode, {n}. Tagung, {fmt_de(date)}: {business}'
        out.append(dict(
            id=f'vk-10-{n:02d}', repository_id='volkskammer', title=title, doc_type='parliamentary transcript', doc_date=date,
            participants='Volkskammer der DDR', source_url=r['page'], file_url=r['pdf'], format='pdf',
            citation=f'Volkskammer der Deutschen Demokratischen Republik, 10. Wahlperiode, Stenographische Niederschrift der '
                     f'{n}. Tagung, {fmt_de(date)}, Deutscher Bundestag, Mediathek 10. Volkskammer der DDR, {r["pdf"]}',
            notes=f'In German; the verbatim record of the session. {why}', collected='agent'))
    return out


def stasi_entries(rows):
    out = []
    for r in rows:
        num = r['num']
        slug = re.sub(r'[^0-9a-z]+', '-', num.lower()).strip('-')
        sid = f'stasi-{slug}' if '/89' in num else f'stasi-{slug}-89'
        kind = 'Information' if r['label'].startswith('Info') else 'Bericht'
        f = r['fields']
        why = STASI[num]
        dist = f.get('Verteiler', '')
        out.append(dict(
            id=sid, repository_id='ddr-im-blick', title=f'{r["full_title"]} ({r["h1"]})', doc_type='report',
            doc_date=r['date'] or STASI_UNDATED[num],
            participants='MfS, Zentrale Auswertungs- und Informationsgruppe (ZAIG)' + (f'; Verteiler: {dist}' if dist else ''),
            source_url=r['url'], file_url=r['url'], format='html',
            selector_start=r['start'], selector_end=r['end'],
            citation=f'Ministerium für Staatssicherheit, ZAIG, {r["full_title"]}, {fmt_de(r["date"]) if r["date"] else "ohne Datum"}, '
                     f'{f.get("Quelle", "").rstrip(".")}; in: Die DDR im Blick der Stasi 1989. Die geheimen Berichte an die '
                     f'SED-Führung, hg. vom Bundesbeauftragten für die Stasi-Unterlagen (BStU), {r["url"]}',
            notes=f'In German, with the edition’s source note{" (undated; filed between the reports of 8 and 9 November 1989)" if not r["date"] else ""}. {why}', collected='agent'))
    return out


def cdm_entries(rows):
    out = []
    for r in rows:
        num = r['num']
        meta = CDM_META.get(num)
        if not meta:
            print(f'chronik {num}: no catalogue text', file=sys.stderr)
            continue
        doc_type, participants, why = meta
        is_pdf = bool(r['pdf'])
        e = dict(id=f'cdm-{num}', repository_id='chronik-der-mauer', title=r['title'], doc_type=doc_type, doc_date=r['date'],
                 participants=participants, source_url=r['url'], file_url=r['pdf'] if is_pdf else r['url'],
                 format='pdf' if is_pdf else 'html')
        if not is_pdf:
            e['selector_start'], e['selector_end'] = r['start'], r['end']
        src = f'{r["source"].rstrip(".")}; ' if r['source'] else ''
        e['citation'] = f'{r["title"]}, {src}Chronik der Mauer (Bundeszentrale für politische Bildung, Zentrum für Zeithistorische Forschung Potsdam, Deutschlandradio), Dokument {num}, {r["url"]}'
        e['notes'] = f'{CDM_LANG.get(num, "In German.")} {why}'
        e['collected'] = 'agent'
        out.append(e)
    return out


def ghdi_entries(rows):
    out = []
    for r in rows:
        meta = GHDI_META.get(r['slug'])
        if not meta:
            print(f'ghdi {r["slug"]}: no catalogue text', file=sys.stderr)
            continue
        short, doc_type, participants, lang, why = meta
        out.append(dict(
            id=f'ghdi-{short}', repository_id='ghdi', title=r['title'], doc_type=doc_type, doc_date=r['date'],
            participants=participants, source_url=r['url'], file_url=r['pdf'], format='pdf',
            citation=f'{r["title"]}, source: {r["source"].rstrip(".")}; published in: German History in Documents and Images '
                     f'(German Historical Institute Washington), A New Germany (1990–2023), '
                     f'{"Peaceful Revolution" if r["chapter"] == "peaceful-revolution" else "Unification"}, {r["stable"]}',
            notes=f'{lang[:-1] + "; excerpts." if r["excerpt"] else lang} {why}', collected='agent'))
    return out


if __name__ == '__main__':
    stage = {'vk': volkskammer, 'stasi': stasi, 'cdm': chronik, 'ghdi': ghdi}
    if '--raw' in args:   # dump what was read, for checking
        print(json.dumps({k: f() for k, f in stage.items() if k in args or 'all' in args}, ensure_ascii=False, indent=1))
        sys.exit()
    entries = vk_entries(volkskammer()) + stasi_entries(stasi()) + cdm_entries(chronik()) + ghdi_entries(ghdi())
    ids = [e['id'] for e in entries]
    assert len(ids) == len(set(ids)), 'duplicate ids'
    print(json.dumps(entries, ensure_ascii=False, indent=2))
