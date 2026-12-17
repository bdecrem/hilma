#!/usr/bin/env python3
"""Wrong Note's lesson path, cut from Takt's blues lessons.

The path is the numbered list in public/design/wrong-note/curriculum.md (months 1-3). Each
entry that has content is one lesson file, WrongNote/Content/lesson-W<n>.json: a slice of a
Takt module (apps/takt/Takt/Content/lesson-*.json), same steps, same words. This writes

  lesson-W0.json … lesson-W11.json   the warm-up and the lessons that exist
  path.json                          the list the Lessons tab draws
  plan-wrongnote.json                the map: stop 1 is lessons 1 and 2, then a stop a lesson, cleared by their songs

Lessons 2, 3 and 4 are Wrong Note's own since 2026-12-13 (Bart: "we're changing the fingering
and exercises for the dominant 7 chords: never 4 left-hand fingers for those chords", with his
teacher's plan): the 7 chords are split between the hands (the root under the left pinky, three
notes in the right, fingers 1 2 4), the left hand alone plays two notes (root and seventh, pinky
and thumb) under the right hand's five, and the boogie is pinky and thumb only. The order follows
the plan: chords, then the melody over two-note chords, then the boogie. The notes and fingers
are below; every word on screen is in path-text.json (written by an Opus agent, the EXPLAINING
rule). The two Tutwiler versions these lessons end on come from Takt's generator:

    python3 apps/takt/scripts/songs/tutwiler.py --sevens
    python3 apps/takt/scripts/songs/tutwiler.py --boogie --wrongnote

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

TEXT = json.load(open(os.path.join(HERE, 'path-text.json')))

# The 7 chords, by key (MIDI, middle C = 60). The left pinky's root, the right hand's three keys
# (fingers 1 2 4), the left hand's two notes (pinky and thumb).
FORM7 = ['C7', 'C7', 'C7', 'C7', 'F7', 'F7', 'C7', 'C7', 'G7', 'F7', 'C7', 'G7']
CHORDS7 = {'C7': {'numeral': 'I', 'root': 0}, 'F7': {'numeral': 'IV', 'root': 5}, 'G7': {'numeral': 'V', 'root': 7}}
ROOT = {'C7': 48, 'F7': 41, 'G7': 43}
RIGHT = {'C7': [64, 67, 70], 'F7': [63, 65, 69], 'G7': [62, 65, 71]}
SEVENTH = {'C7': 58, 'F7': 51, 'G7': 53}
ADDED = {'C7': 70, 'F7': 63, 'G7': 65}      # the 7 chord's added note where the right hand has it
COACH = {'clean': 'Clean. {left} more.', 'again': '{problem} Again.', 'join': 'From the top.',
         'slow': 'Clean at {tempo}. It counts at {gateTempo}.'}
RAMP = {'clean': 'Clean. Up 12.', 'again': '{problem} Again.', 'join': 'From the top.',
        'slow': 'Clean at {tempo}. Keep it at {gateTempo}.', 'unlock': 'Clean. Up 12. {channel} are in.'}

def split(left, right):
    """Both hands: the root on the beats `left`, the three keys on the beats `right`."""
    out = []
    for c in ('C7', 'F7', 'G7'):
        out += [{'beat': b, 'chord': c, 'note': ROOT[c], 'finger': 5, 'hand': 'left'} for b in left]
        out += [{'beat': b, 'chord': c, 'note': n, 'finger': f, 'hand': 'right'} for b in right for n, f in zip(RIGHT[c], (1, 2, 4))]
    return out

def shell(hand=None, bar=None):
    """The left hand's two notes on the 1."""
    out = []
    for c in ('C7', 'F7', 'G7'):
        for n, f in ((ROOT[c], 5), (SEVENTH[c], 1)):
            e = {'beat': 1, 'chord': c, 'note': n, 'finger': f}
            if hand: e['hand'] = hand
            if bar is not None: e['bar'] = bar
            out.append(e)
    return out

def lump(steps, late=None, names=('C', 'F', 'G')):
    """The boogie: the pinky's root with the thumb `steps` semitones above it, a beat each; with
    `late`, the same again on the late eighth with those steps."""
    out = []
    for c in names:
        r = ROOT[c + '7']
        for i, st in enumerate(steps):
            for tick, top in ((0, st),) + (((8, late[i]),) if late else ()):
                for n, f in ((r, 5), (r + top, 1)):
                    e = {'beat': i + 1, 'chord': c, 'note': n, 'finger': f}
                    if tick: e['tick'] = tick
                    out.append(e)
    return out

