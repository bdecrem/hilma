#!/usr/bin/env python3
"""The big build's loop (ola-build, OLA-575) with a fake model, a fake builder and fake tests: no VM, a few seconds.

    python3 -I workspace/build_test.py        (workspace/check.mjs runs it on the host too)

A fake test is `need('word')`: it passes when the app's index.html holds that word. The fake builder writes the
words the case gives it for a job and a try (or, by default, every word its tests need). The clock is fake: a
try takes the minutes the case says. The fake lead, once its written answers run out, plans one job for each
open feature it is shown. The last cases run real Chrome against a real server.py (skipped with no Chrome here).
"""
import glob, importlib.machinery, importlib.util, json, os, re, shutil, sys, tempfile, traceback
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = Path(tempfile.mkdtemp(prefix="ola-build-test-"))
os.environ["OLA_WORK"] = str(ROOT / "work")
os.environ["OLA_BUILD_DIR"] = str(ROOT / "work" / ".ola" / "build")
spec = importlib.util.spec_from_loader("olabuild", importlib.machinery.SourceFileLoader("olabuild", str(HERE / "ola-build")))
B = importlib.util.module_from_spec(spec)
spec.loader.exec_module(B)

DESIGN = ("A counter app. One page, index.html, with a button #add and a number #count. The count starts at 0 and each press adds one."
          " Everything a person does shows at once; the numbers are kept by the page.\n## Shared\nindex.html holds #add and #count; app.js holds add().\n"
          "## Screens\nOne screen: the number in the middle, the button under it.")


def master(names, design=DESIGN, name="Counter"):
    """A plan with these feature names, all in round 1."""
    return "# APP\nName: %s\nA counter for one person.\n# DESIGN\n%s\n# FEATURES\n## Round 1 — the core\n%s\n" % (
        name, design, "\n".join("%d. %s — %s does its part" % (i, n, n) for i, n in enumerate(names, 1)))


def job(n, name, *needs, f=None, code=None):
    tests = code if code is not None else "\n".join("```js\nneed('%s')\n```" % w for w in needs)
    return "### Job %s — %s\n- Features: %s\n- Build: %s\n- Test:\n%s\n" % (n, name, n if f is None else f, name, tests)


class Fake:
    """`masters`: answers to the planner (the plan and later rounds); `plans`: the lead's answers in order, then the fake lead;
    `builds`: {(job name, try): words the builder writes, None for nothing, or a function of the old page}; `others`: diagnosis / ruling / split."""

    def __init__(self, masters, plans=(), builds=None, others=None, try_minutes=5, stop_at=None, lead=None):
        self.masters, self.plans, self.builds = list(masters), list(plans), builds or {}
        self.others = {k: list(v) for k, v in (others or {}).items()}
        self.t, self.try_minutes, self.stop_at, self.lead = 1_000_000.0, try_minutes, stop_at, lead
        self.asked, self.prompts, self.stop, self.tries = [], [], False, 0

    def now(self):
        return self.t

    def stopped(self):
        return self.stop

    def save(self, st):
        B.save(st)

    def chat(self, prompt, why):
        self.asked.append(why)
        self.prompts.append((why, prompt))
        if why in ("master", "extend"):
            return self.masters.pop(0) if self.masters else "NOTHING"
        if why == "plan":
            if self.plans:
                return self.plans.pop(0)
            return (self.lead or auto_lead)(prompt)
        q = self.others.get(why) or []
        return q.pop(0) if q else ""

    def build_try(self, st, job, prompt, n, limit):
        self.tries += 1
        self.last_prompt = prompt
        if self.stop_at and self.tries >= self.stop_at:
            self.stop = True
            raise B.Ended("stopped")
        self.t += min(self.try_minutes * 60, limit)
        work = ROOT / "tries" / st["id"] / ("%s-%d" % (job["n"], n))
        shutil.rmtree(work, ignore_errors=True)
        app = B.WORK / st["folder"]
        if app.is_dir():
            shutil.copytree(app, work)
        else:
            work.mkdir(parents=True)
        key = (job["name"], n)
        words = self.builds[key] if key in self.builds else self.builds.get(job["name"], "AUTO")
        if words == "AUTO":
            words = " ".join(w for t in job["tests"] for w in needs_of(st["tests"][t]["code"]))
        page = work / "index.html"
        old = page.read_text() if page.exists() else ""
        if callable(words):
            page.write_text(words(old))
        elif words:
            page.write_text(old + " " + words)
        return {"work": str(work), "steps": 12, "minutes": float(self.try_minutes), "end": "done", "said": "built it", "testWrong": False, "failure": None, "diff": "", "changed": ["index.html"] if words else []}

    def run_tests(self, folder, tests):
        text = (Path(folder) / "index.html").read_text() if (Path(folder) / "index.html").exists() else ""
        out = []
        for tid, code in tests:
            missing = [w for w in needs_of(code) if w not in text]
            out.append({"id": tid, "ok": not missing, "why": "missing %s" % ", ".join(missing), "evidence": text[:200]})
        return out

    def keep(self, st, job, work, app):
        B.keep(st, job, work, app)


