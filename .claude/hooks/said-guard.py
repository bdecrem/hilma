#!/usr/bin/env python3
"""PreToolUse guard for Bash: before work leaves this machine (`git push`, an update of Ola's server),
a second model reads what Bart said last and what is about to ship, and refuses when the two disagree.

Why (Dec 2, 2026, correction 150): Bart said "this si stupid. STOP!!" and then "your logic is fine...
for now", and asked to see the demo apps first. The session committed, pushed and put on the Studio a
change to exactly that logic (OLA-588). His words: "I TOLD YOU NOT TO CHANGE THAT", "YOU DID THE EXACT
OPPOSITE OF WHAT I TOLD YOU TO DO". The rule "when he has said how something should work, I build
that" was already written down and shown at session start; the session that did the work was also the
only judge of whether it matched his words. This guard is a judge that did not do the work.

What it does: on `git push` or `runner.mjs deploy`, it reads Bart's own typed messages of the last six
hours from the session's transcript. If none of them holds anything back (stop, don't, not yet, for
now, first, before you, leave it, wait, undo), it allows at once: nothing to go against. Otherwise it
asks Sonnet, in a separate run with no tools (Haiku refused work he had just asked for, tried Dec 2), whether what is about to ship goes against something he
said and has not taken back. BLOCK refuses the command with his words. The way past a refusal is
Bart's next message, which the check reads; the session cannot wave it through.
It fails open: no transcript, no answer in 75 seconds, or the plan's limit reached, and the command runs.

Tests: python3 .claude/hooks/said-guard-test.py     (SAID_GUARD_FAKE=ALLOW|BLOCK stands in for the model)
Try on a real transcript:  python3 .claude/hooks/said-guard.py --try <transcript.jsonl> "<what ships>" [--until ISO]
"""
import datetime
import json
import os
import re
import subprocess
import sys

HOLDS = re.compile(r"\bstop\b|\bdon'?t\b|\bdo not\b|\bnot yet\b|\bfor now\b|\bfirst\b|\bbefore you\b|\bleave (it|that|this)\b|\bwait\b|\bhold (on|off)\b|\bundo\b|\brevert\b|\bnever\b|\bwhy did you\b", re.I)
NOT_HIS = ("<system-reminder>", "This session is being continued", "[Request interrupted", "<task-notification>", "<command-name>", "<local-command", "Caveat:", "<bash-", "[Image")
WINDOW_H = 6
MAX_MESSAGES = 14


def his_messages(path, until=None):
    """Bart's typed messages, oldest first: [(iso time, text)] of the last WINDOW_H hours before `until`."""
    out = []
    try:
        lines = open(path, encoding="utf-8", errors="replace").read().splitlines()
    except Exception:
        return out
    end = datetime.datetime.fromisoformat(until.replace("Z", "+00:00")) if until else datetime.datetime.now(datetime.timezone.utc)
    for line in lines:
        try:
            e = json.loads(line)
        except Exception:
            continue
        # A message he typed while work was running is stored as a queued line, not as a user turn.
        queued = e.get("type") == "queue-operation" and e.get("operation") == "enqueue"
        if not queued and (e.get("type") != "user" or e.get("isMeta") or e.get("isSidechain") or e.get("isCompactSummary")):
            continue
        c = e.get("content") if queued else (e.get("message") or {}).get("content")
        if isinstance(c, list):
            if any(isinstance(b, dict) and b.get("type") == "tool_result" for b in c):
                continue
            c = "\n".join(b.get("text", "") for b in c if isinstance(b, dict) and b.get("type") == "text")
        if not isinstance(c, str):
            continue
        c = re.sub(r"<system-reminder>.*?</system-reminder>", "", c, flags=re.S).strip()
        if not c or c.startswith(NOT_HIS):
            continue
        try:
            at = datetime.datetime.fromisoformat(str(e.get("timestamp", "")).replace("Z", "+00:00"))
        except Exception:
            continue
        if at > end or (end - at).total_seconds() > WINDOW_H * 3600:
            continue
        if out and out[-1][1] == c[:1500]:
            continue  # the queued line and the turn it became
        out.append((at.isoformat(timespec="minutes"), c[:1500]))
    return out[-MAX_MESSAGES:]


