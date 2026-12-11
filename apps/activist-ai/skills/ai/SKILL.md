---
name: ai
description: Put AI or web search in a page or app Ola builds - a chatbot, a summarize or rewrite or translate button, an answer box, latest news with a refresh button, live search results - using Ola's own model at the page's address ola/ai and Ola's web search at ola/search. No keys, no setup. Use whenever the person asks for a chatbot, an assistant, AI, a summary, news, current results or anything a page should look up or answer by itself.
license: Proprietary
metadata:
  ola/version: "5"
  ola/specialists: "none"
  ola/evals: "x1-ai-summarize x2-ai-chat"
  ola/owner: "ola"
  ola/needs: "none"
  ola/mac: "no, a page on a Mac has no ola/ai or ola/search address yet"
---

# AI in a page

Every page Ola builds can ask Ola's own model for an answer at the address `ola/ai/`, beside the page.
It works in the preview, in an app on its own address and on a published page, with nothing to set up.
Never put an API key, a token or another company's AI address in a page: there is none to put, and a
page that holds one is refused when it is published.

## The call

Copy this function into the page's script as it is. It sends JSON as plain text (so the browser asks
no extra question first) and gives back the model's text, or throws an Error whose message is a plain
sentence for the visitor (busy, limit reached, text too long).

```js
async function askOla(prompt, system) {
  const res = await fetch('ola/ai/', { method: 'POST', body: JSON.stringify({ system, prompt }) })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.message || 'The AI could not answer just now. Try again in a minute.')
  return data.text
}
```

- The address is relative, `ola/ai/` with the slash at the end, exactly so: never `/ola/ai`, never a full
  address. Without the end slash a published page's call is redirected and fails.
- `system` (optional) tells the model its job in one or two sentences, for example "Summarize the
  landlord's letter for the tenant in plain words: what it asks, by when, and what it costs. Five short
  bullet points at most."
- For a chat, send the whole conversation instead of `prompt`:
  `{ system, messages: [{ role: 'user', content: '…' }, { role: 'assistant', content: '…' }, …] }`,
  the last one the visitor's. Keep at most the last 10 turns.
- Optional `max_tokens` (at most 800) for a shorter answer.
- Input is capped at 12,000 characters in all. Check the length before sending and say so in the page.

## In the page

1. A text box with a label, and one button whose label says what happens ("Summarize", "Send").
2. While waiting (a few seconds): disable the button, change its label to say it is working
   ("Summarizing…"), and leave the visitor's text in place.
3. The answer: shown as text in the page (`textContent`, never `innerHTML`: the answer is the model's
   words, not markup). Keep line breaks with `white-space: pre-wrap`.
4. An error: show the Error's message in the page where the answer would go, and enable the button
   again. The messages are already plain: "The AI is busy right now. Try again in a minute.",
   "This page has reached today's limit of AI answers. Try again tomorrow." Do not add your own.
5. Nothing else about the model on the page: no "powered by", no model names.

## Web search in a page

The page's address `ola/search/`, beside it, searches the web (the same search Ola itself uses) and
gives back results. Copy this function as it is:

```js
async function searchOla(q, count) {
  const res = await fetch('ola/search/', { method: 'POST', body: JSON.stringify({ q, count }) })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.message || 'The search could not be done just now. Try again in a minute.')
  return data.results // [{ title, url, snippet, date }], date like "2 hours ago" or null
}
```

- The same rules as `ola/ai/`: relative, with the end slash, never a key or another search service.
  `q` is at most 200 characters, `count` 1 to 10 (6 if left out).
- "Latest news about X" with a refresh button: on load and on Refresh, `searchOla('X news')`, then show
  each result as its title (a link to `url`, opening in a new tab), the snippet and the date. Show the
  time it was refreshed. If the person wants a summary too, send the results to `askOla` ("Write a
  five-line digest of these news results, with no facts beyond them") and show it above the list.
- Searches are limited per visitor (a few a minute, 20 a day) and per page (100 a day): never search
  on a timer or on every keystroke, only on load and when the visitor presses a button.
- Show a result's words with `textContent`, and a link with `a.href = url` only when it starts with
  `https://` or `http://`.

## Limits to know

Each page gets a limited number of answers a day, and each visitor a few a minute; a page call waits
while people are working with Ola, so an answer can take a few seconds more when Ola is busy. The answer
is short (about 800 tokens at most). The model has no tools and no web: it answers from what it is sent
(for news, search first and send it the results).

## Checking it

With `ola-page`, the page must load with no script errors. `ola-page` is your own look and cannot reach
`ola/ai/` or `ola/search/`, so there the button shows the error sentence: that is expected and proves the
error path. The person's Open and the published page do reach them. So never write that the AI or the
search does not work, or shows an error, in the preview, in Open or anywhere, and never mention your own
look or its error line to the person: it works for them. If the person says a button fails,
look at the page's code yourself (the address must be exactly `ola/ai/` or `ola/search/`, relative, with
the slash, a POST), fix it, and say what you fixed; never ask them why it failed. End with one plain line, for example "Press Open, paste a text and
press Summarize."