def needs_of(code):
    return [w.split("'")[1] for w in code.split("need(")[1:]]


def auto_lead(prompt):
    """One job for each open feature the lead is shown (at most four), each with a test of its own word."""
    m = re.search(r"Answer with the next jobs \(at most (\d+)\), numbered from (\d+)", prompt)
    k, n0 = int(m.group(1)), int(m.group(2))
    opens = re.findall(r"^(\d+)\. \[open\] ([^:]+):", prompt, re.M)[:k]
    return "".join(job(n0 + i, name, "w%s" % fn, f=fn) for i, (fn, name) in enumerate(opens)) or "DONE"


def new_build(minutes=40, ask="make me a counter app with several features", plan=None):
    import secrets
    bid = secrets.token_hex(6)
    st = {"id": bid, "state": "running", "ask": ask, "title": "a counter app", "folder": "counter-" + bid[:4], "minutes": minutes,
          "created": 1_000_000.0, "started": 1_000_000.0, "deadline": 1_000_000.0 + minutes * 60, "ended": None, "note": None, "spec": "", "jobs": [], "tests": {},
          "tries": 0, "rejected": 0, "failedRow": 0, "rounds": 0, "nextJob": 1, "nextTest": 1, "events": []}
    if plan:
        B.add_features(st, B.parse_plan(plan), True)
    B.save(st)
    return st


def app_text(st):
    p = B.WORK / st["folder"] / "index.html"
    return p.read_text() if p.exists() else None


def plan_prompts(f):
    return [p for w, p in f.prompts if w == "plan"]


passed, failed, skipped = 0, 0, 0


def case(name):
    def wrap(fn):
        global passed, failed, skipped
        try:
            r = fn()
            if r == "skip":
                skipped += 1
                print("skip " + name)
            else:
                passed += 1
                print("ok   " + name)
        except Exception:
            failed += 1
            print("FAIL " + name)
            traceback.print_exc()
        return fn
    return wrap


THREE = ["the button", "the counter", "the reset"]


@case("the plan comes first; jobs build its features; when all are built the planner twice has nothing to add, and the build is done")
def _():
    st = new_build(minutes=40)
    f = Fake([master(THREE + ["the colors", "the sound"])], [job(1, "the button", "add-button", f=1)], {"the button": "add-button"})
    B.loop(st, f)
    assert f.asked[0] == "master", f.asked
    assert st["state"] == "done", (st["state"], st["note"])
    assert "add-button" in app_text(st)
    assert [x["status"] for x in st["plan"]["features"]] == ["built"] * 5, st["plan"]["features"]
    assert f.asked.count("extend") == 2 and st["plan"]["nothing"] == 2, f.asked
    assert "Finished: 5 of 5 features built" in B.outcome(st), B.outcome(st)
    assert (B.WORK / st["folder"] / "PLAN.md").read_text().count("[x]") == 5, "PLAN.md marks what was built"
    assert (B.bdir(st["id"]) / "kept" / "job-1" / "index.html").exists(), "a copy of the kept version"


@case("a plan with too few features for the time is refused with the reason, then the longer one is taken")
def _():
    assert B.min_features(6 * 3600) == 45 and B.min_features(2 * 3600) == 15 and B.min_features(25 * 60) == 3
    st = new_build(minutes=40)
    f = Fake([master(["a", "b"]), master(["a", "b", "c", "d", "e"])])
    B.loop(st, f)
    assert f.asked[:2] == ["master", "master"], f.asked
    assert "it has 2 features" in f.prompts[1][1] and "needs at least 5" in f.prompts[1][1], f.prompts[1][1][-400:]
    assert len(st["plan"]["features"]) >= 5
    assert any(r["kind"] == "plan too short" for r in st["refusals"])


