"""Ola's picture server (OLA-581): the `draw` specialist's upstream on the Studio.

FLUX.1 schnell (Black Forest Labs, open weights, Apache 2.0), 4-bit, through mflux on MLX: the model
the night builds painted with (apps/city-build/tools.mjs). It speaks the one shape the gateway's draw
route sends (gateway/specialists.mjs, buildRequest 'draw'):

  POST /v1/images/generations  {"model", "prompt", "size": "WxH", "width", "height", "n": 1, ...}
  -> 200 {"data": [{"b64_json": "<png>"}]}

127.0.0.1 only, no key (the gateway is the only caller; plain http is allowed there only on loopback).
One picture at a time; the rest wait in line (at most QUEUE_MAX, each at most WAIT_S, then 503).
Sizes above 1024 a side are scaled down to fit 1024 (same shape, multiples of 64). The model loads on
the first request (1.3 s from disk on the Studio) and is let go after IDLE_S without one, so its memory (about 7 GB
loaded, 13.7 GB at its peak) is lent to the chat model only while pictures are being made.
Nothing about a request is logged but its size and time: never the prompt.

Run (launchd cx.ola.draw, ops/ola.mjs): ~/big-test/imgtool/venv/bin/python draw/server.py
"""

import base64
import gc
import io
import json
import os
import random
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

os.environ.setdefault("HF_HUB_OFFLINE", "1")  # the weights are on disk; never fetch at request time
os.environ.setdefault("TQDM_DISABLE", "1")  # no progress bars in the log

HOST = "127.0.0.1"
PORT = int(os.environ.get("OLA_DRAW_PORT", "4166"))
MODEL = os.environ.get("OLA_DRAW_MODEL", "madroid/flux.1-schnell-mflux-4bit")
STEPS = 4
MAX_SIDE = 1024
QUEUE_MAX = 8
WAIT_S = 600
IDLE_S = int(os.environ.get("OLA_DRAW_IDLE_S", "300"))
BODY_MAX = 64 * 1024

lock = threading.Lock()  # one picture at a time
state = {"flux": None, "last": 0.0, "waiting": 0}
state_lock = threading.Lock()


def log(msg):
    sys.stdout.write("%s draw: %s\n" % (time.strftime("%Y-%m-%dT%H:%M:%S"), msg))
    sys.stdout.flush()


def load():
    if state["flux"] is None:
        t = time.time()
        from mflux.models.common.config.model_config import ModelConfig
        from mflux.models.flux.variants.txt2img.flux import Flux1

        state["flux"] = Flux1(model_config=ModelConfig.from_name(model_name=MODEL, base_model="schnell"), quantize=None, model_path=None)
        log("model loaded in %.1fs" % (time.time() - t))
    return state["flux"]


def unload_when_idle():
    while True:
        time.sleep(30)
        if state["flux"] is not None and time.time() - state["last"] > IDLE_S and lock.acquire(blocking=False):
            try:
                if state["flux"] is not None and time.time() - state["last"] > IDLE_S:
                    state["flux"] = None
                    gc.collect()
                    try:
                        import mlx.core as mx

                        (getattr(mx, "clear_cache", None) or mx.metal.clear_cache)()
                    except Exception:
                        pass
                    log("model let go after %ds idle" % IDLE_S)
            finally:
                lock.release()


def fit(w, h):
    s = min(1.0, MAX_SIDE / max(w, h))
    snap = lambda v: max(256, int(v * s) // 64 * 64)
    return snap(w), snap(h)


def paint(prompt, w, h):
    flux = load()
    img = flux.generate_image(seed=random.randint(0, 2**31 - 1), prompt=prompt[:4000], num_inference_steps=STEPS, width=w, height=h)
    buf = io.BytesIO()
    pil = getattr(img, "image", img)
    pil.convert("RGB").save(buf, format="PNG")
    return buf.getvalue()


class Handler(BaseHTTPRequestHandler):
    server_version = "ola-draw"

    def log_message(self, *a):
        pass

    def reply(self, code, obj):
        data = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def err(self, code, msg):
        self.reply(code, {"error": {"message": msg}})

    def do_GET(self):
        if self.path in ("/health", "/v1/models"):
            return self.reply(200, {"object": "list", "data": [{"id": MODEL, "object": "model"}], "loaded": state["flux"] is not None, "waiting": state["waiting"]})
        self.err(404, "not found")

    def do_POST(self):
        if self.path.rstrip("/") != "/v1/images/generations":
            return self.err(404, "not found")
        n = int(self.headers.get("Content-Length") or 0)
        if n <= 0 or n > BODY_MAX:
            return self.err(413, "body missing or too large")
        try:
            body = json.loads(self.rfile.read(n))
            prompt = body["prompt"]
            assert isinstance(prompt, str) and prompt.strip()
            w = int(body.get("width") or 1024)
            h = int(body.get("height") or 1024)
            assert 64 <= w <= 4096 and 64 <= h <= 4096
        except Exception:
            return self.err(400, "needs a prompt, and width and height from 64 to 4096")
        w, h = fit(w, h)
        with state_lock:
            if state["waiting"] >= QUEUE_MAX:
                return self.err(503, "too many pictures waiting")
            state["waiting"] += 1
        t0 = time.time()
        try:
            if not lock.acquire(timeout=WAIT_S):
                return self.err(503, "waited too long for a turn")
        finally:
            with state_lock:
                state["waiting"] -= 1
        try:
            t1 = time.time()
            png = paint(prompt, w, h)
            state["last"] = time.time()
        except Exception as e:
            log("failed at %dx%d: %s" % (w, h, type(e).__name__))
            return self.err(500, "the picture model failed")
        finally:
            lock.release()
        log("picture %dx%d in %.1fs (waited %.1fs)" % (w, h, time.time() - t1, t1 - t0))
        self.reply(200, {"created": int(time.time()), "data": [{"b64_json": base64.b64encode(png).decode()}]})


if __name__ == "__main__":
    threading.Thread(target=unload_when_idle, daemon=True).start()
    srv = ThreadingHTTPServer((HOST, PORT), Handler)
    srv.daemon_threads = True
    log("listening on %s:%d (%s)" % (HOST, PORT, MODEL))
    srv.serve_forever()
