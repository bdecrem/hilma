#!/usr/bin/env python3
"""Grade a forward or back2000 run against Opus's answers of Nov 20 (cost/results/). Reads files only.

    python3 ink/grade_hist.py forward  [--tag fwd-packet] [--slugs argentina,chile]
    python3 ink/grade_hist.py back2000 [--tag back-packet]
    python3 ink/grade_hist.py forward --tag leads --who "Inkmini with the acts list" --slugs chile

The run is ink/results[-<tag>]/<step>-<slug>-<chunk>.json (Inkmini's own run has no tag; Opus deciding from Inkmini's packets
has one). The key is the last `ok` Opus 5.5 high run of each chunk in cost/results/. Opus's answers are not the truth, they are
the answers of the expensive way: the question is whether the cheap way gives the same ones.

forward:  the same answer on 1 January 2026; the answers Opus changed, found or missed; changes invented; the amending acts
          Opus recorded, found or missed (by law number or date).
back2000: the same answer on each of the four dates; the indicators whose answer Opus has moving over time, found or missed.
Writes ink/REPORT-<step>[-<tag>].md.
"""
import collections, glob, json, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
D = os.path.dirname(HERE)
STEP = sys.argv[1] if len(sys.argv) > 1 and sys.argv[1] in ("forward", "back2000") else sys.exit(__doc__)
opt = lambda k, d=None: sys.argv[sys.argv.index(k) + 1] if k in sys.argv else d
TAG = opt("--tag", "")
SLUGS = opt("--slugs", "argentina,chile").split(",")
RESULTS = os.path.join(HERE, "results" + (f"-{TAG}" if TAG else ""))
CHUNKS = [c["key"] for c in json.load(open(os.path.join(D, "codebook.json"), encoding="utf-8"))["chunks"]]
WHO = opt("--who") or ("Opus on Inkmini's packets" if TAG else "Inkmini")     # --who names a variant run, e.g. "Inkmini with the acts list"
OPUS_RUN = TAG.endswith("packet")
DATES = ["2000-01-01", "2005-01-01", "2010-01-01", "2015-01-01"]
lines = []


def p(s=""):
    print(s); lines.append(s)


def pct(a, b):
    return f"{a} of {b} ({round(100 * a / b)}%)" if b else "0 of 0"


def key(slug):
    """qid -> (Opus's entry, chunk); and the cost and minutes of those runs."""
    out, cost, minutes = {}, {}, {}
    for f in sorted(glob.glob(os.path.join(D, "cost", "results", f"*-{slug}-{STEP}-*-opus-5-5-high.json"))):
        d = json.load(open(f, encoding="utf-8"))
        if d.get("status") != "ok" or not d.get("output"):
            continue
        cost[d["chunk"]] = d["tokens"]["totals"]["cost_usd"]; minutes[d["chunk"]] = d.get("minutes") or 0
        for a in d["output"]["answers"]:
            out[a["question_id"]] = (a, d["chunk"])
    return out, sum(cost.values()), sum(minutes.values())


def ids(text):
    """Law numbers in a text: 'Ley 25.871', 'DNU 366/2025', 'Ley N° 21.325' -> {'25871', '366/2025', '21325'}."""
    t = str(text or "")
    out = {re.sub(r"\s", "", m) for m in re.findall(r"\b\d{1,4}\s?/\s?(?:19|20)\d{2}\b", t)}
    out |= {m.replace(".", "") for m in re.findall(r"\b\d{1,2}\.\d{3}\b", t)}
    out |= set(re.findall(r"(?<![\d/.])\d{4,5}(?![\d/.])", t)) - {str(y) for y in range(1900, 2031)}
    return out


def same_event(a, b):
    if ids(a.get("instrument")) & ids(b.get("instrument")):
        return True
    da, db = str(a.get("date") or ""), str(b.get("date") or "")
    return len(da) >= 7 and da[:7] == db[:7]


def answers_of(a):
    if STEP == "forward":
        return {"2026": a.get("answer_2026")}
    return {r["date"]: r.get("answer") for r in a.get("answers_by_date") or [] if isinstance(r, dict)}


def impl_of(a):
    if STEP == "forward":
        return {"2026": a.get("implementation_2026")}
    return {r["date"]: r.get("implementation") for r in a.get("answers_by_date") or [] if isinstance(r, dict)}


def moved(a, start=None):
    """Did the protection answer move? forward: 2023 against 2026. back2000: not the same on all four dates."""
    if STEP == "forward":
        return a.get("answer_2026") != (start if start is not None else a.get("answer_2023"))
    return len(set(answers_of(a).values())) > 1