@case("a plan that stays too short three times: no build, and the proposal says how long a plan that size is for")
def _():
    st = new_build(minutes=40)
    f = Fake([master(["a", "b", "c"])] * 3)
    B.loop(st, f)
    assert st["state"] == "failed" and "plan" not in st, st["state"]
    assert f.asked == ["master"] * 3


@case("a job that names no open feature is filler: refused, and the lead is told why")
def _():
    st = new_build(minutes=40)
    filler = "### Job 1 — polish\n- Build: none required\n- Test:\n```js\nneed('x')\n```\n"
    f = Fake([master(THREE + ["d", "e"])], [filler])
    B.loop(st, f)
    assert not any(j["name"] == "polish" for j in st["jobs"]), "the filler job was added"
    assert "names no open feature" in plan_prompts(f)[1], plan_prompts(f)[1][-600:]
    assert st["state"] == "done" and B.counts(st)["built"] == 5
    assert any(r["kind"] == "filler" for r in st["refusals"])


@case("DONE while features are open is refused; dropping a feature needs a reason, and is recorded")
def _():
    st = new_build(minutes=40)
    f = Fake([master(THREE + ["the sound", "the colors"])], ["DONE", "### Drop feature 4\n", "### Drop feature 4 — the page has no audio and the person asked for none\n"])
    B.loop(st, f)
    p = plan_prompts(f)
    assert "DONE: features 1, 2, 3, 4, 5 are not built yet" in p[1], p[1][-500:]
    assert "only with its reason" in p[2], p[2][-500:]
    four = B.feature(st, 4)
    assert four["status"] == "dropped" and "no audio" in four["why"], four
    assert st["state"] == "done" and B.counts(st)["built"] == 4 and B.counts(st)["dropped"] == 1


@case("finished early: the planner adds a round sized to the time left, and it is built")
def _():
    st = new_build(minutes=60)
    seven = ["f%d" % i for i in range(1, 8)]
    more = "## Round 2 — more\n" + "\n".join("%d. g%d — more of it" % (7 + i, i) for i in range(1, 6))
    f = Fake([master(seven), more], try_minutes=2)
    B.loop(st, f)
    ext = [p for w, p in f.prompts if w == "extend"][0]
    assert "at least 5 new features" in ext, ext[-700:]
    assert st["plan"]["extensions"] == 1 and len(st["plan"]["features"]) == 12, len(st["plan"]["features"])
    assert B.counts(st)["built"] == 12 and st["state"] == "done", (B.counts(st), st["state"])
    assert [r["n"] for r in st["plan"]["rounds"]] == [1, 2]


@case("an ask with sign-up cannot end done without a sign-up, reload, log-in test; the script adds the feature and holds its job to it")
def _():
    st = new_build(minutes=40, ask="a notes app: people sign up with a name and password, and their notes are saved on the server")
    assert B.needs_signin(st["ask"]) and not B.needs_signin("a calculator with big buttons")
    weak = job(6, "sign-in that lasts", "login", f=6)
    real = job(7, "sign-in that lasts", f=6, code="```js\nneed('signup')\n// fills the password box\nawait user.reload()\nneed('kept')\n```")

    def lead(prompt):
        if "[open] Sign-in that lasts" in prompt:
            return weak if not any("needs a test that signs up" in p for p in plan_prompts(f)) else real
        return auto_lead(prompt)

    f = Fake([master(THREE + ["d", "e"])], lead=lead)
    B.loop(st, f)
    assert any("needs a test that signs up" in p for p in plan_prompts(f)), "the weak job was refused with the reason"
    assert B.signin_ok(st) and st["state"] == "done", (st["state"], st["note"])
    assert B.feature(st, 6)["required"] and B.feature(st, 6)["status"] == "built"
    # and a lead that never writes it: the build does not end "done"
    st2 = new_build(minutes=40, ask=st["ask"])
    f2 = Fake([master(THREE + ["d", "e"])], lead=lambda p: weak.replace("Job 6", "Job %s" % re.search(r"numbered from (\d+)", p).group(1)) if "[open] Sign-in" in p else auto_lead(p))
    B.loop(st2, f2)
    assert st2["state"] != "done" and not B.signin_ok(st2), st2["state"]


