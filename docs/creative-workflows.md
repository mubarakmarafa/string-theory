# What did I mean by “this one”?

I paused a cut just after the can appeared and asked for a little warmth. The agent knew which two clips I had joined. It asked which picture I meant.

I thought I might need to send it a screenshot. In this scene the player already knows the answer. At nine seconds into my cut I’m looking at **First look**, about two seconds into that source. The cut runs in the opposite order to the pictures on the board. A fraction earlier I could even hear the can while I was still looking at the bubbles.

I started testing whole edits. Could I make something, change my mind about one part of it, then play it and trust what I saw?

![The can held on screen in the joined card after I warmed its source](workflows/held-frame.png)

## The first ten tries

Before each change I wrote down what had to survive it. Would the voice stay the same? Would one undo leave the first decision intact? A reasonable answer in the toolbar could still leave the work in the wrong state.

| What I tried | What happened |
| --- | --- |
| 1 · Slow the third read, drop it to three quarters volume, then ask for a pace dial. | The first reply complained about a slider I hadn’t asked for. Pace and level now change directly. Adding the dial keeps the current mix. After a nudge the player ran at 0.907× and 75%, with the next cue still at 22 seconds. |
| 2 · Dub just the last two lines in Mexican Spanish with the deeper voice. Correct the sign-off and undo once. | Both readings fit their slots. One version repeated “verano” in back-to-back sentences. The next pass kept the exact closing phrase and used it once. Undo kept both lines in Spanish. |
| 3 · Pick bubbles before can, bring the can sound in half a second early, smooth the join and warm the paused picture. | The J-cut worked. The picture question exposed the missing playhead. Even after the right grade landed, the player jumped to the opening poster. It now holds the frame through confirmation, undo and redo. |
| 4 · Scatter two lines, zoom out, put them back under their pictures, then brighten the picture above one. | Both cards collided with neighbors. The follow-up was refused. I gave the agent measured neighbors and a way to align cards to the shots that actually use them. |
| 5 · Circle the coast, soften the contrast, halve the warmth and ask for one Sunset dial. | The right shot changed, but one generated curve turned the image flat gray at full travel. I now check both ends of the curve and leave room for detail. Cancel restores the prior grade. |
| 6 · Put a different line above the can. Try the one above, then the one below. | The first pass worked. The two choices played Line 4 and Line 2, even after moving the cards and zooming. |
| 7 · Make a teaser with two seconds before the cut and three after. Give the second shot another second. | The first clip stayed fourteen seconds long. A joined card can now hold its own in and out points. It played for five seconds, then six. The picture still changed at two. |
| 8 · Drop a link in the gap near Line 2. Correct it to Line 3 by dragging, then try the repair by voice. | The first repair worked. On the spoken retry the voice and badge changed but the string still pointed to Line 2. Now it follows the accepted pair. One undo restores Line 1. |
| 9 · Fade the opening sound in over a second and the ending out over two. Shorten just the ending. | The agent only had a crossfade at the join. The outer fades now have independent times. I checked the actual gain on both plays. |
| 10 · Point at the coast and grove while asking to swap them. Rewrite just the opener, then undo the words. | The swap survived undo and both voice cues kept their places. The transcript now highlights the part spoken over each picture. Revisiting an earlier card brings those words back into view. |

Six of the ten original tasks worked on the first pass. For Sunset I caught a mistake in my test. It had expected the old controls to stay alongside the single dial. The request was for one dial and both effects worked, so I counted it. I counted the two extra pointing questions in 3 and 4 separately. After repairs I tried all ten again, then changed the wording and tried them again. All ten reached the intended board state. Looking at the frames caught mistakes that comparing the returned data missed.

## Two kinds of “under”

I can move a line under a picture without assigning it. I can also ask for a line to go back under *its* picture. For the first meaning I need to know where the cards are. For the second I need to know what plays together.

![Two scattered voice cards held by the same string](workflows/scattered.png)

