"""Mirrors the MRD's online database (apps/mrd/.env: its own Supabase project) into a folder: every table as
one JSON-lines file, and every file in its stores. Only reads. Called by projects.sh; run it by hand with
    python3 scripts/backup/mrd.py <folder>
Gentle on purpose: reading the law texts in large pages knocked the database over for a minute (Dec 15).
A law is read again only when its updated_at changed, a stored file only when its size or date did. Fails, and says so, when a table comes
back with another number of rows than the database counts, or a file cannot be fetched."""
import json
import sys
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
env = {}
for line in (ROOT / "apps/mrd/.env").read_text().splitlines():
    if "=" in line and not line.startswith("#"):
        k, v = line.split("=", 1)
        env[k.strip()] = v.strip().strip("\"'")
BASE, KEY = env["MRD_SUPABASE_URL"].rstrip("/"), env["MRD_SUPABASE_SERVICE_KEY"]


def call(path, body=None, **headers):
    h = {"apikey": KEY, "Authorization": f"Bearer {KEY}", **headers}
    data = None
    if body is not None:
        data, h["Content-Type"] = json.dumps(body).encode(), "application/json"
    for attempt in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(BASE + path, data=data, headers=h), timeout=120) as r:
                return r.read(), r.headers
        except (OSError, TimeoutError):
            if attempt == 3:
                raise
            time.sleep(15 * (attempt + 1))


def rows(table, select, order, limit):
    """Every row of a table, in pages; stops the program when the count is not the database's own."""
    n, want = 0, None
    while want is None or n < want:
        raw, head = call(f"/rest/v1/{table}?select={select}&order={order}&limit={limit}&offset={n}", Prefer="count=exact" if want is None else "count=none")
        if want is None:
            want = int(head["content-range"].split("/")[1])
        page = json.loads(raw)
        if not page:
            break
        yield from page
        n += len(page)
    if n != want:
        sys.exit(f"MRD table {table}: got {n} rows of {want}")


def laws(out, cache, columns):
    """The law texts, one file a law in the cache, and all of them in laws.jsonl. fts is the search index: made again by the database."""
    cache.mkdir(parents=True, exist_ok=True)
    select = ",".join(c for c in columns if c != "fts")
    now = {r["id"]: r["updated_at"] for r in rows("laws", "id,updated_at", "id", 1000)}
    have = {f.stem: json.loads(f.read_text())["updated_at"] for f in cache.glob("*.json")}
    need = [i for i in now if have.get(i) != now[i]]
    for k in range(0, len(need), 10):
        got = json.loads(call(f"/rest/v1/laws?select={select}&id=in.({','.join(need[k:k + 10])})")[0])
        if len(got) != len(need[k:k + 10]):
            sys.exit("MRD laws: a law went missing while reading")
        for r in got:
            (cache / f"{r['id']}.json").write_text(json.dumps(r, ensure_ascii=False))
        time.sleep(0.2)
    with (out / "laws.jsonl.part").open("w") as f:
        for i in sorted(now):
            f.write((cache / f"{i}.json").read_text() + "\n")
    (out / "laws.jsonl.part").rename(out / "laws.jsonl")
    print(f"mrd: {len(now)} laws, {len(need)} read again", flush=True)


def tables(out, cache):
    out.mkdir(parents=True, exist_ok=True)
    schema = json.loads(call("/rest/v1/")[0])
    (out / "_schema.json").write_text(json.dumps(schema))
    for name, spec in sorted(schema["definitions"].items()):
        if name == "laws":
            laws(out, cache, spec["properties"])
            continue
        key = [c for c, s in spec["properties"].items() if "<pk/>" in (s.get("description") or "")]
        part = out / f"{name}.jsonl.part"
        with part.open("w") as f:
            for r in rows(name, "*", ",".join(key), 500):
                f.write(json.dumps(r, ensure_ascii=False) + "\n")
        part.rename(out / f"{name}.jsonl")
    print(f"mrd: {len(schema['definitions'])} tables", flush=True)


def listing(bucket, prefix=""):
    offset = 0
    while True:
        page = json.loads(call(f"/storage/v1/object/list/{bucket}", {"prefix": prefix, "limit": 1000, "offset": offset, "sortBy": {"column": "name", "order": "asc"}})[0])
        for o in page:
            path = f"{prefix}{o['name']}"
            if o.get("id") is None:
                yield from listing(bucket, path + "/")
            else:
                yield path, o["metadata"]["size"], o["updated_at"]
        if len(page) < 1000:
            return
        offset += 1000


def files(out):
    for b in json.loads(call("/storage/v1/bucket")[0]):
        base = (out / b["name"]).resolve()
        base.mkdir(parents=True, exist_ok=True)
        seen_file = out / f"{b['name']}.seen.json"
        seen = json.loads(seen_file.read_text()) if seen_file.exists() else {}
        want = {p: [size, at] for p, size, at in listing(b["name"])}

        def fetch(p):
            dest = (base / p).resolve()
            if not dest.is_relative_to(base):
                raise ValueError(f"a stored file has an unsafe name: {p}")
            if seen.get(p) == want[p] and dest.exists() and dest.stat().st_size == want[p][0]:
                return 0
            raw = call(f"/storage/v1/object/{b['name']}/{urllib.parse.quote(p)}")[0]
            if len(raw) != want[p][0]:
                raise ValueError(f"{p}: {len(raw)} bytes of {want[p][0]}")
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(raw)
            return 1

        with ThreadPoolExecutor(3) as pool:
            new = sum(pool.map(fetch, want))
        seen_file.write_text(json.dumps(want))
        print(f"mrd: {len(want)} files in {b['name']} ({sum(v[0] for v in want.values()) / 1e9:.2f} GB), {new} new")


folder = Path(sys.argv[1])
tables(folder / "tables", folder / "laws-cache")
files(folder / "files")
