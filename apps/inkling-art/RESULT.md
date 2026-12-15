# Teaching Inkmini to draw paper charms (Dec 14, 2026)

## What we wanted to find out

Someone on X trained inkling-2-small with 150+ GPU hours to draw "paper charms": a watercolor fruit, a crayon line, a short poem, a red seal, all as an SVG. We wanted to see if one cheap round of the same kind of training would make our own model, Inkling 2 Mini (Inkmini), draw them better. No benchmark, and the installed Inkmini was not to be touched.

## The result

It did not get better. On 8 prompts the model never trained on, the untouched model made 5 pictures (mean score 5.0) and the tuned one made 5 (mean 4.62). The tuned pictures are softer, with smaller fruit and more empty paper, and one poem came out as "line one / line two". See `before-after.png`: untouched on the left, tuned on the right.

## What we did

1. Rented 8 H100 cards on Together, the cheap kind that can be taken away mid-run.
2. Asked the untouched model for 4 tries on each of 42 prompts (168 tries). 140 gave an SVG, 118 passed the basic checks.
3. Had the untouched model look at each rendered picture and score it from 1 to 10.
4. Took the best 77 tries (score 6 or more) and trained a small add-on file on top of the model with them. Training took 216 seconds. `best-of-training.png` shows what it learned from.
5. Had the untouched model and the tuned one each make one try on the 8 held-out prompts, and compared.
6. Deleted the cluster and its storage after 51 minutes.

## What we learned

- **The model:** Inkmini thinks out loud in its answer even when told not to, so it needs about 7,000 tokens to get to the SVG. After training it mostly skips the thinking and starts drawing at once.
- **The judging:** the model scoring its own pictures gives 7 or 8 to almost anything that renders. It can tell broken from working, not good from better.
- **Renting cards:** Together rents at least 8 cards at a time, and for the $16-an-hour cluster it wants four hours of credit up front ($64 plus storage), billing only the minutes used. Our first two attempts were refused for that reason.
- **The tooling:** the usual fast serving program (vLLM) would not load the add-on, because it names the model's parts differently from the training program (Unsloth). So the tuned model ran inside Unsloth at about 3 tokens a second, and three of its tries ran out of room.

## What a real second attempt would need

- A judge that can tell a good picture from a better one.
- More rounds: train, generate with the tuned model, train again.
- A way to serve the add-on fast, by training it under the part names vLLM expects.
- Enough credit to cover the four-hour hold.

## What it cost and what is left over

About $14 for 51 minutes. Nothing is still rented. The Studio, Ola and the installed Inkmini were not touched. On Bart's iMac in `~/Desktop/inkling-art/`: `before-after.png`, `best-of-training.png`, the 8 untouched pictures in `base/`, the 8 tuned ones in `trained/`, and the add-on itself in `adapter/`. The code is in this folder.
