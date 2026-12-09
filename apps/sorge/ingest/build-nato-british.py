#!/usr/bin/env python3
"""Builds two manifests for the library: NATO's own texts of Nov 1989 - Oct 1990 (ingest/manifests/nato.json) and the
British record (ingest/manifests/british.json: Hansard debates, statements and oral answers on Germany, two witness
seminars, and Powell's Chequers record as published by GHDI).

  python3 -I ingest/build-nato-british.py [--work <dir>]     default work dir: ~/sorge-scout/nb/work

It downloads each nato.int and Hansard page once into the work dir (never into the repo; one request at a time, three
seconds apart, a plain User-Agent, stopping at a 429, a 503 or a challenge page) and reads from those copies:
- nato.int pages carry the whole text twice, once escaped inside a data attribute that tag-stripping turns into
  junk; selector_start is the article's first paragraph exactly as it stands after the junk, so ingest cuts it out.
- Hansard pages: the text runs from the column citation ("HC Deb 12 December 1989 vol 163 cc845-56") to the
  section navigation ("Back to" / "Forward to").
The Hansard items were chosen from the sitting-day index pages of both Houses (1 Nov 1989 - 31 Oct 1990) by their
section titles, then by how much of the text is about Germany; the list is HANSARD below.
"""
import html, json, os, re, sys, time, urllib.error, urllib.request

UA = 'Mozilla/5.0 (compatible; research-library-fetcher/1.0)'
HERE = os.path.dirname(os.path.abspath(__file__))
args = sys.argv[1:]
WORK = os.path.expanduser(args[args.index('--work') + 1] if '--work' in args else '~/sorge-scout/nb/work')
_last = [0.0]


def fetch(url, dest):
    """The page at url, from the work dir if it was fetched before."""
    if os.path.exists(dest) and os.path.getsize(dest) > 0:
        return open(dest, encoding='utf-8', errors='replace').read()
    wait = _last[0] + 3.0 - time.time()
    if wait > 0:
        time.sleep(wait)
    _last[0] = time.time()
    try:
        body = urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': UA}), timeout=60).read()
    except urllib.error.HTTPError as e:
        if e.code in (429, 503):
            sys.exit(f'{e.code} from {url}: stopping')
        raise
    if b'Just a moment' in body[:5000] or b'cf_chl_opt' in body or b'Attention Required' in body[:5000]:
        sys.exit(f'challenge page at {url}: stopping')
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    open(dest + '.part', 'wb').write(body)
    os.rename(dest + '.part', dest)
    return body.decode('utf-8', 'replace')


def strip(s):
    """The same text ingest.mjs makes of an HTML file before it applies the markers."""
    s = re.sub(r'<(script|style|nav|header|footer)[\s\S]*?</\1>', '', s, flags=re.I)
    s = re.sub(r'</(p|div|h\d|li|tr|blockquote)>|<br\s*/?>', '\n\n', s, flags=re.I)
    s = re.sub(r'<[^>]+>', '', s)
    for a, b in [('&nbsp;', ' '), ('&amp;', '&'), ('&lt;', '<'), ('&gt;', '>'), ('&quot;', '"')]:
        s = s.replace(a, b)
    s = re.sub(r'&#0?39;|&rsquo;|&lsquo;', "'", s)
    s = re.sub(r'&ldquo;|&rdquo;', '"', s)
    s = s.replace('&mdash;', '—').replace('&ndash;', '–')
    return re.sub(r'&#(\d+);', lambda m: chr(int(m.group(1))), s)


def cut(s, a, b):
    i = s.find(a)
    s = s[i:]
    j = s.find(b)
    if j > 0:
        s = s[:j]
    return [p for p in (re.sub(r'[ \t]+', ' ', x).strip() for x in re.split(r'\n\s*\n', s)) if p]


# ---------------------------------------------------------------- NATO
NATO_TEXTS = 'https://www.nato.int/en/about-us/official-texts-and-resources/official-texts/'
NATO_SPEECH = 'https://www.nato.int/en/news-and-events/events/transcripts/'
WOERNER = 'Manfred Wörner'

