# Copies three screens per look from render.mjs's output into the page's folder, and composes the share image.
#   /usr/bin/python3 scripts/design/casbs-workshop/pictures.py <render out dir>      (needs Pillow)
import os, sys
from PIL import Image

src = sys.argv[1]
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../../public/design/casbs-agents/workshop')
os.makedirs(os.path.join(out, 'shots'), exist_ok=True)
SHOTS = [('61-house-chat-source-1440', 'chat', None), ('60-house-chat-390', 'phone', None), ('01-landing-1440', 'landing', (0, 0, 1440, 900))]
for look in ['house', 'blueprint', 'chalkboard', 'redwood', 'ballpoint']:
    for shot, name, crop in SHOTS:
        im = Image.open(f'{src}/{look}/{shot}.png').convert('RGB')
        if crop: im = im.crop(crop)
        im.save(f'{out}/shots/{look}-{name}.webp', 'WEBP', quality=90, method=6)
# share image, 1200 x 630: the plan and its button in each of the four new looks
og = Image.new('RGB', (1200, 630), '#fff')
for i, look in enumerate(['blueprint', 'chalkboard', 'redwood', 'ballpoint']):
    im = Image.open(f'{src}/{look}/61-house-chat-source-1440.png').convert('RGB')
    og.paste(im.crop((230, 452, 830, 767)), ((i % 2) * 600, (i // 2) * 315))
og.save(f'{out}/og.png')
print('pictures and og.png written')
