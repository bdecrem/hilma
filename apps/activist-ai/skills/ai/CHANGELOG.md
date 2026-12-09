# ai

One line per change: the version, the date, what failed (the failure label, if a run showed it), what changed, which evals moved.

- 1, 2026-12-09: first version. A page asks Ola's own model at `ola/ai` beside it (the app server's page AI address; README "AI in pages Ola builds"): the `askOla` function to copy, a waiting state, the plain error sentences, no keys. Evals `x1-ai-summarize`, `x2-ai-chat`.
- 2, 2026-12-09: the address is `ola/ai/` with the end slash (a published page's `ola/ai` was redirected and the fetch failed, found in the live try); Ola no longer tells the person the AI fails in its own check. Evals unchanged.
- 3, 2026-12-09: Ola still wrote "the preview can't call the AI" in the live try with version 2 (it is wrong: Open reaches `ola/ai/`); the check section now says so outright and gives the closing line. Evals unchanged.
