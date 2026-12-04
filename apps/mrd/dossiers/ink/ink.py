#!/usr/bin/env python3
"""The Inkmini test (OLA-601, 2026-12-03): can Ola's own model on the Mac Studio do MRD dossier work?

    python3 ink/ink.py code chile [--only labor_c,family] [--effort medium] [--redo]
    python3 ink/ink.py code argentina
    python3 ink/ink.py sources costa_rica [--only labor_c]
    python3 ink/grade.py                       # the numbers, from ink/results/

`code`: Inkmini codes one of the MRD's own countries from scratch, as if it were new: a law map, then
the 18 chunks, with the brief Opus got for the six dossiers (compile.py's texts), a web search and
our page reader. The MRD's people coded Chile and Argentina by hand for 2023, so the model is told
to code the law as it stood on 31 December 2023, and grade.py compares.
`sources`: the source check of audit.py (open every cited page, is the quote at that article) over
Costa Rica's dossier, compared with what Sonnet 5.5 found on the same answers.

Nothing is written to the database. The model runs on the Studio only (127.0.0.1:8080 there, reached
through an ssh tunnel); searches go through the Studio's own Brave key (~/mrd-search.sh there); pages
are read on this machine with compile.py's reader and cache. The MRD's own site and our library are
blocked in search and read: they hold the answers.
"""
import argparse, json, os, re, socket, subprocess, sys, time, urllib.parse, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
D = os.path.dirname(HERE)
sys.path.insert(0, D)
import compile as C          # noqa: E402
import history as H          # noqa: E402

C.DRY = True                 # compile.log prints and writes no row
RESULTS = os.path.join(HERE, "results"); os.makedirs(RESULTS, exist_ok=True)
STUDIO = os.environ.get("INK_STUDIO", "ola@100.100.60.59")
PORT = 18080
SSH = ["ssh", "-o", "ControlMaster=auto", "-o", "ControlPath=~/.ssh/cm-ink-%r@%h", "-o", "ControlPersist=900", "-o", "ConnectTimeout=15", STUDIO]
BLOCKED = ("migrantrightsinitiative.org", "ola.cx", "hilma-nine.vercel.app", "migrantrights.law.cornell.edu")
AS_OF = "31 December 2023"
Q = C.Q
_key = {}


def say(*a):
    print(f"[{time.strftime('%H:%M:%S')}]", *a, flush=True)


# ---------- the model ----------
def tunnel():
    s = socket.socket()
    try:
        s.settimeout(2); s.connect(("127.0.0.1", PORT)); s.close(); return
    except OSError:
        pass
    subprocess.run(["ssh", "-f", "-N", "-o", "ExitOnForwardFailure=yes", "-o", "ServerAliveInterval=30", "-L", f"{PORT}:127.0.0.1:8080", STUDIO], check=True)
    time.sleep(1)


def model_key():
    if "k" not in _key:
        _key["k"] = subprocess.run(SSH + ["cat ~/.ola/model-key"], capture_output=True, text=True, check=True).stdout.strip()
    return _key["k"]


def chat(messages, tools, effort, max_tokens=24000):
    body = {"model": "inkling", "messages": messages, "tools": tools, "max_tokens": max_tokens, "reasoning_effort": effort}
    last = None
    for attempt in range(4):
        try:
            tunnel()
            req = urllib.request.Request(f"http://127.0.0.1:{PORT}/v1/chat/completions", data=json.dumps(body).encode(),
                                         headers={"authorization": f"Bearer {model_key()}", "content-type": "application/json"})
            with urllib.request.urlopen(req, timeout=2700) as r:
                return json.loads(r.read())
        except Exception as e:          # the tunnel dropped, the server was busy with a swap
            last = e
            detail = ""
            if hasattr(e, "read"):
                try: detail = e.read().decode()[:300]
                except Exception: pass
            say(f"model call failed ({type(e).__name__}: {e} {detail}); try {attempt + 1} of 4")
            time.sleep(20 * (attempt + 1))
    raise RuntimeError(f"the model did not answer: {last}")


