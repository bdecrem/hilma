"""The six-version test (../../TEST-STEPS-2026-12-15.md): cheap / medium / expensive checking, each on research done with
Inkling (Opus deciding from Inkmini's packet) and on research done by Claude alone (Opus), for Chile and Argentina, three jobs.

The research already exists as files (Dec 3 to 8 and Nov 20); this file builds the CHECK jobs over it, reads their results,
decides each version's final answers and grades them. It never touches a database.

    python3 test6/test6.py emit <country> <job> <research> <check> <out.json> [--only k1,k2]
        job: dossier | update | backcheck     research: ink | claude     check: quotes | readerA | readerB | redo
    python3 test6/test6.py status                      # which check runs exist, per country / job / research
    python3 test6/test6.py grade [--md]                # the six versions side by side; --md rewrites the results in the steps file

The checks, shared by the three plans (each plan reads only the parts it pays for):
    quotes   Sonnet 5.5 low, read only: every cited page opened, is the quoted text there
    readerA  Opus 5.5 high, web: a second reader tries to prove each answer wrong and gives its own
    readerB  Opus 5.5 high, web: a second, independent reader (the expensive plan only)
    redo     Fable 5.2 high, web: answers that failed the quotes or a reader are coded again
Cheap:     quotes on all; reader A counted only on the answers that change (dossier: the low-confidence ones); no redo;
           a failed check goes to people.
Medium:    quotes and reader A on all; what fails is redone; a redo the reader still disputes goes to people.
Expensive: quotes, reader A and reader B on all; what fails either is redone; a redo either reader disputes goes to people;
           a changed answer goes to a lawyer (not available in this test: counted, not done).
"""
import glob, json, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
D = os.path.dirname(HERE)
sys.path.insert(0, D); sys.path.insert(0, os.path.join(D, "ink"))
os.environ.setdefault("MRD_SUPABASE_URL", "http://unused.invalid"); os.environ.setdefault("MRD_SUPABASE_SERVICE_KEY", "unused")
import compile as C          # noqa: E402
import history as H          # noqa: E402
import ink as I              # noqa: E402

Q = C.Q
CHUNKS = C.CODEBOOK["chunks"]
RESULTS = os.path.join(HERE, "results")
JOBS = ["dossier", "update", "backcheck"]
# codebook.py's SHIFT (importing it rebuilds the codebook): the MRD's stored question ids from 73 on hold another question's text
SHIFT = {73: 137, 75: 73, 77: 75, 79: 77, 81: 79, 83: 81, 85: 83, 87: 85, 89: 87, 91: 89, 93: 91, 95: 93,
         97: 131, 99: 135, 101: 95, 103: 97, 105: 99, 107: 101, 109: 103, 113: 109, 115: 111, 117: 113,
         119: 115, 121: 133, 123: 117, 125: 119, 127: 123, 129: 125, 131: 127}
RESEARCH = ["ink", "claude"]
CHECKS = {"quotes": ("claude-sonnet-5-5", "low"), "readerA": ("claude-opus-5-5", "high"), "readerB": ("claude-opus-5-5", "high"),
          "redo": ("claude-fable-5-2", "high")}
DATES = {"dossier": ["current"], "update": ["2026-01-01"], "backcheck": H.BACK2000_DATES}
STEP = {"dossier": "code", "update": "forward", "backcheck": "back2000"}
UNCHANGED = ("neither the right protection nor the implementation level", "There have been no right protections neither")


# ---------- the research: the answers each version starts from ----------
def research_file(country, job, research, key):
    if research == "ink":
        sub = {"dossier": "results-packet", "update": "results-fwd-packet", "backcheck": "results-back-packet"}[job]
        f = os.path.join(D, "ink", sub, f"{STEP[job]}-{country}-{key}.json")
        return f if os.path.exists(f) else None
    if job == "dossier":
        f = os.path.join(D, "ink", "results-opus", f"code-{country}-{key}.json")
        return f if os.path.exists(f) else None
    step = {"update": "forward", "backcheck": "back2000"}[job]
    fs = sorted(glob.glob(os.path.join(D, "cost", "results", f"*-{country}-{step}-{key}-opus-5-5-high.json")))
    fs = [f for f in fs if (json.load(open(f, encoding="utf-8")).get("output") or {}).get("answers")]
    return fs[-1] if fs else None


