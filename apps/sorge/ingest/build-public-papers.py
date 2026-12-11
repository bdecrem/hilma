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

# the chosen items: id -> (doc_type, participants, why it matters). Core items were chosen by title and read;
# the general news conferences and interviews (GENERAL) were kept when Germany comes up in several questions.
B = 'George Bush'
FITZ = 'Marlin Fitzwater (Press Secretary)'
SELECTION = {
 1153: ('news conference', f'{B}; reporters', 'Bush asked what he makes of Egon Krenz as events unfold in East Germany, two days before the Wall opened.'),
 1175: ('statement', FITZ, 'The US offer of help to West Germany with the flood of East German emigrants on the day the Wall opened.'),
 1178: ('statement', FITZ, "Public account of Kohl's call to Bush the day after the Wall opened, briefing him on East Germany and his Poland trip."),
 1212: ('statement', FITZ, 'Bush\'s round of calls with allied leaders before Malta, including a call from Kohl.'),
 1225: ('interview', f'{B}; Peter Maer (Mutual/NBC Radio)', 'Bush asked directly whether he favors German reunification, a week after the Wall opened.'),
 1238: ('remarks', f'{B}; Hans-Dietrich Genscher', 'Genscher hands Bush a piece of the Berlin Wall and thanks America for its support of the Germans in the GDR.'),
 1254: ('interview', f'{B}; foreign journalists', 'Bush tells European journalists that reunification is a matter for the Germans to decide, answering French and British worries.'),
 1260: ('statement', FITZ, 'Public account of the Camp David meeting with Thatcher on European stability and NATO after the Wall fell.'),
 1263: ('exchange with reporters', f'{B}; reporters', "Bush holds back his reaction to Kohl's ten-point plan for reunification until he has heard from Kohl, the day it was announced."),
 1271: ('interview', f'{B}; White House press corps', 'Bush describes his long call with Kohl on the German question just before Malta.'),
 1272: ('remarks', f'{B}; reporters', 'Bush sets out his aims for the Malta meeting with Gorbachev as Europe changes.'),
 1285: ('statement', FITZ, 'The first day of the Malta meeting as the White House described it, with the delegations on each side.'),
 1286: ('statement', FITZ, 'The White House account of the second day of talks with Gorbachev at Malta.'),
 1291: ('news conference', f'{B}; Mikhail Gorbachev; reporters', 'Bush and Gorbachev side by side at the close of Malta, on Europe, NATO and the end of the cold war.'),
 1292: ('news conference', f'{B}; reporters', 'Bush answers questions after Malta on what Gorbachev said about Europe and on NATO and the Warsaw Pact.'),
 1294: ('statement', FITZ, 'Bush reports on Malta to allied leaders in Brussels; Kohl congratulates him on the outcome.'),
 1295: ('statement', 'The White House', 'The official US summary of what was discussed at Malta, including change in Eastern and Central Europe.'),
 1297: ('remarks', B, "Bush's briefing to NATO leaders after Malta, with the full text of the four US principles for German unification."),
 1298: ('news conference', f'{B}; reporters', 'The same day in public: ending the division of Europe and Germany, and US troops staying as long as the allies want them.'),
 1312: ('remarks', f'{B}; high school students', 'Bush asked by a student whether a unified Germany would threaten the US or NATO.'),
 1320: ('remarks', f'{B}; newspaper editors', 'Bush explains that the NATO position and the Helsinki Final Act guide the US view on reunification, and that it is for the Germans to decide.'),
 1342: ('news conference', f'{B}; Francois Mitterrand; reporters', 'Bush and Mitterrand in public on East Germany and the pace of change, a week after the Strasbourg summit.'),
 1492: ('address', B, 'The State of the Union that proposed cutting US and Soviet troops in Central Europe to 195,000, the troop ceiling that shaped the German settlement.'),
 1493: ('statement', 'The White House', 'Fact sheet on the CFE troop proposal for Central Europe, where most of those forces stood in the two Germanys.'),
 1525: ('remarks', f'{B}; Commonwealth Club audience', 'Bush argues that reunification can be managed so that it threatens neither Western Europe nor the Soviet Union.'),
 1541: ('statement', FITZ, "Bush and NATO's Woerner at Camp David discuss Kohl's visit to Moscow, where Gorbachev accepted the Germans' right to unite."),
 1544: ('news conference', f'{B}; reporters', 'Bush congratulates Kohl on his Moscow visit and rejects a Four Power conference on Germany.'),
 1548: ('remarks', f'{B}; reporters', 'Bush on the Ottawa agreement to set up the Two Plus Four talks, and his call with Kohl on its final details.'),
 1572: ('remarks', f'{B}; Business Council', 'Bush lists the conditions for a united Germany: in NATO, US troops staying, no allied troops moving into the GDR.'),
 1585: ('news conference', f'{B}; Helmut Kohl; reporters', 'The public side of the Camp David talks: full NATO membership including military structures, and the Polish border question.'),
 1592: ('remarks', f'{B}; Charles Haughey', 'Bush and the EC Council president on the implications of German unification for the European Community.'),
 1595: ('exchange with reporters', f'{B}; reporters', "Bush on his call with Gorbachev after Camp David, citing Kohl's emphasis on the Soviet relationship."),
 1611: ('remarks', f'{B}; Toshiki Kaifu', 'Kaifu reports that Bush briefed him on the US position on German reunification after the Kohl meeting.'),
 1620: ('exchange with reporters', f'{B}; Giulio Andreotti; reporters', "Andreotti asked whether the Two Plus Four formula gives Italy enough voice in Germany's unification."),
 1624: ('toast', f'{B}; Giulio Andreotti', 'Bush and Andreotti on a strong NATO in the new Europe and German unification within it.'),
 1672: ('remarks', f'{B}; Tadeusz Mazowiecki', "Bush welcomes Mazowiecki and assures Poland's right to live secure within its present borders."),
 1678: ('toast', f'{B}; Tadeusz Mazowiecki', 'Mazowiecki calls for recognition of the Oder-Neisse border by treaty as part of German unification.'),
 1681: ('news conference', f'{B}; reporters', 'Bush restates that a unified Germany should stay in NATO and says the Poles should be heard if Two Plus Four takes up their border.'),
 1733: ('statement', FITZ, 'Bush and Shevardnadze discuss German unification; the US repeats that a united Germany should be in NATO.'),
 1744: ('news conference', f'{B}; Brian Mulroney; reporters', "Bush with Mulroney in Toronto, asked about Genscher's ideas on NATO's future after unification."),
 1752: ('exchange with reporters', f'{B}; reporters', 'On the way to Bermuda: post-unification Europe and short-range nuclear missiles on German soil.'),
 1753: ('news conference', f'{B}; Margaret Thatcher; reporters', 'Bush and Thatcher agree publicly that a united Germany must be in NATO, and are asked about nuclear weapons in Germany.'),
 1754: ('statement', FITZ, 'The Bermuda talks with Thatcher focused on German reunification, NATO and the CFE talks.'),
 1762: ('interview', f'{B}; foreign journalists', 'Bush says a unified Germany does not worry him and that post-unification security will be a key subject with Thatcher and Mitterrand.'),
 1778: ('news conference', f'{B}; Francois Mitterrand; reporters', 'Bush and Mitterrand welcome a unified Germany and discuss its place in NATO and the European Community.'),
 1853: ('remarks', B, 'Commencement speech setting out the new Europe Bush wanted before the Washington summit, with a united Germany at its center.'),
 1892: ('remarks', f'{B}; Helmut Kohl', 'Bush and Kohl review progress toward German unification and agree on NATO membership two weeks before the Washington summit.'),
 1912: ('news conference', f'{B}; reporters', 'Bush on the Genscher-Shevardnadze talks and on German unification as the hardest question for the summit.'),
 1921: ('interview', f'{B}; Martyn Lewis (BBC)', 'Bush tells British television that post-unification Europe is the open question for the summit.'),
 1922: ('interview', f'{B}; Gerd Helbig (ZDF)', 'Bush speaking to Germans directly a week before the Washington summit.'),
 1923: ('interview', f'{B}; Christian Malar (French television)', 'Bush on how he will make his case to Gorbachev for a united Germany in NATO.'),
 1931: ('remarks', f'{B}; Mikhail Gorbachev', 'Opening of the Washington summit: Bush and Gorbachev on a Germany moving toward unity.'),
 1932: ('exchange with reporters', f'{B}; reporters', 'Bush at the end of the first summit day, where the German question was discussed and differences remained.'),
 1939: ('joint statement', f'{B}; Mikhail Gorbachev', 'The joint aim of an early CFE agreement, the troop ceilings tied to the German settlement.'),
 1942: ('toast', f'{B}; Mikhail Gorbachev', 'Gorbachev sets out the Soviet view of the external aspects of German unification at the summit dinner.'),
 1943: ('exchange with reporters', f'{B}; Mikhail Gorbachev; reporters', 'Bush and Gorbachev after Camp David on whether the Soviet position on Germany in NATO has moved, and on Two Plus Four.'),
 1946: ('news conference', f'{B}; Mikhail Gorbachev; reporters', "Close of the Washington summit; both leaders in public on Germany's right to choose its alliance."),
 1954: ('exchange with reporters', f'{B}; reporters', 'Bush reports his calls to Kohl and Thatcher on the outcome of the summit.'),
 1977: ('remarks', f'{B}; Helmut Kohl; reporters', 'Bush and Kohl after the Washington summit, in firm agreement on Germany in NATO.'),
 1982: ('statement', FITZ, 'The first meeting ever between an American president and an East German prime minister, Lothar de Maiziere.'),
 2055: ('declaration', 'NATO heads of state and government', 'The NATO text written to let Gorbachev accept a united Germany in NATO.'),
 2056: ('news conference', f'{B}; reporters', 'Bush explaining the London Declaration and what it offers Moscow.'),
 2060: ('statement', FITZ, 'Bush and Mitterrand at Houston on the Soviet response to the London Declaration.'),
 2061: ('statement', FITZ, 'Bush and Kohl at Houston on the Soviet response to London and aid to Moscow, days before Kohl went to the Caucasus.'),
 2063: ('declaration', 'Leaders of the Group of Seven and the European Community', 'The G7 Houston declaration welcoming the unification of Germany.'),
 2079: ('statement', B, 'Bush welcomes Gorbachev accepting, with Kohl, a united Germany\'s right to stay in NATO, and ties it to London.'),
 2082: ('remarks', f'{B}; Magazine Publishers of America', 'Bush opens with a statement on Germany the day after the Kohl-Gorbachev agreement, recounting the steps since Camp David.'),
 2164: ('letter', B, 'Bush waives Jackson-Vanik trade limits for the German Democratic Republic in the months before unity.'),
 2167: ('message', B, 'Bush opens Export-Import Bank services to the German Democratic Republic ahead of unification.'),
 2207: ('news conference', f'{B}; Mikhail Gorbachev; reporters', 'At Helsinki Gorbachev says the trust built over German unification at Washington and Camp David made joint action in the Gulf possible.'),
 2220: ('statement', FITZ, 'The US statement on the signing in Moscow of the Treaty on the Final Settlement with Respect to Germany.'),
 2251: ('remarks', B, 'Bush signs the message sending the Two Plus Four treaty to the Senate.'),
 2252: ('message', B, 'The message transmitting the Treaty on the Final Settlement to the Senate, with its article-by-article account.'),
 2283: ('remarks', f'{B}; reporters', 'Bush on missing the unity celebration in Berlin and the pride of the Germans in a unified Germany.'),
 2284: ('remarks', B, 'At the CSCE ministers meeting in New York, the day the Four Powers suspended their rights in Germany.'),
 2290: ('address', B, 'The US message to the Germans on the eve of unity.'),
 2292: ('remarks', f'{B}; regional newspaper editors', 'Bush on unification day: we were right that a unified Germany could be in NATO.'),
 2293: ('remarks', B, 'The White House celebration of the reunification of Germany on October 3, 1990.'),
}
GENERAL = {1153, 1225, 1254, 1263, 1271, 1312, 1320, 1525, 1544, 1548, 1572, 1611, 1681, 1744, 1752, 1762, 1912, 2082, 2283, 2292}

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
    out = []
    for i, (doc_type, participants, notes) in sorted(SELECTION.items()):
        r = rows[i]
        t = text_of(i)
        m, d, y = r['date'][5:7], r['date'][8:10], r['date'][:4]
        start = f'{m}/{d}/{y}'
        k = t.find(start)
        if k < 0: sys.exit(f'pp-{i}: start marker missing')
        body = t[k + len(start):]
        if len(re.findall(r'[A-Za-z]{3,}', body)) < 30: sys.exit(f'pp-{i}: too little text after the marker')
        e = {
            'id': f'pp-{i}', 'repository_id': 'public-papers', 'title': r['title'], 'doc_type': doc_type,
            'doc_date': r['date'], 'participants': participants, 'source_url': r['url'], 'format': 'html',
            'selector_start': start,
            'citation': f'George Bush, "{r["title"]}", {month_day(r["date"])}. Public Papers of the Presidents of the United States: '
                        f'George H. W. Bush, {book(r["date"])}. Item {i} at the George H.W. Bush Presidential Library, {r["url"]}',
            'notes': notes, 'collected': 'agent',
        }
        out.append(e)
    out.append({
        'id': 'aei-101501', 'repository_id': 'aei-pitt',
        'title': 'A New Europe, A New Atlanticism: Architecture for a New Era (Address to the Berlin Press Club)',
        'doc_type': 'speech', 'doc_date': '1989-12-12', 'participants': 'James A. Baker III',
        'source_url': 'https://aei.pitt.edu/101501/', 'file_url': 'https://aei.pitt.edu/101501/1/1.pdf', 'format': 'pdf',
        # aei.pitt.edu rejects this fetcher ("Request Rejected"); the scout's copy is handed over by hand to the mini
        'local_file': 'incoming/public-papers/baker-1989-12-12-berlin-press-club-aei.pdf',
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