# (id, doc_type, date, path, participants, notes); title, subtitle and place are read from the page
NATO = [
    ('nato-1989-12-14-brussels-communique', 'communiqué', '1989-12-14', NATO_TEXTS + '1989/12/14/final-communique',
     'North Atlantic Council (foreign ministers)',
     'Final communiqué of the NATO foreign ministers in Brussels, the first Alliance text after the Wall fell. It takes up '
     'the aim of German unity through free self-determination, within the Alliance and the European Community.'),
    ('nato-1990-05-09-npg-communique', 'communiqué', '1990-05-09', NATO_TEXTS + '1990/05/09/communique',
     'Nuclear Planning Group (defence ministers)',
     'Communiqué of NATO defence ministers in the Nuclear Planning Group at Kananaskis, Alberta. It opens the review of '
     "NATO's short-range nuclear forces in Germany that led to the London Declaration's \"weapons of last resort\"."),
    ('nato-1990-05-22-dpc-communique', 'communiqué', '1990-05-22', NATO_TEXTS + '1990/05/22/final-communique',
     'Defence Planning Committee (defence ministers)',
     "Final communiqué of NATO defence ministers in the Defence Planning Committee, on the Alliance's forces and strategy "
     'after the changes in Eastern Europe, with a united Germany in prospect.'),
    ('nato-1990-06-08-turnberry-communique', 'communiqué', '1990-06-08',
     NATO_TEXTS + '1990/06/08/meeting-of-the-north-atlantic-council-at-the-level-of-foreign-ministers',
     'North Atlantic Council (foreign ministers)',
     'Final communiqué of the NATO foreign ministers at Turnberry, Scotland. It states the Alliance position on the Two '
     'plus Four talks and a united Germany as a full member of NATO, a month before the London summit.'),
    ('nato-1990-06-08-message-from-turnberry', 'declaration', '1990-06-08', NATO_TEXTS + '1990/06/08/message-from-turnberry',
     'North Atlantic Council (foreign ministers)',
     "The foreign ministers' \"hand of friendship\" to the Soviet Union and the countries of Eastern Europe, the opening "
     'move toward the London Declaration.'),
    ('nato-1990-07-05-london-declaration', 'declaration', '1990-07-05',
     NATO_TEXTS + '1990/07/05/declaration-on-a-transformed-north-atlantic-alliance',
     'Heads of State and Government, North Atlantic Council',
     'The London Declaration: NATO changes its strategy, invites Gorbachev to address the Council and offers the Warsaw '
     'Pact states a joint declaration. It was written so that Moscow could accept a united Germany in NATO.'),
    ('nato-1990-02-08-woerner-hamburg', 'speech', '1990-02-08', NATO_SPEECH + '1990/02/08/atlantic-alliance-and-german-unity',
     WOERNER,
     "NATO's Secretary General on German unity (\"German unity will come\") and why a united Germany must stay in the "
     'Alliance, with special arrangements for Soviet security; given the day before Baker saw Gorbachev in Moscow.'),
    ('nato-1990-04-19-woerner-new-european-order', 'speech', '1990-04-19', NATO_SPEECH + '1990/04/19/nato-and-a-new-european-order',
     WOERNER,
     'Wörner to the Italian Senate in Rome on the Alliance\'s tasks in the 1990s, among them offering "the new Germany a '
     'membership in the Alliance that ensures its continued anchorage in the West" as compatible with Soviet interests.'),
    ('nato-1990-05-17-woerner-bremen', 'speech', '1990-05-17',
     NATO_SPEECH + '1990/05/17/the-atlantic-alliance-and-european-security-in-the-1990s', WOERNER,
     "Wörner in Bremen on European security after unification and a united Germany in NATO. It holds the line \"The very "
     'fact that we are ready not to deploy NATO troops beyond the territory of the Federal Republic gives the Soviet Union '
     'firm security guarantees\", later cited in the debate over NATO enlargement.'),
    ('nato-1990-06-07-woerner-turnberry-opening', 'speech', '1990-06-07',
     NATO_SPEECH + '1990/06/07/opening-remarks-at-the-ministerial-meeting-of-the-north-atlantic-council', WOERNER,
     'Wörner opens the Turnberry meeting of foreign ministers: a unified Germany "firmly anchored in the structures of '
     'the West" and in a strengthened CSCE as the core of a new European order.'),
    ('nato-1990-06-21-woerner-securite-europeenne', 'speech', '1990-06-21',
     NATO_SPEECH + '1990/06/21/la-securite-europeenne-et-lavenir-de-lalliance', WOERNER,
     'Wörner at the Institut Français des Relations Internationales in Paris on European security and the future of the '
     'Alliance, including German unification and the case against denuclearising Germany. In French.'),
    ('nato-1990-07-05-woerner-london-summit-opening', 'speech', '1990-07-05',
     NATO_SPEECH + '1990/07/05/opening-statement-to-the-nato-summit-meeting', WOERNER,
     "Wörner's opening statement to the London summit, the public frame for the closed session recorded in the verbatim "
     'C-VR(90)36.'),
    ('nato-1990-07-16-woerner-moscow', 'speech', '1990-07-16', NATO_SPEECH + '1990/07/16/a-common-europe-partners-in-stability',
     WOERNER,
     'Wörner in Moscow to members of the Supreme Soviet, ten days after the London Declaration: German membership of the '
     'Alliance "will increase stability for all", with "tangible guarantees" that unification will not shift the balance of power.'),
    ('nato-1990-09-06-woerner-building-a-new-europe', 'speech', '1990-09-06', NATO_SPEECH + '1990/09/06/building-a-new-europe',
     WOERNER,
     'Wörner in Prague at the Czechoslovak foreign ministry, after agreement on a united Germany in NATO, on the new '
     'Europe and Soviet withdrawal from Czechoslovakia, Hungary and the GDR.'),
    ('nato-1990-09-19-woerner-future-of-alliance', 'speech', '1990-09-19',
     NATO_SPEECH + '1990/09/19/address-given-to-a-conference-on-the-future-of-the-atlantic-alliance', WOERNER,
     'Wörner on the future of the Alliance after the London summit, a week after the Two plus Four treaty: managing the '
     'membership of a united Germany "along the lines which we agreed upon with Germany and with the Soviet Union".'),
    ('nato-1990-10-03-woerner-german-unification', 'speech', '1990-10-03',
     NATO_SPEECH + '1990/10/03/address-to-the-north-atlantic-council-on-the-occasion-of-german-unification', WOERNER,
     "Wörner's address to the special meeting of the North Atlantic Council on the day of German unification, welcoming "
     'united Germany as a member of the Alliance.'),
]


