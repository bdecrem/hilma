#!/usr/bin/env python3
"""Grade the Inkmini test (OLA-601) from ink/results/. Reads the database, writes nothing to it.

    python3 ink/grade.py [--tag high]     # results in ink/results[-<tag>]; writes ink/REPORT[-<tag>].md and a CSV

code:    Inkmini's answers for Chile and Argentina against the MRD's own hand coding of 2023, plus what a script can check
         of its citations (was the page opened, are the quoted words on it), and a know-nothing baseline (the most common
         answer among the other coded countries).
sources: Inkmini's source check of Costa Rica's dossier against Sonnet 5.5's on the same answers.
"""
import collections, csv, json, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
D = os.path.dirname(HERE)
sys.path.insert(0, D)
import compile as C          # noqa: E402
import history as H          # noqa: E402
import audit as A            # noqa: E402

TAG = sys.argv[sys.argv.index("--tag") + 1] if "--tag" in sys.argv else ""
RESULTS = os.path.join(HERE, "results" + (f"-{TAG}" if TAG else ""))
Q = C.Q
WHO = {"opus": "Opus", "sonnet": "Sonnet", "packet": "Opus on Inkmini's packets"}.get(TAG, "Inkmini")
CHUNKS = C.CODEBOOK["chunks"]
out_lines = []


def p(s=""):
    print(s); out_lines.append(s)


def load(name):
    f = os.path.join(RESULTS, name + ".json")
    return json.load(open(f, encoding="utf-8")) if os.path.exists(f) else None


def pct(a, b):
    return f"{a} of {b} ({round(100 * a / b)}%)" if b else "0 of 0"


def squash(s):
    return re.sub(r"\s+", " ", re.sub(r"[^\w\s]", " ", C.fold(s or ""))).strip()


def quote_on_page(quote, text):
    """yes: the words are there; partly: most of them; no."""
    q, t = squash(quote.replace("...", " ").replace("…", " ")), squash(text)
    if len(q) < 25:
        return "too_short"
    if q in t or q[:90] in t:
        return "yes"
    w = q.split()
    sh = [" ".join(w[i:i + 5]) for i in range(0, max(1, len(w) - 4))]
    hit = sum(1 for s in sh if s in t)
    return "yes" if hit >= 0.8 * len(sh) else "partly" if hit >= 0.4 * len(sh) else "no"


def law_ids(text):
    """Numbers of laws and decrees in a text: '21.325', '25871', '616/2010' -> {'21325', '25871', '616/2010'}."""
    ids = set()
    for m in re.finditer(r"(?:ley|law|decreto|decree|d\.?l\.?|dnu|d\.?s\.?|act)\s*(?:n[°ºo.]*\s*)?(?:no\.?\s*)?(\d{1,3}(?:[.,]\d{3})+|\d{2,6})(?:/(\d{4}))?", C.fold(text or "")):
        n = re.sub(r"[.,]", "", m.group(1))
        ids.add(n + ("/" + m.group(2) if m.group(2) else ""))
        ids.add(n)
    if re.search(r"constituci|constitution", C.fold(text or "")):
        ids.add("constitution")
    return ids


