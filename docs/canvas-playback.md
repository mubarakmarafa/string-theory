# Play it where it landed

The first version showed a slice of each source on the front of a cut. It explained how I made the clip, but I had to turn the card over to find out if the edit worked. The voice cards already let me press play where I was working. I wanted the same thing for video.

I kept the duration in the lower corner and made it the play button. The rest of the picture is still a surface for picking up the card or pointing with the string. I can listen to one shot while keeping two selected.

![First look playing while the string holds two shots](inspector/inline-shot.png)

## Listen across the cut

The cover comes from the opening picture of the first source. Press play and the card starts at the saved in point. Pause to hold a frame, or drag the card somewhere else while it keeps playing.

![The opening shot playing in a joined card above its sources](inspector/inline-cut.png)

Here the bubbles come in half a second before the orange fills the frame. I can judge the transition alongside the source material. When I want to tune it, **⌘ I** still brings up [the inspector](inspector.md), where **Preview cut** jumps straight to the transition.

![The same card after the picture changes, with seven seconds left](inspector/inline-cut-second.png)

## Defaults I’m trying

- One preview at a time. Playing a line, another clip or the ad stops the previous sound. Opening the inspector also stops canvas playback.
- Each clip plays its own sound bed. The play control above the canvas keeps the voiceover sequence. A joined clip uses the trim, timing, volume and fades saved in its inspector. [See how I tested the two audio paths](creative-workflows.md).
- The number counts down while a thin line tracks progress. At the end, the opening frame returns. Seeking stays behind the card.

The [browser test](../tests/canvas-video.mjs) uses a fixed edit response to create the same cut every time. The pictures, playback and timing are real. Only the active preview needs to fetch video.
