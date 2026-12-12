# When should the board write back?

**Research only.** The live board has a moving string, microphone pins and a spoken readback. I tried handwriting separately to see if a small question could sit right where a choice is unclear.

![Which line? written as nine strokes in a standalone Rive test](pointing/which-line.png)

A good time to ask is when a connection lands between two script lines. A bad time is immediately after I click a shot. I can already see the strand traveling around it.

## Try silence first

**Decided** — leave the canvas quiet by default. Let a small decision about usefulness precede any written reply. A note should clarify a specific ambiguity or surface an assumption I couldn't otherwise see. The only way to start an edit is still Enter.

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

**Proposed default, still open** — a separate, reusable note artboard. Reveal one stroke at a time in pen order. Position it relative to the named target, testing the empty space above and below the card against its neighbors, labels, toolbar and viewport. If neither fits, skip it. Redraw its location on resize and remove it on correction. A small curve to the intended edge can use the existing card geometry.

I'd start with a few checked phrases and keep the exact object names in selectable, accessible text. The [author's legibility test](https://greydanus.github.io/2026/11/12/pengpt/) found exact OCR matches for 54% of sampled words and 66% of real ink. That's a reason to check the lettering before putting it beside a real script. I haven't picked a confidence threshold, a handwriting style or a placement rule yet.