p(f"# {STEP}: {WHO} against Opus 5.5 alone (Nov 20)")
p()
tot = collections.Counter()
for slug in SLUGS:
    K, kcost, kmin = key(slug)
    run, meta = {}, []
    for ch in CHUNKS:
        f = os.path.join(RESULTS, f"{STEP}-{slug}-{ch}.json")
        if not os.path.exists(f):
            continue
        d = json.load(open(f, encoding="utf-8"))
        meta.append((ch, d["meta"]))
        for k, a in (d["output"] or {}).items():
            run[int(k[1:])] = (a, ch)
    if not meta:
        continue
    both = [q for q in K if q in run]
    n = collections.Counter()
    wrong, found, missed, invented = [], [], [], []
    ev_key = ev_found = ev_run = ev_extra = 0
    for q in both:
        ka, ra = K[q][0], run[q][0]
        start = ka.get("answer_2023")
        for d_, ans in answers_of(ka).items():
            n["cells"] += 1
            got = answers_of(ra).get(d_)
            if got == ans:
                n["same"] += 1
            else:
                wrong.append(f"q{q} ({K[q][1]}) {d_}: Opus \"{ans}\" · {WHO} \"{got}\"")
            n["impl_same"] += impl_of(ra).get(d_) == impl_of(ka).get(d_)
            n["baseline"] += (ans == start) if STEP == "forward" else 0
        km, rm = moved(ka), moved(ra, start)
        if km:
            (found if answers_of(ra) == answers_of(ka) else missed).append(q)
        elif rm:
            invented.append(q)
        ck = "change_2023_2026" if STEP == "forward" else "change_2000_2020"
        n["scale_same"] += ra.get(ck) == ka.get(ck)
        kev, rev = ka.get("events") or [], ra.get("events") or []
        ev_key += len(kev); ev_run += len(rev)
        ev_found += sum(any(same_event(e, x) for x in rev) for e in kev)
        ev_extra += sum(not any(same_event(e, x) for x in kev) for e in rev)
    failed = [ch for ch, m in meta if m.get("error")]
    secs = sum(m.get("seconds") or 0 for _, m in meta)
    cost = sum(m.get("cost_usd") or 0 for _, m in meta)
    p(f"## {slug.title()}")
    p()
    p(f"- Chunks run: {len(meta)} of {len(CHUNKS)}" + (f"; no answer from {', '.join(failed)}" if failed else "") + f". Indicators graded: {len(both)} (Opus answered {len(K)}).")
    p(f"- Same protection answer as Opus: **{pct(n['same'], n['cells'])}**" + (f". Keeping every 2023 answer unchanged would score {pct(n['baseline'], n['cells'])}." if STEP == "forward" else " (four dates per indicator)."))
    moved_all = found + missed
    p(f"- Answers Opus has changing: {len(moved_all)} (q{', q'.join(map(str, moved_all)) or '—'}). {WHO} has the same change for **{len(found)}**" + (f", not for q{', q'.join(map(str, missed))}" if missed else "") + ".")
    p(f"- Changes {WHO} has where Opus has none: **{len(invented)}**" + (f" (q{', q'.join(map(str, invented))})" if invented else "") + ".")
    p(f"- Same implementation rating: {pct(n['impl_same'], n['cells'])}. Same value on the instrument's change scale: {pct(n['scale_same'], len(both))}.")
    p(f"- Dated events (amendments, repeals, rulings) Opus recorded: {ev_key}; {WHO} recorded an event with the same law number or month for **{pct(ev_found, ev_key)}**. {WHO} recorded {ev_run} events, {ev_extra} with no counterpart in Opus's.")
    p(f"- Time: {round(secs / 60)} min" + (f", ${cost:.2f} at API prices" if cost else ", $0") + f". Opus alone on all {len(CHUNKS)} chunks: ${kcost:.2f}, {round(kmin)} min.")
    if not OPUS_RUN:
        p(f"- Searches {sum(m.get('searches') or 0 for _, m in meta)}, pages read {sum(m.get('reads') or 0 for _, m in meta)}, submits sent back {sum(m.get('rejected') or 0 for _, m in meta)}.")
    else:
        thin = [q for q in both if run[q][0].get("packet") == "thin"]
        p(f"- Opus called the packet thin for {len(thin)} of {len(both)}" + (f" (q{', q'.join(map(str, thin))})" if thin else "") + ".")
    if wrong:
        p()
        p("Different answers:")
        for w in wrong:
            p(f"- {w}")
    p()
    for k_ in ("same", "cells", "impl_same"):
        tot[k_] += n[k_]
    tot["found"] += len(found); tot["moved"] += len(moved_all); tot["invented"] += len(invented); tot["evk"] += ev_key; tot["evf"] += ev_found
    tot["secs"] += secs; tot["cost"] += cost; tot["kcost"] += kcost

if tot["cells"]:
    p("## Together")
    p()
    p(f"Same answer {pct(tot['same'], tot['cells'])}; Opus's changes found {tot['found']} of {tot['moved']}; changes invented {tot['invented']}; Opus's events found {pct(tot['evf'], tot['evk'])}; "
      f"{round(tot['secs'] / 60)} min, ${tot['cost']:.2f} against ${tot['kcost']:.2f} for Opus alone.")
    out = os.path.join(HERE, f"REPORT-{STEP}{'-' + TAG if TAG else ''}.md")
    open(out, "w", encoding="utf-8").write("\n".join(lines) + "\n")
    print(f"\nwrote {os.path.relpath(out, D)}")
else:
    print("no results yet in", RESULTS)
