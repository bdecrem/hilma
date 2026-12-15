#!/usr/bin/env python3
"""The Inkmini test (OLA-601, 2026-12-03): can Ola's own model on the Mac Studio do MRD dossier work?

    python3 ink/ink.py code chile [--only labor_c,family] [--effort medium] [--redo]
    python3 ink/ink.py code argentina
    python3 ink/ink.py sources costa_rica [--only labor_c]
    python3 ink/ink.py forward argentina [--only labor_a]     # history.py's forward job (2023 to 2026) on Inkmini
    python3 ink/ink.py back2000 chile                         # history.py's back2000 job (2020 back to 2000)
    python3 ink/ink.py verify costa_rica                      # audit.py's second reader on Inkmini
    python3 ink/grade.py                       # the numbers, from ink/results/
    python3 ink/grade_hist.py forward          # forward / back2000 against Opus's answers of Nov 20 (cost/results/)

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
import functools, hashlib, argparse, json, os, re, socket, subprocess, sys, time, urllib.parse, urllib.request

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


# ---------- verify: audit.py's second reader over a finished dossier, on Inkmini ----------
def validate_verify(job):
    item, qids = job["schema"]["properties"]["reviews"]["items"], job["qids"]

    def v(inp):
        revs = inp.get("reviews") if isinstance(inp, dict) else None
        if isinstance(revs, str):
            try: revs = json.loads(revs)
            except Exception: revs = None
        if not isinstance(revs, list):
            return None, "Not accepted: `reviews` must be a list with one entry per indicator."
        probs, out = [], {}
        for r in revs:
            if not isinstance(r, dict):
                continue
            qid = r.get("question_id")
            if isinstance(qid, str) and qid.strip().lstrip("q").isdigit(): qid = r["question_id"] = int(qid.strip().lstrip("q"))
            if qid not in qids:
                probs.append(f"question_id {qid!r} is not in this chunk ({qids})"); continue
            r = _check(item, r, f"q{qid}", probs)
            opts = [o["answer"] for o in Q[str(qid)]["options"]]
            if isinstance(r.get("protection_answer"), str) and r["protection_answer"] not in opts:
                probs.append(f"q{qid}.protection_answer: not one of this indicator's options {opts}")
            out[qid] = r
        probs += [f"q{q} is missing" for q in qids if q not in out]
        if probs:
            return None, "Not accepted:\n- " + "\n- ".join(probs[:25]) + "\nCall submit again with every indicator."
        return {"reviews": [out[q] for q in qids]}, None
    return v


def verify(slug, only, effort, redo):
    path = os.path.join(RESULTS, f"verify-{slug}-jobs.json")
    if redo or not os.path.exists(path):
        subprocess.run([sys.executable, os.path.join(D, "audit.py"), slug, "--emit", "verify", path, "--readonly"], check=True, cwd=D)
    for job in json.load(open(path, encoding="utf-8"))["jobs"]:
        if only and job["key"] not in only:
            continue
        name = f"verify-{slug}-{job['key']}"
        if have(name, redo):
            continue
        budget = 6 * len(job["qids"]) + 8
        system = job["system"].replace("Tools: WebSearch (in", "Tools: `web_search` (in").replace(
            "answer with the JSON (the schema is enforced).", f"call `submit` with the result. Budget: at most {budget} search/read calls for the whole chunk.")
        assert "`web_search`" in system and "call `submit` with the result" in system, "audit.py's tools line changed"
        run_agent(name, system, job["user"].replace("answer with the JSON", "submit the result"), job["schema"], validate_verify(job), effort, budget, max_turns=budget + 40)


# ---------- forward and back2000: history.py's jobs (PLAN.md Parts 3 and 4) on Inkmini ----------
# The job is the one Opus got on Nov 20 (history.py --emit): same brief, same starting answers, same schema. Inkmini gets our
# web_search and reader in place of Claude's WebSearch, a budget of calls, and `submit` in place of structured output.
HIST_BUDGET = {"forward": 40, "back2000": 50}


def hist_emit(slug, step, key):
    import tempfile
    path = os.path.join(tempfile.mkdtemp(prefix="ink-hist-"), "job.json")
    r = subprocess.run([sys.executable, os.path.join(D, "history.py"), slug, "--emit", step, path, "--chunk", key], cwd=D, capture_output=True, text=True)
    if r.returncode != 0 or not os.path.exists(path):
        raise RuntimeError(f"history.py --emit {step} {key} failed: {(r.stderr or r.stdout)[-400:]}")
    return json.load(open(path, encoding="utf-8"))["jobs"][0]


def _loose(s):
    return re.sub(r"[^a-z0-9]+", " ", C.fold(str(s)).lower()).strip()


def _check(sch, v, path, probs):
    """A small JSON-schema check that also repairs what can be repaired (a near-miss enum, a missing nullable field). Returns the value."""
    t = sch.get("type"); types = t if isinstance(t, list) else [t]
    if v is None:
        if "null" not in types:
            probs.append(f"{path}: missing")
        return v
    if "object" in types:
        if not isinstance(v, dict):
            probs.append(f"{path}: must be an object"); return v
        for k, sub in sch.get("properties", {}).items():
            if k not in v:
                st = sub.get("type"); st = st if isinstance(st, list) else [st]
                if "null" in st: v[k] = None
                elif "array" in st and k not in ("answers_by_date",): v[k] = []
                elif k in sch.get("required", []): probs.append(f"{path}.{k}: missing")
            else:
                v[k] = _check(sub, v[k], f"{path}.{k}", probs)
        return v
    if "array" in types:
        if isinstance(v, str):
            try: v = json.loads(v)
            except Exception: pass
        if not isinstance(v, list):
            probs.append(f"{path}: must be a list"); return v
        return [_check(sch.get("items") or {}, x, f"{path}[{i}]", probs) for i, x in enumerate(v)]
    if "integer" in types:
        if isinstance(v, str) and v.strip().lstrip("q").isdigit(): v = int(v.strip().lstrip("q"))
        if not isinstance(v, int): probs.append(f"{path}: must be a whole number")
        return v
    if "boolean" in types:
        if isinstance(v, str) and v.lower() in ("true", "false", "yes", "no"): v = v.lower() in ("true", "yes")
        if not isinstance(v, bool): probs.append(f"{path}: must be true or false")
        return v
    if "string" in types:
        if not isinstance(v, str):
            v = json.dumps(v, ensure_ascii=False) if isinstance(v, (list, dict)) else str(v)
        if "enum" in sch and v not in sch["enum"]:
            near = [e for e in sch["enum"] if _loose(e) == _loose(v)]
            if near: v = near[0]
            else: probs.append(f"{path}: {v[:80]!r} is not one of {sch['enum']}")
    return v


def validate_hist(schema, qids, answer_fields):
    """answer_fields(a) -> [(label, value)]: the protection answers in an entry, each checked against its own indicator's options."""
    item = schema["properties"]["answers"]["items"]

    def v(inp):
        ans = inp.get("answers") if isinstance(inp, dict) else None
        if isinstance(ans, str):
            try: ans = json.loads(ans)
            except Exception: ans = None
        if not isinstance(ans, list):
            return None, "Not accepted: `answers` must be a list with one entry per indicator."
        probs, out = [], {}
        for a in ans:
            if not isinstance(a, dict):
                probs.append("an entry of `answers` is not an object"); continue
            qid = a.get("question_id")
            if isinstance(qid, str) and qid.strip().lstrip("q").isdigit(): qid = a["question_id"] = int(qid.strip().lstrip("q"))
            if qid not in qids:
                probs.append(f"question_id {qid!r} is not in this chunk ({qids})"); continue
            a = _check(item, a, f"q{qid}", probs)
            opts = [o["answer"] for o in Q[str(qid)]["options"]]
            for label, val in answer_fields(a):
                if isinstance(val, str) and val not in opts:
                    probs.append(f"q{qid}.{label}: {val[:80]!r} is not one of this indicator's options {opts}")
            out[f"q{qid}"] = a
        probs += [f"q{q} is missing" for q in qids if f"q{q}" not in out]
        if probs:
            return None, "Not accepted:\n- " + "\n- ".join(probs[:25]) + "\nCall submit again with every indicator, the options copied verbatim."
        return out, None
    return v