# ---------- the tools ----------
def blocked(url):
    host = urllib.parse.urlsplit(url).netloc.lower()
    return any(host == b or host.endswith("." + b) for b in BLOCKED)


def do_search(q):
    r = subprocess.run(SSH + ["~/mrd-search.sh"], input=q[:300], capture_output=True, text=True, timeout=60)
    try:
        res = (json.loads(r.stdout).get("web") or {}).get("results") or []
    except Exception:
        return f"The search failed ({r.stdout[:120]!r}). Try once more or use `read` on a portal."
    res = [x for x in res if not blocked(x.get("url", ""))][:8]
    if not res:
        return "No results."
    strip = lambda s: re.sub(r"\s+", " ", re.sub("<[^>]+>", "", s or "")).strip()
    return "\n".join(f"{i + 1}. {strip(x.get('title'))[:120]}\n   {x['url']}\n   {strip(x.get('description'))[:300]}" for i, x in enumerate(res))


def do_read(inp, key, default_chars):
    url = str(inp.get("url") or "").strip()
    if not url.startswith("http"):
        return "Give a full URL starting with http."
    if blocked(url):
        return "That site is not available for this task. Use the law's own text or another source."
    try:
        return C.tool_read({"url": url, "find": inp.get("find"), "max_chars": inp.get("max_chars") or default_chars}, key)
    except Exception as e:
        return f"Could not read {url}: {type(e).__name__}: {str(e)[:200]}"


def fn(name, desc, params):
    return {"type": "function", "function": {"name": name, "description": desc, "parameters": params}}


SEARCH_TOOL = fn("web_search", "Web search. Eight results with snippets; `read` the ones that matter.",
                 {"type": "object", "required": ["query"], "properties": {"query": {"type": "string"}}})
READ_TOOL = fn("read", "Fetch a web page or PDF and return its text. Pass `find` (terms separated by ' | ', e.g. 'Artículo 16 | reunificación familiar') to get the passages around those terms; long laws need `find`.",
               {"type": "object", "required": ["url"], "properties": {"url": {"type": "string"}, "find": {"type": "string", "description": "terms separated by ' | '"},
                                                                     "max_chars": {"type": "integer", "description": "2000-20000"}}})