def nato_page(nid, url):
    raw = fetch(url, os.path.join(WORK, 'nato', nid + '.html'))
    s = strip(raw)
    j = s.find('id="ca04-rich-text-')
    if j < 0:
        sys.exit(f'no article block in {url}')
    k = s.find('>', j) + 1
    while s[k].isspace():
        k += 1
    # the first paragraph as it stands after the junk copy, extended until it occurs nowhere earlier
    pe = k
    for _ in range(6):
        pe = s.find('\n\n', pe + 1)
        a = s[k:pe + 2]
        if s.find(a) == k:
            break
        pe += 2
        while s[pe].isspace():
            pe += 1
    else:
        sys.exit(f'no unique start marker in {url}')
    end = 'Link was copied to clipboard'
    paras = cut(s, a, end)
    if any('xdm:text' in p or '}}"' in p or re.search(r'</?(p|li|ul|ol|h\d|b|i|strong|em|br)\b', p) for p in paras):
        sys.exit(f'markup left in the text of {url}')
    # heading block: title, subtitle, date, "N MIN READ"
    head = [p for p in (re.sub(r'\s+', ' ', x).strip() for x in re.split(r'\n\s*\n', s[:j])) if p]
    i = max(n for n, p in enumerate(head) if re.fullmatch(r'\d+ MIN READ', p))
    title = html.unescape(re.search(r'<title>([^<|]*)', raw).group(1)).strip()
    sub = [p for p in head[i - 3:i] if p not in (title,) and not re.fullmatch(r'\d{1,2} \w+ \d{4}', p)]
    return title, sub, a, end, paras


nato = []
for nid, kind, date, url, who, notes in NATO:
    title, sub, a, end, paras = nato_page(nid, url)
    lang = 'French' if 'securite' in url else None
    nato.append({'id': nid, 'repository_id': 'nato', 'title': title, 'doc_type': kind, 'doc_date': date, 'participants': who,
                 'source_url': url, 'file_url': url, 'format': 'html', 'selector_start': a, 'selector_end': end,
                 '_sub': sub, '_lang': lang, '_notes': notes, '_words': sum(len(p.split()) for p in paras)})

VR = 'https://archive.margaretthatcher.org/doc19/'
VR_WHO1 = ('Manfred Wörner; George Bush; Helmut Kohl; Margaret Thatcher; François Mitterrand; Giulio Andreotti; '
           'Brian Mulroney; Ruud Lubbers; Wilfried Martens; Poul Schlüter; Felipe González; Constantine Mitsotakis; '
           'Aníbal Cavaco Silva; Jacques Santer; Jan P. Syse; Steingrímur Hermannsson')