def _fields(step):
    if step == "forward":
        return lambda a: [("answer_2023", a.get("answer_2023")), ("answer_2026", a.get("answer_2026"))]
    def back(a):
        rows = a.get("answers_by_date") if isinstance(a.get("answers_by_date"), list) else []
        return [(f"answers_by_date[{i}].answer", r.get("answer")) for i, r in enumerate(rows) if isinstance(r, dict)]
    return back


def validate_back_dates(v0):
    want = {"2000-01-01", "2005-01-01", "2010-01-01", "2015-01-01"}
    def v(inp):
        ok, err = v0(inp)
        if err:
            return None, err
        probs = []
        for k, a in ok.items():
            got = {str(r.get("date")) for r in a.get("answers_by_date") or [] if isinstance(r, dict)}
            if got != want:
                probs.append(f"{k}: answers_by_date must have exactly one entry for each of {sorted(want)} (got {sorted(got)})")
        return (None, "Not accepted:\n- " + "\n- ".join(probs)) if probs else (ok, None)
    return v


def hist_job(slug, step, key):
    j = hist_emit(slug, step, key)
    budget = HIST_BUDGET[step]
    system = j["system"].replace("Tools: WebSearch (in", "Tools: `web_search` (in").replace(
        "give your final answer as JSON (the schema is enforced), one entry per indicator, options copied verbatim",
        f"call `submit` once with the final answer, one entry per indicator, options copied verbatim. Budget: at most {budget} search/read calls for the whole chunk, so plan them: the same act's version history, read once with several `find` terms, covers several indicators")
    assert "`web_search`" in system and "call `submit` once" in system, "history.py's tools line changed"
    if LEADS:
        b = system.find("\n\nThe starting answers"); assert b > 0
        system = system[:b] + acts_text(slug, step, key) + system[b:]
    user = j["user"].replace("Answer with the JSON.", "Submit the result.")
    val = validate_hist(j["schema"], j["qids"], _fields(step))
    return system, user, j["schema"], (validate_back_dates(val) if step == "back2000" else val), budget