def run_agent(name, system, user, schema, validate, effort, budget, web=True, read_chars=8000, max_turns=90):
    """Returns the result dict that is also saved: output (or None), meta, opened, searches."""
    tools = ([SEARCH_TOOL] if web else []) + [READ_TOOL, fn("submit", "Your final answer, once, when the work is done.", schema)]
    messages = [{"role": "system", "content": system}, {"role": "user", "content": user}]
    meta = dict(turns=0, calls=0, searches=0, reads=0, out_tokens=0, peak_context=0, nudges=0, rejected=0, trims=0, error=None, effort=effort)
    opened, queries, output = [], [], None
    t0 = time.time()
    try:
        while meta["turns"] < max_turns:
            meta["turns"] += 1
            j = chat(messages, tools, effort)
            u = j.get("usage") or {}
            meta["out_tokens"] += u.get("completion_tokens") or 0
            meta["peak_context"] = max(meta["peak_context"], u.get("prompt_tokens") or 0)
            m = j["choices"][0]["message"]
            calls = m.get("tool_calls") or []
            keep = {"role": "assistant", "content": m.get("content") or ""}
            if calls:
                keep["tool_calls"] = calls
            messages.append(keep)
            if not calls:
                meta["nudges"] += 1
                if meta["nudges"] > 6:
                    raise RuntimeError("six turns without a tool call")
                messages.append({"role": "user", "content": "Go on: call `read`" + (" or `web_search`" if web else "") + ", or call `submit` with the final answer. Text alone is not an answer."})
                continue
            done = False
            for tc in calls:
                f = tc.get("function") or {}
                try:
                    inp = json.loads(f.get("arguments") or "{}") if isinstance(f.get("arguments"), str) else (f.get("arguments") or {})
                    bad = None
                except Exception as e:
                    inp, bad = {}, f"The arguments were not valid JSON ({e}). Call it again."
                if bad:
                    out = bad
                elif f.get("name") == "submit":
                    ok, err = validate(inp)
                    if err:
                        meta["rejected"] += 1
                        out = err
                        say(f"{name}: submit not accepted ({err[:160]})")
                        if meta["rejected"] > 4:
                            raise RuntimeError("submit rejected five times: " + err[:300])
                    else:
                        output, out, done = ok, "Accepted.", True
                elif meta["calls"] >= budget:
                    out = "The budget of search and read calls is used up. Call `submit` now with what you have; mark low confidence where you could not read the text."
                elif f.get("name") == "web_search" and web:
                    meta["calls"] += 1; meta["searches"] += 1
                    q = str(inp.get("query") or "").strip(); queries.append(q)
                    say(f"{name}: search  {q[:110]}")
                    out = do_search(q) if q else "Give a query."
                elif f.get("name") == "read":
                    meta["calls"] += 1; meta["reads"] += 1
                    opened.append({"url": str(inp.get("url") or "").strip(), "find": inp.get("find")})
                    out = do_read(inp, name, read_chars)
                    left = budget - meta["calls"]
                    if left in (10, 5, 2):
                        out += f"\n\n({left} search/read calls left. Then submit.)"
                else:
                    out = f"There is no tool named {f.get('name')!r}."
                messages.append({"role": "tool", "tool_call_id": tc.get("id") or "", "content": out})
            if done:
                break
            # room: the context is 131k tokens; shorten the oldest page reads in one go when it fills up
            if (u.get("prompt_tokens") or 0) > 95000:
                meta["trims"] += 1
                tool_msgs = [x for x in messages if x["role"] == "tool" and len(x["content"]) > 1600]
                for x in tool_msgs[:max(1, len(tool_msgs) * 2 // 3)]:
                    x["content"] = x["content"][:1200] + "\n[the rest of this result was dropped to save room; read the page again if you need it]"
                say(f"{name}: context at {u.get('prompt_tokens')} tokens, old page reads shortened")
        else:
            raise RuntimeError(f"{max_turns} turns without a submit")
    except Exception as e:
        meta["error"] = f"{type(e).__name__}: {str(e)[:400]}"
        say(f"{name}: FAILED {meta['error']}")
    meta["seconds"] = round(time.time() - t0)
    res = {"name": name, "output": output, "meta": meta, "opened": opened, "searches": queries}
    json.dump(res, open(os.path.join(RESULTS, name + ".json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    json.dump(messages, open(os.path.join(RESULTS, name + ".transcript.json"), "w", encoding="utf-8"), ensure_ascii=False)
    say(f"{name}: {'done' if output is not None else 'no output'} in {meta['seconds']} s, {meta['turns']} turns, {meta['searches']} searches, {meta['reads']} reads, {meta['out_tokens']} tokens written, context peak {meta['peak_context']}")
    return res


def have(name, redo):
    p = os.path.join(RESULTS, name + ".json")
    if redo or not os.path.exists(p):
        return None
    d = json.load(open(p, encoding="utf-8"))
    return d if d.get("output") is not None else None


# ---------- code: a country from scratch ----------
def country(slug):
    c = dict(H.MRD_COUNTRIES[slug])
    c["portals"] = c["portals"].split(" Key instruments:")[0]     # a new country gets the portals, not the list of its laws
    return c


def method(c):
    t = C.method_text(c)
    a = f"Code the law as it stands today ({C.TODAY}), from consolidated texts."
    assert a in t
    t = t.replace(a, f"Code the law as it stood on {AS_OF}: ignore every amendment made after that date (consolidated texts online may include later changes; check the version's date, and use the version in force on {AS_OF}). Work from consolidated texts.")
    return t.replace("Judge from documented practice of roughly the last five years", "Judge from documented practice of 2019 to 2023")


def indicators(c, qids):
    out = ["The indicators in this chunk"]
    for qid in qids:
        q = Q[str(qid)]
        out.append(f"\n### q{qid} · {q['category_name']} · {q['text']}\nQuestion ({q['instrument_q']} of the instrument): {q['text_long']}\nOptions: " +
                   " / ".join(f"\"{o['answer']}\" ({o['score']:g})" for o in q["options"]) + f"\nImplementation question: {q['implementation_text']}")
        ex = [e for e in q["examples"] if e["iso"] != c["iso"]]                     # never the country's own coded answer
        picks = ([e for e in ex if e["iso"] in c["examples"]] + [e for e in ex if e["iso"] not in c["examples"]])[:3]
        for e in picks:
            out.append(f"Example, {e['country']}: answer \"{e['answer']}\"; implementation {e['implementation'] or '—'}. Citation: {e['citation'][:900]}")
    return "\n".join(out)


def chunk_schema(qids):
    s = C.submit_schema(qids)
    src = s["properties"]["answers"]["items"]["properties"]["sources"]["items"]
    src["properties"]["quote_original"] = {"type": "string", "description": "the same decisive words copied exactly from the page in the original language, max 300 chars (a script looks for them in the page you read)"}
    src["required"] = src["required"] + ["quote_original"]
    return s


def validate_chunk(qids):
    def v(inp):
        ok, err = C.validate_submit(inp, qids)
        if err:
            return None, err
        impl = [o["answer"] for o in C.CODEBOOK["implementation_options"]]
        probs = []
        for k, a in ok.items():
            if a.get("implementation") not in impl:
                probs.append(f"{k}: implementation {a.get('implementation')!r} is not one of {impl}")
            for f in ("citation", "evidence", "confidence"):
                if not isinstance(a.get(f), str) or not a[f].strip():
                    probs.append(f"{k}: `{f}` is missing")
            if not isinstance(a.get("sources"), list) or not isinstance(a.get("evidence_sources"), list):
                probs.append(f"{k}: `sources` and `evidence_sources` must be lists")
        return (None, "Not accepted:\n- " + "\n- ".join(probs)) if probs else (ok, None)
    return v


def validate_map(inp):
    if not isinstance(inp.get("instruments"), list) or len(inp["instruments"]) < 5 or not isinstance(inp.get("overview"), str):
        return None, "Not accepted: the law map needs an overview and at least five instruments, each with name_official, name_en, number, year, kind, url, covers."
    inp.setdefault("treaties", []); inp.setdefault("portals", [])
    for i in inp["instruments"]:
        for k in ("name_official", "name_en", "kind", "covers"):
            i.setdefault(k, "")
    return inp, None


def map_job(c):
    system = method(c) + "\n\n" + C.country_text(c, None) + """

Your task now: build the law map for this country, the first pass before indicator coding. Identify every instrument that bears on migrants' rights across the MRD's 17 categories (vulnerable migrants; life; liberty and detention; legal personhood and documents; due process; victims of crime; expulsion, asylum and non-refoulement; nationality; family reunification; religion; opinion and expression; assembly and association; political participation; equal protection; labor; health and housing; education), verify where their consolidated texts live by reading them, list the human-rights treaties the country is party to and how treaties take effect domestically, and describe the legal framework and migration context in an overview. Prefer the official portal's consolidated version; record the exact URL you read.

Tools: web_search, read (page/PDF; `find` for terms), submit (once, at the end, with the law map). Budget: at most 30 search/read calls."""
    return system, f"Build the law map for {c['name']} and submit it."


def chunk_job(c, ch, lawmap):
    qids = ch["questions"]
    tools = f"""Tools and process
- web_search: query in {c['lang']} and in English; name the instrument, number and article, or the portal; cite only what you then `read`.
- read: a page or PDF; use `find` with ' | '-separated terms to pull the passages around the articles you need (consolidated codes are long); use it for court decisions, ombudsman and NGO reports too.
- submit: your final answers, once, for every indicator above. For each legal source give the quote in English and `quote_original`: the same words copied exactly from the page.
Work from the official consolidated texts first (the law map names them), then research practice. Reuse what you read: one read of the right act with several `find` terms answers several indicators. Budget: at most 30 search/read calls, usually far fewer are needed. Do not submit until you have read the provisions you cite."""
    system = "\n\n".join([method(c), C.country_text(c, lawmap), indicators(c, qids), tools])
    return system, f"Code the {len(qids)} indicators listed for {c['name']} (q{', q'.join(map(str, qids))}) and submit them."


def code(slug, only, effort, redo):
    c = country(slug)
    m = have(f"code-{slug}-map", redo and not only)
    if not m:
        system, user = map_job(c)
        m = run_agent(f"code-{slug}-map", system, user, C.MAP_SCHEMA, validate_map, effort, 30)
    lawmap = m["output"]
    if lawmap is None:
        say(f"{slug}: no law map; the chunks run without one")
    for ch in C.CODEBOOK["chunks"]:
        if only and ch["key"] not in only:
            continue
        name = f"code-{slug}-{ch['key']}"
        if have(name, redo):
            continue
        system, user = chunk_job(c, ch, lawmap)
        run_agent(name, system, user, chunk_schema(ch["questions"]), validate_chunk(ch["questions"]), effort, 30)


# ---------- sources: the source check over a finished dossier ----------
def validate_sources(job):
    want = {}
    for blk in job["system"].split("### q")[1:]:
        qid = int(re.match(r"\d+", blk).group(0))
        want[qid] = (len(re.findall(r"^  L\d+\. ", blk, re.M)), len(re.findall(r"^  E\d+\. ", blk, re.M)))

    def v(inp):
        probs = []
        got = {c.get("question_id"): c for c in inp.get("checks", []) if isinstance(c, dict)}
        for qid, (nl, ne) in want.items():
            c = got.get(qid)
            if not c:
                probs.append(f"q{qid} is missing"); continue
            ln = {x.get("n") for x in c.get("legal") or []}; en = {x.get("n") for x in c.get("evidence") or []}
            if ln != set(range(1, nl + 1)):
                probs.append(f"q{qid}: `legal` must have one entry for each of L1..L{nl} (got {sorted(x for x in ln if x is not None)})")
            if en != set(range(1, ne + 1)):
                probs.append(f"q{qid}: `evidence` must have one entry for each of E1..E{ne} (got {sorted(x for x in en if x is not None)})")
            for x in c.get("legal") or []:
                if x.get("page_is") not in ("the_text_itself", "official_summary", "secondary_account", "unrelated", "unreadable", "no_url") or x.get("quote_found") not in ("yes", "partly", "no", "not_checked"):
                    probs.append(f"q{qid} L{x.get('n')}: page_is / quote_found must be one of the listed values")
            for x in c.get("evidence") or []:
                if x.get("shows") not in ("practice", "law_only", "neither", "unreadable", "no_url") or x.get("supports_claim") not in ("yes", "partly", "no", "not_checked"):
                    probs.append(f"q{qid} E{x.get('n')}: shows / supports_claim must be one of the listed values")
            if c.get("evidence_fits") not in ("yes", "partly", "no", "not_applicable"):
                probs.append(f"q{qid}: evidence_fits must be yes, partly, no or not_applicable")
        return (None, "Not accepted:\n- " + "\n- ".join(probs[:20]) + "\nCall submit again with every indicator and every L and E number.") if probs else (inp, None)
    return v


def sources(slug, only, effort, redo):
    path = os.path.join(RESULTS, f"sources-{slug}-jobs.json")
    if redo or not os.path.exists(path):
        subprocess.run([sys.executable, os.path.join(D, "audit.py"), slug, "--emit", "sources", path, "--readonly"], check=True, cwd=D)
    for job in json.load(open(path, encoding="utf-8"))["jobs"]:
        if only and job["key"] not in only:
            continue
        name = f"sources-{slug}-{job['key']}"
        if have(name, redo):
            continue
        system = job["system"].replace("When done, answer with the JSON (the schema is enforced).", "When done, call `submit` with the result.")
        n = len(re.findall(r"^  [LE]\d+\. ", job["system"], re.M))
        run_agent(name, system, job["user"].replace("answer with the JSON", "submit the result"), job["schema"], validate_sources(job), effort, budget=2 * n + 10, web=False, read_chars=6000, max_turns=3 * n + 30)


# ---------- the two Opus runs beside it (cc/ink-opus.mjs drives them; the job texts and tools are these) ----------
# scratch: Opus does what Inkmini did, with the same brief, the same search and the same reader.
# packet:  Opus decides from what Inkmini found, no web: for each legal source the passage a script cut from the page
#          around Inkmini's quote, for each practice source the text Inkmini was shown when it read that page.
INK = os.path.join(HERE, "results")           # Inkmini's own run, the packets' source


def _index(text):
    """The text as grade.py compares it (folded, punctuation to spaces, single spaces), with each character's place in the original."""
    out, pos, space = [], [], True
    for i, ch in enumerate(text):
        for f in C.fold(ch):
            if f.isalnum() or f == "_":
                out.append(f); pos.append(i); space = False
            elif not space:
                out.append(" "); pos.append(i); space = True
    return "".join(out), pos


def passage(quote, text, before=900, after=1600):
    """The stretch of the page around the quoted words, or None when a script cannot find them."""
    q = re.sub(r"\s+", " ", re.sub(r"[^\w\s]", " ", C.fold((quote or "").replace("...", " ").replace("…", " ")))).strip()
    if len(q) < 25:
        return None
    t, pos = _index(text)
    at = t.find(q)
    if at < 0:
        at = t.find(q[:90])
    if at < 0:
        w = q.split()
        hits = [t.find(" ".join(w[i:i + 5])) for i in range(0, max(1, len(w) - 4))]
        found = [h for h in hits if h >= 0]
        if len(found) < 0.8 * len(hits):
            return None
        at = min(found)
    i = pos[at]
    return text[max(0, i - before): i + len(quote) + after].strip()


def _reads(slug, key):
    """What Inkmini was shown for each page it read in that job: url -> the tool results, in order."""
    f = os.path.join(INK, f"code-{slug}-{key}.transcript.json")
    by_id, out = {}, {}
    for m in json.load(open(f, encoding="utf-8")):
        for tc in m.get("tool_calls") or []:
            fx = tc.get("function") or {}
            if fx.get("name") == "read":
                try: by_id[tc.get("id")] = str(json.loads(fx.get("arguments") or "{}").get("url") or "").strip()
                except Exception: pass
        if m.get("role") == "tool" and m.get("tool_call_id") in by_id:
            out.setdefault(by_id[m["tool_call_id"]], []).append(m.get("content") or "")
    return out


def packet(slug, ch):
    """(text for the prompt, {qid: {"L": [sources], "found": [bool]}})."""
    d = json.load(open(os.path.join(INK, f"code-{slug}-{ch['key']}.json"), encoding="utf-8"))
    if d["output"] is None:
        raise SystemExit(f"Inkmini has no result for {ch['key']}")
    reads, lines, index = _reads(slug, ch["key"]), ["What the researcher found (the researcher's own answers are withheld)"], {}
    for qid in ch["questions"]:
        a = d["output"][f"q{qid}"]
        lines.append(f"\n### q{qid}: the legal sources")
        index[qid] = {"L": a.get("sources") or [], "found": []}
        for n, sx in enumerate(a.get("sources") or [], 1):
            psg = None
            for u in [sx.get("url")] + [o["url"] for o in d["opened"]]:
                if not u or not sx.get("quote_original"):
                    continue
                try:
                    psg = passage(sx["quote_original"], C.cached_fetch(u)["text"])
                except Exception:
                    psg = None
                if psg:
                    break
            index[qid]["found"].append(bool(psg))
            lines.append(f"L{n}. {sx.get('instrument')}, {sx.get('article')} · {sx.get('url') or 'no URL'}\n  The researcher quotes: \"{sx.get('quote_original') or sx.get('quote')}\"")
            lines.append("  The page around those words (cut by a script, so this is the page's own text):\n  <<<\n" + psg + "\n  >>>" if psg else
                         "  A SCRIPT DID NOT FIND THESE WORDS ON ANY PAGE THE RESEARCHER READ. Treat this source as unverified.")
        if not a.get("sources"):
            lines.append("(none)")
        lines.append(f"\n### q{qid}: practice\nThe researcher's summary (its own words, unchecked): {a.get('evidence')}")
        for n, e in enumerate(a.get("evidence_sources") or [], 1):
            shown = reads.get((e.get("url") or "").strip()) or []
            lines.append(f"E{n}. {e.get('title')} ({e.get('year')}) · {e.get('url') or 'no URL'}")
            lines.append("  What the researcher was shown of that page:\n  <<<\n" + "\n  [...]\n".join(x[:3500] for x in shown[:2]) + "\n  >>>" if shown else
                         "  The researcher did not open this page in this job (known from search results or from memory only).")
    return "\n".join(lines), index


def packet_job(c, ch):
    qids = ch["questions"]
    text, _ = packet(c["slug"], ch)
    task = """Your task
You are the coder who decides. A researcher has already searched and read for this chunk; what it found is above. You have no web access: decide each indicator from the passages. The passages marked as the page's own text were cut from the page by a script and can be trusted as the text of the law; the researcher's summaries and its choice of what to look at cannot. Where the passages do not settle the answer (the decisive article is missing, the passage is about something else, a quote was not found, the practice sources show only law), still give your best answer, set `packet` to "thin" and say in `missing` exactly what you would have to read. Otherwise `packet` is "enough". Do not guess the researcher's answer; decide from the text.
Call `submit` once with every indicator. `relied_on` lists the sources your answer rests on, e.g. ["L1", "L3", "E2"]."""
    system = "\n\n".join([method(c), C.country_text(c, None), indicators(c, qids), text, task])
    return system, f"Decide the {len(qids)} indicators listed for {c['name']} (q{', q'.join(map(str, qids))}) from the researcher's material and submit them."


def packet_schema(qids):
    impl = [o["answer"] for o in C.CODEBOOK["implementation_options"]]
    return {"type": "object", "additionalProperties": False, "required": ["answers"], "properties": {"answers": {"type": "array", "items": {
        "type": "object", "additionalProperties": False, "required": ["question_id", "answer", "implementation", "reason", "relied_on", "packet", "missing", "confidence"],
        "properties": {"question_id": {"type": "integer"},
                       "answer": {"type": "string", "enum": sorted({o["answer"] for q in qids for o in Q[str(q)]["options"]}), "description": "exactly one of the indicator's options, copied verbatim"},
                       "implementation": {"type": "string", "enum": impl},
                       "reason": {"type": "string", "description": "two to four sentences: which words decide it"},
                       "relied_on": {"type": "array", "items": {"type": "string"}},
                       "packet": {"type": "string", "enum": ["enough", "thin"]},
                       "missing": {"type": ["string", "null"], "description": "when thin: what you would have to read"},
                       "confidence": {"type": "string", "enum": ["high", "medium", "low"]}}}}}}


def validate_packet(slug, ch):
    qids = ch["questions"]
    def v(inp):
        ok, err = C.validate_submit(inp, qids)
        if err:
            return None, err
        impl = [o["answer"] for o in C.CODEBOOK["implementation_options"]]
        probs = [f"{k}: implementation {a.get('implementation')!r} is not one of {impl}" for k, a in ok.items() if a.get("implementation") not in impl]
        probs += [f"{k}: `packet` must be \"enough\" or \"thin\"" for k, a in ok.items() if a.get("packet") not in ("enough", "thin")]
        if probs:
            return None, "Not accepted:\n- " + "\n- ".join(probs)
        _, index = packet(slug, ch)
        for k, a in ok.items():               # so grade.py reads it like any other run: the sources it relied on, as Inkmini gave them
            L = index[int(k[1:])]["L"]
            nums = [int(m) for r in a.get("relied_on") or [] for m in re.findall(r"^L(\d+)$", str(r).strip())]
            a["sources"] = [L[n - 1] for n in nums if 0 < n <= len(L)]
            a["citation"] = a.get("reason") or ""
        return ok, None
    return v


def job(slug, key, mode):
    """One job for cc/ink-opus.mjs, as JSON: name, system, user, schema, web, budget."""
    c = country(slug); c["slug"] = slug
    if key == "map":
        system, user = map_job(c)
        return dict(name=f"code-{slug}-map", system=system, user=user, schema=C.MAP_SCHEMA, web=True, budget=30)
    ch = next(x for x in C.CODEBOOK["chunks"] if x["key"] == key)
    if mode == "packet":
        system, user = packet_job(c, ch)
        return dict(name=f"code-{slug}-{key}", system=system, user=user, schema=packet_schema(ch["questions"]), web=False, budget=0)
    m = have(f"code-{slug}-map", False)
    system, user = chunk_job(c, ch, m["output"] if m else None)
    return dict(name=f"code-{slug}-{key}", system=system, user=user, schema=chunk_schema(ch["questions"]), web=True, budget=30)


def accept(slug, key, mode, inp):
    if key == "map":
        return validate_map(inp)
    ch = next(x for x in C.CODEBOOK["chunks"] if x["key"] == key)
    return (validate_packet(slug, ch) if mode == "packet" else validate_chunk(ch["questions"]))(inp)


def cli(a):
    """job <slug> <key> | tool <search|read> <name> | accept <slug> <key>   (JSON on stdin for tool and accept, the answer on stdout)"""
    if a.what == "job":
        print(json.dumps(job(a.slug, a.key, a.mode), ensure_ascii=False))
    elif a.what == "accept":
        ok, err = accept(a.slug, a.key, a.mode, json.load(sys.stdin))
        print(json.dumps({"ok": ok, "error": err}, ensure_ascii=False))
    else:
        inp = json.load(sys.stdin)
        _out = sys.stdout; sys.stdout = sys.stderr           # compile.py prints its log lines; only the result goes to stdout
        res = do_search(str(inp.get("query") or "").strip()) if a.slug == "search" else do_read(inp, a.key, 8000)
        sys.stdout = _out
        print(res)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("what", choices=["code", "sources", "job", "tool", "accept"]); ap.add_argument("slug"); ap.add_argument("key", nargs="?")
    ap.add_argument("--mode", default="scratch", choices=["scratch", "packet"])
    ap.add_argument("--only"); ap.add_argument("--effort", default="medium"); ap.add_argument("--redo", action="store_true")
    ap.add_argument("--tag", help="a variant run: its results go to ink/results-<tag>")
    a = ap.parse_args()
    if a.tag:
        global RESULTS
        RESULTS = os.path.join(HERE, f"results-{a.tag}"); os.makedirs(RESULTS, exist_ok=True)
    only = set(a.only.split(",")) if a.only else None
    try:
        if a.what in ("job", "tool", "accept"):
            cli(a)
        else:
            (code if a.what == "code" else sources)(a.slug, only, a.effort, a.redo)
    finally:
        try: C.browser.stop()
        except Exception: pass


if __name__ == "__main__":
    main()
