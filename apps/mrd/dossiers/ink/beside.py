#!/usr/bin/env python3
"""A country with no Opus-alone answers to grade against (Colombia): Inkmini's own answers beside Opus's decisions from Inkmini's packets.

    python3 ink/beside.py forward  colombia --tag fwd-packet
    python3 ink/beside.py back2000 colombia --tag back-packet

Reads ink/results/ and ink/results-<tag>/ only. Says where the two agree, which answers each has changing, what Opus fetched
itself (--fill) and what it still calls missing. Writes ink/REPORT-<step>-<slug>.md. Neither side is the truth: where they
differ, Opus read the page text and is the one to follow (Argentina and Chile, Dec 7).
"""
import json, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
D = os.path.dirname(HERE)
STEP, SLUG = sys.argv[1], sys.argv[2]
TAG = sys.argv[sys.argv.index("--tag") + 1]
CHUNKS = [c["key"] for c in json.load(open(os.path.join(D, "codebook.json"), encoding="utf-8"))["chunks"]]
lines = []


def p(s=""):
    print(s); lines.append(s)


def load(folder):
    out, meta = {}, []
    for ch in CHUNKS:
        f = os.path.join(HERE, folder, f"{STEP}-{SLUG}-{ch}.json")
        if not os.path.exists(f):
            continue
        d = json.load(open(f, encoding="utf-8")); meta.append((ch, d["meta"]))
        for k, a in (d["output"] or {}).items():
            out[int(k[1:])] = (a, ch)
    return out, meta


def answers(a):
    if STEP == "forward":
        return {"2026": a.get("answer_2026")}
    return {r["date"][:4]: r.get("answer") for r in a.get("answers_by_date") or [] if isinstance(r, dict)}


def impl(a):
    if STEP == "forward":
        return {"2026": a.get("implementation_2026")}
    return {r["date"][:4]: r.get("implementation") for r in a.get("answers_by_date") or [] if isinstance(r, dict)}


def path(a, start=None):
    v = ([start] if STEP == "forward" else []) + list(answers(a).values())
    return " → ".join(str(x) for x in v)


def moves(a, start=None):
    v = ([start] if STEP == "forward" else []) + list(answers(a).values())
    return len(set(v)) > 1


I, im = load("results")
O, om = load(f"results-{TAG}")
both = sorted(q for q in I if q in O)
p(f"# {STEP}, {SLUG.title()}: Inkmini alone beside Opus deciding from Inkmini's packets")
p()
p(f"- Chunks: Inkmini {len(im)}, Opus {len(om)} of {len(CHUNKS)}" + "".join(f"; no answer from {who} on {', '.join(x)}" for who, x in (("Inkmini", [c for c, m in im if m.get('error')]), ("Opus", [c for c, m in om if m.get('error')])) if x) + f". Indicators answered by both: {len(both)}.")
cells = same = isame = 0
diff = []
for q in both:
    start = I[q][0].get("answer_2023")
    for d_, ans in answers(O[q][0]).items():
        cells += 1; got = answers(I[q][0]).get(d_)
        same += got == ans; isame += impl(I[q][0]).get(d_) == impl(O[q][0]).get(d_)
        if got != ans:
            diff.append(f"q{q} ({O[q][1]}) {d_}: Inkmini \"{got}\" · Opus \"{ans}\"")
om_ = [q for q in both if moves(O[q][0], I[q][0].get("answer_2023"))]
im_ = [q for q in both if moves(I[q][0], I[q][0].get("answer_2023"))]
p(f"- Same protection answer: **{same} of {cells}** ({round(100 * same / max(cells, 1))}%)" + (" (four dates per indicator)" if STEP == "back2000" else "") + f". Same implementation rating: {isame} of {cells}.")
p(f"- Answers that change, by Opus: **{len(om_)}**; by Inkmini: {len(im_)}; by both: {len(set(om_) & set(im_))}. Only Inkmini: q{', q'.join(str(q) for q in im_ if q not in om_) or '—'}. Only Opus: q{', q'.join(str(q) for q in om_ if q not in im_) or '—'}.")
thin = [q for q in both if O[q][0].get("packet") == "thin"]
miss = [q for q in both if str(O[q][0].get("missing") or "").strip().lower() not in ("", "none", "nothing", "none.", "n/a")]
p(f"- Opus called Inkmini's material thin for {len(thin)} of {len(both)}; it names a text it still lacks for {len(miss)}. Its own fetches: {sum(m.get('searches') or 0 for _, m in om)} searches, {sum(m.get('reads') or 0 for _, m in om)} pages read.")
p(f"- Events recorded: Opus {sum(len(O[q][0].get('events') or []) for q in both)}, Inkmini {sum(len(I[q][0].get('events') or []) for q in both)}.")
p(f"- Inkmini: {round(sum(m.get('seconds') or 0 for _, m in im) / 60)} min, {sum(m.get('searches') or 0 for _, m in im)} searches, {sum(m.get('reads') or 0 for _, m in im)} pages, $0. Opus: {round(sum(m.get('seconds') or 0 for _, m in om) / 60)} min of work, **${sum(m.get('cost_usd') or 0 for _, m in om):.2f}** at API prices.")
if om_:
    p(); p("Answers Opus has changing:")
    for q in om_:
        a = O[q][0]
        p(f"- q{q} ({O[q][1]}): {path(a, I[q][0].get('answer_2023'))}. {str(a.get('reason') or '')[:400]}")
if diff:
    p(); p("Where the two differ:")
    for w in diff:
        p(f"- {w}")
open(os.path.join(HERE, f"REPORT-{STEP}-{SLUG}.md"), "w", encoding="utf-8").write("\n".join(lines) + "\n")