@case("the builder is told the shared names and its features' part of the design, not a 12,000-character design")
def _():
    sections = "\n".join("## %s\n%s" % (w, ("The %s rules: prices, timings and what a person sees. " % w) * 22) for w in
                         ["Roads", "Houses", "Shops", "Farms", "Parks", "Money", "Population", "Night", "Happiness", "Saving"])
    design = "A city builder.\n## Shared\nindex.html, game.js (the map), econ.js (money), server.py (/api/save, /api/load).\n" + sections
    assert len(design) > 12000, len(design)
    st = new_build(minutes=40, plan=master(["houses on the map", "the shops", "farms", "parks", "money"], design=design, name="Town"))
    j = {"n": "1", "name": "houses", "build": "x", "tests": [], "features": [1]}
    b = B.brief(st, j)
    assert len(b) < 8000, len(b)
    assert "econ.js" in b and "Houses rules" in b and "Farms rules" not in b, b[:500]
    prompt = B.builder_prompt(st, j, None)
    assert len(prompt) < 9500, len(prompt)
    print("     (builder prompt %d characters for a %d-character design)" % (len(prompt), len(design)))


@case("a rejected first try is diagnosed, and the diagnosis goes to the second try, which is kept")
def _():
    st = new_build()
    f = Fake([master(THREE + ["d", "e"])], [job(1, "the button", "add-button", f=1)], {("the button", 1): None, ("the button", 2): "add-button"},
             {"diagnosis": ["The button was never added to index.html."]})
    seen = []
    orig = f.build_try
    f.build_try = lambda st_, j, prompt, n, lim: (seen.append(prompt), orig(st_, j, prompt, n, lim))[1]
    B.loop(st, f)
    assert st["state"] == "done" and B.feature(st, 1)["status"] == "built"
    assert f.asked.count("diagnosis") == 1
    assert "never added" in seen[1], "the second try was told what the reviewer found"


@case("a job that fails three tries is cut smaller by the planner; the parts carry its feature, built when they are kept")
def _():
    st = new_build()
    split = job("1.1", "the number", "count") + job("1.2", "the button", "add-button")
    f = Fake([master(THREE + ["d", "e"])], [job(1, "number and button", "count", "add-button", f=1)],
             {"number and button": None, "the number": "count", "the button": "add-button"}, {"split": [split]})
    B.loop(st, f)
    one = next(j for j in st["jobs"] if j["n"] == "1")
    assert one["status"] == "split" and one["tries"] == 3, one
    assert [j["n"] for j in st["jobs"] if j["status"] == "kept"][:2] == ["1.1", "1.2"], [(j["n"], j["status"]) for j in st["jobs"]]
    assert B.feature(st, 1)["status"] == "built" and B.feature(st, 1)["job"] == "1.2"


@case("a job that changes a fact an earlier test holds: the lead retires that test in the same answer, and the job is kept")
def _():
    st = new_build()
    round2 = job(2, "smaller cells", "cell18", f=2) + "### Retire test t1 — job 2 makes the cells 18 instead of 22\n"
    f = Fake([master(THREE + ["d", "e"])], [job(1, "the grid", "cell22", f=1), round2], {"the grid": "cell22", "smaller cells": lambda old: old.replace("cell22", "cell18")})
    B.loop(st, f)
    assert st["tests"]["t1"]["state"] == "retired"
    assert st["rejected"] == 0, "no try was lost to the old test"


@case("an earlier test that fails three tries in a row gets a ruling by itself, which may retire it")
def _():
    st = new_build()
    ruling = json.dumps({"test": "wrong", "id": "t1", "action": "retire", "why": "job 2 makes the cells 18"})
    split = job("2.1", "cells 18 a", "cell18") + job("2.2", "cells 18 b", "cell18")
    f = Fake([master(THREE + ["d", "e"])], [job(1, "the grid", "cell22", f=1), job(2, "smaller cells", "cell18", f=2)],
             {"the grid": "cell22", "smaller cells": lambda old: old.replace("cell22", "cell18"), "cells 18 a": lambda old: old.replace("cell22", "cell18"), "cells 18 b": "y"},
             {"ruling": [ruling], "split": [split]})
    B.loop(st, f)
    assert f.asked.count("ruling") == 1, f.asked
    assert st["tests"]["t1"]["state"] == "retired"