def answers(country, job, research, key):
    """{qid: answer dict} as the researcher gave it, or None when that research does not exist."""
    f = research_file(country, job, research, key)
    if not f:
        return None
    o = json.load(open(f, encoding="utf-8")).get("output")
    if not o:
        return None
    rows = o["answers"] if "answers" in o else list(o.values())
    return {a["question_id"]: a for a in rows}


def research_cost(country, job, research, key):
    f = research_file(country, job, research, key)
    if not f:
        return None
    d = json.load(open(f, encoding="utf-8"))
    if "tokens" in d:
        return (d.get("tokens") or {}).get("totals", {}).get("cost_usd")
    return (d.get("meta") or {}).get("cost_usd")


def refs(country, job, key, qid):
    """For an Inkling-packet answer: what its L / E / P references point at (URL and the researcher's quoted words)."""
    step = STEP[job]
    try:
        d = json.load(open(os.path.join(D, "ink", "results", f"{step}-{country}-{key}.json"), encoding="utf-8"))
    except FileNotFoundError:
        return []
    a = (d.get("output") or {}).get(f"q{qid}") or {}
    out = []
    if job == "dossier":
        for n, s in enumerate(a.get("sources") or [], 1):
            out.append(f"L{n} = {s.get('instrument')}, {s.get('article')} · {s.get('url') or 'no URL'} · quoted: \"{(s.get('quote_original') or s.get('quote') or '')[:400]}\"")
        for n, e in enumerate(a.get("evidence_sources") or [], 1):
            out.append(f"E{n} = {e.get('title')} ({e.get('year')}) · {e.get('url') or 'no URL'}")
    else:
        for n, e in enumerate(a.get("events") or [], 1):
            out.append(f"E{n} = {e.get('date')} {e.get('kind')} · {e.get('instrument')}, {e.get('article')} · {e.get('url') or 'no URL'} · quoted: \"{(e.get('passage') or '')[:400]}\"")
        try:
            reads = I._reads(country, key, step)
            out += [f"P{i + 1} = {u}" for i, u in enumerate(reads)]
        except FileNotFoundError:
            pass
    return out


def is_changed(job, a):
    if job == "dossier":
        return a.get("confidence") == "low"
    if job == "update":
        ch = a.get("change_2023_2026") or ""
        if "answer_2023" in a and a.get("answer_2023") != a.get("answer_2026"):
            return True
        return not any(u in ch for u in UNCHANGED)
    dates = [x.get("answer") for x in a.get("answers_by_date") or []]
    return len(set(dates)) > 1 or bool(re.search(r"\b(gained|lost|not the same|but there is now|no such protection now)\b", a.get("change_2000_2020") or ""))


def final_answers(job, a):
    """{date: protection answer} of a research answer."""
    if job == "dossier":
        return {"current": a.get("answer")}
    if job == "update":
        return {"2026-01-01": a.get("answer_2026")}
    return {x.get("date"): x.get("answer") for x in a.get("answers_by_date") or []}


# ---------- the check prompts ----------
def block(country, job, research, key, a):
    s = json.dumps(a, ensure_ascii=False, indent=1)
    if len(s) > 14000:
        s = s[:14000] + "\n... [cut]"
    b = [f"### q{a['question_id']}", s]
    if research == "ink":
        r = refs(country, job, key, a["question_id"])
        if r:
            b.append("What its references (L1, E1, P1, ...) point at, from the researcher's notes:\n" + "\n".join(r))
    return "\n".join(b)


WHAT = {"dossier": "the answer as of today (the current law), with its implementation rating",
        "update": "the answer as of 1 January 2026 (and what changed since 1 January 2023), with its implementation rating",
        "backcheck": "the answers as of 1 January 2000, 2005, 2010 and 2015, with their implementation ratings"}


