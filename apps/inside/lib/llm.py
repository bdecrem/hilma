"""Ask Inkmini a question over HTTP (the model server on this machine). One request at a time.

    from llm import ask, ask_json
    text = ask("Write one sentence about rain.")                   # the answer, a string
    data = ask_json("Give a JSON array of 3 colours.")             # the answer parsed as JSON (list or dict)

ask(prompt, system=None, effort="none", max_tokens=1500): effort is how hard it thinks first:
"none", "low", "medium", "high". "none" is fastest and right for short writing and labels.
ask_json(...) takes the same arguments, strips ``` fences, parses the first JSON value in the answer, and asks
again (up to 3 times) when the answer does not parse. Both raise RuntimeError after 3 failed requests.
"""
import json, os, re, time, urllib.request

URL = os.environ.get("INSIDE_LLM_URL", "http://127.0.0.1:4471/v1")
KEY = os.environ.get("INSIDE_LLM_KEY", "")


def ask(prompt, system=None, effort="none", max_tokens=1500):
    messages = ([{"role": "system", "content": system}] if system else []) + [{"role": "user", "content": prompt}]
    body = json.dumps({"model": "code", "messages": messages, "max_tokens": max_tokens, "reasoning_effort": effort}).encode()
    last = None
    for attempt in range(3):
        try:
            req = urllib.request.Request(URL + "/chat/completions", body, {"Content-Type": "application/json", "Authorization": "Bearer " + KEY})
            with urllib.request.urlopen(req, timeout=600) as r:
                return (json.load(r)["choices"][0]["message"].get("content") or "").strip()
        except Exception as e:  # the server is busy or restarting: wait and ask again
            last = e
            time.sleep(5 * (attempt + 1))
    raise RuntimeError(f"the model did not answer: {last}")


def _first_json(text):
    text = re.sub(r"```(?:json)?", "", text)
    for i, ch in enumerate(text):
        if ch in "[{":
            try:
                return json.JSONDecoder().raw_decode(text[i:])[0]
            except ValueError:
                continue
    raise ValueError("no JSON in the answer")


def ask_json(prompt, system=None, effort="none", max_tokens=1500):
    last = None
    for _ in range(3):
        try:
            return _first_json(ask(prompt, system, effort, max_tokens))
        except ValueError as e:
            last = e
    raise RuntimeError(f"the model's answer was not JSON three times: {last}")