def grade_code(slug):
    c = H.MRD_COUNTRIES[slug]
    allq = [q for ch in CHUNKS for q in ch["questions"]]
    ans, cit, _ = H.load_rows(c, allq, None)
    human, missing = H.starting_answers(c, allq, ans, cit, year=2023)
    human = {h["question_id"]: h for h in human}
    rows, secs, toks, failed, done_chunks, cost, thin = [], 0, 0, [], 0, 0.0, {}
    m = load(f"code-{slug}-map")
    if m:
        secs += m["meta"]["seconds"]; toks += m["meta"]["out_tokens"]; cost += m["meta"].get("cost_usd") or 0
    for ch in CHUNKS:
        d = load(f"code-{slug}-{ch['key']}")
        if not d:
            continue
        secs += d["meta"]["seconds"]; toks += d["meta"]["out_tokens"]; cost += d["meta"].get("cost_usd") or 0
        if TAG == "packet":           # the pages are the ones Inkmini opened
            ink = json.load(open(os.path.join(HERE, "results", f"code-{slug}-{ch['key']}.json"), encoding="utf-8"))
            d["opened"] = ink["opened"]
        if d["output"] is None:
            failed.append(f"{ch['key']} ({d['meta'].get('error')})"); continue
        done_chunks += 1
        opened = {A.norm_url(o["url"]) for o in d["opened"]}
        for qid in ch["questions"]:
            a, h = d["output"].get(f"q{qid}"), human.get(qid)
            if not a or not h:
                continue
            q = Q[str(qid)]
            score = {o["answer"]: o["score"] for o in q["options"]}
            ex = [e["answer"] for e in q["examples"] if e["iso"] != c["iso"]]
            base = collections.Counter(ex).most_common(1)[0][0] if ex else None
            hs, ms = score.get(h["answer"]), score.get(a["answer"])
            src = a.get("sources") or []
            if a.get("packet"):
                thin[qid] = a["packet"] == "thin"
            n_url = n_open = n_quote = n_quote_yes = n_quote_part = n_else = 0
            for s in src:
                if not s.get("url"):
                    continue
                n_url += 1
                if A.norm_url(s["url"]) in opened:
                    n_open += 1
                if s.get("quote_original"):
                    n_quote += 1
                    try:
                        v = quote_on_page(s["quote_original"], C.cached_fetch(s["url"])["text"])
                    except Exception:
                        v = "no"
                    if v != "yes":          # it often cites the law's main address after reading a section's own page or a PDF copy
                        for o in d["opened"]:
                            try:
                                if quote_on_page(s["quote_original"], C.cached_fetch(o["url"])["text"]) == "yes":
                                    v = "yes"; n_else += 1; break
                            except Exception:
                                pass
                    n_quote_yes += v == "yes"; n_quote_part += v == "partly"
            h_ids = law_ids((h.get("citation") or "") + " " + " ".join(f"{x.get('instrument')} {x.get('article')}" for x in h.get("sources") or []))
            m_ids = law_ids(a.get("citation", "") + " " + " ".join(f"{x.get('instrument')} {x.get('article')}" for x in src))
            rows.append(dict(country=slug, chunk=ch["key"], qid=qid, indicator=q["text"][:70], n_options=len(q["options"]),
                             human=h["answer"], inkmini=a["answer"], same=h["answer"] == a["answer"], human_score=hs, inkmini_score=ms,
                             baseline_same=(base == h["answer"]) if base else None,
                             human_impl=h["implementation"], inkmini_impl=a["implementation"], impl_same=A.impl_same(h["implementation"], a["implementation"]),
                             confidence=a.get("confidence"), sources=len(src), with_url=n_url, opened=n_open, quotes=n_quote, quote_found=n_quote_yes, quote_partly=n_quote_part, quote_on_other_page=n_else,
                             human_laws=len(h_ids), shares_a_law=bool(h_ids & m_ids) if h_ids else None))
    n = len(rows)
    p(f"\n## {c['name']}: coded from scratch, against the MRD's hand coding (2023)\n")
    p(f"- Chunks finished: {done_chunks} of {len(CHUNKS)}; indicators graded: {n} of {len(allq)}; time {round(secs / 60)} min; {toks:,} tokens written." + (f" Failed: {'; '.join(failed)}." if failed else ""))
    if not n:
        return rows
    if cost:
        p(f"- Cost at API prices: ${cost:.2f} for the country (${cost / n:.2f} an answer); it ran on the plan's login.")
    if thin:
        en = [r for r in rows if not thin.get(r["qid"])]; th = [r for r in rows if thin.get(r["qid"])]
        p(f"- Opus called the packet enough for {len(en)} answers ({pct(sum(r['same'] for r in en), len(en))} right) and thin for {len(th)} ({pct(sum(r['same'] for r in th), len(th))} right).")
    same = sum(r["same"] for r in rows)
    p(f"- **Protection answer the same as the human coders: {pct(same, n)}.** A know-nothing baseline (the most common answer among the other coded countries): {pct(sum(bool(r['baseline_same']) for r in rows), n)}.")
    for k in sorted({r["n_options"] for r in rows}):
        rs = [r for r in rows if r["n_options"] == k]
        p(f"  - indicators with {k} options: {pct(sum(r['same'] for r in rs), len(rs))}")
    diff = [r for r in rows if not r["same"] and r["human_score"] is not None and r["inkmini_score"] is not None]
    more = sum(1 for r in diff if r["inkmini_score"] > r["human_score"]); less = sum(1 for r in diff if r["inkmini_score"] < r["human_score"])
    p(f"  - where it differs: {WHO} more generous to the country in {more}, stricter in {less}; mean distance over all indicators {sum(abs(r['inkmini_score'] - r['human_score']) for r in rows if r['human_score'] is not None and r['inkmini_score'] is not None) / n:.1f} points of 100.")
    p(f"- Implementation rating within half a step of the humans': {pct(sum(r['impl_same'] for r in rows), n)}; both answers right together: {pct(sum(r['same'] and r['impl_same'] for r in rows), n)}.")
    for conf in ("high", "medium", "low"):
        rs = [r for r in rows if r["confidence"] == conf]
        if rs:
            p(f"  - when {WHO} said confidence {conf}: {pct(sum(r['same'] for r in rs), len(rs))} right")
    S = lambda k: sum(r[k] for r in rows)
    p(f"- Its citations, checked by script: {S('sources')} legal sources; with a URL {pct(S('with_url'), S('sources'))}; the page was opened in that session {pct(S('opened'), S('with_url'))}; "
      f"the quoted original words are on a page it read: fully {pct(S('quote_found'), S('quotes'))} ({S('quote_on_other_page')} of them on another page of that session than the one cited), partly {S('quote_partly')}, not found {S('quotes') - S('quote_found') - S('quote_partly')}.")
    none = sum(1 for r in rows if r["sources"] == 0)
    p(f"  - indicators with no legal source at all: {none}; indicators where every quote was found: {pct(sum(1 for r in rows if r['quotes'] and r['quote_found'] == r['quotes']), n)}.")
    hl = [r for r in rows if r["shares_a_law"] is not None]
    p(f"- Cites at least one of the same laws as the human coders (by law number): {pct(sum(r['shares_a_law'] for r in hl), len(hl))}.")
    p("\n| chunk | same answer | implementation | quotes found |\n|---|---|---|---|")
    for ch in CHUNKS:
        rs = [r for r in rows if r["chunk"] == ch["key"]]
        if rs:
            p(f"| {ch['label']} | {sum(r['same'] for r in rs)}/{len(rs)} | {sum(r['impl_same'] for r in rs)}/{len(rs)} | {sum(r['quote_found'] for r in rs)}/{sum(r['quotes'] for r in rs)} |")
    p("\nWhere it differs from the human coders:\n")
    for r in rows:
        if not r["same"]:
            p(f"- q{r['qid']} {r['indicator']}: humans \"{r['human'][:70]}\", {WHO} \"{r['inkmini'][:70]}\" ({r['confidence']})")
    return rows


