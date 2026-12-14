"""Contact sheets: before-after.png (held-out prompts, untouched left, tuned right) and best-of-training.png.

python sheets.py --runs /work/runs --out /work/sheets
"""
import argparse, glob, json, os
from PIL import Image, ImageDraw, ImageFont
from common import load_prompts

ap = argparse.ArgumentParser()
ap.add_argument("--runs", required=True)
ap.add_argument("--out", required=True)
a = ap.parse_args()
os.makedirs(a.out, exist_ok=True)
P = {p["id"]: p for p in load_prompts()}

def font(size):
    for f in glob.glob("/usr/share/fonts/**/DejaVuSans.ttf", recursive=True) + glob.glob("/usr/share/fonts/**/*.ttf", recursive=True):
        return ImageFont.truetype(f, size)
    return ImageFont.load_default(size=size)

F, FS = font(26), font(20)
W, H = 600, 800

def tile(path):
    if path and os.path.exists(path):
        return Image.open(path).convert("RGB").resize((W, H))
    im = Image.new("RGB", (W, H), "#eeeeee")
    ImageDraw.Draw(im).text((20, 380), "no picture (the try failed)", fill="#555", font=FS)
    return im

def scores(d):
    f = os.path.join(d, "scores.jsonl")
    return {json.loads(l)["name"]: json.loads(l) for l in open(f)} if os.path.exists(f) else {}

# before / after
held = [p for p in P.values() if p["held_out"]]
sb, st = scores(os.path.join(a.runs, "held-base")), scores(os.path.join(a.runs, "held-tuned"))
final = open(os.path.join(a.runs, "FINAL")).read().strip() if os.path.exists(os.path.join(a.runs, "FINAL")) else "tuned"
pad, head = 20, 70
rows = len(held)
sheet = Image.new("RGB", (2 * W + 3 * pad, 90 + rows * (H + head + pad)), "white")
d = ImageDraw.Draw(sheet)
d.text((pad, 20), "Untouched Inkling 2 Mini", fill="black", font=F)
d.text((2 * pad + W, 20), f"Tuned ({final})", fill="black", font=F)
for i, p in enumerate(held):
    y = 90 + i * (H + head + pad)
    name = p["id"] + "_0"
    b, t = sb.get(name, {}), st.get(name, {})
    d.text((pad, y), f"{p['fruit']}, {p['mood']}, {p['form']}", fill="black", font=F)
    d.text((pad, y + 34), f"score {b.get('score','-')}", fill="#444", font=FS)
    d.text((2 * pad + W, y + 34), f"score {t.get('score','-')}", fill="#444", font=FS)
    sheet.paste(tile(os.path.join(a.runs, "held-base", name + ".png")), (pad, y + head))
    sheet.paste(tile(os.path.join(a.runs, "held-tuned", name + ".png")), (2 * pad + W, y + head))
sheet.save(os.path.join(a.out, "before-after.png"))

# best of the last scored training round
last = [r for r in ("r2", "r1", "r0") if os.path.exists(os.path.join(a.runs, r, "scores.jsonl"))][0]
best = sorted(scores(os.path.join(a.runs, last)).values(), key=lambda r: -r["score"])[:12]
cols, sc = 4, 0.5
w, h = int(W * sc), int(H * sc)
sheet = Image.new("RGB", (cols * (w + pad) + pad, 70 + 3 * (h + 60 + pad)), "white")
d = ImageDraw.Draw(sheet)
d.text((pad, 20), f"Best 12 of round {last[1:]} ({last})", fill="black", font=F)
for i, r in enumerate(best):
    x, y = pad + (i % cols) * (w + pad), 70 + (i // cols) * (h + 60 + pad)
    p = P[r["id"]]
    d.text((x, y), f"{p['fruit']}, {p['form']}", fill="black", font=FS)
    d.text((x, y + 26), f"score {r['score']}", fill="#444", font=FS)
    sheet.paste(tile(os.path.join(a.runs, last, r["name"] + ".png")).resize((w, h)), (x, y + 56))
sheet.save(os.path.join(a.out, "best-of-training.png"))

# per-round means
summary = {}
for r in ("r0", "r1", "r2", "held-base", "held-tuned"):
    s = scores(os.path.join(a.runs, r))
    if s:
        v = [x["score"] for x in s.values()]
        j = [x["judge"] for x in s.values() if x.get("judge") is not None]
        summary[r] = {"tries": len(v), "mean_score": round(sum(v) / len(v), 2),
                      "passed_checks": len(j), "mean_judge": round(sum(j) / max(1, len(j)), 2)}
json.dump(summary, open(os.path.join(a.out, "summary.json"), "w"), indent=1)
print(json.dumps(summary, indent=1))