def history(slug, step, only, effort, redo):
    for ch in C.CODEBOOK["chunks"]:
        if only and ch["key"] not in only:
            continue
        name = f"{step}-{slug}-{ch['key']}"
        if have(name, redo):
            continue
        try:
            system, user, schema, val, budget = hist_job(slug, step, ch["key"])
        except Exception as e:
            say(f"{name}: no job ({e})"); continue
        run_agent(name, system, user, schema, val, effort, budget, max_turns=budget + 40)


# The packet for forward / back2000: what Inkmini found, for Opus to decide from with no web. Inkmini's answers for the task's
# dates are withheld; each event's quoted passage is cut from the page by a script; the pages it read are shown as it saw them.
def hist_packet(slug, step, key):
    name = f"{step}-{slug}-{key}"
    d = json.load(open(os.path.join(INK, name + ".json"), encoding="utf-8"))
    if d["output"] is None:
        raise SystemExit(f"Inkmini has no result for {name}")
    reads = _reads(slug, key, step)
    num = {u: i + 1 for i, u in enumerate(reads)}
    pg = lambda u: f" [page P{num[u.strip()]} below]" if u and u.strip() in num else (" [not among the pages it read]" if u else "")
    L = ["What the researcher found\n(Its answers for the task's dates are withheld. Its descriptions and dates are its own words, unchecked. Text between <<< and >>> is the page's own text.)"]
    stats = {"events": 0, "found": 0}
    for k, a in d["output"].items():
        L.append(f"\n### {k}: the researcher's report")
        L.append("Provisions it says it checked:")
        for p in a.get("provisions") or []:
            L.append("- " + " · ".join(f"{f}: {p.get(f)}" for f in ("instrument", "article", "role", "enacted", "in_force", "history_read", "status") if p.get(f)))
        if not a.get("provisions"):
            L.append("(none)")
        L.append("Dated events it recorded:" + ("" if a.get("events") else " none"))
        for n, e in enumerate(a.get("events") or [], 1):
            stats["events"] += 1
            L.append(f"E{n}. {e.get('date')} · {e.get('kind')} · {e.get('instrument')}, {e.get('article')} · {e.get('url') or 'no URL'}{pg(e.get('url'))}\n  Its description (unchecked): {e.get('what_changed')}")
            psg = None
            if e.get("passage"):
                for u in [e.get("url")] + list(reads):
                    if not u:
                        continue
                    psg = passage(e["passage"], _page_text(u), 700, 1500)
                    if psg:
                        break
                L.append(f"  It quotes: \"{e['passage']}\"")
            if psg:
                stats["found"] += 1
                L.append("  The page around those words (cut by a script):\n  <<<\n" + psg + "\n  >>>")
            else:
                L.append("  A SCRIPT DID NOT FIND THESE WORDS ON ANY PAGE THE RESEARCHER READ. Treat this event as unverified." if e.get("passage") else "  No passage given: unverified.")
        for r in a.get("rulings") or []:
            L.append(f"Ruling it names: {r.get('court')}, {r.get('reference')}, {r.get('date')} · read in full: {r.get('read_in_full')} · general rule: {r.get('general_rule')} · later: {r.get('later')} · {r.get('url') or 'no URL'}{pg(r.get('url'))}")
        if a.get("repealed_search"):
            L.append(f"Its search for a repealed protection (its words): {a['repealed_search']}")
        L.append("Practice sources it names:" + ("" if a.get("practice_sources") else " none"))
        for s in a.get("practice_sources") or []:
            L.append(f"- {s.get('title')} ({s.get('year')}) · shows {s.get('shows')} · period {s.get('period')} · {s.get('url')}{pg(s.get('url'))}")
        L.append(f"Past versions: {a.get('past_versions')}. Its sourcing note: {a.get('sourcing_note')}")
        opened = [f"P{num[s['url'].strip()]}" for s in a.get("sources_opened") or [] if isinstance(s, dict) and (s.get("url") or "").strip() in num]
        L.append("Pages it says it opened for this indicator: " + (", ".join(dict.fromkeys(opened)) or "none of the pages below"))
    total = sum(min(3, len(v)) for v in reads.values()) or 1
    cap = max(1500, min(6000, 170000 // total))
    L.append("\n### The pages the researcher read, as they were shown to it (a `read` returns the start of a page, or the passages around the terms it asked for)")
    for u, shown in reads.items():
        L.append(f"[P{num[u]}] {u}\n<<<\n" + "\n[... another read of the same page ...]\n".join(x[:cap] for x in shown[:3]) + "\n>>>")
    if not reads:
        L.append("(it read no page)")
    return "\n".join(L), stats


DECIDER = """You are the coder who decides. A researcher has already searched and read for this chunk; what it found is at the end, under "What the researcher found". You have no web access: decide from that material.
- Text between <<< and >>> is the page's own text (cut by a script or shown by the reader) and can be trusted as that page's text. The researcher's descriptions, its dates and its choice of what to look at cannot: check each against the page text.
- An event counts only where page text shown to you supports it; date it by entry into force from that text where it says so.
- The starting answer stands on its own date. Another date's answer differs from it only where an event the page text supports changes what the law provides for the indicator.
- Where the material does not settle it (no version history or amending act is shown for a cited provision, a quote was not found, the page is about something else), still give your best answer, set `packet` to "thin" and say in `missing` exactly what you would have to read. Otherwise `packet` is "enough".
- Do not guess what the researcher answered; decide from the text.
Call `submit` once with every indicator, the options copied verbatim. In `events` list only the events your answers rest on or that touch the indicator; `relied_on` names the researcher's events and pages you used, e.g. ["E1", "P4"]."""


# --fill N (Dec 7): the decider may make N search/read calls of its own, for the text it would otherwise only name in `missing`.
# Argentina back2000: 8 of 10 differing date-answers rested on a text of the old regime that was not in the packet, and Opus named
# it each time; Chile forward q11: the decree was read by Inkmini but the two articles that decide it were not in what it was shown.
FILL = 0
FILLER = """- You have {n} calls of `read` and `web_search` in all, for one purpose: a text an answer depends on that you have not been shown. Typical cases: other articles of a law whose page is listed below (`read` the same URL with `find`), an act named in the material or on the country's list whose text is not shown, the regulation or administrative rule in force on a date. Text you read yourself counts as page text. Do not redo the researcher's work: where the material settles an indicator, decide without a call. Where a call fails, say so in `missing`."""


def hist_packet_schema(step, schema):
    it = schema["properties"]["answers"]["items"]["properties"]
    ev = {"type": "array", "description": "the dated events that bear on the indicator, each supported by page text shown to you; empty if none",
          "items": {"type": "object", "additionalProperties": False, "required": ["date", "instrument", "article", "kind", "what_changed", "relied_on"],
                    "properties": {"date": {"type": "string"}, "instrument": {"type": "string"}, "article": {"type": "string"}, "kind": it["events"]["items"]["properties"]["kind"],
                                   "what_changed": {"type": "string", "description": "one or two sentences: before and after, and whether it touches the indicator"},
                                   "relied_on": {"type": "array", "items": {"type": "string"}}}}}
    tail = {"events": ev, "reason": {"type": "string", "description": "two to four sentences: which words decide it"},
            "packet": {"type": "string", "enum": ["enough", "thin"]}, "missing": {"type": ["string", "null"], "description": "when thin: what you would have to read"},
            "confidence": {"type": "string", "enum": ["high", "medium", "low"]}}
    if step == "forward":
        props = {"question_id": {"type": "integer"}, "answer_2026": it["answer_2026"], "implementation_2026": it["implementation_2026"], "change_2023_2026": it["change_2023_2026"], **tail}
    else:
        props = {"question_id": {"type": "integer"}, "answers_by_date": it["answers_by_date"], "change_2000_2020": it["change_2000_2020"], **tail}
    return {"type": "object", "additionalProperties": False, "required": ["answers"], "properties": {"answers": {"type": "array", "items": {
        "type": "object", "additionalProperties": False, "required": list(props), "properties": props}}}}


def hist_packet_job(slug, step, key):
    j = hist_emit(slug, step, key)
    a, b = j["system"].find("\nTools: WebSearch"), j["system"].find("\n\nThe starting answers")
    assert 0 < a < b, "history.py's tools line changed"
    text, _ = hist_packet(slug, step, key)
    leads = acts_text(slug, step, key).replace("read an act's text before you rely on it, and record it", "rely on an act only where its text is among the pages shown to you (name in `missing` an act that looks relevant and is not), and record it")
    decider = DECIDER
    if FILL:
        decider = DECIDER.replace("You have no web access: decide from that material.", "Decide from that material; you may fetch a missing text yourself (below).") + "\n" + FILLER.format(n=FILL)
        assert decider.count("fetch a missing text") == 1
        leads = leads.replace("among the pages shown to you (name", "among the pages shown to you or read by you (name")
    system = j["system"][:a] + "\n" + decider + leads + j["system"][b:] + "\n\n" + text
    schema = hist_packet_schema(step, j["schema"])
    fields = (lambda x: [("answer_2026", x.get("answer_2026"))]) if step == "forward" else _fields(step)
    val = validate_hist(schema, j["qids"], fields)
    user = j["user"].replace("Answer with the JSON.", "Decide from the researcher's material and submit the result.")
    return system, user, schema, (validate_back_dates(val) if step == "back2000" else val)


# ---------- the acts list: one job for the whole country, shared by every chunk as leads (Dec 7) ----------
# Chile, forward: each chunk job knows only its own searches, so a new law one job found was unknown to the other 17 (Ley 21.589
# on 3 questions against Opus's 14) and the decree behind the one changed answer was opened by none. The list is made once
# (cc/ink-opus.mjs <slug> --mode scratch --step forward --tag acts --only acts) and given to every chunk job with --leads acts.
WINDOW = {"forward": ("1 January 2023", "1 January 2026"), "back2000": ("1 January 2000", "1 January 2020")}
ACTS_BUDGET = 45
LEADS = None                                  # --leads <tag>: the acts list in ink/results-<tag>/ goes into every history job
CHUNK_KEYS = [c["key"] for c in C.CODEBOOK["chunks"]]
ACTS_SCHEMA = {"type": "object", "required": ["acts", "searched", "gaps"], "properties": {
    "acts": {"type": "array", "items": {"type": "object", "required": ["instrument", "kind", "date", "amends", "what_changes", "groups", "url", "opened"], "properties": {
        "instrument": {"type": "string", "description": "type, number and official title, e.g. 'Ley 21.655, modifica la ley N° 20.430 ...'"},
        "kind": {"type": "string", "enum": ["constitutional reform", "law", "decree with force of law", "decree or regulation", "resolution or administrative act", "court ruling", "other"]},
        "date": {"type": "string", "description": "publication date, YYYY-MM-DD"},
        "in_force": {"type": ["string", "null"], "description": "entry into force where it differs, YYYY-MM-DD"},
        "amends": {"type": "string", "description": "the acts and articles it amends, replaces, regulates or repeals"},
        "what_changes": {"type": "string", "description": "one or two sentences: what it changes for migrants or for rules that apply to them"},
        "groups": {"type": "array", "items": {"type": "string"}, "description": "keys of the indicator groups it could bear on"},
        "url": {"type": "string"}, "opened": {"type": "boolean", "description": "true when you read the act's text or its official record"}}}},
    "searched": {"type": "string", "description": "which version histories and lists you opened, and the searches that found nothing"},
    "gaps": {"type": "string", "description": "what you could not check"}}}


# back2000 on Argentina (Dec 7): 8 of the 10 answers that differed from Opus alone were on the first date, and each rested on a text of
# the old regime that no job opened (the 1994 regulation of the 1981 law, a 1998 disposition, one article of the old law).
OLD_REGIME = """- Also every text already in force on {d0}, however old, that the answer for that day rests on: the migration, nationality and foreign-labour laws of that day, and above all their regulations and the administrative dispositions under them (admission categories, change of category, family admission, grounds of expulsion, duties to report migrants, access to health, schooling and work). The regulation often holds the rule the law leaves to the executive. Give each its own date, and say in `what_changes` what it provided and when it was replaced."""


def acts_job(slug, step):
    c, (d0, d1) = H.MRD_COUNTRIES[slug], WINDOW[step]          # history.py's own entry: its portals name the key instruments, as its jobs do
    groups = "\n".join(f"- {ch['key']} ({ch['label']}): " + " ".join(Q[str(q)]["text"] for q in ch["questions"]) for ch in C.CODEBOOK["chunks"])
    system = f"""You are preparing the shared research aid for a team updating the Migrant Rights Database (MRD) for {c['name']}. Eighteen researchers will each work on one group of indicators and establish what changed in the law between {d0} and {d1}. Each works alone and sees only their own searches. Your list is the one thing they share: every act published or entering into force between those dates that could bear on any indicator. An act that is not on your list will probably be missed by all of them. You do not code any indicator.

What belongs on the list
- Laws, constitutional reforms, decrees with force of law, regulations, ministerial resolutions and administrative acts, and court rulings of general effect, published or entering into force from {d0} to {d1}, that amend, replace, regulate, suspend or repeal a rule on any of the indicator groups below.
- Not only migration law. Include general acts that change rules applying to migrants: criminal law and procedure, detention, the use of force by police or armed forces (also at the border), expulsion, labour, social security, health, education, housing, nationality, voting, trafficking and smuggling, discrimination, courts and legal aid.
- Be generous. A researcher can discard a lead in a minute; they cannot find an act nobody told them about.
{OLD_REGIME.format(d0=d0) if step == 'back2000' else ''}

The indicator groups (use these keys in `groups`)
{groups}

Where to look
{c['name']}. Legal language: {c['lang']}. {c['portals']}
{('Background: ' + c['history']) if step == 'back2000' and c.get('history') else ''}

How
- Start with the version history of each key instrument on the official portal: it lists every amending act with its date. Then search by topic for acts in the window that amend other laws, and for the official lists of laws published each year.
- Open the act's text or its official record to confirm its number, its dates and what it amends before you list it; where you could not, list it anyway with `opened` false.
- Tools: `web_search` and `read` (pass `find` on long pages). Budget: at most {ACTS_BUDGET} search/read calls, so plan them. Then call `submit` once."""
    return system, f"Make the list of acts for {c['name']}, {d0} to {d1}, and submit it."


def validate_acts(inp):
    probs = []
    v = _check(ACTS_SCHEMA, inp if isinstance(inp, dict) else None, "list", probs)
    if not probs and not v["acts"]:
        probs.append("`acts` is empty")
    if probs:
        return None, "Not accepted:\n- " + "\n- ".join(probs[:25]) + "\nCall submit again."
    for a in v["acts"]:
        a["groups"] = [g for g in a.get("groups") or [] if g in CHUNK_KEYS]
    return v, None


def acts_text(slug, step, key):
    """The acts list as a section of a history job's system prompt, or "" when no list is asked for."""
    if not LEADS:
        return ""
    d = json.load(open(os.path.join(HERE, f"results-{LEADS}", f"acts-{step}-{slug}.json"), encoding="utf-8"))["output"]
    acts = sorted(d["acts"], key=lambda a: (key not in a["groups"], a.get("date") or ""))
    L = [f"\n\nActs between {WINDOW[step][0]} and {WINDOW[step][1]}, listed once for the whole country (leads, not findings: descriptions are unchecked and the list may be incomplete). "
         "For each of your indicators, check whether any of these acts changes the provision, the answer or its application; read an act's text before you rely on it, and record it as an event on every indicator it touches. "
         "Acts marked * were thought relevant to this group; the others may be too."]
    for a in acts:
        L.append(f"- {'* ' if key in a['groups'] else ''}{a['instrument']} · {a['kind']} · published {a['date']}" + (f", in force {a['in_force']}" if a.get("in_force") else "")
                 + f" · amends: {a['amends']} · {a['what_changes']} · {a['url']}")
    return "\n".join(L)


# ---------- the two Opus runs beside it (cc/ink-opus.mjs drives them; the job texts and tools are these) ----------
# scratch: Opus does what Inkmini did, with the same brief, the same search and the same reader.
# packet:  Opus decides from what Inkmini found, no web: for each legal source the passage a script cut from the page
#          around Inkmini's quote, for each practice source the text Inkmini was shown when it read that page.
INK = os.path.join(HERE, "results")           # Inkmini's own run, the packets' source


_PAGES = {}


def _page_text(url):
    """A page's text for the packet builder, from the reader's cache only; "" when the page is not there. No network: a page the
    researcher named but never got would be fetched here, and one that hangs held Chile's due_process packet for 3.5 minutes, past
    the runner's patience, so Opus never got that chunk (Dec 7)."""
    if url not in _PAGES:
        f = os.path.join(C.CACHE, hashlib.sha1(url.encode()).hexdigest() + ".json")
        try: _PAGES[url] = json.load(open(f, encoding="utf-8"))["text"]
        except Exception: _PAGES[url] = ""
    return _PAGES[url]


@functools.lru_cache(maxsize=64)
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


def _reads(slug, key, prefix="code"):
    """What Inkmini was shown for each page it read in that job: url -> the tool results, in order."""
    f = os.path.join(INK, f"{prefix}-{slug}-{key}.transcript.json")
    by_id, out = {}, {}
    if not os.path.exists(f):          # the transcript lives on the machine that ran Inkmini (Argentina's, Dec 3): no pages shown
        return out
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


def job(slug, key, mode, step="code"):
    """One job for cc/ink-opus.mjs, as JSON: name, system, user, schema, web, budget."""
    if key == "acts":                            # the country's list of acts in the window, with search and the reader
        system, user = acts_job(slug, step)
        return dict(name=f"acts-{step}-{slug}", system=system, user=user, schema=ACTS_SCHEMA, web=True, budget=ACTS_BUDGET)
    if step in HIST_BUDGET:                      # Opus deciding a forward / back2000 chunk from Inkmini's packet
        system, user, schema, _ = hist_packet_job(slug, step, key)
        return dict(name=f"{step}-{slug}-{key}", system=system, user=user, schema=schema, web=bool(FILL), budget=FILL)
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


def accept(slug, key, mode, inp, step="code"):
    if key == "acts":
        return validate_acts(inp)
    if step in HIST_BUDGET:
        return hist_packet_job(slug, step, key)[3](inp)
    if key == "map":
        return validate_map(inp)
    ch = next(x for x in C.CODEBOOK["chunks"] if x["key"] == key)
    return (validate_packet(slug, ch) if mode == "packet" else validate_chunk(ch["questions"]))(inp)


def cli(a):
    """job <slug> <key> | tool <search|read> <name> | accept <slug> <key>   (JSON on stdin for tool and accept, the answer on stdout)"""
    if a.what == "job":
        print(json.dumps(job(a.slug, a.key, a.mode, a.step), ensure_ascii=False))
    elif a.what == "accept":
        ok, err = accept(a.slug, a.key, a.mode, json.load(sys.stdin), a.step)
        print(json.dumps({"ok": ok, "error": err}, ensure_ascii=False))
    else:
        inp = json.load(sys.stdin)
        _out = sys.stdout; sys.stdout = sys.stderr           # compile.py prints its log lines; only the result goes to stdout
        res = do_search(str(inp.get("query") or "").strip()) if a.slug == "search" else do_read(inp, a.key, 8000)
        sys.stdout = _out
        print(res)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("what", choices=["code", "sources", "forward", "back2000", "verify", "acts", "job", "tool", "accept"]); ap.add_argument("slug"); ap.add_argument("key", nargs="?")
    ap.add_argument("--mode", default="scratch", choices=["scratch", "packet"])
    ap.add_argument("--step", default="code", choices=["code", "forward", "back2000"], help="job/accept: which job the packet is for")
    ap.add_argument("--only"); ap.add_argument("--effort", default="medium"); ap.add_argument("--redo", action="store_true")
    ap.add_argument("--tag", help="a variant run: its results go to ink/results-<tag>")
    ap.add_argument("--leads", help="give every history job the acts list in ink/results-<leads>/ (made with key `acts`)")
    ap.add_argument("--fill", type=int, default=0, help="packet jobs of forward / back2000: the decider may make this many search/read calls for a missing text")
    ap.add_argument("--from", dest="src", help="packets are built from Inkmini's run in ink/results-<from> (default ink/results)")
    a = ap.parse_args()
    global LEADS, INK, FILL
    LEADS = a.leads; FILL = a.fill
    if a.src:
        INK = os.path.join(HERE, f"results-{a.src}")
    if a.tag:
        global RESULTS
        RESULTS = os.path.join(HERE, f"results-{a.tag}"); os.makedirs(RESULTS, exist_ok=True)
    only = set(a.only.split(",")) if a.only else None
    try:
        if a.what in ("job", "tool", "accept"):
            cli(a)
        else:
            if a.what in HIST_BUDGET:
                history(a.slug, a.what, only, a.effort, a.redo)
            elif a.what == "verify":
                verify(a.slug, only, a.effort, a.redo)
            elif a.what == "acts":               # Inkmini makes the country's acts list itself: ink.py acts chile --step forward --tag acts-ink
                name = f"acts-{a.step}-{a.slug}"
                if not have(name, a.redo):
                    system, user = acts_job(a.slug, a.step)
                    run_agent(name, system, user, ACTS_SCHEMA, validate_acts, a.effort, ACTS_BUDGET, max_turns=ACTS_BUDGET + 40)
            else:
                (code if a.what == "code" else sources)(a.slug, only, a.effort, a.redo)
    finally:
        try: C.browser.stop()
        except Exception: pass


if __name__ == "__main__":
    main()