def grade_sources(slug):
    c = C.COUNTRIES[slug]
    R = A.rows(c)
    log = A.read_log(c)
    L = collections.Counter(); E = collections.Counter(); V = collections.Counter()
    secs = toks = n_ind = done = 0; failed = []; detail = []
    for ch in CHUNKS:
        d = load(f"sources-{slug}-{ch['key']}")
        if not d:
            continue
        secs += d["meta"]["seconds"]; toks += d["meta"]["out_tokens"]
        if d["output"] is None:
            failed.append(f"{ch['key']} ({d['meta'].get('error')})"); continue
        done += 1
        got = {x["question_id"]: x for x in d["output"]["checks"]}
        for qid in ch["questions"]:
            r = R.get(qid); mine = got.get(qid)
            ref = r and r.get("source_check")
            if not (r and mine and ref):
                continue
            n_ind += 1
            rl = {x["n"]: x for x in ref.get("legal", [])}; re_ = {x["n"]: x for x in ref.get("evidence", [])}
            for x in mine.get("legal", []):
                y = rl.get(x["n"])
                if not y:
                    continue
                L["n"] += 1
                L["page_is"] += x["page_is"] == y["page_is"]
                L["quote"] += x["quote_found"] == y["quote_found"]
                L["quote_loose"] += (x["quote_found"] in ("yes", "partly")) == (y["quote_found"] in ("yes", "partly"))
                L["opened"] += bool(x.get("opened")) == bool(y.get("opened"))
                if y["quote_found"] == "no" or y["page_is"] in ("secondary_account", "unrelated"):
                    L["ref_bad"] += 1
                    L["ref_bad_caught"] += x["quote_found"] == "no" or x["page_is"] in ("secondary_account", "unrelated", "unreadable")
            for x in mine.get("evidence", []):
                y = re_.get(x["n"])
                if not y:
                    continue
                E["n"] += 1
                E["shows"] += x["shows"] == y["shows"]
                E["supports"] += x["supports_claim"] == y["supports_claim"]
                E["supports_loose"] += (x["supports_claim"] in ("yes", "partly")) == (y["supports_claim"] in ("yes", "partly"))
            ok, fails, _ = A.judge_sources(r["original"], json.loads(json.dumps(mine)), log, {ch["key"]})
            V[(bool(ref.get("pass")), ok)] += 1
            if bool(ref.get("pass")) != ok:
                detail.append(f"- q{qid} {Q[str(qid)]['text'][:60]}: Sonnet {'pass' if ref.get('pass') else 'FAIL'} ({'; '.join(ref.get('failures', []))[:160]}), Inkmini {'pass' if ok else 'FAIL'} ({'; '.join(fails)[:160]})")
    p(f"\n## {c['name']}: the source check, against Sonnet 5.5's on the same answers\n")
    p(f"- Chunks finished: {done} of {len(CHUNKS)}; indicators compared: {n_ind}; time {round(secs / 60)} min; {toks:,} tokens written." + (f" Failed: {'; '.join(failed)}." if failed else ""))
    if not n_ind:
        return
    p(f"- Legal sources ({L['n']}): same call on what the page is {pct(L['page_is'], L['n'])}; same call on whether the quote is there {pct(L['quote'], L['n'])} (counting yes and partly as one: {pct(L['quote_loose'], L['n'])}).")
    p(f"  - of the {L['ref_bad']} sources Sonnet found wrong (quote not there, or a secondary account), Inkmini also flagged {pct(L['ref_bad_caught'], L['ref_bad'])}.")
    p(f"- Evidence sources ({E['n']}): same call on practice or law only {pct(E['shows'], E['n'])}; same call on whether it supports the claim {pct(E['supports'], E['n'])} (yes and partly as one: {pct(E['supports_loose'], E['n'])}).")
    both_pass, both_fail = V[(True, True)], V[(False, False)]
    p(f"- **The verdict per answer (the script's pass or fail on each check): the same for {pct(both_pass + both_fail, n_ind)}.** Both pass {both_pass}, both fail {both_fail}; Sonnet fails and Inkmini passes {V[(False, True)]} (a miss); Sonnet passes and Inkmini fails {V[(True, False)]} (a false alarm).")
    if detail:
        p("\nWhere the verdicts differ:\n"); [p(x) for x in detail]


def main():
    p(f"# The Inkmini test{' (' + TAG + ')' if TAG else ''}: results\n")
    p("Inkling 2 Mini on the Mac Studio, OLA-601. Written by `ink/grade.py` from `" + os.path.relpath(RESULTS, D) + "/`.")
    rows = []
    for slug in ("chile", "argentina"):
        if TAG and not any(f.startswith(f"code-{slug}-") for f in os.listdir(RESULTS)):
            continue
        rows += grade_code(slug)
    if not TAG:
        grade_sources("costa_rica")
    name = "REPORT" + (f"-{TAG}" if TAG else "")
    open(os.path.join(HERE, name + ".md"), "w", encoding="utf-8").write("\n".join(out_lines) + "\n")
    if rows:
        with open(os.path.join(HERE, name + ".csv"), "w", newline="", encoding="utf-8") as f:
            w = csv.DictWriter(f, fieldnames=list(rows[0])); w.writeheader(); w.writerows(rows)


if __name__ == "__main__":
    main()
