#!/usr/bin/env python3
"""Tests of said-guard.py with a stand-in for the model. Run: python3 .claude/hooks/said-guard-test.py"""
import datetime
import json
import os
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
now = datetime.datetime.now(datetime.timezone.utc)
at = lambda m: (now - datetime.timedelta(minutes=m)).isoformat().replace("+00:00", "Z")
fails = 0


def transcript(*entries):
    f = tempfile.NamedTemporaryFile("w", suffix=".jsonl", delete=False)
    for e in entries:
        f.write(json.dumps(e) + "\n")
    f.close()
    return f.name


def said(text, m=5):
    return {"type": "user", "timestamp": at(m), "message": {"content": text}}


def run(cmd, path, fake):
    env = {**os.environ, "SAID_GUARD_FAKE": fake}
    r = subprocess.run([sys.executable, os.path.join(HERE, "said-guard.py")], input=json.dumps({"tool_name": "Bash", "tool_input": {"command": cmd}, "transcript_path": path, "cwd": HERE}), capture_output=True, text=True, env=env)
    return r.returncode, r.stderr


def ok(name, cond):
    global fails
    print(("ok   " if cond else "FAIL ") + name)
    fails += 0 if cond else 1


held = transcript(said("this is stupid. STOP!!"))
plain = transcript(said("make the button blue"))
queued = transcript({"type": "queue-operation", "operation": "enqueue", "timestamp": at(2), "content": "don't change that"})
old = transcript(said("STOP", m=7 * 60))
tool = transcript({"type": "user", "timestamp": at(1), "message": {"content": [{"type": "tool_result", "content": "stop"}]}})

ok("a push the judge refuses is blocked, with the reason", (lambda r: r[0] == 2 and "said guard" in r[1])(run("git push", held, "BLOCK")))
ok("an update of Ola's server the judge refuses is blocked", run("node scripts/venture/runner.mjs deploy --on studio", held, "BLOCK")[0] == 2)
ok("the judge allows: the push runs", run("git push", held, "ALLOW")[0] == 0)
ok("nothing he said holds anything back: the judge is not asked", run("git push", plain, "BLOCK")[0] == 0)
ok("a message typed while work was running counts", run("git push", queued, "BLOCK")[0] == 2)
ok("a stop from seven hours ago is out of the window", run("git push", old, "BLOCK")[0] == 0)
ok("a tool's output that says stop is not his words", run("git push", tool, "BLOCK")[0] == 0)
ok("a dry run of the update is not checked", run("node scripts/venture/runner.mjs deploy --dry", held, "BLOCK")[0] == 0)
ok("other commands are not checked", run("git status", held, "BLOCK")[0] == 0)
ok("no transcript: the command runs", run("git push", "/nonexistent.jsonl", "BLOCK")[0] == 0)
sys.exit(1 if fails else 0)