@case("a test that checks a size in pixels is refused by the script, and the job with no other test is not added")
def _():
    st = new_build()
    pixel = "### Job 1 — the grid\n- Features: 1\n- Build: a grid\n- Test:\n```js\nif (document.querySelector('.cell').offsetWidth !== 22) throw new Error('size')\n```\n"
    f = Fake([master(THREE + ["d", "e"])], [pixel])
    B.loop(st, f)
    assert "in pixels" in plan_prompts(f)[1], "the lead was told why"
    assert B.pins_pixels("if (r.right > innerWidth) throw new Error('it does not fit')") is False
    assert B.pins_pixels("if (getComputedStyle(c).fontSize !== '14px') throw 1") is True


@case("three failed jobs in a row: the lead replans by itself")
def _():
    st = new_build(minutes=600)
    plan = job(1, "a", "never1", f=1) + job(2, "b", "never2", f=2) + job(3, "c", "never3", f=3)
    f = Fake([master(["f%d" % i for i in range(1, 76)])], [plan], {"a": None, "b": None, "c": None}, {"split": ["", "", ""]}, try_minutes=1)
    f.lead = lambda p: (B.Ended, (_ for _ in ()).throw(B.Ended("stopped")))[1] if "REPLAN NOW" in p else auto_lead(p)
    B.loop(st, f)
    replans = [p for p in plan_prompts(f) if "REPLAN NOW" in p]
    assert len(replans) == 1 and "3 jobs in a row failed" in replans[0]
    assert [j["status"] for j in st["jobs"]][:3] == ["failed"] * 3


@case("out of time: the build ends on the last kept version, never a half-built try")
def _():
    st = new_build(minutes=30)
    f = Fake([master(THREE)], [job(1, "the button", "add-button", f=1) + job(2, "the reset", "reset-button", f=2)],
             {"the button": "add-button", "the reset": "half-built"}, try_minutes=8)
    B.loop(st, f)
    assert st["state"] == "out_of_time", st["state"]
    assert app_text(st).strip() == "add-button", app_text(st)
    assert "Out of time: 1 of 3 features built" in B.outcome(st), B.outcome(st)


@case("stop: the build ends at once, the folder holds the last kept version")
def _():
    st = new_build()
    f = Fake([master(THREE + ["d", "e"])], [job(1, "the button", "add-button", f=1) + job(2, "the reset", "reset-button", f=2)],
             {"the button": "add-button", "the reset": "half-built"}, stop_at=2)
    B.loop(st, f)
    assert st["state"] == "stopped" and app_text(st).strip() == "add-button"


@case("report: one screen of facts (time, features, causes of rejection, refused answers)")
def _():
    st = new_build(minutes=40)
    f = Fake([master(["a", "b", "c", "d", "e"])], ["### Job 1 — polish\n- Build: none\n- Test:\n```js\nneed('x')\n```\n"],
             {("a", 1): None}, {"diagnosis": [""]})
    B.loop(st, f)
    text = "\n".join(B.report_lines(st))
    assert "5 features (at least 5 for the time)" in text and "5 built" in text, text
    assert "its own test failed 1" in text and "filler 1" in text, text
    assert "Sign-in test: not needed" in text


