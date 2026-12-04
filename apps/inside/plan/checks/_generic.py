"""The check for a step that has no check of its own: plan.json says what to try and what must exist after."""
from _c import *
import glob, shutil
step = next(s for s in json.load(open(PLAN / "plan.json"))["steps"] if s["id"] == sys.argv[1])
REAL = pathlib.Path(os.environ["INSIDE_REAL_DATA"])
def count(pattern):
    files = sorted(glob.glob(str(D / pattern)))
    if len(files) == 1 and files[0].endswith(".jsonl"): return len(lines(files[0]))
    return len([f for f in files if os.path.getsize(f) > 0])
if step["type"] == "build":
    for fx in step.get("fixture", []):   # a small piece of the real data made by earlier steps
        src, dst = REAL / fx["path"], D / fx["path"]; dst.parent.mkdir(parents=True, exist_ok=True)
        if not src.exists(): fail(f"the lead's sample {src} is missing")
        if src.is_dir():
            dst.mkdir(exist_ok=True)
            for f in sorted(src.iterdir())[:fx.get("files", 4)]: shutil.copy(f, dst / f.name)
        elif "lines" in fx: dst.write_text("".join(open(src).readlines()[:fx["lines"]]))
        else: shutil.copy(src, dst)
    run(*step["try"])
for e in step["expect"]:
    if "key" in e:
        if not (D / e["path"]).exists(): fail(f'{e["path"]} was not written')
        v = json.load(open(D / e["path"])).get(e["key"])
        if not isinstance(v, (int, float)) or v < e["min"]: fail(f'{e["path"]}: "{e["key"]}" is {v}; it must be at least {e["min"]}')
    else:
        n = count(e["path"])
        if n < e.get("min", 1): fail(f'{e["path"]}: found {n}, wanted at least {e.get("min", 1)}')
        if e.get("fields"):
            row = lines(sorted(glob.glob(str(D / e["path"])))[0])[0]
            miss = [k for k in e["fields"] if k not in row]
            if miss: fail(f'{e["path"]}: a line has no {miss}; it has {list(row)}')
if step["type"] == "build" and step.get("idle", True): rerun_is_idle(D, *step["try"], seconds=120)
ok()
