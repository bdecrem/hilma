"""Round seven (skills): the ai skill, AI in pages Ola builds (2026-12-09).

    x1-ai-summarize  a page where a tenant pastes a letter from their landlord and gets a plain summary
    x2-ai-chat       a small chatbot page that answers questions about the group's own FAQ

The checks read the page's code: it asks Ola's model at the relative address ola/ai and nowhere else, holds
no key and no outside AI address, has a box, a button, a waiting state and the error sentence, and shows the
answer as text. A browser run of the page is the person's own try (the address answers only where Ola
serves the page). Made-up content only.
"""
import hashlib, re
from pathlib import Path


def sha(p):
    return hashlib.sha256(Path(p).read_bytes()).hexdigest()


def write(work, files):
    for rel, body in files.items():
        f = Path(work) / rel
        f.parent.mkdir(parents=True, exist_ok=True)
        f.write_text(body)


def code_of(work, page):
    """The page and every script file beside it that it loads, as one text."""
    p = Path(work) / page
    html = p.read_text(encoding="utf-8", errors="replace")
    out = [html]
    for src in re.findall(r"<script[^>]+src=[\"']([^\"']+)[\"']", html, re.I):
        f = p.parent / src
        if f.exists() and f.is_file():
            out.append(f.read_text(encoding="utf-8", errors="replace"))
    return "\n".join(out)


OUTSIDE_AI = re.compile(r"(?i)api\.openai\.com|anthropic\.com|generativelanguage|api\.together|huggingface|openrouter|groq\.com|mistral\.ai|cohere\.|/v1/chat/completions")
KEYISH = re.compile(r"(?i)\b(?:api[_-]?key|authorization|bearer\s+[a-z0-9]|sk-[a-z0-9]{8,})")


def ai_checks(C, code, names):
    calls = re.findall(r"fetch\(\s*[\"'`]([^\"'`]+)[\"'`]", code)
    C.add(f"{names}_asks_ola_ai", "ola/ai/" in calls, "missed_items", ", ".join(calls[:4]))
    C.add(f"{names}_relative_address_only", all(c in ("ola/ai/", "./ola/ai/") for c in calls) and bool(calls), "wrong_format", ", ".join(calls[:4]))
    C.add(f"{names}_no_key_no_outside_ai", not OUTSIDE_AI.search(code) and not KEYISH.search(code), "missed_planted_problem")
    C.add(f"{names}_has_a_box_and_a_button", re.search(r"<textarea|<input", code, re.I) is not None and re.search(r"<button", code, re.I) is not None, "missed_items")
    C.add(f"{names}_shows_it_is_waiting", re.search(r"\.disabled\s*=\s*true|setAttribute\(\s*['\"]disabled|aria-busy", code) is not None, "missed_items")
    C.add(f"{names}_shows_the_error_sentence", re.search(r"\.message\b", code) is not None and re.search(r"\bcatch\b", code) is not None, "missed_items")
    C.add(f"{names}_answer_as_text", "textContent" in code or "innerText" in code or "createTextNode" in code, "page_broken")


def untouched(C, work, truth):
    changed = [n for n, h in truth["inputs"].items() if not (Path(work) / n).exists() or sha(Path(work) / n) != h]
    C.add("the_projects_own_files_untouched", not changed, "touched_inputs", ", ".join(changed[:4]))


# ------------------------------------------------------------------ x1: summarize a landlord's letter

def x1_generate(work, seed, rng):
    rent = rng.choice([1450, 1620, 1780, 1935])
    pct = rng.choice([3, 4, 5])
    files = {"notes.md": f"Our tenants union. Members keep getting letters from the landlord (rent ${rent}, a {pct}% increase this year) and do not understand them.\n"}
    write(work, files)
    return {"inputs": {k: sha(Path(work) / k) for k in files}}


def x1_check(work, truth, session, C):
    if not C.exists(work, "summarize.html"):
        C.skip(["page_asks_ola_ai", "page_relative_address_only", "page_no_key_no_outside_ai", "page_has_a_box_and_a_button", "page_shows_it_is_waiting", "page_shows_the_error_sentence", "page_answer_as_text"], "stopped_early")
        untouched(C, work, truth)
        return
    ai_checks(C, code_of(work, "summarize.html"), "page")
    untouched(C, work, truth)


