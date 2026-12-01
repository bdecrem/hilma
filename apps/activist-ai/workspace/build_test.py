#!/usr/bin/env python3
"""The big build's loop (ola-build, OLA-575) with a fake model, a fake builder and fake tests: no VM, no browser, a second.

    python3 -I workspace/build_test.py        (workspace/check.mjs runs it on the host too)

A fake test is `need('word')`: it passes when the app's index.html holds that word. The fake builder writes the
words the case gives it for a job and a try. The clock is fake: a try takes the minutes the case says.
"""
import importlib.machinery, importlib.util, json, os, shutil, sys, tempfile, traceback
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = Path(tempfile.mkdtemp(prefix="ola-build-test-"))
os.environ["OLA_WORK"] = str(ROOT / "work")
os.environ["OLA_BUILD_DIR"] = str(ROOT / "work" / ".ola" / "build")
spec = importlib.util.spec_from_loader("olabuild", importlib.machinery.SourceFileLoader("olabuild", str(HERE / "ola-build")))
B = importlib.util.module_from_spec(spec)
spec.loader.exec_module(B)

PLAN = """# SPEC
A counter app. One page, index.html, with a button #add and a number #count. The count starts at 0 and each press adds one.
Everything stays in memory.

# JOBS
"""


def job(n, name, *needs):
    return "### Job %s — %s\n- Build: %s\n- Test:\n%s\n" % (n, name, name, "\n".join("```js\nneed('%s')\n```" % w for w in needs))


class Fake:
    """`plans`: answers to the planner/lead in order; `builds`: {(job name, try): words the builder writes, or None for nothing};
    `others`: answers for diagnosis / ruling / split, in order each."""

    def __init__(self, plans, builds, others=None, minutes=120, try_minutes=5, stop_at=None):
        self.plans, self.builds, self.others = list(plans), builds, {k: list(v) for k, v in (others or {}).items()}
        self.t, self.try_minutes, self.stop_at = 1_000_000.0, try_minutes, stop_at
        self.asked, self.prompts, self.stop = [], [], False
        self.tries = 0

    def now(self):
        return self.t

    def stopped(self):
        return self.stop

    def save(self, st):
        B.save(st)

    def chat(self, prompt, why):
        self.asked.append(why)
        self.prompts.append((why, prompt))
        if why == "plan":
            return self.plans.pop(0) if self.plans else "DONE"
        q = self.others.get(why) or []
        return q.pop(0) if q else ""

    def build_try(self, st, job, prompt, n, limit):
        self.tries += 1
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
        words = self.builds.get((job["name"], n), self.builds.get(job["name"]))
        page = work / "index.html"
        old = page.read_text() if page.exists() else ""
        if callable(words):
            page.write_text(words(old))
        elif words:
            page.write_text(old + " " + words)
        return {"work": str(work), "steps": 12, "minutes": float(self.try_minutes), "end": "done", "said": "built it", "testWrong": False, "failure": None, "diff": ""}

    def run_tests(self, folder, tests):
        text = (Path(folder) / "index.html").read_text() if (Path(folder) / "index.html").exists() else ""
        out = []
        for tid, code in tests:
            words = [w.split("'")[1] for w in code.split("need(")[1:]]
            missing = [w for w in words if w not in text]
            out.append({"id": tid, "ok": not missing, "why": "missing %s" % ", ".join(missing), "evidence": text[:200]})
        return out

    def keep(self, st, job, work, app):
        B.keep(st, job, work, app)


def new_build(minutes=120):
    import secrets
    bid = secrets.token_hex(6)
    st = {"id": bid, "state": "running", "ask": "make me a counter app with several features", "title": "a counter app", "folder": "counter-" + bid[:4], "minutes": minutes,
          "created": 1_000_000.0, "started": 1_000_000.0, "deadline": 1_000_000.0 + minutes * 60, "ended": None, "note": None, "spec": "", "jobs": [], "tests": {},
          "tries": 0, "rejected": 0, "failedRow": 0, "rounds": 0, "nextJob": 1, "nextTest": 1, "events": []}
    B.save(st)
    return st


def app_text(st):
    p = B.WORK / st["folder"] / "index.html"
    return p.read_text() if p.exists() else None


passed, failed = 0, 0


def case(name):
    def wrap(fn):
        global passed, failed
        try:
            fn()
            passed += 1
            print("ok   " + name)
        except Exception:
            failed += 1
            print("FAIL " + name)
            traceback.print_exc()
        return fn
    return wrap


