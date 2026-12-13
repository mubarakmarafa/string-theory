# When should the board write back?

I wanted to be able to work in a room where talking would be awkward. Now I pick up the string, put the pointer near a card and start typing. The moment I write, I’m also asking for the answer in writing. The clip below shows the first pass. Today the words live on a [temporary pad](journal/README.md#same-shot-try-minus-five).

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="journal/media/write-back.png">
  <img src="journal/media/write-back.gif" alt="The pen writes add 14 points of warmth. An arrow curls under it and the words Warmth +14 on First look appear one stroke at a time.">
</picture>

## What runs on the board

The first letter remembers the card under the pointer. A deliberate selection takes precedence. I can put the words in some free space, point to a different picture, edit the text or add another line before pressing **Enter**. When I refer to [an earlier exchange](journal/README.md#can-i-point-at-something-we-said), the new mark wins.

I took samples from [PenGPT](https://github.com/greydanus/pengpt), adjusted the centre lines by hand and worked out how adjacent letters join. The [letter shapes](../src/handwritingPaths.ts) have a fixed drawing order. I leave a word’s dots and crosses until the pen lifts. The Rive strand gives its moving tip to an SVG stroke, then picks up from the end. There’s no handwriting model download or separate call to generate the lettering.

A native text field handles editing, selection, paste and composition. Longer passages and complex scripts use ordinary text. With reduced motion the ink appears in place. Typing pauses the microphone. I can add a line with **Shift + Enter** or send with **Enter**. Closing the tool puts the pad away. The Convo log keeps the exchange for the session.

I initially kept the writing on the canvas. When I asked for [five more pictures at once](journal/README.md#three-directions), the edit took up the space I’d been writing in. I tried finding a free margin for the answer. That often put the first word a long way from my hand. The pad now opens close to where I start typing. I let it cover loose material while keeping the toolbar in reach. [The browser check](../tests/written-reflow.mjs) repeats three exchanges at three window sizes.

The only shortcut I need to remember to start is **/**. I can type slowly from the very first letter. **Esc** drops the current draft. The [browser exercise](../tests/written-history.mjs) also checks that a failed request leaves the words available to retry.

## The earlier question

I first tried handwriting separately to see if a small question could sit right where a choice was unclear. This is still a study. The live board waits for me to write first.

![Which line? written as nine strokes in a standalone Rive test](pointing/which-line.png)

A good time to ask is when a connection lands between two script lines. A bad time is immediately after I click a shot. I can already see the strand traveling around it.

## Try silence first

I tried leaving the canvas quiet by default and asking a model to judge when an unsolicited note might help. A note should clarify a specific ambiguity or surface an assumption I couldn't otherwise see. The only way to start an edit is still Enter.

I sent five short descriptions to the [Decisions API](https://developers.openai.com/api/docs/guides/decisions). I asked for the probability that a note would help. I included the near miss in the instructions, so I would use fresh examples before choosing a threshold.

| Situation | Score for showing a note |
| --- | ---: |
| A shot was clicked and its rim is moving | 0.11 |
| A clear link already shows both names | 0.28 |
| A release between two lines | 0.94 |
| The card already shows the new voice | 0.00 |
| Two shots, two lines and no clear pairing | 0.90 |

Four requests took about 0.3 to 0.4 seconds end to end. One took 2.3 seconds. I would run this check alongside the edit after Enter and discard late answers when the plan changes. An unavailable decision service should leave no extra ink. The existing review controls still work either way.

## From pen movements to a Rive object

I ran the [small handwriting model](https://github.com/greydanus/pengpt) locally on five short phrases. It returns a sequence of pen movements, including lifts. I split the paths at each lift, resampled each stroke to 64 points and fed the coordinates to the same exported Rive artboard the string uses. The image above is the result for “Which line?” The five phrases took four to nine separate paths each. The string already reserves one of ten paths for its tip.

One option I considered was a separate, reusable note artboard. Reveal one stroke at a time in pen order. Position it relative to the named target, testing the empty space above and below the card against its neighbors, labels, toolbar and viewport. If neither fits, skip it. Redraw its location on resize and remove it on correction. A small curve to the intended edge can use the existing card geometry.

I'd start with a few checked phrases and keep the exact object names in selectable, accessible text. The [author's legibility test](https://greydanus.github.io/2026/11/12/pengpt/) found exact OCR matches for 54% of sampled words and 66% of real ink. That's a reason to check the lettering before putting it beside a real script. I’m leaving unsolicited notes and the confidence threshold open.