The agent can ask for the closest aligned neighbor in a direction. The board checks overlap in the other direction and excludes near ties. To tidy, it looks up each assignment, checks the space underneath, then moves both cards in one edit. If another card is in the way, the row shifts down. If two lines would overlap or a line has two homes, the edit stops for clarification.

![The same two lines back in the voice row under their pictures](workflows/aligned.png)

## What belongs to the clip

A joined clip has the production sound of its two sources. I can fade in, cross the join, then fade out. The main ad keeps a separate narration track. Shortening a clip leaves the source material and the full ad alone.

![A straight cut with separate one-second opening and two-second closing fades](workflows/fades.png)

For a paused edit the player sends the card and elapsed seconds. The [scene read](../src/grounding.mjs) works out which picture is visible and what is audible. Both the spoken proposal and the final edit use that read. In one test the proposal mentioned the first shot while the grade landed on the second. Naming the visible source in the voice context brought them back together.

## What belongs to the string

A near miss is deliberately reversible. After I said “No, I meant Line 3,” the first version still outlined the wrong card. I now use the applied assignment to place the strand. The badge, strand and next playback all have to agree.

![The repaired string at Line 3 with the same pairing on The grove](workflows/repair.png)

## Three directions I saved for the end

I asked for three more stories after the first ten worked. Only the second worked on its first try.

**11 · Let a word roll downhill.** End one line with “sun,” start the next with “Sun” and end it with “pop.” Begin the third with “Pop.” Then select only the middle line and change both sides of the second handoff to “spark.”

The selection guard stopped the second edit. I kept that guard and gave the agent a smaller edit. It can replace a phrase shared by the end and start of consecutive spoken cues when I explicitly ask for both sides. One undo restores both. A second try found a compound, “ice” leading into “Ice-cold.” The board can now recognize that echo. Exact swaps still need an editorial ear. “Sola over chill” hit the requested word and sounded awkward on the page.

**12 · Hide the product.** Cut straight from fruit on the tree to the slice in bubbles. Give the game away in the main read with “Orange soda. There, we said it.”

I played both versions. The fifteen-second cut had identical sound samples before and after the rewrite. When I moved the reveal to the first line, the agent worried it would change both versions. The scene now spells out which tracks a cut uses.

**13 · Give me a straight-face switch.** Behind the last shot, let me flip between the original sign-off and “Yep. It’s orange.” Make the second version even drier. “Orange.”

The first reply offered to replace the sign-off. I wanted to keep comparing them. The switch now belongs to the voice line, so I can reach it from the picture using that line or the line itself. The current words are always the words on the board. If several shots share a voice line I have to open the line to switch them all.

![A spoken follow-up in the shot inspector ready for Enter](workflows/voice-follow-up.png)

I can press **V** behind a card, speak, stop and correct the transcript, then press **Enter**. The draft stays open. I can still audition both readings before I choose **Done**. **Esc** during a recording drops that take. **Esc** in the inspector discards the visit.

![The alternate one-word sign-off selected behind the same shot](workflows/alternate.png)

## How I checked it

The editing calls ran against the real model. For repeatable gestures I drove the desktop board in Chromium with fixed transcripts and local confirmation audio. I also sent recorded directions through live captions, spoken proposals, editing and confirmation. Revised voice takes were synthesized and played. I checked decoded tracks, cue times, levels, rendered pixels and history. Those checks say little about acting or whether a line is good copy.

I kept the prepared footage and sound beds. The visual descriptions travel with those four sources. The agent receives no screenshot. It cannot inspect arbitrary new footage, compose music or render a finished export. These are individual trials with a model that can make different decisions on another run.

**Defaults I’m trying** include one alternate wording per line, a minimum quarter second on each side of a join, outer fades up to five seconds and a limit on how far a generated dial can lower brightness or contrast. The manual grade still has its full range. A handoff currently expects an explicit shared edit in English and a replacement of up to four words. The choices I want to keep are a separate send, visible targets, one undo for a plan and controls that stay behind the content.