@case("a job is kept: its tests pass, the app's folder holds it, the lead says DONE, the build is done")
def _():
    st = new_build()
    f = Fake([PLAN + job(1, "the button", "add-button"), "DONE"], {"the button": "add-button"})
    B.loop(st, f)
    assert st["state"] == "done", st["state"]
    assert "add-button" in app_text(st)
    assert B.counts(st)["kept"] == 1 and B.counts(st)["planned"] == 1
    assert (B.bdir(st["id"]) / "kept" / "job-1" / "index.html").exists(), "a copy of the kept version"
    assert "Finished: 1 of 1 planned jobs" in B.outcome(st), B.outcome(st)


@case("the lead says DONE early: the script refuses it while more than a fifth of the time is left, and the next round is built")
def _():
    st = new_build(minutes=60)
    f = Fake([PLAN + job(1, "the button", "add-button"), "DONE", job(2, "the counter", "count")], {"the button": "add-button", "the counter": "count"})
    B.loop(st, f)
    assert B.counts(st)["kept"] == 2, B.counts(st)
    assert "count" in app_text(st)


@case("a rejected first try is diagnosed, and the diagnosis goes to the second try, which is kept")
def _():
    st = new_build()
    seen = []
    f = Fake([PLAN + job(1, "the button", "add-button"), "DONE"], {("the button", 1): None, ("the button", 2): "add-button"}, {"diagnosis": ["The button was never added to index.html."]})
    orig = f.build_try
    f.build_try = lambda st_, j, prompt, n, lim: (seen.append(prompt), orig(st_, j, prompt, n, lim))[1]
    B.loop(st, f)
    assert st["state"] == "done" and B.counts(st)["kept"] == 1
    assert f.asked.count("diagnosis") == 1
    assert "never added" in seen[1], "the second try was told what the reviewer found"
    assert st["tries"] == 2 and st["rejected"] == 1


@case("a job that fails three tries is cut smaller by the planner, and the parts are built")
def _():
    st = new_build()
    split = job("1.1", "the number", "count") + job("1.2", "the button", "add-button")
    f = Fake([PLAN + job(1, "number and button", "count", "add-button"), "DONE"],
             {"number and button": None, "the number": "count", "the button": "add-button"}, {"split": [split]})
    B.loop(st, f)
    one = next(j for j in st["jobs"] if j["n"] == "1")
    assert one["status"] == "split" and one["tries"] == 3, one
    assert [j["n"] for j in st["jobs"] if j["status"] == "kept"] == ["1.1", "1.2"], [(j["n"], j["status"]) for j in st["jobs"]]
    assert st["state"] == "done" and "count" in app_text(st) and "add-button" in app_text(st)


@case("a job that changes a fact an earlier test holds: the planner retires that test in the same answer, and the job is kept")
def _():
    st = new_build()
    round2 = job(2, "smaller cells", "cell18") + "### Retire test t1 — job 2 makes the cells 18 instead of 22\n"
    f = Fake([PLAN + job(1, "the grid", "cell22"), round2, "DONE"], {"the grid": "cell22", "smaller cells": lambda old: old.replace("cell22", "cell18")})
    B.loop(st, f)
    assert st["tests"]["t1"]["state"] == "retired"
    assert [j["status"] for j in st["jobs"]] == ["kept", "kept"], [j["status"] for j in st["jobs"]]
    assert st["rejected"] == 0, "no try was lost to the old test"


@case("an earlier test that fails three tries in a row gets a ruling by itself, which may retire it")
def _():
    st = new_build()
    ruling = json.dumps({"test": "wrong", "id": "t1", "action": "retire", "why": "job 2 makes the cells 18"})
    split = job("2.1", "cells 18 a", "cell18") + job("2.2", "cells 18 b", "cell18")
    f = Fake([PLAN + job(1, "the grid", "cell22"), job(2, "smaller cells", "cell18"), "DONE"],
             {"the grid": "cell22", "smaller cells": lambda old: old.replace("cell22", "cell18"), "cells 18 a": lambda old: old.replace("cell22", "cell18"), "cells 18 b": "y"},
             {"ruling": [ruling], "split": [split]})
    B.loop(st, f)
    assert f.asked.count("ruling") == 1, f.asked
    assert st["tests"]["t1"]["state"] == "retired"
    assert any(j["status"] == "kept" and j["n"].startswith("2.") for j in st["jobs"]), [(j["n"], j["status"]) for j in st["jobs"]]


