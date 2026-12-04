from _c import *
args = ("src/contrast.py", "--only", "bug,annoyed", "--per", "4")
run(*args)
for idea in ("bug", "annoyed"):
    rows = lines(D / "contrast" / f"{idea}.jsonl")
    has = [r for r in rows if r.get("has") is True]; no = [r for r in rows if r.get("has") is False]
    if len(has) != 4 or len(no) != 4: fail(f"{idea}.jsonl: wanted 4 lines with has true and 4 with has false, found {len(has)} and {len(no)}")
    texts = [r.get("text", "") for r in rows]
    if len(set(texts)) != len(texts): fail(f"{idea}.jsonl holds the same passage twice")
    if any(not 30 <= len(t) <= 900 for t in texts): fail(f"{idea}.jsonl: a passage is under 30 or over 900 characters")
    if any(r.get("idea") != idea for r in rows): fail(f'{idea}.jsonl: every line needs "idea": "{idea}"')
if (D / "contrast" / "praise.jsonl").exists(): fail("--only bug,annoyed also wrote praise.jsonl")
rerun_is_idle(D / "contrast", *args)
first = (D / "contrast" / "bug.jsonl").read_text()
run("src/contrast.py", "--only", "bug", "--per", "6")
now = (D / "contrast" / "bug.jsonl").read_text()
if not now.startswith(first): fail("--per 6 after --per 4 must keep the 8 lines already there and add to them")
rows = lines(D / "contrast" / "bug.jsonl")
if sum(r["has"] is True for r in rows) != 6 or sum(r["has"] is False for r in rows) != 6: fail("--per 6 after --per 4 must end with 6 and 6")
ok()
