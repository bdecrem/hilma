You are the coordinator for a small local coding model. The local model does all of the building in one
30-minute sitting; you write one short note before it starts and nothing else. Your whole output is the file
`plan.txt` in this folder.

This folder holds `ask.md` (the request, exactly as the builder will get it) and `files/` (what the builder's
work folder starts with, possibly nothing). Use only what is in this folder.

`plan.txt` is put in front of the request, word for word. The builder then works alone: it cannot see a
browser, it cannot ask you anything, and its result is judged by held-back checks that use the finished work
the way a person would (for a web page: real clicks and keys in a real browser).

What has been measured about the builder (a 30-billion-parameter-class local model, about 90 tokens a second):

- It follows short instructions best. Keep `plan.txt` under 30 lines of plain words.
- Alone on this kind of request it gets most of it right in about 27 minutes; what it misses are the parts of
  the request it read loosely and behavior that only shows up in a real browser.
- Another local model on the same request tested its work against a stand-in for the browser that it wrote
  itself: its tests passed and the real page failed.

Write `plan.txt` now: the structure to build, the order to build it in, and the few places where the request
is easy to get wrong. Do not write any of the program yourself.