@case("the commands: propose writes the plan and nothing runs; the yes waits for the plan; api set running starts it; stop asks the runner")
def _():
    import subprocess
    plans = ROOT / "plans.txt"
    plans.write_text(master(["roads", "houses", "a clock"], name="Tiny Town"))
    env = dict(os.environ, OLA_BUILD_WAIT="1", OLA_BUILD_PLAN_TEXT=str(plans), OLA_BUILD_PLAN_WAIT="20")
    run = lambda *a, **k: subprocess.run([sys.executable, "-I", str(HERE / "ola-build"), *a], env=k.get("env", env), capture_output=True, text=True)
    p = run("propose", "make me a city builder game with roads, houses and a clock", "--minutes", "25")
    assert p.returncode == 0 and "Proposed big build" in p.stdout and "Tiny Town, 3 features in 1 rounds" in p.stdout, p.stdout + p.stderr
    bid = p.stdout.split()[3].rstrip(":")
    st = B.load(bid)
    assert st["state"] == "proposed" and st["folder"].startswith("city-builder") and st["planState"] == "ready", st
    assert "Tiny Town" in (B.WORK / st["folder"] / "PLAN.md").read_text()
    card = json.loads(run("api", "status", "--job", bid).stdout)["plan"]
    assert card["name"] == "Tiny Town" and card["features"] == 3 and card["rounds"][0]["features"] == ["roads", "houses", "a clock"], card
    s = run("start", bid)
    assert s.returncode == 1 and "Not started" in s.stdout, s.stdout
    r = json.loads(run("api", "set", "--job", bid, "--state", "running").stdout)
    assert r["state"] == "running" and r["secondsLeft"] and r["secondsLeft"] <= 25 * 60
    assert run("start", bid).stdout.startswith("Started")
    assert "Running: 0 of 3 features built" in run("status").stdout
    assert run("stop", bid).returncode == 0 and B.stop_asked(bid)
    assert json.loads(run("api", "list").stdout)["builds"][0]["id"] == bid
    assert run("report", bid).stdout.startswith("Build %s: Tiny Town" % bid)
    # a plan still being written: the front desk's yes is refused, nothing starts
    st2 = dict(st, id="0123456789ab", state="proposed", planState="writing")
    st2.pop("plan")
    B.save(st2)
    no = run("api", "set", "--job", st2["id"], "--state", "running")
    assert no.returncode == 3 and "not written yet" in no.stderr, no.stderr
    # a planner that writes too little: propose says so and starts nothing
    plans.write_text(master(["roads"], name="Tiny"))
    q = run("propose", "make me a city builder game with roads and houses", "--minutes", "60")
    assert q.returncode == 1 and "no plan with enough features" in q.stdout, q.stdout + q.stderr
    assert run("propose", "x").returncode == 2


# ---------------------------------------------------------------- who writes the plan (OLA-582)

def fake_gateway(planner, waits=1, n=40):
    """A gateway on loopback. `planner`: "plan" (425 `waits` times, then a 5-feature plan), "short" (then a 2-feature plan),
    a status number (always that), or None (not served: 503 not configured). general always answers a 5-feature plan.
    Returns (address, the models asked in order)."""
    import http.server, threading
    seen = []
    left = [waits]

    class H(http.server.BaseHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def do_POST(self):
            body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
            seen.append(body["model"])
            code, out = 200, None
            if body["model"] == "planner":
                if planner is None or isinstance(planner, int):
                    code = planner or 503
                elif left[0] > 0:
                    left[0] -= 1
                    code = 425
                else:
                    out = master(["a", "b"] if planner == "short" else ["f%d" % i for i in range(n)], name="By Small")
            else:
                out = master(["f%d" % i for i in range(n)], name="By general")
            data = json.dumps({"choices": [{"message": {"role": "assistant", "content": out}}]} if code == 200 else {"error": {"message": "no"}}).encode()
            self.send_response(code)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), H)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return "127.0.0.1:%d" % srv.server_address[1], seen


def plan_with(gw, minutes=180, waited=None):
    st = new_build(minutes=minutes)
    os.environ["OLA_BUILD_GATEWAY"], os.environ["OLA_BUILD_PLANNER_POLL_S"] = gw, "0.05"
    B.PLANNER_POLL_S = 0.05
    try:
        B.plan_round(st, B.AgentChat(use_planner=minutes >= B.PLANNER_MIN, on_wait=waited).chat, minutes * 60)
    finally:
        os.environ.pop("OLA_BUILD_GATEWAY")
    return st


