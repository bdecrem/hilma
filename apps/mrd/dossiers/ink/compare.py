#!/usr/bin/env python3
"""Chile four ways, question by question (OLA-601): Inkmini alone, Opus alone, Opus on Inkmini's packets, the human coders.

    python3 ink/compare.py [chile]      # writes ink/COMPARE.md

Besides right and wrong and the cost, it asks where a packet falls short, with Opus's own run as the measure:
search: for how many questions did Opus rest on a law Inkmini never cited (by law number);
read:   of the words Opus itself quoted as decisive, how many are inside the passages Inkmini handed over.
"""
import json, os, sys
HERE = os.path.dirname(os.path.abspath(__file__)); D = os.path.dirname(HERE); sys.path.insert(0, D); sys.path.insert(0, HERE)
import compile as C, history as H, audit as A      # noqa: E402
import grade as G, ink as I                          # noqa: E402

slug = sys.argv[1] if len(sys.argv) > 1 else "chile"
c = H.MRD_COUNTRIES[slug]
CH = C.CODEBOOK["chunks"]; allq = [q for ch in CH for q in ch["questions"]]
ans, cit, _ = H.load_rows(c, allq, None)
human = {h["question_id"]: h for h in H.starting_answers(c, allq, ans, cit, year=2023)[0]}
RUNS = [("results", "Inkmini alone"), ("results-high", "Inkmini alone, more thinking"), ("results-opus", "Opus alone"), ("results-packet", "Opus on Inkmini's packets")]
out = []
def p(s=""): print(s); out.append(s)
def load(folder, key):
    f = os.path.join(HERE, folder, f"code-{slug}-{key}.json")
    return json.load(open(f, encoding="utf-8")) if os.path.exists(f) else None

data, tot = {}, {}
for folder, label in RUNS:
    t = dict(n=0, same=0, impl=0, cost=0.0, secs=0, have=False)
    for key in ["map"] + [ch["key"] for ch in CH]:
        d = load(folder, key)
        if not d: continue
        t["have"] = True; t["cost"] += d["meta"].get("cost_usd") or 0; t["secs"] += d["meta"].get("seconds") or 0
        if key == "map" or d["output"] is None: continue
        for k, a in d["output"].items():
            qid = int(k[1:]); h = human.get(qid)
            if not h: continue
            data.setdefault(qid, {})[folder] = a
            t["n"] += 1; t["same"] += a["answer"] == h["answer"]; t["impl"] += A.impl_same(h["implementation"], a["implementation"])
    tot[folder] = t

p(f"# {c['name']}: Inkmini, Opus, and Opus on Inkmini's packets\n")
p("OLA-601. Written by `ink/compare.py`. Graded against the MRD's hand coding of 2023. Cost is at API prices (the runs were on the plan's login; Inkmini runs on the Studio).\n")
p("| who | answers the same as the coders | implementation within half a step | cost | minutes of model time |\n|---|---|---|---|---|")
for folder, label in RUNS:
    t = tot[folder]
    if t["have"]:
        p(f"| {label} | {G.pct(t['same'], t['n'])} | {G.pct(t['impl'], t['n'])} | {'$%.2f' % t['cost'] if t['cost'] else 'none (Studio)'} | {round(t['secs'] / 60)} |")

ink, opus, pk = "results", "results-opus", "results-packet"
both = [q for q in allq if q in data and all(f in data[q] for f in (ink, opus, pk))]
if both:
    r = lambda f, q: data[q][f]["answer"] == human[q]["answer"]
    p(f"\n## Question by question ({len(both)} answered by all three)\n")
    p(f"- Opus alone right, packet wrong: {sum(r(opus, q) and not r(pk, q) for q in both)}; packet right, Opus alone wrong: {sum(r(pk, q) and not r(opus, q) for q in both)}; both right {sum(r(opus, q) and r(pk, q) for q in both)}; both wrong {sum(not r(opus, q) and not r(pk, q) for q in both)}.")
    p(f"- Opus alone and the packet give the same answer for {G.pct(sum(data[q][opus]['answer'] == data[q][pk]['answer'] for q in both), len(both))}.")
    p(f"- Inkmini's own wrong answers: {sum(not r(ink, q) for q in both)}; of those the packet run corrected {sum(not r(ink, q) and r(pk, q) for q in both)}. Inkmini right and the packet run wrong: {sum(r(ink, q) and not r(pk, q) for q in both)}.")
    thin = [q for q in both if data[q][pk].get("packet") == "thin"]
    p(f"- Opus called the packet thin for {len(thin)}; among the {sum(not r(pk, q) for q in both)} packet answers that are wrong, {sum(not r(pk, q) for q in thin)} were marked thin.")

    # search and read, with Opus's own run as the measure
    miss_law, n_q, covered, law_found_not_passage, law_missing = [], 0, 0, 0, 0
    texts = {}
    for ch in CH:
        try: texts.update({q: I.packet(slug, ch)[0] for q in ch["questions"]})
        except SystemExit: pass
    chunk_text = {q: texts.get(q, "") for q in both}       # the whole chunk's packet: Opus saw all of it
    n_quotes = 0
    for q in both:
        o_src = data[q][opus].get("sources") or []; i_src = data[q][ink].get("sources") or []
        ids = lambda S: G.law_ids(" ".join(f"{x.get('instrument')} {x.get('article')}" for x in S))
        o_ids, i_ids = ids(o_src), ids(i_src)
        if o_ids:
            n_q += 1
            if not (o_ids & i_ids): miss_law.append(q)
        for sx in o_src:
            if not sx.get("quote_original"): continue
            n_quotes += 1
            if G.quote_on_page(sx["quote_original"], chunk_text[q]) == "yes": covered += 1
            elif G.law_ids(f"{sx.get('instrument')}") & i_ids: law_found_not_passage += 1
            else: law_missing += 1
    p("\n## Where a packet falls short, with Opus's own run as the measure\n")
    p(f"- **Search.** Questions where none of the laws Opus rested on was cited by Inkmini: {len(miss_law)} of {n_q}" + (f" (q{', q'.join(map(str, miss_law))}; the packet run got {sum(r(pk, q) for q in miss_law)} of them right, Opus alone {sum(r(opus, q) for q in miss_law)})." if miss_law else "."))
    p(f"- **Read.** Opus quoted {n_quotes} passages as decisive. Inside the packet's text: {G.pct(covered, n_quotes)}. Not inside, though Inkmini cited that law: {law_found_not_passage} (it read the law and handed over another part). Not inside and the law not cited: {law_missing}.")
    p("\n| q | indicator | coders | Inkmini | Opus alone | Opus on packet | packet |\n|---|---|---|---|---|---|---|")
    mark = lambda f, q: ("✓ " if r(f, q) else "✗ ") + data[q][f]["answer"][:38]
    for q in both:
        if not (r(ink, q) and r(opus, q) and r(pk, q)):
            p(f"| {q} | {C.Q[str(q)]['text'][:48]} | {human[q]['answer'][:38]} | {mark(ink, q)} | {mark(opus, q)} | {mark(pk, q)} | {data[q][pk].get('packet')} |")
open(os.path.join(HERE, "COMPARE.md"), "w", encoding="utf-8").write("\n".join(out) + "\n")