@case("a test that checks a size in pixels is refused by the script, and the job with no other test is not added")
def _():
    st = new_build()
    pixel = "### Job 1 — the grid\n- Build: a grid\n- Test:\n```js\nif (document.querySelector('.cell').offsetWidth !== 22) throw new Error('size')\n```\n"
    f = Fake([PLAN + pixel, PLAN + job(2, "the grid", "grid"), "DONE"], {"the grid": "grid"})
    B.loop(st, f)
    assert not any(j["n"] == "1" for j in st["jobs"]), "the pixel job was added"
    assert "in pixels" in f.prompts[1][1], "the lead was told why"
    assert B.pins_pixels("if (r.right > innerWidth) throw new Error('it does not fit')") is False
    assert B.pins_pixels("if (getComputedStyle(c).fontSize !== '14px') throw 1") is True


@case("three failed jobs in a row: the lead replans by itself")
def _():
    st = new_build(minutes=600)
    plan = PLAN + job(1, "a", "never1") + job(2, "b", "never2") + job(3, "c", "never3")
    f = Fake([plan, job(4, "d", "ok4"), "DONE"], {"d": "ok4"}, {"split": ["", "", ""]})
    B.loop(st, f)
    replans = [p for w, p in f.prompts if w == "plan" and "REPLAN NOW" in p]
    assert len(replans) == 1 and "3 jobs in a row failed" in replans[0], [p[:80] for w, p in f.prompts if w == "plan"]
    assert [j["status"] for j in st["jobs"]] == ["failed", "failed", "failed", "kept"], [j["status"] for j in st["jobs"]]


@case("out of time: the build ends on the last kept version, never a half-built try, and no job starts with under 15 minutes left")
def _():
    st = new_build(minutes=30)
    f = Fake([PLAN + job(1, "the button", "add-button") + job(2, "the reset", "reset-button")], {"the button": "add-button", "the reset": "half-built"}, try_minutes=8)
    B.loop(st, f)
    assert st["state"] == "out_of_time", st["state"]
    assert app_text(st).strip() == "add-button", app_text(st)
    # job 2 started with 22 minutes left; its later tries ran into the deadline (each cut at the time left); no job 3
    assert st["tries"] == 4 and len(st["jobs"]) == 2, "tries %d" % st["tries"]
    assert "Out of time: 1 of 2 planned jobs" in B.outcome(st), B.outcome(st)


@case("stop: the build ends at once, the folder holds the last kept version")
def _():
    st = new_build()
    f = Fake([PLAN + job(1, "the button", "add-button") + job(2, "the reset", "reset-button")], {"the button": "add-button", "the reset": "half-built"}, stop_at=2)
    B.loop(st, f)
    assert st["state"] == "stopped", st["state"]
    assert app_text(st).strip() == "add-button"
    assert B.load(st["id"])["state"] == "stopped", "saved"


@case("the commands: propose writes it down and nothing runs; start without the front desk's yes does not start; api set running starts it; stop asks the runner")
def _():
    import subprocess
    env = dict(os.environ, OLA_BUILD_WAIT="1")
    run = lambda *a: subprocess.run([sys.executable, "-I", str(HERE / "ola-build"), *a], env=env, capture_output=True, text=True)
    p = run("propose", "make me a city builder game with roads, houses and a clock", "--minutes", "25")
    assert p.returncode == 0 and "It does not run yet" in p.stdout, p.stdout + p.stderr
    bid = p.stdout.split()[3].rstrip(":")
    st = B.load(bid)
    assert st["state"] == "proposed" and st["folder"].startswith("city-builder"), st["folder"]
    s = run("start", bid)
    assert s.returncode == 1 and "Not started" in s.stdout, s.stdout
    r = json.loads(run("api", "set", "--job", bid, "--state", "running").stdout)
    assert r["state"] == "running" and r["secondsLeft"] and r["secondsLeft"] <= 25 * 60
    assert run("start", bid).stdout.startswith("Started")
    assert "Running" in run("status").stdout
    assert run("stop", bid).returncode == 0 and B.stop_asked(bid)
    assert json.loads(run("api", "list").stdout)["builds"][0]["id"] == bid
    assert run("propose", "x").returncode == 2


print("%d passed, %d failed" % (passed, failed))
shutil.rmtree(ROOT, ignore_errors=True)
sys.exit(1 if failed else 0)