@case("a long build's master plan is asked of the planner once; while it writes the card is told; its plan is recorded as Inkling 2 Small's")
def _():
    gw, seen = fake_gateway("plan", waits=3)
    told = []
    st = plan_with(gw, waited=lambda: told.append(1))
    assert seen == ["planner"] * 4, seen
    assert told == [1], told
    assert st["plan"]["name"] == "By Small" and st["planBy"] == "planner" and st["planMin"] >= 1, st.get("planBy")
    assert "Plan written by Inkling 2 Small on this machine in 1 minute." in B.plan_md(st), B.plan_md(st)
    assert "Plan written by Inkling 2 Small on this machine" in "\n".join(B.report_lines(st))
    # a writing plan is not called stopped after 15 minutes while the planner has it
    assert B.plan_state({"planState": "writing", "created": B.now() - 60 * 60, "planWriter": "planner"}) == "writing"
    assert B.plan_state({"planState": "writing", "created": B.now() - 60 * 60}) == "failed"


@case("no planner, a planner error, a short plan or a short build: Ola's own model writes it, and the planner is never asked twice")
def _():
    for planner, want in ((None, ["planner", "general"]), (500, ["planner", "general"]), ("short", ["planner", "general"])):
        gw, seen = fake_gateway(planner, waits=0)
        st = plan_with(gw)
        assert seen == want, (planner, seen)
        assert st["plan"]["name"] == "By general" and st["planBy"] == "general", planner
        assert "Plan written by Ola's own model." in B.plan_md(st)
    gw, seen = fake_gateway("plan")
    st = plan_with(gw, minutes=45)
    assert seen == ["general"], seen
    # an added round stays on general
    gw, seen = fake_gateway("plan")
    os.environ["OLA_BUILD_GATEWAY"] = gw
    try:
        B.AgentChat(use_planner=True).chat("more", "extend")
    finally:
        os.environ.pop("OLA_BUILD_GATEWAY")
    assert seen == ["general"], seen


# ---------------------------------------------------------------- real Chrome, a real server.py

def chrome():
    c = os.environ.get("OLA_PAGE_CHROMIUM") or next(iter(sorted(glob.glob(os.path.expanduser("~/Library/Caches/ms-playwright/chromium_headless_shell-*/chrome-headless-shell-*/chrome-headless-shell")))[::-1]), None)
    if c:
        os.environ["OLA_PAGE_CHROMIUM"] = c
        return True
    P = B._load("olapage", "ola-page")
    return any(os.access(x, os.X_OK) for x in P.CANDIDATES) or bool(shutil.which("chromium-headless-shell"))


SERVER = r'''
import hashlib, http.server, json, os, secrets
DATA = os.environ["DATA_DIR"]
def db():
    try: return json.load(open(os.path.join(DATA, "db.json")))
    except OSError: return {"users": {}, "sessions": {}, "notes": {}}
def put(d): json.dump(d, open(os.path.join(DATA, "db.json"), "w"))
class H(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def send(self, code, obj, cookie=None):
        b = json.dumps(obj).encode(); self.send_response(code); self.send_header("Content-Type", "application/json")
        if cookie: self.send_header("Set-Cookie", "sid=%s; Path=/; HttpOnly; SameSite=Lax" % cookie)
        self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)
    def who(self, d):
        c = dict(x.strip().split("=", 1) for x in (self.headers.get("Cookie") or "").split(";") if "=" in x)
        return d["sessions"].get(c.get("sid", ""))
    def do_GET(self):
        d = db(); u = self.who(d)
        if self.path == "/api/me": return self.send(200, {"user": u, "note": d["notes"].get(u, "") if u else ""})
        self.send(404, {})
    def do_POST(self):
        d = db(); body = json.loads(self.rfile.read(int(self.headers.get("Content-Length") or 0)) or b"{}")
        if self.path in ("/api/signup", "/api/login"):
            h = hashlib.sha256(body["password"].encode()).hexdigest()
            if self.path == "/api/signup": d["users"][body["name"]] = h
            elif d["users"].get(body["name"]) != h: return self.send(401, {"error": "wrong"})
            s = secrets.token_hex(8); d["sessions"][s] = body["name"]; put(d); return self.send(200, {"user": body["name"]}, s)
        u = self.who(d)
        if self.path == "/api/note" and u: d["notes"][u] = body["note"]; put(d); return self.send(200, {"ok": True})
        self.send(403, {})
http.server.HTTPServer(("127.0.0.1", int(os.environ["PORT"])), H).serve_forever()
'''