def play(code, sid, pattern, tempo, band, hand=None, sevens=True, **more):
    t = TEXT[code]['steps'][sid]
    e = {'id': sid, 'kind': 'play', 'title': t['title'], 'skill': f'wn.{code.lower()}.{sid}', 'tempo': tempo, 'gate': 2, 'band': band}
    if hand: e['hand'] = hand
    if sevens: e['form'] = FORM7; e['chords'] = CHORDS7
    e.update(more)
    e['pattern'] = pattern
    e['about'] = t['about']
    e['coach'] = {**COACH, **t['coach']}
    return e

def card(code, sid, groups):
    t = TEXT[code]['steps'][sid]
    return {'id': sid, 'kind': 'card', 'title': t['title'], 'figure': 'keys', 'tempo': 84, 'band': ['drums', 'bass'],
            'keys': [{'title': c, 'line': t['captions'][c], 'notes': notes, 'fingers': fingers, 'mark': mark} for c, notes, fingers, mark in groups],
            'card': t['card'], 'coach': t['coach']}

def find(code, sid, pattern, hand=None, sevens=False, cycle=None, **more):
    """Find it: a card that walks the pattern's shapes, waiting for each (HandsFigure), no band.
    A pattern with a cycle is walked once through (a run up and back, a chord's moves); without,
    bar by bar through the form."""
    t = TEXT[code]['steps'][sid]
    e = {'id': sid, 'kind': 'card', 'title': t['title'], 'figure': 'find', 'tempo': 84, 'band': []}
    if hand: e['hand'] = hand
    if sevens: e['form'] = FORM7; e['chords'] = CHORDS7
    if cycle: e['cycle'] = cycle
    e.update(more)
    e.update(pattern=pattern, card=t['card'], coach=t['coach'])
    return e

def rows(code, steps, glyphs):
    return [{'title': l['title'], 'skill': l['skill'], 'goal': l['goal'], 'steps': st, 'theme': {'glyph': g, **l['theme']}}
            for l, st, g in zip(TEXT[code]['lessons'], steps, glyphs)]

def save(out):
    json.dump(out, open(os.path.join(OUT, f"lesson-{out['code']}.json"), 'w'), ensure_ascii=False, indent=1)
    return out

def bluesy(out):
    """Lesson 2: the 7 chords with both hands. Part 1 is the picture alone, step by step with no
    band, a part of its own so it can be played again (Bart, 2026-12-13); part 2 holds them with
    the band, the picture over the bars; part 3 takes turns."""
    speed = play('W2', 'bounce-speed', split([1], [2, 4]), 60, None, hand='both', figure='hands')
    speed.update(kind='ramp', ramp={'from': 60, 'to': 84, 'by': 12}, coach={**RAMP, **TEXT['W2']['steps']['bounce-speed']['coach']})
    for k in ('tempo', 'gate', 'band'): speed.pop(k)
    # Part 2 steps up: clean at 60, then 70, then 80 (Bart, 2026-12-13: "you need to get to 80 to
    # complete that part, not 60 ... you beat 60, then 70, then 80").
    held = play('W2', 'sevens', split([1], [1]), 60, ['drums', 'bass'], hand='both', figure='hands')
    held.update(kind='ramp', ramp={'from': 60, 'to': 80, 'by': 10, 'through': True},
                coach={**{k: v.replace('Up 12', 'Up 10') for k, v in RAMP.items()}, **TEXT['W2']['steps']['sevens']['coach']})
    for k in ('tempo', 'gate'): held.pop(k)
    out['steps'] = [
        find('W2', 'seventh', split([1], [1]), hand='both', sevens=True),
        held,
        play('W2', 'bounce', split([1], [2, 4]), 60, ['drums', 'bass'], hand='both', figure='hands'),
        speed,
    ]
    out['lessons'] = rows('W2', [['seventh'], ['sevens'], ['bounce', 'bounce-speed']], ['bars:1', 'bars:1', 'bars:24'])
    g = TEXT['W2']['song']
    out['songs'] = [{'name': 'song-tutwiler-sevens', 'part': 'chords', 'difficulty': 'medium', 'grade': 'A', 'title': g['title'],
                     'skill': g['skill'], 'goal': 'Played to the end with an A (90% or better)', 'after': 3, 'invite': g['invite']}]
    return save(out)

def like(code, sid, step):
    """Find it on a step's own shapes: its pattern, hand, cycle, form and chords."""
    return find(code, sid, step['pattern'], hand=step.get('hand'), cycle=step.get('cycle'),
                **{k: step[k] for k in ('form', 'chords') if k in step})