def quotes_job(c, job, items):
    qids = [a["question_id"] for a, _ in items]
    system = f"""You are checking the sources of answers about migrants' rights in {c['name']} (legal language: {c['lang']}). Another coder wrote each answer below, as JSON, with the sources it relied on (URLs, quoted words; for some, references like L1, E2 or P3 are resolved under the answer). Your job is narrow: open the cited pages and report whether the quoted or described text is really there. You do not judge whether the answers are right.

For each answer: take every legal source and dated event it rests on that has a URL (at most 6 per answer, the decisive ones first). Open each with `read`; quotes are often translations, so search with `find` for the article number in {c['lang']} or for distinctive original words, several terms at once separated by ' | '. Say whether the page is the text itself (the law, decree or judgment, on any site) or someone's account of it, and whether the quoted or described words are at the cited article. One read with several `find` terms covers several articles of one act; a URL cited under several answers needs opening once.

An answer fails when a source it rests on is not the text itself (a press or NGO account of a law or ruling), when the quoted words are not there, or when its decisive source has no URL or cannot be opened and nothing else cited carries the answer. Answer with the JSON (the schema is enforced), one entry per answer.

The answers
""" + "\n\n".join(b for _, b in items)
    schema = {"type": "object", "additionalProperties": False, "required": ["checks"], "properties": {"checks": {"type": "array", "items": {
        "type": "object", "additionalProperties": False, "required": ["question_id", "sources", "verdict", "failures"], "properties": {
            "question_id": {"type": "integer"},
            "sources": {"type": "array", "items": {"type": "object", "additionalProperties": False, "required": ["ref", "url", "opened", "page_is", "quote_found", "note"], "properties": {
                "ref": {"type": "string"}, "url": {"type": "string"}, "opened": {"type": "boolean"},
                "page_is": {"type": "string", "enum": ["the_text_itself", "official_summary", "secondary_account", "unrelated", "unreadable", "no_url"]},
                "quote_found": {"type": "string", "enum": ["yes", "partly", "no", "not_checked"]},
                "note": {"type": ["string", "null"]}}}},
            "verdict": {"type": "string", "enum": ["pass", "fail"]},
            "failures": {"type": "array", "items": {"type": "string"}, "description": "one line each; empty on pass"}}}}}}
    return {"system": system, "user": f"Check the sources of q{', q'.join(map(str, qids))} and answer with the JSON.", "schema": schema,
            "web": False, "max_turns": 120, "qids": qids}


def reader_job(c, job, items, which):
    qids = [a["question_id"] for a, _ in items]
    dates = DATES[job]
    task = f"""Your task: you are the {'second' if which == 'readerA' else 'third'} reader

Another coder answered these indicators for {c['name']}: {WHAT[job]}. Its answers follow as JSON. Nothing is published unless a reader agrees with it, and you are that reader. Assume nothing is right.

For each indicator:
- Read the primary sources yourself with `read`: the article of the law, the regulation, the decision itself{', in the version in force on each date' if job != 'dossier' else ''}. Do not take the coder's word for what a provision says{' or when it changed' if job != 'dossier' else ''}. Look for what would overturn the answer: an amendment or repeal, an exception elsewhere, another instrument, a court decision that reads it differently.
- Protection: "confirmed" only if you read the law and would give the same option{' on every date' if job == 'backcheck' else ''}; "wrong" if you would give a different one; "not_supported" if the sources do not establish it and your own search did not either.
- A court decision carries a Yes only if the decision itself was read and states a general rule.
- Implementation, separately: is the evidence about practice (a regulation is not evidence it is applied) and about the same people? "not_applicable" when the protection answer is the lowest option.
- Give your own answer for {('each date: ' + ', '.join(dates)) if job == 'backcheck' else 'the date asked'} in every case, and say exactly what you read.

Tools: WebSearch (in {c['lang']} and in English) and `read` (`find` with ' | '-separated terms for article numbers). When every indicator is reviewed, answer with the JSON (the schema is enforced).

The coder's answers
""" + "\n\n".join(b for _, b in items)
    system = "\n\n".join([C.method_text(c), C.country_text(c, None), H.indicators_text(c, qids), task])
    opts = sorted({o["answer"] for q in qids for o in Q[str(q)]["options"]})
    schema = {"type": "object", "additionalProperties": False, "required": ["reviews"], "properties": {"reviews": {"type": "array", "items": {
        "type": "object", "additionalProperties": False,
        "required": ["question_id", "verdict", "answers", "implementation_verdict", "reason", "read"], "properties": {
            "question_id": {"type": "integer"},
            "verdict": {"type": "string", "enum": ["confirmed", "wrong", "not_supported"]},
            "answers": {"type": "array", "items": {"type": "object", "additionalProperties": False, "required": ["date", "answer", "implementation"], "properties": {
                "date": {"type": "string", "enum": dates}, "answer": {"type": "string", "enum": opts}, "implementation": {"type": "string", "enum": H.IMPL_OPTS}}}},
            "implementation_verdict": {"type": "string", "enum": ["confirmed", "wrong", "not_supported", "not_applicable"]},
            "reason": {"type": "string", "description": "2-5 sentences: what you read and why the answer stands or falls"},
            "read": {"type": "array", "items": {"type": "string"}, "description": "the URLs you opened for this indicator"}}}}}}
    return {"system": system, "user": f"Review q{', q'.join(map(str, qids))} for {c['name']} and answer with the JSON.", "schema": schema,
            "web": True, "max_turns": 120, "qids": qids}