VR_WHO2 = ('Manfred Wörner; Margaret Thatcher; George Bush; Helmut Kohl; François Mitterrand; Roland Dumas; '
           'Hans-Dietrich Genscher; James Baker; Douglas Hurd; Ruud Lubbers; Jan P. Syse; Steingrímur Hermannsson')
nato_vr = [
    {'id': 'nato-1990-07-05-cvr-90-36-part1', 'repository_id': 'nato',
     'title': 'Verbatim Record of the North Atlantic Council Meeting with the Participation of Heads of State and '
              'Government held on Thursday, 5th July 1990 at Lancaster House, London, C-VR(90)36, Part I',
     'doc_type': 'verbatim record', 'doc_date': '1990-07-05', 'participants': VR_WHO1,
     'source_url': VR + '900705%20NATO%20cnv%20LONDON%20SMT%20C-VR_90_36-PART1_ENG_NHQP1644626.pdf',
     'file_url': VR + '900705%20NATO%20cnv%20LONDON%20SMT%20C-VR_90_36-PART1_ENG_NHQP1644626.pdf', 'format': 'pdf',
     'citation': 'North Atlantic Council, Verbatim Record of the North Atlantic Council Meeting with the Participation of '
                 'Heads of State and Government, 5 July 1990, Lancaster House, London, C-VR(90)36, Part I, NATO '
                 'Confidential, declassified (Public Disclosure), NATO Archives NHQP1644626; copy in the Margaret Thatcher '
                 'Foundation archive, ' + VR + '900705%20NATO%20cnv%20LONDON%20SMT%20C-VR_90_36-PART1_ENG_NHQP1644626.pdf',
     'notes': 'The closed first session of the London summit: Bush, Kohl, Thatcher, Mitterrand and the other leaders on '
              'the changes in Europe and how the Alliance should treat German unification and a united Germany in NATO, '
              'ten days before Kohl and Gorbachev met in the Caucasus. In English and French; the scan\'s text layer '
              'garbles some names.',
     'collected': 'agent'},
    {'id': 'nato-1990-07-06-cvr-90-36-part2', 'repository_id': 'nato',
     'title': 'Verbatim Record of the North Atlantic Council Meeting with the Participation of Heads of State and '
              'Government held on Friday, 6th July 1990 at Lancaster House, London, C-VR(90)36, Part II',
     'doc_type': 'verbatim record', 'doc_date': '1990-07-06', 'participants': VR_WHO2,
     'source_url': VR + '900706%20NATO%20cnv%20LONDON%20SMT%20C-VR_90_36-PART2_ENG_NHQP1644628.pdf',
     'file_url': VR + '900706%20NATO%20cnv%20LONDON%20SMT%20C-VR_90_36-PART2_ENG_NHQP1644628.pdf', 'format': 'pdf',
     'citation': 'North Atlantic Council, Verbatim Record of the North Atlantic Council Meeting with the Participation of '
                 'Heads of State and Government, 6 July 1990, Lancaster House, London, C-VR(90)36, Part II, NATO '
                 'Confidential, declassified (Public Disclosure), NATO Archives NHQP1644628; copy in the Margaret Thatcher '
                 'Foundation archive, ' + VR + '900706%20NATO%20cnv%20LONDON%20SMT%20C-VR_90_36-PART2_ENG_NHQP1644628.pdf',
     'notes': 'The second day of the London summit: the leaders settle the wording of the London Declaration line by line '
              '(nuclear weapons as "weapons of last resort", the arms-control and CSCE passages). In English and French; '
              'the scan\'s text layer garbles some names.',
     'collected': 'agent'},
]


def nato_entry(e):
    kind = e['doc_type']
    when = f"{int(e['doc_date'][8:])} {MONTHS[int(e['doc_date'][5:7]) - 1]} {e['doc_date'][:4]}"
    if kind == 'speech':
        sub = (e['_sub'] or ['Speech by Secretary General, Manfred Wörner'])[0]
        cit = f"Manfred Wörner, \"{e['title'].strip(chr(34))}\", {sub.replace('Speech by Secretary General, Manfred Wörner', 'speech').replace('Address by NATO Secretary General, Manfred Wörner', 'address').replace('Address Given by Secretary General, Manfred Wörner', 'address').replace('Discours du Secrétaire générale, Manfred Wörner', 'discours')}, {when}, NATO transcript, {e['source_url']}"
    else:
        cit = f"{e['participants']}, \"{e['title']}\", {when}, NATO official text, {e['source_url']}"
    out = {k: v for k, v in e.items() if not k.startswith('_')}
    out['citation'] = re.sub(r'\s+', ' ', cit)
    out['notes'] = e['_notes'] + (' In French (NATO\'s site gives this communiqué only in French).' if 'npg' in e['id'] else '')
    out['collected'] = 'agent'
    return out


MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
nato_out = [nato_entry(e) for e in nato] + nato_vr
nato_out.sort(key=lambda e: (e['doc_date'], e['id']))

# ---------------------------------------------------------------- Hansard
# (file key = house-yyyy-mon-dd-slug as in the historic Hansard address, doc_type, notes)
HANSARD = [
    ('commons-1989-nov-13-east-germany', 'parliamentary debate',
     "Sir Russell Johnston asks for an emergency debate on the implications of the weekend's events in East Germany, four "
     'days after the Wall opened; the Speaker refuses it.'),
    ('commons-1989-nov-28-british-troops-germany', 'oral answers',
     'Defence questions on whether British troops in Germany would be redeployed if Germany were reunified; the minister '
     'says no plans are being made.'),
    ('commons-1989-dec-01-eastern-europe', 'parliamentary debate',
     "The Commons' first full debate on Eastern Europe after the Wall fell, on the Foreign Affairs Committee's report; "
     'William Waldegrave for the government, with much on the German question.'),
    ('commons-1989-dec-12-european-council-strasbourg', 'statement',
     "Thatcher's statement on the Strasbourg European Council, where the Twelve set their terms for German unity "
     '(self-determination, Helsinki, the Community), and her answers to the House.'),
    ('lords-1989-dec-12-european-council-strasbourg', 'statement',
     "Lord Belstead repeats Thatcher's Strasbourg statement in the Lords, followed by questions from peers including Roy "
     'Jenkins.'),
    ('commons-1989-dec-20-central-and-eastern-europe', 'parliamentary debate',
     'A short late-night debate on developments in Central and Eastern Europe before the Christmas recess, with much on '
     'East Germany and reunification.'),
    ('lords-1990-jan-17-germany-unification-prospect', 'parliamentary debate',
     "The first full British parliamentary debate on German unification itself, opened by Lord Callaghan; Lord Dacre "
     '(Hugh Trevor-Roper) among the speakers.'),
    ('commons-1990-jan-31-ec-and-eastern-europe', 'parliamentary debate',
     'Debate on the European Community and Eastern Europe, on aid and association for the new democracies and how a '
     'united Germany would fit the Community.'),
    ('commons-1990-feb-06-east-germany', 'oral answers',
     "Prime Minister's questions on an official visit to East Germany; Thatcher on Hurd's visit to East Berlin and the "
     'defence implications of a reunified Germany.'),
    ('commons-1990-feb-22-east-west-relations', 'parliamentary debate',
     'Hurd opens a full-day debate on East-West relations ten days after the Ottawa agreement on Two plus Four, '
     'defending it in the House; Healey and Heath among the speakers.'),
    ('commons-1990-mar-06-germany-british-forces', 'oral answers',
     'Defence questions on the level of British forces stationed in Germany; Tom King on options for change.'),
    ('commons-1990-mar-06-german-unification', 'oral answers',
     "Defence questions on the defence implications of German unification; King backs Bonn's wish that a unified Germany "
     'be a member of NATO.'),
    ('commons-1990-mar-07-german-reunification', 'oral answers',
     'Foreign questions on German reunification and relations with the Federal Republic; Hurd before his talks with Genscher '
     'and Kohl in Bonn.'),
    ('commons-1990-mar-07-germany', 'oral answers',
     'Foreign questions on meetings with both German states; Hurd lists his talks with Kohl, Genscher, Stoltenberg and the '
     'GDR foreign minister on the external aspects of unification.'),
    ('lords-1990-mar-21-eastern-europe-and-the-soviet-union', 'parliamentary debate',
     'Lords debate on political and economic developments in Eastern Europe and the Soviet Union, opened by Lord Home, '
     'three days after the East German election; much of it on a united Germany.'),
    ('commons-1990-apr-03-german-unification', 'oral answers',
     'Defence questions after the Anglo-German summit of 30 March; Tom King sets out the agreement that a united Germany '
     'stay in NATO and on nuclear weapons in Germany.'),
    ('commons-1990-apr-03-west-germany', 'oral answers',
     'Defence questions on modernising short-range nuclear missiles in West Germany as unification approaches.'),
    ('commons-1990-apr-03-east-germany', 'oral answers',
     'Defence questions on what the East German election means for British defence policy.'),
    ('commons-1990-apr-04-german-unification', 'oral answers',
     'Foreign questions after the Anglo-German summit of 30 March; Hurd on his talks with Kohl about unification.'),
    ('commons-1990-apr-04-nato', 'oral answers',
     'Foreign questions on what the East German election means for NATO; Hurd on a united Germany in the Alliance.'),
    ('commons-1990-apr-04-german-unification-written', 'written answers',
     'Written answers from William Waldegrave on the Two plus Four talks and on meetings with Genscher about the external '
     'aspects of German reunification.'),
    ('commons-1990-apr-26-nuclear-missiles-west-germany', 'parliamentary debate',
     'Adjournment debate raised by Cyril Townsend on modernising short-range nuclear missiles in West Germany; Waldegrave '
     'replies for the Foreign Office.'),
    ('commons-1990-may-01-european-council-dublin', 'statement',
     "Thatcher's statement on the special Dublin European Council of 28 April, called to settle the consequences of German "
     'unification for the Community, and her answers to the House.'),
    ('lords-1990-may-01-european-council-dublin-28th-april', 'statement',
     "Lord Belstead repeats Thatcher's statement on the Dublin European Council of 28 April in the Lords, followed by "
     'questions from peers.'),
    ('commons-1990-may-09-german-unification', 'oral answers',
     'Foreign questions on German unification; Hurd on Dublin, the NATO Council of 4 May and the first Two plus Four '
     'ministerial meeting in Bonn on 5 May.'),
    ('commons-1990-jun-12-ussr-prime-ministers-visit', 'statement',
     "Thatcher's statement on her visit to the Soviet Union of 8-10 June and her talks with Gorbachev, including a "
     'united Germany in NATO, and her answers to the House.'),
    ('commons-1990-jun-13-german-unification', 'oral answers',
     "Foreign questions on the government's policy on German unification; Hurd on the Two plus Four talks."),
    ('commons-1990-jun-19-west-german-defence-minister', 'oral answers',
     'Defence questions on meeting Stoltenberg, and whether a reunited Germany should be non-nuclear.'),
    ('commons-1990-jun-28-european-council-dublin', 'statement',
     "Thatcher's statement on the Dublin European Council of 25-26 June, which took up German unification, economic and "
     'monetary union and aid to the Soviet Union, and her answers to the House.'),
    ('commons-1990-jul-11-german-unification', 'oral answers',
     'Foreign questions on progress toward German unification, a week before the Paris Two plus Four meeting where the '
     'Poles joined the talks on their border.'),
    ('commons-1990-jul-12-economic-summit-houston', 'statement',
     "Thatcher's statement on the Houston economic summit; pressed on why she made none on the London NATO summit, she "
     "answers questions on it, and on Ridley's remarks about Germany."),
    ('commons-1990-jul-16-federal-republic-of-germany', 'parliamentary debate',
     "Giles Radice asks for an emergency debate on relations with the Federal Republic after Nicholas Ridley's remarks "
     'about Germany in The Spectator; the Speaker refuses it.'),
    ('commons-1990-jul-17-nato-summit', 'oral answers',
     'Defence questions on the London NATO summit; Tom King on reassuring the Soviet Union that a NATO including a united '
     'Germany is no threat, the day after Kohl and Gorbachev agreed.'),
    ('commons-1990-jul-17-germany', 'oral answers',
     'Defence questions on the future defence role of Germany, after the Kohl-Gorbachev agreement on full NATO '
     'membership.'),
    ('commons-1990-jul-17-nato-summit-1', 'oral answers',
     'Further defence questions on the London summit, on nuclear weapons as a last resort and short-range systems.'),
    ('commons-1990-jul-26-anglo-german-relations', 'parliamentary debate',
     "Adjournment debate on Anglo-German relations raised by Brian Sedgemore, who attacks Thatcher and Ridley for "
     'reviving "the German question" in 1990; Tristan Garel-Jones replies for the Foreign Office.'),
    ('commons-1990-oct-19-german-unification', 'parliamentary debate',
     "Debate on the Foreign Affairs Committee's report \"German Unification: Some Immediate Issues\" (HC 335) and the "
     "government's reply (Cm 1246), two weeks after unity."),
    ('commons-1990-oct-24-german-unification', 'oral answers',
     'Foreign questions on what unification means for weighted voting in the Council of Ministers and seats in the '
     'European Parliament.'),
    ('commons-1990-oct-24-germany', 'oral answers',
     'Foreign questions on meetings on reunification; Garel-Jones on the Moscow treaty of 12 September and the suspension '
     'of four-power rights signed on 1 October.'),
    ('commons-1990-oct-24-germany-written', 'written answers',
     "Written answers after unification: united Germany's full NATO membership, the Moscow treaty of 12 September and "
     'the suspension of four-power rights.'),
    ('commons-1990-oct-31-germany', 'oral answers',
     "Trade questions on Lilley's talks in Berlin about openings for British firms in the former GDR."),
]
NAME = {'commons-1990-apr-04-german-unification-written': 'written_answers-1990-apr-04-german-unification-1',
        'commons-1990-oct-24-germany-written': 'written_answers-1990-oct-24-germany'}