def row(t, steps):
    return {'title': t['title'], 'skill': t['skill'], 'goal': t['goal'], 'steps': steps, 'theme': t['theme']}

def triads(out):
    """Lessons 1, 9-10 and 11: part 1 is Find the chords, the triads bar by bar with no band, in
    place of the form, chords and kind cards (Bart, 2026-12-13: the hands picture "much much better
    than what we did before, so update the app throughout"); part 2 is the chord on the 1, then on
    every beat, with the band and the hands over the bars. Three parts stay three, so a finished
    lesson stays finished."""
    code = out['code']
    t = TEXT[code]
    st = {s['id']: s for s in out['steps']}
    for sid in ('one', 'beat', 'speed', 'hold', 'groove'):
        if sid in st: st[sid]['figure'] = 'hands'
    chords = find(code, 'find-chords', st['one']['pattern'])
    out['steps'] = [chords] + [s for s in out['steps'] if s['id'] not in ('form', 'chords', 'kind')]
    old = out['lessons']
    play2 = {**t['lessons']['play'], 'steps': ['one', 'beat'], 'theme': old[0]['theme']}
    out['lessons'] = [row(t['lessons']['find'], ['find-chords']), play2] + old[2:]
    return save(out)

def melody(out):
    """Lesson 3: Find the five notes, then with the band; Find the blue note, then with the band;
    the left hand's two notes, found and then played; then both hands. Each Find it walks the
    step's own shapes once (key by key up and back, or bar by bar)."""
    t = TEXT['W4']['lessons']
    st = {s['id']: s for s in out['steps']}
    walk = [(0, 1, 60, 1), (0, 2, 63, 2), (0, 3, 65, 3), (0, 4, 67, 4), (1, 1, 70, 5), (1, 2, 67, 4), (1, 3, 65, 3), (1, 4, 63, 2)]
    both = shell('left', 0) + shell('left', 1) + [{'bar': b, 'beat': bt, 'note': n, 'finger': f, 'hand': 'right'} for b, bt, n, f in walk]
    shells = play('W4', 'shells', shell(), 60, ['drums', 'bass'], hand='left', figure='hands')
    jam = [s for s in out['steps'] if s['kind'] == 'free']
    out['steps'] = [like('W4', 'find-five', st['penta']), st['penta'], st['penta-swing'],
                    like('W4', 'find-blue', st['blue']), st['blue'],
                    like('W4', 'find-shells', shells), shells,
                    play('W4', 'together', both, 60, ['drums', 'bass'], hand='both', cycle=2, flats=True)] + jam
    five, blue = out['lessons']
    out['lessons'] = [row(t['find-five'], ['find-five']), {**five, 'title': t['penta'], 'steps': ['penta', 'penta-swing']},
                      row(t['find-blue'], ['find-blue']), {**blue, 'title': t['blue'], 'steps': ['blue']},
                      row(t['find-shells'], ['find-shells']), row(t['shells'], ['shells']), row(t['together'], ['together'])]
    for g in out['songs']: g['after'] = 4
    for j in out['jams']: j['after'] = 4
    return save(out)

def thumb(c, tops, bar):
    """One bar of the boogie under the hand, a beat a pair: the pinky's root, the thumb `tops` above."""
    r = ROOT[c + '7']
    return [{'bar': bar, 'beat': i + 1, 'note': n, 'finger': f} for i, top in enumerate(tops) for n, f in ((r, 5), (r + top, 1))]

def boogie(out):
    """Lesson 4: the boogie with pinky and thumb. Find the rock, then the rock with the band; Find
    the walk up, then the walk with the band. Each Find it is one bar of each chord (C, F, G): the
    shapes change inside the bar, so twelve bars would be 24 to 48 shapes."""
    t = TEXT['W3']['lessons']
    hands = dict(sevens=False, figure='hands')
    out['steps'] = [
        find('W3', 'find-rock', thumb('C', [7, 9], 0) + thumb('F', [7, 9], 4) + thumb('G', [7, 9], 8), cycle=12),
        play('W3', 'rock', lump([7, 9, 7, 9]), 72, ['drums', 'bass'], **hands),
        play('W3', 'rock-swing', lump([7, 7, 7, 7], late=[9, 9, 9, 9]), 60, ['drums', 'bass'], feel='shuffle', **hands),
        find('W3', 'find-walk', thumb('C', [7, 9, 10, 9], 0) + thumb('F', [7, 9, 10, 9], 4) + thumb('G', [7, 9, 10, 9], 8), cycle=12),
        play('W3', 'boogie', lump([7, 9, 10, 9]), 72, ['drums', 'bass'], **hands),
        play('W3', 'boogie-up', lump([7, 9, 10, 9]), 84, ['drums', 'bass', 'horns'], **hands),
    ]
    out['lessons'] = [row(t['find-rock'], ['find-rock']), row(t['rock'], ['rock', 'rock-swing']),
                      row(t['find-walk'], ['find-walk']), row(t['boogie'], ['boogie', 'boogie-up'])]
    for g in out['songs']: g['after'] = 4
    return save(out)

