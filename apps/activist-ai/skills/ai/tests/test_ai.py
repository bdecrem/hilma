#!/usr/bin/env python3
"""The ai skill's own tests: the function it gives the model runs as written (in node when there is one,
else its text is checked), calls the relative address only, sends no key, and turns every refusal into the
visitor's sentence. Run anywhere, and inside the workspace image:
    python3 /opt/ola/skills/ai/tests/test_ai.py
"""
import re, shutil, subprocess, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent.parent
text = (HERE / "SKILL.md").read_text()
results = []


def case(name, ok, detail=""):
    results.append(bool(ok))
    print(f"{'pass' if ok else 'FAIL'}  ai: {name}" + (f"  ({detail})" if detail and not ok else ""))


m = re.search(r"```js\n(async function askOla.*?)```", text, re.S)
case("the function is in SKILL.md", m)
fn = m.group(1) if m else ""
case("it calls the relative address ola/ai/ and nothing else", re.findall(r"fetch\('([^']*)'", fn) == ["ola/ai/"])
case("no content type header (a simple request, no preflight)", "headers" not in fn)
case("no key, token or outside AI address", not re.search(r"(?i)authorization|api[_-]?key|bearer|https?://", fn))
case("the answer is shown as text, never as markup", "textContent" in text and "never `innerHTML`" in text)

node = shutil.which("node")
if node and fn:
    js = fn + r"""
const replies = [[200, { text: 'A plain summary.' }], [503, { error: 'busy', message: 'The AI is busy right now. Try again in a minute.' }], [429, { error: 'limit', message: 'This page has reached today’s limit of AI answers. Try again tomorrow.' }], [502, null]]
let seen = []
globalThis.fetch = async (url, init) => { seen.push([url, init.method, typeof init.body, init.headers]); const [s, j] = replies.shift(); return { ok: s === 200, status: s, json: async () => { if (!j) throw new Error('x'); return j } } }
const out = []
for (let i = 0; i < 4; i++) { try { out.push(await askOla('hello', 'Summarize.')) } catch (e) { out.push('ERR ' + e.message) } }
console.log(JSON.stringify({ out, seen }))
"""
    r = subprocess.run([node, "--input-type=module", "-e", js], capture_output=True, text=True, timeout=30)
    import json
    try:
        got = json.loads(r.stdout.strip().splitlines()[-1])
    except Exception:
        got = None
    case("it runs", got is not None, r.stderr[-200:])
    if got:
        case("an answer comes back as text", got["out"][0] == "A plain summary.")
        case("busy and limit come back as the visitor's sentence", got["out"][1].startswith("ERR The AI is busy") and "limit" in got["out"][2])
        case("an unreadable failure still gives a sentence", got["out"][3].startswith("ERR The AI could not answer"))
        case("POST with a string body and no headers", all(s[0] == "ola/ai/" and s[1] == "POST" and s[2] == "string" and s[3] is None for s in got["seen"]))
else:
    print("note  ai: no node here; the function's text was checked only")

print(f"ai: {sum(results)} of {len(results)} passed")
sys.exit(0 if all(results) else 1)