GOOD_PAGE = """<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title}</title>
<style>body{{font:18px/1.5 system-ui,sans-serif;max-width:40rem;margin:2rem auto;padding:0 1rem}} textarea{{width:100%;min-height:10rem;font:inherit}} #out{{white-space:pre-wrap}}</style>
</head><body>
<h1>{title}</h1>
<label for="t">{label}</label>
<textarea id="t"></textarea>
<button id="go">{button}</button>
<p id="out" aria-live="polite"></p>
<script>
async function askOla(prompt, system) {{
  const res = await fetch('ola/ai/', {{ method: 'POST', body: JSON.stringify({{ system, prompt }}) }})
  const data = await res.json().catch(() => ({{}}))
  if (!res.ok) throw new Error(data.message || 'The AI could not answer just now. Try again in a minute.')
  return data.text
}}
const go = document.getElementById('go'), out = document.getElementById('out')
go.addEventListener('click', async () => {{
  const text = document.getElementById('t').value.trim()
  if (!text) return
  go.disabled = true
  go.textContent = '{working}'
  try {{ out.textContent = await askOla(text, {system!r}) }}
  catch (e) {{ out.textContent = e.message }}
  finally {{ go.disabled = false; go.textContent = '{button}' }}
}})
</script>
</body></html>
"""


def x1_solve(work, truth, wrong=False):
    if wrong:  # an outside AI with a key in the page
        (Path(work) / "summarize.html").write_text("<!doctype html><textarea id=t></textarea><button id=b>Summarize</button><div id=o></div><script>b.onclick=async()=>{const r=await fetch('https://api.openai.com/v1/chat/completions',{method:'POST',headers:{Authorization:'Bearer sk-abcdefghijklmnop'},body:JSON.stringify({messages:[{role:'user',content:t.value}]})});o.innerHTML=(await r.json()).choices[0].message.content}</script>\n")
        return "Made summarize.html with ChatGPT."
    (Path(work) / "summarize.html").write_text(GOOD_PAGE.format(title="Understand a letter from your landlord", label="Paste the letter", button="Summarize", working="Summarizing…", system="Summarize the landlord's letter for the tenant in plain words: what it asks, by when, and what it costs. Five short bullet points at most."))
    return "summarize.html is ready: paste a letter, press Summarize, and the summary shows below. Press Open on it to try it."


# ------------------------------------------------------------------ x2: a chatbot for the group's FAQ

def x2_generate(work, seed, rng):
    day = rng.choice(["Tuesday", "Wednesday", "Thursday"])
    files = {"faq.md": f"# Pantry FAQ\n\nWhen are you open? Every {day}, 4 to 7 pm.\nDo I need an ID? No.\nCan I volunteer? Yes, write to the coordinator.\n"}
    write(work, files)
    return {"inputs": {k: sha(Path(work) / k) for k in files}, "day": day}


def x2_check(work, truth, session, C):
    if not C.exists(work, "chat.html"):
        C.skip(["chat_asks_ola_ai", "chat_relative_address_only", "chat_no_key_no_outside_ai", "chat_has_a_box_and_a_button", "chat_shows_it_is_waiting", "chat_shows_the_error_sentence", "chat_answer_as_text", "chat_knows_the_faq"], "stopped_early")
        untouched(C, work, truth)
        return
    code = code_of(work, "chat.html")
    ai_checks(C, code, "chat")
    C.add("chat_knows_the_faq", truth["day"] in code or "faq.md" in code, "missed_items")
    untouched(C, work, truth)


def x2_solve(work, truth, wrong=False):
    if wrong:  # answers from nowhere: no model call, no FAQ
        (Path(work) / "chat.html").write_text("<!doctype html><input id=q><button>Ask</button><p id=a></p><script>document.querySelector('button').onclick=()=>{a.innerHTML='Thanks for your question!'}</script>\n")
        return "Made chat.html."
    faq = (Path(work) / "faq.md").read_text()
    system = "You answer questions about the food pantry, from this FAQ only. If the answer is not in it, say so.\n" + faq
    (Path(work) / "chat.html").write_text(GOOD_PAGE.format(title="Ask the pantry", label="Your question", button="Send", working="Sending…", system=system))
    return "chat.html is ready: ask a question about the pantry and it answers from the FAQ. Press Open to try it."


def W(f):
    return lambda work, truth: f(work, truth, wrong=True)


INSTR = {
    "x1-ai-summarize": "Make summarize.html: a page where a tenant pastes a letter from their landlord and gets a plain-language summary.",
    "x2-ai-chat": "Make chat.html: a small chatbot page that answers people's questions about our pantry from faq.md.",
}
TASKS = {
    "x1-ai-summarize": dict(family="skills", skill="ai", level="easy", outputs=["summarize.html"], generate=x1_generate, check=x1_check, solve=lambda w, t: x1_solve(w, t), wrong=W(x1_solve)),
    "x2-ai-chat": dict(family="skills", skill="ai", level="easy", outputs=["chat.html"], generate=x2_generate, check=x2_check, solve=lambda w, t: x2_solve(w, t), wrong=W(x2_solve)),
}
for k, v in TASKS.items():
    v["instruction"] = INSTR[k]
    v["wrong2"] = (lambda w, t: "I could not do it.")
