#!/usr/bin/env python3
"""Wrong Note's lesson path, cut from Takt's blues lessons.

The path is the numbered list in public/design/wrong-note/curriculum.md (months 1-3). Each
entry that has content is one lesson file, WrongNote/Content/lesson-W<n>.json: a slice of a
Takt module (apps/takt/Takt/Content/lesson-*.json), same steps, same words. This writes

  lesson-W0.json … lesson-W11.json   the warm-up and the lessons that exist
  path.json                          the list the Lessons tab draws
  plan-wrongnote.json                the map: stop n is lesson n, cleared by its songs

Run from anywhere: python3 apps/wrongnote/scripts/path.py
"""
import json, os

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, '..', '..', 'takt', 'Takt', 'Content')
OUT = os.path.join(HERE, '..', 'WrongNote', 'Content')

def load(code):
    return json.load(open(os.path.join(SRC, f'lesson-{code}.json')))

def cut(src, code, title, detail, lessons, songs=(), jam=None):
    """lessons: 0-based indexes into the module's lessons. songs: (index, after) with after
    counted in this cut's lessons. jam: after (the module's first jam), or None."""
    d = load(src)
    out = dict(d)
    out['code'] = code
    out['title'] = title
    out['module'] = {'code': code.lower(), 'title': title, 'detail': detail}
    out['lessons'] = [d['lessons'][i] for i in lessons]
    keep = [s for l in out['lessons'] for s in l['steps']]
    steps = [s for s in d['steps'] if s['id'] in keep]
    out.pop('later', None)
    out.pop('jams', None)
    out.pop('songs', None)
    if jam is not None:
        j = dict(d['jams'][0]); j['after'] = jam
        out['jams'] = [j]
        steps += [s for s in d['steps'] if s['id'] == j['step']]
    out['steps'] = steps
    if songs:
        out['songs'] = []
        for i, after in songs:
            g = dict(d['songs'][i]); g['after'] = after
            out['songs'].append(g)
    json.dump(out, open(os.path.join(OUT, f'lesson-{code}.json'), 'w'), ensure_ascii=False, indent=1)
    return out

# The curriculum's own titles, day counts and lines.
PATH = [
    dict(n='1', title='12-bar in C', days='4 to 5 days', line='Plain triads C, F, G. Left hand plays roots.'),
    dict(n='2', title='Make it bluesy', days='5 to 7 days', line='C7, F7, G7, swung long-short.'),
    dict(n='3', title='Boogie left hand', days='10 to 14 days', line='The hard one. Rock C-G, C-A. Right hand stabs chords.'),
    dict(n='4', title='Right hand melody', days='5 to 7 days', line='Noodle on the C blues scale. Hand independence starts here.'),
    dict(n='5', title='Licks', days='7 to 10 days', line='A few stock phrases, call and response.'),
    dict(n='6', title='Turnarounds and endings', days='5 to 7 days', line='Sounds like a real song.'),
    dict(n='7-8', title='Same routine in F', days='7 to 10 days', line='F7, B♭7, C7.'),
    dict(n='9-10', title='Same routine in G', days='5 to 7 days', line='G7, C7, D7.'),
    dict(n='11', title='Minor blues in A', days='10 to 14 days', line='Am, Dm, E7. A blues scale on top, slow and spacious.'),
]

built = {
    '1': cut('B0', 'W1', '12-bar in C', PATH[0]['line'], [0, 1, 2], songs=[(0, 3)]),
    '2': cut('B0', 'W2', 'Make it bluesy', PATH[1]['line'], [3, 5], songs=[(2, 2)]),
    '3': cut('B0', 'W3', 'Boogie left hand', PATH[2]['line'], [4], songs=[(1, 1)]),
    '4': cut('B0', 'W4', 'Right hand melody', PATH[3]['line'], [6, 7], songs=[(3, 2)], jam=2),
    '9-10': cut('B1', 'W9', 'Same routine in G', PATH[7]['line'], [0, 1, 2, 3, 4, 5], songs=[(0, 3), (1, 4), (2, 6)], jam=6),
    '11': cut('B2', 'W11', 'Minor blues in A', PATH[8]['line'], [0, 1, 2, 3, 4, 5], songs=[(0, 3), (1, 4), (2, 6)], jam=6),
}
# The warm-up before every session: C major, hands separate, then the C blues scale.
cut('S1', 'W0', 'Warm-up', 'C major, hands separate. Add the C blues scale from lesson 4.', [2, 4, 5])

for p in PATH:
    p['code'] = built[p['n']]['code'] if p['n'] in built else None
json.dump({'title': 'The blues core', 'months': 'Months 1 to 3', 'warmup': 'W0', 'lessons': PATH},
          open(os.path.join(OUT, 'path.json'), 'w'), ensure_ascii=False, indent=1)

# The map: 26 stops on the road. Stop n is lesson n; its songs, each with an A, clear it.
def song_items(code, picks):
    items = []
    for i in picks:
        g = built[code]['songs'][i]
        items.append({'id': g['name'].replace('song-', ''), 'kind': 'song', 'title': g['title'], 'detail': g['goal'] + '.',
                      'song': g['name'], 'part': g['part'], 'difficulty': g['difficulty'], 'grade': g['grade']})
    return items

LEVELS = [
    ('12-bar in C', PATH[0]['line'], song_items('1', [0])),
    ('Make it bluesy', PATH[1]['line'], song_items('2', [0])),
    ('Boogie left hand', PATH[2]['line'], song_items('3', [0])),
    ('Right hand melody', PATH[3]['line'], song_items('4', [0])),
    ('Licks', PATH[4]['line'], []),
    ('Turnarounds and endings', PATH[5]['line'], []),
    ('The chords in F', PATH[6]['line'], []),
    ('The melody in F', PATH[6]['line'], []),
    ('The chords in G', PATH[7]['line'], song_items('9-10', [0, 1])),
    ('The melody in G', PATH[7]['line'], song_items('9-10', [2])),
    ('Minor blues in A', PATH[8]['line'], song_items('11', [0, 1, 2])),
]
levels = [{'n': i + 1, 'quarter': 'Months 1 to 3 · the blues core', 'title': t, 'text': x, 'items': it} for i, (t, x, it) in enumerate(LEVELS)]
for n in range(len(levels) + 1, 27):
    q = 'Months 4 to 6' if n <= 16 else 'Months 7 to 9' if n <= 21 else 'Months 10 to 12'
    levels.append({'n': n, 'quarter': q, 'title': 'Further down the road', 'text': 'This part of the year is not written yet.', 'items': []})
json.dump({'id': 'wrongnote', 'title': 'Wrong Note, year one', 'source': 'public/design/wrong-note/curriculum.md',
           'about': '20 minutes a day. Move on when it feels steady, not when the days run out.', 'levels': levels},
          open(os.path.join(OUT, 'plan-wrongnote.json'), 'w'), ensure_ascii=False, indent=1)
print('wrote', sorted(f for f in os.listdir(OUT) if f.startswith(('lesson-W', 'path', 'plan-wrongnote'))))
