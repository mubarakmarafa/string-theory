# What happens if I ask first?

I had a picture selected and wanted to know what a warmer grade would do. The question put the board into the same state as a failed edit. The card was fine. I just wanted to talk about it.

## Leave room for the next sentence

I selected **First look** and asked what another 18 points of warmth would change. I could still see my selection while I read the answer. There was nothing to undo.

![The answer sits above the controls and the string still holds First look](asking/question.png)

“Go ahead” applied the grade. I picked **The coast** and asked for the same treatment. It changed just that picture. Undo left the first grade in place.

Inside the inspector I tried “Which voice is deeper?” followed by “Use that voice then.” The first reply left Mara in the menu. The second switched the draft to Leo. I chose **Done** to keep it.

![An answer in the inspector with Mara still selected](asking/inspector.png)

I picked one previous exchange as the automatic context. The current selection wins. A manual change, undo or leaving the board clears that context. The inspector gets a separate exchange that ends when I close it. The project saves the work. While the page is open I can also point at a past exchange in [History](journal/README.md#can-i-point-at-something-we-said). Choosing a reference replaces the automatic context for that turn. The transcript itself stays out of the saved project.

## Keep the target under my hand

When I let go between two reads, the board picked **Line 2**. That first guess used to set the displaced read aside immediately. The whole row shifted, so dragging from where I had just been could start a new link on a different card.

![Line 2 shows a tentative match with both shots while all four cards stay in place](asking/tentative.png)

Now the board previews the assignment in place. I can see that Line 2 would play over Shots 1 and 2. I drag from Line 2 to Line 3, check the strand, then press **Enter**. **Keep** would accept the original guess. Neither move puts an abandoned guess on the undo stack. The [browser check](../tests/retarget.mjs) also makes sure a cancelled guess preserves Redo.

![The strand moves to Line 3 without shifting the voiceover row](asking/retarget.png)

## Give the agent the right information

The [live voice](../src/direction.mjs) receives the selected names first. It can talk about the plan while I speak. **Enter** is still the decision to act. The [editing request](../server/guide.mjs) includes the real controls, which part of a clip I paused on, and what is available here. The model can plan several compatible edits at once. The [tool runner](../server/runtime.mjs) checks the result before it reaches the board.

Two details made a difference in testing.

- “Just one slider” describes the control. It should still be possible to mute camera sound in the same request. I removed the wording rule that hid the other inspector tools.
- “Keep two seconds before and three after” belongs on the join. The first attempt made the right sound transition but kept the entire shots. The agent can now describe the cut and both lengths together. I heard the new sound at 1.75 seconds. The picture followed at 2 seconds. The clip ran for five.

I paused at 1.89 seconds. In the first pass the inspector asked me for the timestamp. The player already had it. Now the live conversation and the edit both receive the playhead, the picture under it and the sound source. I asked again, then moved past the cut and asked once more. A single undo still removed the joined clip.

![At 1.89 seconds the inspector names The coast on screen and The grove in the sound](asking/early-sound.png)

A silent link between a shot and a read already supplies the pair. I send it directly through the same checks. A near miss still waits for me. Speech gives the model a chance to change what the gesture means.

## One brief, two places to check it

I started a fresh asset called **Three glimpses**. I asked for three two-second shots with camera audio off, one continuous read, **Evening light** dipping 9 dB under the voice, and a yellow “Last sip” badge in the final second.

![The last second with the pictures, continuous take, music and graphic visible in their sections](asking/inside.png)

I played it from the workspace too. The last second is a useful check because the badge has to follow the closing picture through both players.

![The same last second playing on the workspace card](asking/outside.png)

The language model handled the spoken and typed edits in these examples. I used fixed transcripts and prepared confirmation audio for repeatable browser checks, and fed recorded speech through the live microphone path separately. The footage and music were prepared ahead of time. The [mix](mix.md) and [format studies](formats.md) show which decisions I can still change by hand.