def redo_job(c, job, items):
    qids = [a["question_id"] for a, _ in items]
    dates = DATES[job]
    task = f"""Your task: code these indicators again

They were coded before and did not hold up: a cited source was not what it was cited as, or a reader disagreed. Each first answer is below as JSON, followed by what the checks found. Reach your own conclusion from the primary sources: {WHAT[job]}. You may keep the answer or change it.
- Read every instrument you rely on in the text itself{', in the version in force on each date' if job != 'dossier' else ''}. There is no limit on how much you read. Official portals first.
- A court decision carries a Yes only if you read the decision itself and it states a general rule.
- Cite only pages you opened with `read` in this session, with the words you rely on.
- Where a reader objected, deal with the objection in the reason.

Tools: WebSearch (in {c['lang']} and in English), `read` (`find` with ' | '-separated terms). Answer with the JSON (the schema is enforced).

The first answers and the checks
""" + "\n\n".join(b for _, b in items)
    system = "\n\n".join([C.method_text(c), C.country_text(c, None), H.indicators_text(c, qids), task])
    opts = sorted({o["answer"] for q in qids for o in Q[str(q)]["options"]})
    schema = {"type": "object", "additionalProperties": False, "required": ["answers"], "properties": {"answers": {"type": "array", "items": {
        "type": "object", "additionalProperties": False, "required": ["question_id", "answers", "reason", "sources", "confidence"], "properties": {
            "question_id": {"type": "integer"},
            "answers": {"type": "array", "items": {"type": "object", "additionalProperties": False, "required": ["date", "answer", "implementation"], "properties": {
                "date": {"type": "string", "enum": dates}, "answer": {"type": "string", "enum": opts}, "implementation": {"type": "string", "enum": H.IMPL_OPTS}}}},
            "reason": {"type": "string"},
            "sources": {"type": "array", "items": {"type": "object", "additionalProperties": False, "required": ["url", "words"], "properties": {
                "url": {"type": "string"}, "words": {"type": "string", "description": "the decisive words, original language"}}}},
            "confidence": {"type": "string", "enum": ["high", "medium", "low"]}}}}}}
    return {"system": system, "user": f"Code q{', q'.join(map(str, qids))} for {c['name']} again and answer with the JSON.", "schema": schema,
            "web": True, "max_turns": 200, "qids": qids}


# ---------- check results ----------
def name(country, job, research, check, key):
    return f"{country}-{job}-{research}-{check}-{key}"


def result(country, job, research, check, key):
    f = os.path.join(RESULTS, name(country, job, research, check, key) + ".json")
    if not os.path.exists(f):
        return None
    return json.load(open(f, encoding="utf-8"))


def by_q(r, field):
    return {x["question_id"]: x for x in ((r or {}).get("output") or {}).get(field, [])}


def quote_fail(qc):
    return qc is not None and qc.get("verdict") == "fail"


def reader_fail(job, a, rv):
    if rv is None:
        return False
    if rv["verdict"] != "confirmed":
        return True
    mine = final_answers(job, a)
    return any(mine.get(x["date"]) not in (None, x["answer"]) for x in rv["answers"])


def redo_reasons(job, a, qc, ra, rb, plan):
    why = []
    if quote_fail(qc):
        why += [f"source check: {f}" for f in qc.get("failures") or ["failed"]]
    for tag, rv in (("reader A", ra), ("reader B", rb if plan == "expensive" else None)):
        if reader_fail(job, a, rv):
            why.append(f"{tag}: {rv['verdict'].replace('_', ' ')}; would answer {json.dumps({x['date']: x['answer'] for x in rv['answers']}, ensure_ascii=False)}. {rv['reason']}")
    return why