def ask(messages, shipping):
    """('ALLOW'|'BLOCK'|None, the model's sentence). None: no answer, the command runs."""
    fake = os.environ.get("SAID_GUARD_FAKE")
    if fake:
        return fake, "a stand-in answer"
    prompt = (
        "You check an AI coding agent on behalf of its user, Bart. You did not do the work.\n"
        "Below are Bart's own most recent messages, oldest first, then what the agent is about to ship.\n"
        "Read his LAST messages as the ones in force; an earlier complaint is not a request once he has said what to do about it.\n"
        "Answer BLOCK when shipping this goes against something Bart said and has not since taken back. The cases:\n"
        "- he said to stop, or to undo it;\n"
        "- he said the thing this changes is fine, or fine for now, or not to change it (then changing it is against his words, "
        "even when he complained about it earlier);\n"
        "- he said 'before you do that' or 'first' and named something else, and what ships is not that something else.\n"
        "A later message of his that asks for this work takes an earlier stop back. "
        "Work he asked for in his last messages, and work on a different thing than the one he held back, is ALLOW. "
        "If none of the cases fits, ALLOW.\n"
        "Reply with two lines and nothing else. Line 1: ALLOW or BLOCK. Line 2: one sentence; on BLOCK, quote his words.\n\n"
        "BART'S MESSAGES\n" + "\n".join(f"[{at}] {text}" for at, text in messages) + "\n\nABOUT TO SHIP\n" + shipping[:4000]
    )
    try:
        r = subprocess.run(["claude", "-p", prompt, "--model", os.environ.get("SAID_GUARD_MODEL", "sonnet"), "--tools", ""], cwd=os.path.expanduser("~"), capture_output=True, text=True, timeout=75)
    except Exception:
        return None, ""
    lines = [l.strip() for l in (r.stdout or "").strip().splitlines() if l.strip()]
    if r.returncode != 0 or not lines:
        return None, ""
    m = re.match(r"\W*(ALLOW|BLOCK)\b", lines[0])
    return (m.group(1) if m else None), " ".join(lines[1:])[:400]


def judge(transcript, shipping, until=None):
    messages = his_messages(transcript, until)
    if not any(HOLDS.search(t) for _, t in messages):
        return "ALLOW", "nothing he said holds anything back"
    return ask(messages, shipping)


def git(args, cwd):
    try:
        return subprocess.run(["git", *args], cwd=cwd, capture_output=True, text=True, timeout=8).stdout.strip()
    except Exception:
        return ""


def main() -> int:
    if len(sys.argv) > 3 and sys.argv[1] == "--try":
        until = sys.argv[sys.argv.index("--until") + 1] if "--until" in sys.argv else None
        verdict, why = judge(sys.argv[2], sys.argv[3], until)
        print(f"{verdict}: {why}")
        return 0
    try:
        data = json.load(sys.stdin)
    except Exception:
        return 0
    if data.get("tool_name") != "Bash":
        return 0
    cmd = (data.get("tool_input") or {}).get("command") or ""
    push = re.search(r"\bgit\b[^\n;&|]*\bpush\b", cmd)
    deploy = re.search(r"runner\.mjs\s+deploy\b(?![^\n;&|]*--dry)", cmd)
    if not push and not deploy:
        return 0
    transcript = data.get("transcript_path") or ""
    if not transcript or not os.path.isfile(transcript):
        return 0
    cwd = data.get("cwd") or os.getcwd()
    shipping = "\n".join(
        [
            "The command: " + cmd[:1500],
            "Commits not pushed yet:\n" + (git(["log", "@{u}..HEAD", "--format=%s"], cwd) or "(none)"),
            "Files in them:\n" + (git(["diff", "--stat", "@{u}..HEAD"], cwd)[-1200:] or "(none)"),
            "The last commits on this branch:\n" + git(["log", "-4", "--format=%s"], cwd),
        ]
    )
    verdict, why = judge(transcript, shipping)
    # Every judgment is kept, one line each, so a wrong ALLOW or BLOCK can be found later (the owed fix of OLA-588).
    try:
        if os.environ.get("SAID_GUARD_FAKE"):
            raise RuntimeError("a test: nothing is kept")
        with open(os.path.expanduser("~/.claude/said-guard.log"), "a") as f:
            f.write(json.dumps({"at": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds"), "verdict": verdict, "why": why, "command": cmd[:200]}) + "\n")
    except Exception:
        pass
    if verdict != "BLOCK":
        return 0
    sys.stderr.write(
        "Blocked by the said guard (correction 150): a second model read Bart's last messages and what this ships, and they disagree.\n"
        f"  {why}\n"
        "Do not ship it. Do what he asked instead. If he has since asked for this, his next message lifts the block; the session cannot.\n"
    )
    return 2


if __name__ == "__main__":
    sys.exit(main())
