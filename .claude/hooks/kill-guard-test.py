#!/usr/bin/env python3
"""Tests for kill-guard.py: python3 .claude/hooks/kill-guard-test.py (one line per case, exit 1 on a failure)."""
import json
import os
import subprocess
import sys

HOOK = os.path.join(os.path.dirname(os.path.abspath(__file__)), "kill-guard.py")

BLOCK = [
    # The command of 2026-11-28 that stopped every service on the mini.
    "pid=$(lsof -ti tcp:4687 -sTCP:LISTEN); pkill -P $(ps -o ppid= -p $pid) 2>/dev/null; kill $(ps -o ppid= -p $pid) 2>/dev/null",
    "pkill -P 1",
    "pkill -TERM -P 72653",
    "pgrep -P 1 | xargs kill",
    "kill $(ps -o ppid= -p 1234)",
    "kill -9 -1",
    "kill -- -1",
    "kill 1",
    "killall -u admin",
    "pkill -u admin node",
]
ALLOW = [
    "kill 75019",
    "kill $!",
    "kill $(lsof -ti tcp:4687 -sTCP:LISTEN)",
    "pkill -f vmodem.py",
    "pgrep -lf BlueBubbles",
    "ps -o pid,ppid,command -p 399",
    "kill -0 75019 && echo alive",
    "kill 12 13",
    "launchctl kickstart -k gui/501/sh.macplus.code",
    "git commit -qm 'kill-guard: refuses pkill -P $(ps -o ppid= ...)'",
    'cd ~/hilma-venture && git commit -m "kill -1"',
    "python3 - <<'EOF'\ns = 'pkill -P 1'\nEOF\necho done",
]


def run(cmd: str) -> int:
    p = subprocess.run([sys.executable, HOOK], input=json.dumps({"tool_name": "Bash", "tool_input": {"command": cmd}}), capture_output=True, text=True)
    return p.returncode


bad = 0
for c in BLOCK:
    ok = run(c) == 2
    bad += not ok
    print(("ok  " if ok else "FAIL") + " blocks: " + c)
for c in ALLOW:
    ok = run(c) == 0
    bad += not ok
    print(("ok  " if ok else "FAIL") + " allows: " + c)
print(f"{len(BLOCK) + len(ALLOW) - bad} of {len(BLOCK) + len(ALLOW)}")
sys.exit(1 if bad else 0)