def emit(country, job, research, check, path, only=None):
    c = H.MRD_COUNTRIES[country] | {"slug": country}
    jobs = []
    for ch in CHUNKS:
        key = ch["key"]
        if only and key not in only:
            continue
        A = answers(country, job, research, key)
        if not A:
            continue
        if result(country, job, research, check, key) and (result(country, job, research, check, key).get("output") is not None):
            continue
        if check == "redo":
            qa, ra, rb = by_q(result(country, job, research, "quotes", key), "checks"), by_q(result(country, job, research, "readerA", key), "reviews"), by_q(result(country, job, research, "readerB", key), "reviews")
            if not (result(country, job, research, "quotes", key) and result(country, job, research, "readerA", key)):
                continue                   # both checks first
            items = []
            for q, a in A.items():
                why = redo_reasons(job, a, qa.get(q), ra.get(q), rb.get(q), "expensive")
                if why:
                    items.append((a, block(country, job, research, key, a) + "\nWhy it is being coded again:\n" + "\n".join(f"  - {w}" for w in why)))
            if not items:
                continue
            j = redo_job(c, job, items)
        else:
            items = [(a, block(country, job, research, key, a)) for a in A.values()]
            j = quotes_job(c, job, items) if check == "quotes" else reader_job(c, job, items, check)
        j.update(name=name(country, job, research, check, key), key=key, country=country, job=job, research=research, check=check,
                 model=CHECKS[check][0], effort=CHECKS[check][1])
        jobs.append(j)
    json.dump({"jobs": jobs}, open(path, "w", encoding="utf-8"), ensure_ascii=False)
    print(f"{country} {job} {research} {check}: {len(jobs)} jobs, {sum(len(j['qids']) for j in jobs)} answers")


# ---------- the versions and the grade ----------
def cornell(country):
    import csv
    iso = H.MRD_COUNTRIES[country]["iso"]
    out = {}
    for r in csv.DictReader(open(os.path.join(D, "..", "data", "answers.csv"), encoding="utf-8")):
        if r["country_iso"] == iso and r["year"] == "2023" and r["question_type"] == "Protection":
            q = SHIFT.get(int(r["question_id"]), int(r["question_id"]))     # the MRD's stored ids are shifted from 73 on (codebook.py)
            if str(q) in Q:
                out[q] = H.to_option(q, r["answer_text_en"], float(r["subscore"]) if r["subscore"] else None)
    return out


def reference(country, job):
    """The answer key: Cornell's 2023 coding for the dossier; Opus alone's earlier run for the update and the backcheck."""
    if job == "dossier":
        return {(q, "current"): a for q, a in cornell(country).items()}
    out = {}
    for ch in CHUNKS:
        A = answers(country, job, "claude", ch["key"]) or {}
        for q, a in A.items():
            for d, v in final_answers(job, a).items():
                out[(q, d)] = v
    return out


def cost_of(r):
    m = (r or {}).get("meta") or {}
    return m.get("cost_usd") or 0


def version(country, job, research, plan):
    """{'answers': {(q, date): answer}, 'people': n, 'lawyer': n, 'cost': $, 'chunks': n done, 'of': n}."""
    ans, people, lawyer, cost, done, total, research_usd = {}, 0, 0, 0.0, 0, 0, 0.0
    for ch in CHUNKS:
        key = ch["key"]
        A = answers(country, job, research, key)
        if not A:
            continue
        total += 1
        research_usd += research_cost(country, job, research, key) or 0
        rq, rA, rB, rR = (result(country, job, research, k, key) for k in ("quotes", "readerA", "readerB", "redo"))
        need = [rq, rA] + ([rB] if plan == "expensive" else [])
        if any(r is None or r.get("output") is None for r in need):
            continue
        qa, ra, rb, rr = by_q(rq, "checks"), by_q(rA, "reviews"), by_q(rB, "reviews"), by_q(rR, "answers")
        want_redo = plan != "cheap" and any(redo_reasons(job, a, qa.get(q), ra.get(q), rb.get(q), plan) for q, a in A.items())
        if want_redo and (rR is None or rR.get("output") is None):
            continue
        done += 1
        if plan == "cheap":
            share = sum(1 for a in A.values() if is_changed(job, a)) / max(1, len(A))
            cost += cost_of(rq) + cost_of(rA) * share
        else:
            cost += cost_of(rq) + cost_of(rA) + (cost_of(rB) if plan == "expensive" else 0) + (cost_of(rR) if want_redo else 0)
        for q, a in A.items():
            mine = final_answers(job, a)
            if plan == "cheap":
                fail = quote_fail(qa.get(q)) or (is_changed(job, a) and reader_fail(job, a, ra.get(q)))
                people += bool(fail)
                for d, v in mine.items():
                    ans[(q, d)] = v
                continue
            why = redo_reasons(job, a, qa.get(q), ra.get(q), rb.get(q), plan)
            if why and q in rr:
                new = {x["date"]: x["answer"] for x in rr[q]["answers"]}
                disputed = any(reader_fail(job, {**a, **_as(job, new)}, rv) for rv in ([ra.get(q)] + ([rb.get(q)] if plan == "expensive" else [])))
                people += bool(disputed)
                if plan == "expensive" and new != mine:
                    lawyer += 1
                mine = {**mine, **new}
            elif why:
                people += 1
            for d, v in mine.items():
                ans[(q, d)] = v
    return {"answers": ans, "people": people, "lawyer": lawyer, "cost": round(cost + research_usd, 2), "checks_cost": round(cost, 2),
            "chunks": done, "of": total}


