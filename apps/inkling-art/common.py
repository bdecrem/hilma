"""Shared pieces: the prompt the model gets, the judge's rubric, the hard checks."""
import json, re, os
import xml.etree.ElementTree as ET

HERE = os.path.dirname(os.path.abspath(__file__))
LINES = {"haiku": 3, "tanka": 5, "double haiku": 6}

SYSTEM = (
    "You make small paper charms as a single self-contained SVG. "
    "Reply with the SVG only, starting with <svg and ending with </svg>, nothing else."
)

def user_prompt(p):
    n = LINES[p["form"]]
    return (
        f"Make a paper charm of {p['fruit']}, mood: {p['mood']}, with a {p['form']} ({n} lines).\n"
        "The look: one page of soft, warm, textured paper (use an SVG feTurbulence filter for the grain). "
        "The fruit painted in loose watercolor: overlapping translucent washes with soft edges "
        "(low opacity fills, blur or displacement filters, a darker pooled edge), never flat clip-art shapes. "
        "One loose hand-drawn crayon line somewhere (a bow, a stem, a ribbon), wobbly, not geometric. "
        "Your own short poem, concrete and odd, set in a typewriter face (font-family: 'Courier New', monospace), "
        "small, in a few ragged blocks with lots of air. "
        "A small page number and a date in a corner. A small red square seal stamp in another corner. "
        "Leave plenty of empty paper. viewBox=\"0 0 600 800\", width=\"600\" height=\"800\". "
        "No external images, fonts or scripts."
    )

def messages(p):
    return [{"role": "system", "content": SYSTEM}, {"role": "user", "content": user_prompt(p)}]

JUDGE = """You are judging a small illustrated "paper charm" picture. The goal look: a soft paper-textured page with fruit painted in watercolor (translucent overlapping washes, visible layering, soft or pooled edges), a loose hand-drawn crayon line, a short concrete poem set small in a typewriter face in ragged blocks, a small page number and date, a small red seal stamp, and plenty of empty space.

The fruit asked for: {fruit}. The poem asked for: a {form}.

Score 1 to 10:
- 9-10: reads as a real watercolor-and-crayon charm: layered translucent washes, paper feel, loose line, airy composition, readable well-set poem, a seal.
- 6-8: clearly in that direction, some parts weak.
- 3-5: recognisable fruit and text but flat clip-art shapes, digital-looking gradients, crowded, or missing several parts.
- 1-2: broken, blank, unreadable, overlapping text, or not the fruit.
Penalize flat solid clip-art shapes, glossy or digital gradients, crowded layout, text that runs off the page or overlaps.

Answer in exactly two lines:
SCORE: <integer 1-10>
REASON: <one short line>"""

def extract_svg(text):
    if not text:
        return None
    # the model often thinks out loud before the picture and mentions "<svg>" there: take the last
    # complete <svg ...>...</svg> that parses, else the last complete one
    cands = []
    for m in re.finditer(r"<svg\b[^>]*>", text, re.I):
        end = text.find("</svg>", m.start())
        if end < 0:
            continue
        cands.append(text[m.start(): end + 6])
    for c in reversed(cands):
        try:
            ET.fromstring(c)
            return c
        except ET.ParseError:
            pass
    return cands[-1] if cands else None

def hard_checks(svg, png_std=None):
    """Return (ok, penalties, notes). ok=False means the try scores 0."""
    notes = []
    if not svg:
        return False, 0, ["no svg"]
    if len(svg) > 60000:
        return False, 0, ["too big"]
    try:
        root = ET.fromstring(svg)
    except ET.ParseError as e:
        return False, 0, [f"parse: {e}"[:80]]
    tags = [el.tag.split("}")[-1] for el in root.iter()]
    texts = [("".join(el.itertext())).strip() for el in root.iter() if el.tag.split("}")[-1] in ("text",)]
    words = [t for t in texts if re.search(r"[A-Za-z]{2,}", t)]
    if not words:
        return False, 0, ["no text"]
    if png_std is not None and png_std < 3:
        return False, 0, ["blank render"]
    pen = 0
    washes = ("filter" in tags) or bool(re.search(r'(fill-)?opacity\s*[=:]\s*"?\s*0?\.\d', svg))
    if not washes:
        pen += 1; notes.append("no washes")
    if "feTurbulence" not in svg:
        pen += 1; notes.append("no paper grain")
    return True, pen, notes

def poem_penalty(svg, form):
    try:
        root = ET.fromstring(svg)
    except Exception:
        return 0
    pieces = []
    for el in root.iter():
        t = el.tag.split("}")[-1]
        if t in ("text", "tspan"):
            own = (el.text or "").strip()
            if re.search(r"[A-Za-z]{2,}", own) and not re.search(r"\d{2,}", own):
                pieces.append(own)
    n = LINES[form]
    # ragged blocks may split lines further; allow from n-1 to 3n
    return 0 if (n - 1) <= len(pieces) <= 3 * n + 2 else 1

def load_prompts():
    return json.load(open(os.path.join(HERE, "prompts.json")))