# The curriculum's own titles, day counts and lines.
PATH = [
    dict(n='1', title='12-bar in C', days='4 to 5 days', line='Plain triads C, F, G. Left hand plays roots.'),
    dict(n='2', title='Make it bluesy', days='5 to 7 days', line=TEXT['path']['W2']),
    dict(n='3', title='Right hand melody', days='5 to 7 days', line=TEXT['path']['W4']),
    dict(n='4', title='Boogie left hand', days='10 to 14 days', line=TEXT['path']['W3']),
    dict(n='5', title='Licks', days='7 to 10 days', line='A few stock phrases, call and response.'),
    dict(n='6', title='Turnarounds and endings', days='5 to 7 days', line='Sounds like a real song.'),
    dict(n='7-8', title='Same routine in F', days='7 to 10 days', line='F7, B♭7, C7.'),
    dict(n='9-10', title='Same routine in G', days='5 to 7 days', line='G7, C7, D7.'),
    dict(n='11', title='Minor blues in A', days='10 to 14 days', line='Am, Dm, E7. A blues scale on top, slow and spacious.'),
]

built = {
    '1': triads(cut('B0', 'W1', '12-bar in C', PATH[0]['line'], [0, 1, 2], songs=[(0, 3)])),
    '2': bluesy(cut('B0', 'W2', 'Make it bluesy', PATH[1]['line'], [3, 5], songs=[(2, 2)])),
    '3': melody(cut('B0', 'W4', 'Right hand melody', PATH[2]['line'], [6, 7], songs=[(3, 2)], jam=2)),
    '4': boogie(cut('B0', 'W3', 'Boogie left hand', PATH[3]['line'], [4], songs=[(1, 1)])),
    '9-10': triads(cut('B1', 'W9', 'Same routine in G', PATH[7]['line'], [0, 1, 2, 3, 4, 5], songs=[(0, 3), (1, 4), (2, 6)], jam=6)),
    '11': triads(cut('B2', 'W11', 'Minor blues in A', PATH[8]['line'], [0, 1, 2, 3, 4, 5], songs=[(0, 3), (1, 4), (2, 6)], jam=6)),
}
# The warm-up before every session: C major, hands separate, then the C blues scale.
cut('S1', 'W0', 'Warm-up', 'C major, hands separate. Add the C blues scale from lesson 3.', [2, 4, 5])

for p in PATH:
    p['code'] = built[p['n']]['code'] if p['n'] in built else None
json.dump({'title': 'The blues core', 'months': 'Months 1 to 3', 'warmup': 'W0', 'lessons': PATH},
          open(os.path.join(OUT, 'path.json'), 'w'), ensure_ascii=False, indent=1)

# The map: 26 stops on the road. Stop 1 (Dockery Farms) is lessons 1 and 2 together (Bart,
# 2026-12-13: "you complete Dockery Farms when you complete 12-bar and Make it bluesy"), cleared
# by finishing both; from there a stop is the next lesson, cleared by its songs, each with an A.
def song_items(code, picks):
    items = []
    for i in picks:
        g = built[code]['songs'][i]
        items.append({'id': g['name'].replace('song-', ''), 'kind': 'song', 'title': g['title'], 'detail': g['goal'] + '.',
                      'song': g['name'], 'part': g['part'], 'difficulty': g['difficulty'], 'grade': g['grade']})
    return items

# Stop 1 clears on the two lessons themselves, every part done; their songs don't count (Bart,
# 2026-12-16: "level 1 on the map is complete when i finish lessons 1 and 2").
def lesson_item(n, title):
    return {'id': 'lesson-' + n, 'kind': 'lesson', 'title': title, 'detail': f'Every part of lesson {n}.', 'module': built[n]['code']}

LEVELS = [
    ('12-bar in C, then make it bluesy', PATH[0]['line'] + ' ' + PATH[1]['line'], [lesson_item('1', '12-bar in C'), lesson_item('2', 'Make it bluesy')]),
    ('Right hand melody', PATH[2]['line'], song_items('3', [0])),
    ('Boogie left hand', PATH[3]['line'], song_items('4', [0])),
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
