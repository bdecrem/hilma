"""Inkmini opened up: read what is inside it and push on it. The only file that touches the model server
code (MTPLX 2.13.3, mtplx.models.inkling). Everything else in this project goes through these functions.

    m = Inkmini()                                  # a second copy of the model, about 20 GB, loads in seconds
    ids = m.chat_ids([{"role": "user", "content": "hi"}])          # token ids for a conversation, ready for the reply
    ids = m.chat_ids([...], think=False)                           # the same, and the reply starts with no thinking
    ids = m.conversation_ids(user, answer, thinking="")            # a finished exchange, to read
    ids = m.text_ids("any plain text")
    acts = m.read(ids, visits=(36,))               # {36: numpy float32 array [tokens, 2304]}
    out = m.generate(ids, max_tokens=200, add={36: vec})    # {"thinking", "answer", "raw"}; vec: numpy [2304], added at that visit on every token
    m.tokens(ids)                                  # the text of each token, one string per id

A "visit" is one layer call. Inkmini has 24 layers but calls 48: layers 0-5, then layers 6-17 three times
(visits 6-17, 18-29, 30-41), then layers 18-23 (visits 42-47). read() gives the state going INTO a visit.
"""
import os, re, warnings, logging
from pathlib import Path
import numpy as np
import mlx.core as mx
warnings.filterwarnings("ignore"); logging.disable(logging.WARNING)
from mtplx.models.inkling import model as _M
from mtplx.runtime import _load_tokenizer_resilient

MODEL_DIR = Path(os.environ.get("INKMINI_DIR", str(Path.home() / "ola-models/Inkling-2-Mini-MTPLX-Optimized-Quality")))
WIDTH, VISITS = 2304, 48
_ctx = {"visit": 0, "add": {}}

class _Hooked(_M.Layer):
    def __call__(self, x, *a, **k):
        v = _ctx["visit"]; _ctx["visit"] = v + 1
        if v in _ctx["add"]:
            x = x + _ctx["add"][v].astype(x.dtype)
        return super().__call__(x, *a, **k)

class Inkmini:
    def __init__(self, directory=MODEL_DIR):
        self.model, _vision, self.config = _M.load_target(directory)
        for layer in self.model.layers:
            layer.__class__ = _Hooked
        self.tok = _load_tokenizer_resilient(Path(directory), self.config)
        self.stop = {self.tok.convert_tokens_to_ids(t) for t in ("<|end_message|>",)} | {self.config.get("eos_token_id")}

    def text_ids(self, text):
        return self.tok.encode(text, add_special_tokens=False)

    def chat_ids(self, messages, effort="low", think=True):
        """Ids for a conversation, ending where the model's reply starts. think=False makes the model answer
        straight away with no thinking first (faster; use it for steering tries)."""
        text = self.tok.apply_chat_template(messages, tokenize=False, add_generation_prompt=False, reasoning_effort=effort)
        return self.text_ids(text + "<|message_model|>" + ("" if think else "<|content_text|>"))

    def conversation_ids(self, user, answer, thinking=""):
        """Ids for a finished exchange: the user's message, the model's thinking (may be empty) and its answer."""
        text = "<|message_user|><|content_text|>" + user + "<|end_message|><|message_model|>"
        if thinking:
            text += "<|content_thinking|>" + thinking + "<|end_message|><|message_model|>"
        return self.text_ids(text + "<|content_text|>" + answer + "<|end_message|>")

    def tokens(self, ids):
        return [self.tok.decode([i]) for i in ids]

    def _forward(self, ids, cache, visits=(), add=None):
        _ctx["visit"] = 0
        _ctx["add"] = {int(v): mx.array(np.asarray(d, dtype=np.float32)) for v, d in (add or {}).items()}
        try:
            hidden, caps = self.model.forward(mx.array([list(ids)]), cache, capture_ids=tuple(visits))
        finally:
            _ctx["add"] = {}
        return hidden, caps

    def read(self, ids, visits=(36,), add=None):
        """The state going into each visit, for every token: {visit: float32 [len(ids), 2304]}. At most 4,000 tokens a call."""
        visits = tuple(sorted(int(v) for v in visits))
        _h, caps = self._forward(ids, self.model.make_cache(), visits, add)
        mx.eval(*caps)
        return {v: np.array(c[0].astype(mx.float32)) for v, c in zip(visits, caps)}

    def generate(self, ids, max_tokens=200, add=None, temperature=0.0, seed=0):
        """Continue the conversation. Returns {"thinking": str, "answer": str, "raw": str}.
        temperature 0 picks the likeliest token (repeatable). Stops when the answer message ends."""
        mx.random.seed(seed)
        end = self.tok.convert_tokens_to_ids("<|end_message|>")
        text_mark = self.tok.convert_tokens_to_ids("<|content_text|>")
        cache, out, feed, in_answer = self.model.make_cache(), [], list(ids), ids[-1] == text_mark
        straight = in_answer
        for _ in range(max_tokens):
            hidden, _c = self._forward(feed, cache, (), add)
            logits = self.model.head(hidden[:, -1:])[0, -1].astype(mx.float32)
            nxt = int(mx.argmax(logits)) if temperature <= 0 else int(mx.random.categorical(logits / temperature))
            if nxt == self.config.get("eos_token_id") or (nxt == end and in_answer):
                break
            in_answer = in_answer or nxt == text_mark
            out.append(nxt); feed = [nxt]
        raw = self.tok.decode(out)
        think = re.search(r"<\|content_thinking\|>(.*?)(<\|end_message\|>|$)", raw, re.S)
        ans = re.search(r"^(.*)$" if straight else r"<\|content_text\|>(.*)$", raw, re.S)
        return {"thinking": think.group(1).strip() if think else "", "answer": ans.group(1).strip() if ans else "", "raw": raw}
