#!/usr/bin/env python3
"""PreToolUse guard for Bash: a process is stopped by its own id, never by its parent (OLA-102).

Why (2026-11-28, 7:48 am, the runner on the mini): to stop its own dev server, a run sent
`pkill -P $(ps -o ppid= -p <pid>)` and `kill $(ps -o ppid= -p <pid>)`. The dev server had been
started with `( ... &)`, so its parent was launchd (pid 1): the pkill sent SIGTERM to every process
of the user whose parent is launchd. Every sh.macplus.*, sh.tunn3l.*, sh.almanac, sh.f2, cx.ola.*
and Messages restarted; BlueBubbles stopped serving and stayed down until it was reopened by hand
(about 2 minutes without iMessage). Rule 46 says "I stop only processes I started, by their process
id, never by name"; it was only remembered, so this is code.

What it refuses:
  pkill/pgrep ... -P (by parent), any form;
  kill / pkill / killall whose arguments compute an id from a parent (ppid, `ps -o ppid`);
  kill -1 / kill -- -1 / kill 1 (everything, or launchd);
  killall -u / pkill -u (every process of a user).
What it allows: kill <literal pid>, kill $(lsof -ti tcp:PORT) and kill $! (the process itself),
pkill -f <pattern> (a name; rule 46 still applies), pgrep without -P.
Exit 2 with a message on stderr blocks the call. Tests: kill-guard-test.py.
"""
import json
import re
import sys

MSG = (
    "kill-guard: refused. Stop a process by its own id only (rule 46): kill <pid>, kill $!, or "
    "kill $(lsof -ti tcp:<port> -sTCP:LISTEN). Never by its parent (-P, ppid): a process started "
    "with ( ... &) has launchd as its parent, and signalling launchd's children stops every service "
    "on the machine (2026-11-28, OLA-102)."
)

SIGNALERS = r"(?:kill|pkill|killall|pgrep)"


def refused(cmd: str) -> bool:
    # A commit message or an issue comment may quote a refused command; git and gh signal nothing.
    if re.match(r"\s*(cd\s+\S+\s*&&\s*)?(git|gh)\s", cmd):
        return False
    # A file written by a heredoc is text, not a command run here.
    cmd = re.sub(r"<<-?\s*'?\"?(\w+)'?\"?.*?\n\1\s*$", "", cmd, flags=re.S | re.M)
    for seg in re.split(r"[;&|\n]+", cmd):
        s = seg.strip()
        if not re.search(rf"(^|[\s(`$]){SIGNALERS}\b", s):
            continue
        if re.search(r"\b(pkill|pgrep)\b[^\n]*\s-[A-Za-z]*P\b", s):
            return True
        if re.search(r"\b(pkill|killall)\b[^\n]*\s-u\b", s):
            return True
        if re.search(r"\bkill\b(\s+-\S+)*\s+(--\s+)?-1\b", s) or re.search(r"\bkill\b(\s+-\S+)*\s+1(\s|$)", s):
            return True
    # An id computed from a parent, anywhere in a kill's arguments (command substitution spans segments).
    if re.search(rf"\b{SIGNALERS}\b[^\n]*ppid", cmd):
        return True
    if re.search(r"pgrep\s+[^\n]*-P[^\n]*\|\s*xargs\s+kill", cmd):
        return True
    return False


def main() -> int:
    try:
        data = json.load(sys.stdin)
    except Exception:
        return 0
    cmd = (data.get("tool_input") or {}).get("command") or ""
    if refused(cmd):
        print(MSG, file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
