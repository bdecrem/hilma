"""Shared by the lead's checks. A check prints PASS, or NOT YET and what is wrong."""
import json, os, pathlib, subprocess, sys, time
D = pathlib.Path(os.environ["INSIDE_DATA"]); PLAN = pathlib.Path(os.environ["INSIDE_PLAN"])
IDEAS = json.load(open(PLAN / "ideas.json"))
def fail(msg): print("NOT YET:", msg); sys.exit(1)
def ok(msg=""): print(msg); print("PASS"); sys.exit(0)
def run(*args, timeout=1500):
    t = time.time()
    try: r = subprocess.run([sys.executable, *args], capture_output=True, text=True, timeout=timeout)
    except subprocess.TimeoutExpired: fail(f"`py {' '.join(args)}` was still running after {timeout} s")
    if r.returncode != 0: fail(f"`py {' '.join(args)}` exited with code {r.returncode}:\n{(r.stdout + r.stderr)[-1400:]}")
    return r.stdout, time.time() - t
def lines(p):
    if not pathlib.Path(p).exists(): fail(f"{p} was not written")
    try: return [json.loads(l) for l in open(p) if l.strip()]
    except ValueError as e: fail(f"{p} has a line that is not JSON: {e}")
def write_lines(p, rows):
    p = pathlib.Path(p); p.parent.mkdir(parents=True, exist_ok=True); p.write_text("".join(json.dumps(r) + "\n" for r in rows))
def snapshot(folder): return {str(f): f.read_bytes() for f in sorted(pathlib.Path(folder).rglob("*")) if f.is_file()}
def rerun_is_idle(folder, *args, seconds=40):
    before = snapshot(folder); _out, secs = run(*args)
    if snapshot(folder) != before: fail(f"a second `py {' '.join(args)}` changed files that were finished; it must skip finished work")
    if secs > seconds: fail(f"a second `py {' '.join(args)}` took {secs:.0f} s; with nothing to do it must finish at once")
