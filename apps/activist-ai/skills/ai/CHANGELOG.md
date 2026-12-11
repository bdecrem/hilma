# ai

One line per change: the version, the date, what failed (the failure label, if a run showed it), what changed, which evals moved.

- 1, 2026-12-09: first version. A page asks Ola's own model at `ola/ai` beside it (the app server's page AI address; README "AI in pages Ola builds"): the `askOla` function to copy, a waiting state, the plain error sentences, no keys. Evals `x1-ai-summarize`, `x2-ai-chat`.
- 2, 2026-12-09: the address is `ola/ai/` with the end slash (a published page's `ola/ai` was redirected and the fetch failed, found in the live try); Ola no longer tells the person the AI fails in its own check. Evals unchanged.
- 3, 2026-12-09: Ola still wrote "the preview can't call the AI" in the live try with version 2 (it is wrong: Open reaches `ola/ai/`); the check section now says so outright and gives the closing line. Evals unchanged.
- 4, 2026-12-09: web search in a page, `ola/search/` (Bart asked that apps Ola builds can call web search and AI; a Rivian news page's refresh button called a search address that did not exist, "Load failed", and asked for a fix Ola asked him why it failed). The `searchOla` function, the news-with-refresh recipe (search, then `askOla` for a digest if wanted), the limits, and: a failing button is Ola's to fix, never a question to the person. The `/ai` command is gone; the skill is loaded from the line in AGENTS.md.
- 5, 2026-12-09: on the live try of 4 ("latest news about community gardens, with a refresh button"; the page searched and Refresh worked on the published address, no question asked) Ola still ended with "In the preview the search call is expected to show the 'could not be done' line". Never mention its own look or its error line to the person.
