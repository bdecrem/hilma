#!/usr/bin/env python3
"""Builds public/about.html: the page about the village of Sorge, with a map drawn from Natural Earth
(public domain). Usage: python3 about/build.py <ne_10m_admin_1_states_provinces.geojson>
The file is https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_admin_1_states_provinces.geojson
(40 MB, not kept in the repo). Rerun only when the words or the map change.
With a second argument it also writes the share image's page there (put it in public/, run about/og.mjs, delete it)."""
import json, math, sys, os

EAST = {'Brandenburg', 'Mecklenburg-Vorpommern', 'Sachsen', 'Sachsen-Anhalt', 'Thüringen', 'Berlin'}
LON0, LAT0, K = 5.75, 55.15, 60.0          # west edge, north edge, px per degree of latitude
KX = K * math.cos(math.radians(51.2))      # px per degree of longitude at Germany's middle
W, H = round((15.15 - LON0) * KX), round((LAT0 - 47.2) * K)   # 353 x 477

def xy(lon, lat): return (lon - LON0) * KX, (LAT0 - lat) * K

def ring_path(ring):
    out, last = [], None
    for lon, lat in ring:
        x, y = xy(lon, lat); p = (round(x * 2) / 2, round(y * 2) / 2)   # half a pixel is enough at this size
        if p != last: out.append(p); last = p
    if len(out) < 8: return ''          # islets too small to see
    return 'M' + 'L'.join(f'{x:g},{y:g}' for x, y in out) + 'Z'

def state_path(geom):
    polys = geom['coordinates'] if geom['type'] == 'MultiPolygon' else [geom['coordinates']]
    return ''.join(ring_path(r) for poly in polys for r in poly)

d = json.load(open(sys.argv[1]))
states = [f for f in d['features'] if f['properties'].get('adm0_a3') == 'DEU']
assert len(states) == 16, len(states)
west = ''.join(state_path(f['geometry']) for f in states if f['properties']['name'] not in EAST)
east = ''.join(state_path(f['geometry']) for f in states if f['properties']['name'] in EAST)

# Layers: a line under everything gives the outline; each half is then filled, covering the lines inside it,
# so what is left is the country's outline and the line between the two halves.
def draw(line, land, shade, text, halo, sorge=True):
    def place(lon, lat, name, side, big=False):
        x, y = xy(lon, lat); r = 4.5 if big else 2.5
        dx, anchor = (-(r + 9), 'end') if side == 'left' else (r + 9, 'start')
        size, weight = (17, 700) if big else (13, 400)
        ring = f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{r + 2.5}" fill="{halo}"/>' if big else ''
        return (f'{ring}<circle cx="{x:.1f}" cy="{y:.1f}" r="{r}" fill="{text}"/>'
                f'<text x="{x + dx:.1f}" y="{y + size * .34:.1f}" text-anchor="{anchor}" font-size="{size}" font-weight="{weight}">{name}</text>')
    return f'''<svg viewBox="-4 -4 {W + 8} {H + 8}" role="img" aria-labelledby="mapcap" font-family="Caslon, Georgia, serif" fill="{text}">
<g stroke-linejoin="round">
<path d="{west}" fill="none" stroke="{line}" stroke-width="2.4"/>
<path d="{west}" fill="{land}" stroke="{land}" stroke-width=".4"/>
<path d="{east}" fill="none" stroke="{line}" stroke-width="2.4"/>
<path d="{east}" fill="{shade}" stroke="{shade}" stroke-width=".4"/>
</g>
{place(7.10, 50.73, 'Bonn', 'right')}
{place(13.40, 52.52, 'Berlin', 'left')}
{place(10.683, 51.683, 'Sorge', 'left', big=True) if sorge else ''}
</svg>'''

svg = draw('#14284b', '#fff', '#cde2f6', '#14284b', '#fff')

