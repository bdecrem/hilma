#!/usr/bin/env python3
"""The app icon: Back Room's, as drawn on ola.cx/design/wrong-note (src/app/design/wrong-note/art.tsx,
`BackRoomIcon`): six white keys from B to G seen from above, the black keys on top, and the E flat
knocked out of line and lit blue. This writes the same drawing as an SVG and renders the 1024 px
PNG the asset catalog wants with Quick Look.

  python3 apps/wrongnote/branding/icon.py
"""
import os, subprocess, shutil, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
W = H = 100
key_w, gap, start_x, first_note, felt_y, count, bent_after, angle, drop, black_h = 21.5, 1.6, -18.5, 6, 30, 6, 2, 13, 5, 46
names = ['C', 'D', 'E', 'F', 'G', 'A', 'B']
black_w = key_w * 0.56
top = felt_y + H * 0.006
xs = [start_x + i * (key_w + gap) for i in range(count)]
length = H - top + 20
def black_x(i): return xs[i] + key_w + gap / 2 - black_w / 2
def has_black(i): return names[(i + first_note) % 7] in ('C', 'D', 'F', 'G', 'A')
def black(x, extra): return f'<rect x="{x:.3f}" y="{top - 1:.3f}" width="{black_w:.3f}" height="{black_h}" rx="{black_w * 0.08:.3f}" {extra}/>'
bx = black_x(bent_after)
pivot = bx + black_w / 2
out = [f'<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 {W} {H}">',
       '<defs>',
       '<linearGradient id="ivory" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#a9a497"/><stop offset="0.22" stop-color="#ddd7c8"/><stop offset="1" stop-color="#efe9db"/></linearGradient>',
       '<linearGradient id="ebony" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0a0c18"/><stop offset="1" stop-color="#1a1f3d"/></linearGradient>',
       f'<filter id="glow" x="-80%" y="-20%" width="260%" height="140%"><feGaussianBlur stdDeviation="{black_w * 0.22:.3f}"/></filter>',
       '</defs>',
       f'<rect width="{W}" height="{H}" fill="#0c0f20"/>']
for x in xs:
    out.append(f'<rect x="{x:.3f}" y="{top:.3f}" width="{key_w}" height="{length:.3f}" rx="{key_w * 0.07:.3f}" fill="url(#ivory)"/>')
for i in range(count - 1):
    if has_black(i) and i != bent_after:
        out.append(black(black_x(i), f'fill="#080a14" stroke="#1a1d33" stroke-width="{key_w * 0.02:.3f}"'))
out.append(black(bx, 'fill="#05060c" opacity="0.55"'))
out.append(f'<g transform="translate(0 {drop}) rotate({angle} {pivot:.3f} {top:.3f})">')
out.append(black(bx, f'fill="none" stroke="#3f6dff" stroke-width="{black_w * 0.3:.3f}" filter="url(#glow)" opacity="0.95"'))
out.append(black(bx, f'fill="url(#ebony)" stroke="#7d9dff" stroke-width="{key_w * 0.03:.3f}"'))
out.append('</g>')
out.append(f'<rect x="0" y="{felt_y - H * 0.004:.3f}" width="{W}" height="{H * 0.011:.3f}" fill="#b8914a"/>')
out.append('</svg>')
svg = os.path.join(HERE, 'icon.svg')
open(svg, 'w').write('\n'.join(out))

tmp = tempfile.mkdtemp()
subprocess.run(['qlmanage', '-t', '-s', '1024', '-o', tmp, svg], check=True, capture_output=True)
png = os.path.join(HERE, '..', 'WrongNote', 'Assets.xcassets', 'AppIcon.appiconset', 'icon-1024.png')
shutil.move(os.path.join(tmp, 'icon.svg.png'), png)
subprocess.run(['sips', '-s', 'format', 'png', '-z', '1024', '1024', png], check=True, capture_output=True)
print('wrote', os.path.normpath(png))
subprocess.run(['swift', os.path.join(HERE, 'macicon.swift'), png, os.path.dirname(png)], check=True)
