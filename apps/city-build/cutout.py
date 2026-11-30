#!/usr/bin/env python3
# Make the flat background of a painted picture transparent (Nov 29, OLA-558): the image model paints a building
# on one flat color; on the map that is a colored square. Everything connected to the picture's edge and close
# to the edge's color becomes transparent, with a soft rim.   cutout.py <in.png> [out.png] [tolerance 0-255]
import sys
from collections import deque
import numpy as np
from PIL import Image, ImageFilter

src = sys.argv[1]; out = sys.argv[2] if len(sys.argv) > 2 else src; tol = float(sys.argv[3]) if len(sys.argv) > 3 else 34
im = Image.open(src).convert('RGB'); a = np.asarray(im).astype(np.int32); h, w, _ = a.shape
edge = np.concatenate([a[0], a[-1], a[:, 0], a[:, -1]]); bg = np.median(edge, axis=0)
spread = float(np.mean(np.abs(edge - bg)))
if spread > 30: print(f'not cut out: the edge is not one flat color (spread {spread:.0f})'); sys.exit(3)
near = np.sqrt(((a - bg) ** 2).sum(axis=2)) < tol
seen = np.zeros((h, w), bool); q = deque()
for x in range(w):
    for y in (0, h - 1):
        if near[y, x] and not seen[y, x]: seen[y, x] = True; q.append((y, x))
for y in range(h):
    for x in (0, w - 1):
        if near[y, x] and not seen[y, x]: seen[y, x] = True; q.append((y, x))
while q:
    y, x = q.popleft()
    for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        ny, nx = y + dy, x + dx
        if 0 <= ny < h and 0 <= nx < w and near[ny, nx] and not seen[ny, nx]: seen[ny, nx] = True; q.append((ny, nx))
alpha = Image.fromarray(np.where(seen, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.2))
alpha = Image.fromarray(np.minimum(np.asarray(alpha), np.where(seen, 0, 255)).astype(np.uint8))
rgba = im.convert('RGBA'); rgba.putalpha(alpha); rgba.save(out)
print(f'cut out: {100 * seen.mean():.0f}% of the picture is transparent now')
