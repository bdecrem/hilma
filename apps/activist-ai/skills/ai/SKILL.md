---
name: ai
description: Put AI in a page or app Ola builds - a chatbot, a summarize or rewrite or translate button, an answer box - using Ola's own model through the page's address ola/ai. No keys, no setup. Use whenever the person asks for a chatbot, an assistant, AI, a summary, a rewrite or any model answer inside a page or app.
license: Proprietary
metadata:
  ola/version: "3"
  ola/specialists: "none"
  ola/evals: "x1-ai-summarize x2-ai-chat"
  ola/owner: "ola"
  ola/needs: "none"
  ola/mac: "no, a page on a Mac has no ola/ai address yet"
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

## Limits to know

Each page gets a limited number of answers a day, and each visitor a few a minute; a page call waits
while people are working with Ola, so an answer can take a few seconds more when Ola is busy. The answer
is short (about 800 tokens at most). The model has no tools and no web: it answers from what it is sent.

## Checking it

With `ola-page`, the page must load with no script errors. `ola-page` is your own look and cannot reach
`ola/ai/`, so there the button shows the error sentence: that is expected and proves the error path.
The person's Open and the published page do reach it. So never write that the AI does not work in the
preview, in Open or anywhere: it does. End with one plain line, for example "Press Open, paste a text and
press Summarize."