MON = {m[:3].lower(): i + 1 for i, m in enumerate(MONTHS)}


def hansard_entry(key, kind, notes):
    fkey = NAME.get(key, key)
    house, y, mon, d, slug = re.match(r'(\w+)-(\d{4})-(\w{3})-(\d\d)-(.+)', fkey).groups()
    url = f'https://api.parliament.uk/historic-hansard/{house}/{y}/{mon}/{d}/{slug}'
    raw = fetch(url, os.path.join(WORK, 'hansard', 'sections', f'{house}-{y}-{mon}-{d}-{slug}.html'))
    cite = re.search(r"<cite class='section'>([^<]*)</cite>", raw).group(1).strip()
    title = html.unescape(re.search(r'<title>([^<]*)', raw).group(1)).strip()
    heading = re.sub(r' \(Hansard, [^)]*\)$', '', title)
    end = 'Back to\n' if "id='previous-section'" in raw else 'Forward to\n' if "id='next-section'" in raw else 'Noticed a typo?'
    s = strip(raw)
    if s.find(cite) < 0 or s.find(end, s.find(cite)) < 0:
        sys.exit(f'markers not found in {url}')
    # speakers, most contributions first; in the Lords by the name the record prints (titles), in the Commons by full name
    names = []
    for m in re.finditer(r"<cite class='member[^']*'>(.*?)</cite>", raw, re.S):
        a = re.search(r'title="([^"]*)"[^>]*>([^<]*)</a>', m.group(1))
        if a:
            n = a.group(2) if house == 'lords' else a.group(1)
            n = re.sub(r'^.*\((.*)\)$', r'\1', html.unescape(n).strip()) if house == 'lords' else html.unescape(n)
        else:
            n = re.sub(r'^.*\((.*)\)$', r'\1', html.unescape(re.sub(r'<[^>]+>', '', m.group(1))).strip())
        n = re.sub(r'\s+', ' ', n).strip(' .')
        if n and not re.match(r'(Mr\.? Speaker|Mr\.? Deputy Speaker|Several Hon\.|Hon\. Members|Noble Lords)', n, re.I):
            names.append(n)
    counts = {}
    for n in names:
        counts[n] = counts.get(n, 0) + 1
    who = sorted(counts, key=lambda n: (-counts[n], names.index(n)))[:10]
    hl = 'HL Deb' in cite
    house_name = 'House of Lords' if hl else 'House of Commons'
    date = f'{y}-{MON[mon]:02d}-{d}'
    iid = f"hansard-{'lords' if hl else 'commons'}-{date}-{slug if not key.endswith('-written') else re.sub(r'-1$', '', slug) + '-written'}"
    return {'id': iid, 'repository_id': 'hansard', 'title': title, 'doc_type': kind, 'doc_date': date,
            'participants': '; '.join(who), 'source_url': url, 'file_url': url, 'format': 'html',
            'selector_start': cite, 'selector_end': end,
            'citation': f'{cite}, {house_name}, "{heading}", Hansard, {url}', 'notes': notes, 'collected': 'agent'}


