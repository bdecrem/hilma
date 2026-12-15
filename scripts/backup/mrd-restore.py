"""Loads a copy of the MRD's online database (made by mrd.py) into a NEW, empty Supabase project.

First make the project and its tables: supabase db push --workdir apps/mrd -p <password> --yes
(the migrations in apps/mrd/supabase). Then, with the new project's own address and service key:
    MRD_RESTORE_URL=https://<new>.supabase.co MRD_RESTORE_KEY=<service key> \
      python3 scripts/backup/mrd-restore.py <folder with tables/ and files/>
Refuses a database that already holds countries, so it can never write over the live one. Afterwards run
the three setval lines it prints in the new project's SQL editor, so new rows get new numbers."""
import json
import mimetypes
import os
import sys
import urllib.parse
import urllib.request
from pathlib import Path

ORDER = ["countries", "categories", "questions", "citations", "laws", "citation_laws", "find_log", "runs", "translations",
         "article_translations", "answers", "scores", "dossier_runs", "dossier_chunks", "dossier_log", "dossier_maps",
         "dossier_checks", "dossier_check_runs"]
VIEWS = {"law_questions"}  # the database makes it from the others
COUNTERS = ["find_log", "answers", "dossier_log"]
folder = Path(sys.argv[1])
check_only = "--check" in sys.argv


def rows(name):
    with (folder / "tables" / f"{name}.jsonl").open() as f:
        return [json.loads(line) for line in f]


def call(method, path, body, kind="application/json", **headers):
    base, key = os.environ["MRD_RESTORE_URL"].rstrip("/"), os.environ["MRD_RESTORE_KEY"]
    h = {"apikey": key, "Authorization": f"Bearer {key}", "Content-Type": kind, **headers}
    with urllib.request.urlopen(urllib.request.Request(base + path, data=body, headers=h, method=method), timeout=180) as r:
        return r.read()


saved = {p.stem for p in (folder / "tables").glob("*.jsonl")}
if saved != set(ORDER) | VIEWS:
    sys.exit(f"the copy's tables are not the ones this script knows: {sorted(saved ^ (set(ORDER) | VIEWS))}")
wanted = {}
for seen in (folder / "files").glob("*.seen.json"):
    bucket = seen.name.removesuffix(".seen.json")
    wanted[bucket] = json.loads(seen.read_text())
    short = [p for p, (size, _) in wanted[bucket].items() if not (folder / "files" / bucket / p).is_file() or (folder / "files" / bucket / p).stat().st_size != size]
    if short:
        sys.exit(f"{len(short)} of {len(wanted[bucket])} files in {bucket} are missing or short, the first: {short[0]}")
if check_only:
    ids = {t: {r["id"] for r in rows(t)} for t in ("countries", "questions", "citations", "laws")}
    links = rows("citation_laws")
    lost = [r for r in links if r["citation_id"] not in ids["citations"] or r["law_id"] not in ids["laws"]]
    print({t: len(rows(t)) for t in ORDER}, {b: len(w) for b, w in wanted.items()})
    sys.exit(f"{len(lost)} citation links point at nothing" if lost else 0)

if json.loads(call("GET", "/rest/v1/countries?select=id&limit=1", None)):
    sys.exit("this database already holds countries: only an empty one is loaded")
for name in ORDER:
    data = rows(name)
    if name == "questions":  # a follow-up question points at its parent
        data.sort(key=lambda r: (r["parent_question_id"] is not None, r["id"]))
    for r in data:
        for column in [c for c in r if c.startswith("fts") or c == "text_chars"]:
            del r[column]  # made by the database itself
    step = 10 if name == "laws" else 300
    for k in range(0, len(data), step):
        call("POST", f"/rest/v1/{name}", json.dumps(data[k:k + step]).encode(), Prefer="return=minimal")
    print(f"{name}: {len(data)} rows", flush=True)
for bucket, files in wanted.items():
    for p in files:
        call("POST", f"/storage/v1/object/{bucket}/{urllib.parse.quote(p)}", (folder / "files" / bucket / p).read_bytes(),
             mimetypes.guess_type(p)[0] or "application/octet-stream", **{"x-upsert": "true"})
    print(f"{bucket}: {len(files)} files", flush=True)
for t in COUNTERS:
    print(f"select setval(pg_get_serial_sequence('{t}','id'), (select max(id) from {t}));")