html = f'''<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#ffffff">
<meta name="robots" content="noindex, nofollow">
<title>About Sorge</title>
<meta property="og:title" content="Sorge">
<meta property="og:description" content="A village in the Harz, on the old border between the two Germanys.">
<meta property="og:image" content="https://ola.cx{{{{BASE}}}}/static/og.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:url" content="https://ola.cx{{{{BASE}}}}/static/about.html">
<meta name="twitter:card" content="summary_large_image">
<link rel="stylesheet" href="{{{{BASE}}}}/static/app.css">
<style>
/* 8 px grid. Desktop: text column 440 + gap 64 + map 360 = 864, centered. Phone: one column, map after the first paragraph. */
html, body {{ height: auto }}
.about {{ max-width: 864px; margin: 0 auto; padding: calc(32px + env(safe-area-inset-top)) calc(24px + env(safe-area-inset-right)) calc(64px + env(safe-area-inset-bottom)) calc(24px + env(safe-area-inset-left)) }}
.about .back {{ color: var(--grey); text-decoration: none }}
.about .back:hover {{ color: var(--navy) }}
.about h1 {{ font-size: 40px; margin: 48px 0 32px }}
.about .cols {{ display: grid; grid-template-columns: 440px 360px; gap: 64px; align-items: start }}
.about p {{ margin: 0 0 16px; font-size: 18px; line-height: 1.6 }}
.about figure {{ margin: 0 }}
.about svg {{ display: block; width: 100%; height: auto }}
.about figcaption {{ margin-top: 16px; font-size: 15px; color: var(--grey) }}
@media (max-width: 912px) {{
  .about .cols {{ grid-template-columns: 1fr; gap: 32px }}
  .about figure {{ max-width: 360px }}
  .about h1 {{ font-size: 32px; margin: 32px 0 24px }}
}}
</style>
</head>
<body>
<main class="about">
<a class="back" href="{{{{BASE}}}}/">Library</a>
<h1 class="word">Sorge</h1>
<div class="cols">
<div>
<p>Sorge is a village of 81 people in the Harz mountains, in the German state of Saxony-Anhalt. Its name is the German word for worry. The next stop on the narrow-gauge railway that runs through it is Elend, which means misery.</p>
<p>Until 1989 the border between the two Germanys ran through the woods just west of the village. A stretch of it is still there: two lines of fence, a watchtower and a bunker, kept as an open-air museum that anyone can walk through. Where the death strip was, the artist Herman Prigann built a ring of dead wood in 1993, seventy metres around, and left it to rot back into the forest.</p>
<p>This library was first named after the village. The documents in it are about how that border came to an end, between the autumn of 1989 and October 3, 1990.</p>
</div>
<figure>
{svg}
<figcaption id="mapcap">East Germany, shaded, on today's state lines. West Berlin is not drawn.</figcaption>
</figure>
</div>
</main>
</body>
</html>
'''
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'about.html')
open(out, 'w').write(html)
print(W, H, len(html))

# The share image, 1200 x 630, as a page for about/og.mjs to photograph (second argument: where to write it).
# Navy field. Left: the name (HANNELORE since 2026-12-08, 64 px so its nine spaced capitals end 48 px short of the
# map) and one line under it. Right: the map 414 px tall
# (630 - 2 x 108 margins), 306 wide, its right edge 120 px from the edge.
if len(sys.argv) > 2:
    og = f'''<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="app.css"><style>
html, body {{ width: 1200px; height: 630px; margin: 0; background: #14284b; color: #fff; overflow: hidden }}
.l {{ position: absolute; left: 120px; top: 0; height: 630px; display: flex; flex-direction: column; justify-content: center }}
h1 {{ color: #fff; font-size: 64px; line-height: 1; margin: 0 0 40px }}
p {{ font-size: 30px; line-height: 1.4; color: #b8c5da; margin: 0 }}
svg {{ position: absolute; right: 120px; top: 108px; height: 414px; width: auto }}
</style></head><body><div class="l"><h1 class="word">Hannelore</h1><p>Primary sources on German<br>unification, 1989 to 1990</p></div>
{draw('#fff', '#14284b', '#2f73b5', '#fff', '#14284b', sorge=False)}</body></html>'''
    open(sys.argv[2], 'w').write(og)