def _as(job, new):
    if job == "dossier":
        return {"answer": new.get("current")}
    if job == "update":
        return {"answer_2026": new.get("2026-01-01")}
    return {"answers_by_date": [{"date": d, "answer": v} for d, v in new.items()]}


PLANS = [("cheap", "ink", 1), ("cheap", "claude", 2), ("medium", "ink", 3), ("medium", "claude", 4), ("expensive", "ink", 5), ("expensive", "claude", 6)]
LABEL = {1: "Cheap, with Inkling", 2: "Cheap, Claude only", 3: "Medium, with Inkling", 4: "Medium, Claude only",
         5: "Expensive, with Inkling", 6: "Expensive, Claude only"}


def grade():
    rows = []
    for country in ("chile", "argentina"):
        for job in JOBS:
            ref = reference(country, job)
            for plan, research, n in PLANS:
                v = version(country, job, research, plan)
                same = sum(1 for k, a in v["answers"].items() if k in ref and ref[k] == a)
                graded = sum(1 for k in v["answers"] if k in ref)
                rows.append(dict(country=country, job=job, n=n, label=LABEL[n], done=v["chunks"], of=v["of"], same=same, graded=graded,
                                 people=v["people"], lawyer=v["lawyer"], cost=v["cost"], checks=v["checks_cost"]))
    return rows


def md(rows):
    p = os.path.join(D, "..", "TEST-STEPS-2026-12-15.md")
    s = open(p, encoding="utf-8").read()
    for r in rows:
        head = {"chile": "## Country 1: Chile", "argentina": "## Country 2: Argentina"}[r["country"]]
        sub = {"dossier": "### Dossier", "update": "### Update", "backcheck": "### Backcheck"}[r["job"]]
        i = s.index(head); j = s.index(sub, i)
        line_re = re.compile(r"- \[[ x~]\] " + str(r["n"]) + r" " + re.escape(r["label"]) + r"[^\n]*")
        m = line_re.search(s, j)
        if not m:
            continue
        if r["done"] == 0:
            new = f"- [ ] {r['n']} {r['label']}"
        else:
            vs = "Cornell" if r["job"] == "dossier" else "Opus alone"
            box = "x" if r["done"] == r["of"] else "~"
            new = (f"- [{box}] {r['n']} {r['label']} · {r['done']} of {r['of']} groups · same as {vs}: {r['same']} of {r['graded']}"
                   f" · to people: {r['people']}" + (f" · to a lawyer: {r['lawyer']}" if r["n"] in (5, 6) else "") +
                   f" · ${r['cost']:.0f} (checks ${r['checks']:.0f})")
        s = s[:m.start()] + new + s[m.end():]
    open(p, "w", encoding="utf-8").write(s)


def status():
    for country in ("chile", "argentina"):
        for job in JOBS:
            for research in RESEARCH:
                have = sum(1 for ch in CHUNKS if answers(country, job, research, ch["key"]))
                got = {k: sum(1 for ch in CHUNKS if (result(country, job, research, k, ch["key"]) or {}).get("output") is not None) for k in CHECKS}
                print(f"{country:9} {job:9} {research:6} research {have:2}/18 · " + " · ".join(f"{k} {v}" for k, v in got.items()))


if __name__ == "__main__":
    a = sys.argv[1:]
    if a[0] == "emit":
        only = set(a[a.index("--only") + 1].split(",")) if "--only" in a else None
        emit(a[1], a[2], a[3], a[4], a[5], only)
    elif a[0] == "status":
        status()
    elif a[0] == "grade":
        rows = grade()
        for r in rows:
            print(f"{r['country']:9} {r['job']:9} {r['n']} {r['label']:24} {r['done']:2}/{r['of']:2} same {r['same']}/{r['graded']} people {r['people']} lawyer {r['lawyer']} ${r['cost']}")
        if "--md" in a:
            md(rows)