british = [hansard_entry(*h) for h in HANSARD]
british += [
    {'id': 'icbh-witness-anglo-german-relations-german-reunification', 'repository_id': 'icbh-witness',
     'title': 'Anglo-German Relations and German Reunification', 'doc_type': 'witness seminar', 'doc_date': '2000-10-18',
     'participants': 'Lord Wright of Richmond (chair); Sir Michael Alexander; Sir Rodric Braithwaite; Sir Michael Burton; '
                     'Sir Christopher Mallaby; Markus Meckel; Colin Munro; Laurence O\'Keeffe; Hermann von Richthofen; '
                     'Donald Cameron Watt; Gillian Staerck and Michael D. Kandiah (editors)',
     'source_url': 'https://www.kcl.ac.uk/sspp/assets/icbh-witness/germanreunification.pdf',
     'file_url': 'https://www.kcl.ac.uk/sspp/assets/icbh-witness/germanreunification.pdf', 'format': 'pdf',
     'citation': '"Anglo-German Relations and German Reunification", witness seminar held 18 October 2000 at the German '
                 'Historical Institute, London, chaired by Lord Wright of Richmond, ed. Gillian Staerck and Michael D. '
                 'Kandiah, ICBH Witness Seminar Programme (Institute of Contemporary British History, 2003), '
                 'https://www.kcl.ac.uk/sspp/assets/icbh-witness/germanreunification.pdf',
     'notes': "Britain's ambassadors in Bonn, Moscow, at NATO and in East Berlin, the head of the Foreign Office, the "
              "last GDR foreign minister and the West German ambassador in London talk through British policy on "
              'unification in 1989-90; with a chronology and a commentary by Donald Cameron Watt.',
     'collected': 'agent'},
    {'id': 'alliiertenmuseum-windsor-park-seminar-2009', 'repository_id': 'alliiertenmuseum',
     'title': 'Berlin: The British Perspective 1945-1990. The Windsor Park Seminar', 'doc_type': 'witness seminar',
     'doc_date': '2009-09-01',
     'participants': 'Charles Powell; Sir Christopher Mallaby; Pauline Neville-Jones; Colin Munro; Sir Michael Burton; '
                     'Sir Christopher Audland; Sir Michael Palliser; Hermann von Richthofen; David Marsh; Jürgen Krönig; '
                     'Patrick Salmon; Sir Nicholas Bayne; Helmut Trotnow',
     'source_url': 'https://www.alliiertenmuseum.de/wp-content/uploads/2021/06/Berlin_-_The_British_Perspective_1945-1990__The_Windsor_Park_Seminar.pdf',
     'file_url': 'https://www.alliiertenmuseum.de/wp-content/uploads/2021/06/Berlin_-_The_British_Perspective_1945-1990__The_Windsor_Park_Seminar.pdf',
     'format': 'pdf',
     'citation': '"Berlin: The British Perspective 1945-1990", transcript of the Windsor Park Seminar, 1-2 September 2009, '
                 'Cumberland Lodge, Windsor Park, Allied Museum (AlliiertenMuseum), Berlin, '
                 'https://www.alliiertenmuseum.de/wp-content/uploads/2021/06/Berlin_-_The_British_Perspective_1945-1990__The_Windsor_Park_Seminar.pdf',
     'notes': "Thatcher's foreign-policy private secretary Charles Powell, the Bonn embassy and the Berlin diplomats on "
              'Thatcher, the German problem and the fall of the Wall, with the Foreign Office chief historian Patrick '
              'Salmon moderating; the sessions on 1989-90 are the first two of the transcript.',
     'collected': 'agent'},
    {'id': 'ghdi-powell-chequers-1990-03-24', 'repository_id': 'ghdi',
     'title': 'Charles Powell on the Chequers Meeting (March 24, 1990)', 'doc_type': 'memo', 'doc_date': '1990-03-24',
     'participants': 'Charles Powell; Margaret Thatcher; Douglas Hurd; Gordon Craig; Timothy Garton Ash; Norman Stone',
     'source_url': 'https://germanhistorydocs.org/en/a-new-germany-1990-2023/charles-powell-on-the-chequers-meeting-march-24-1990.pdf',
     'file_url': 'https://germanhistorydocs.org/en/a-new-germany-1990-2023/charles-powell-on-the-chequers-meeting-march-24-1990.pdf',
     'format': 'pdf',
     'citation': 'Charles Powell, summary record of the Chequers seminar on Germany, 24 March 1990, excerpts as "Charles '
                 'Powell on the Chequers Meeting (March 24, 1990)", German History in Documents and Images (GHDI), '
                 'German Historical Institute Washington, https://germanhistorydocs.org/en/a-new-germany-1990-2023/'
                 'charles-powell-on-the-chequers-meeting-march-24-1990.pdf',
     'notes': "Excerpts, cut in places, from Powell's record of Thatcher's seminar with historians on the German "
              'character and what a united Germany would be like, the memo whose leak in July 1990 caused an uproar. '
              'The full record is in the Thatcher Foundation archive.',
     'collected': 'agent'},
]

for name, entries in (('nato.json', nato_out), ('british.json', british)):
    ids = [e['id'] for e in entries]
    assert len(ids) == len(set(ids)), f'duplicate ids in {name}'
    path = os.path.join(HERE, 'manifests', name)
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(entries, f, ensure_ascii=False, indent=2)
        f.write('\n')
    print(f'{path}: {len(entries)} entries', file=sys.stderr)