PAGE = r'''<!doctype html><meta charset="utf-8"><title>Notes</title>
<div id="signin"><input id="name" placeholder="Name"><input id="pass" type="password"><button id="signup">Sign up</button><button id="login">Log in</button></div>
<div id="app" hidden><p id="hello"></p><textarea id="note"></textarea><button id="save">Save</button><p id="saved"></p></div>
<script>
async function post(p, b) { const r = await fetch(p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }); return r.json() }
function show(me) { document.querySelector('#signin').hidden = !!me.user; document.querySelector('#app').hidden = !me.user; if (me.user) { document.querySelector('#hello').textContent = 'Hello ' + me.user; document.querySelector('#note').value = me.note || '' } }
async function sign(path) { const r = await post(path, { name: document.querySelector('#name').value, password: document.querySelector('#pass').value }); if (r.user) show(await (await fetch('api/me')).json()) }
document.querySelector('#signup').onclick = () => sign('api/signup')
document.querySelector('#login').onclick = () => sign('/api/login')
document.querySelector('#save').onclick = async () => { await post('api/note', { note: document.querySelector('#note').value }); localStorage.setItem('savedAt', 'now'); document.querySelector('#saved').textContent = 'Saved' }
fetch('api/me').then((r) => r.json()).then(show)
</script>'''

SIGNIN_TEST = """await user.type('#name', 'ada')
await user.type('#pass', 'secret-pass-1')
await user.click('#signup')
await user.wait(500)
await user.type('#note', 'buy bread')
await user.click('#save')
await user.wait(400)
await user.reload()
await user.wait(500)
if (!document.querySelector('#app').hidden && document.querySelector('#note').value === 'buy bread') return
await user.type('#name', 'ada')
await user.type('#pass', 'secret-pass-1')
await user.click('#login')
await user.wait(500)
if (document.querySelector('#note').value !== 'buy bread') throw new Error('the note is gone after a reload and a log-in')
if (localStorage.getItem('savedAt') !== 'now') throw new Error('localStorage did not keep its value')"""


def fixture(server=SERVER):
    d = Path(tempfile.mkdtemp(dir=ROOT)) / "notes-app"
    d.mkdir()
    (d / "index.html").write_text(PAGE)
    if server:
        (d / "server.py").write_text(server)
    return d


@case("real Chrome: server.py starts for each test on empty data; a sign-up, save, reload, log-in test passes; a feature test starts signed up")
def _():
    if not chrome():
        return "skip"
    assert B.is_signin_test(SIGNIN_TEST)
    d = fixture()
    feature_test = "if (document.querySelector('#app').hidden) throw new Error('not signed in')\nif (!document.querySelector('#hello').textContent.startsWith('Hello tester')) throw new Error('who?')"
    fresh = "await user.type('#name', 'ada')\nawait user.type('#pass', 'other-pass')\nawait user.click('#login')\nawait user.wait(400)\nif (!document.querySelector('#app').hidden) throw new Error('the data of the last test is still there')"
    res = B.run_tests(str(d), [("t1", SIGNIN_TEST), ("t2", feature_test), ("t3", fresh)], mount="notes-app")
    assert [r["ok"] for r in res] == [True, True, True], res
    assert not (d / ".data").exists(), "the test's data went elsewhere"


@case("real Chrome: a page that keeps its sign-up form on screen after the sign-up fails a feature test with that reason")
def _():
    if not chrome():
        return "skip"
    d = fixture()
    (d / "index.html").write_text(PAGE.replace("document.querySelector('#signin').hidden = !!me.user; ", ""))
    res = B.run_tests(str(d), [("t1", "if (document.querySelector('#app').hidden) throw new Error('not signed in')")], mount="notes-app")
    assert res[0]["ok"] is False and "password field is still showing" in res[0]["why"], res


@case("real Chrome: a server.py that will not start fails the test with that reason; with no server.py a call to it fails")
def _():
    if not chrome():
        return "skip"
    broken = B.run_tests(str(fixture("raise SystemExit('no port today')")), [("t1", "return")], mount="notes-app")
    assert not broken[0]["ok"] and "server.py stopped as it started: no port today" in broken[0]["why"], broken
    none = B.run_tests(str(fixture(None)), [("t1", SIGNIN_TEST)], mount="notes-app")
    assert not none[0]["ok"], none


print("%d passed, %d failed, %d skipped" % (passed, failed, skipped))
shutil.rmtree(ROOT, ignore_errors=True)
sys.exit(1 if failed else 0)
