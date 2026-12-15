# What stays when the string goes home?

This is the first pass at dotted links. I [turned them off by default](attention.md#one-strand-on-the-board) later. Open **Tune → Surface → Dot Links** to try them. The [next experiment](selection.md) takes the labels off the cards and adds group selection.

I kept losing track of which thing I was looking at. The thread I was holding would travel across the board to describe a relationship, just as I was about to point somewhere else. I tried giving the board that job.

![The can and the third line linked by dots across an open gap](movement/gather.png)

## Make room

It helps to be able to nudge the can out of the row while trying a different read. I can click to open a menu or drag the same face to move it. The timestamp and caption travel with the shot. Bringing it up beside a different line leaves the edit and playback order intact.

![A vertical guide keeps the lifted can aligned with the script below it](movement/align.png)

Drag through empty space to select several cards, or Shift-click to add or remove one. Shift during a move locks the direction. Hold Command or Control to pass through a snap. A group move is one undo step.

Undo leaves the camera where I put it. Scroll to pan, pinch to zoom around the pointer, or use Space and drag. Tap Space to play or pause the selection. Choose the composition header to hear the whole cut. Use **⌘I** or **Ctrl+I** for the controls. F or the percentage button fits the board. When I pull the string out, the same open space is available for drawing. The agent gets the bounds I can see when I press Enter, alongside the stable names of the objects.

## Let the surface answer

![Dots forming a short path while the string orbits Line 3](movement/connection.png)

Try dragging from **First look** to **Line 3** with the string out. As the pointer enters Line 3, nearby dots gather into a straight row and their neighbours ease aside. A pulse runs in the direction of the drag. The string stays at my end of the gesture. This is an immediate preview. I can still add more instructions.

![The surface picks out both ends while the agent reads the plan](movement/working.png)

**Enter** hands the plan to the agent. The field picks up around the objects being worked on. A change sends a small ripple through it. The editable label keeps the names visible, including when the gap is tiny. Overlapping faces hide the row until there's space again.

![The readback beside the assignment, with the strand moving around Line 3](movement/label.png)

The bend in the returning strand starts in the direction its tip was already travelling. That same tip winds into the moving coil. I can pick it up again halfway home.

![A frame of the return trip down toward the empty disc](movement/return.png)

![The changed assignment stays on the board after the return](movement/result.png)

I'm trying a rule for what stays visible. A new voiceover assignment keeps its dotted connection. The four original pairings stay quiet. A picture swap has no continuing dependency, so its preview clears. A fresh plan gets the field to itself.

![The two cards moved closer together with the connection shortened](movement/arranged.png)

That last frame uses a controlled assignment for a repeatable drag test. The readback and recovery frames use live calls. Selecting the shot still offers the voiceover picker and audition controls.

![The shot menu shows the assigned line](movement/object-menu.png)

## A miss should be easy to see

![An uncertain drop pairs The grove with Line 2](movement/wrong-result.png)

Here I let go between cards. I can see the tentative destination in three places. The dots lead to Line 2, the label names it and the string stays there. Dragging the label to Line 3 rolls the guess back. Enter tries the corrected plan.

![The dots rearranged to reach Line 3 before sending again](movement/recovery.png)

## Speak into the curve

![An audio peak pushes waves across the orbit around First look](movement/voice-wave.png)

I wanted a pause to look different from a loud syllable. The microphone level bends the visible curve across its direction of travel. The endpoints stay put, so speaking can't move a snap. The screenshot uses a test tone to hold a peak. The same meter follows spoken replies where playback capture is available. Elsewhere the reply gets a small steady lift.

Rive draws the strand. A small [vgpu shader](../src/shimmer.ts) follows those same points and adds a little light, strongest while speaking. The light can drop out entirely. The drawing, dots and audio still work. With reduced motion, the field shows the connection at rest.

## What's settled and what's open

- **Decided** — move the actual objects, keep instructions on the string and let the board show links. Voice can accompany a gesture. Enter sends the whole plan.
- **Working defaults** — the positioned React board, S and V, the navigation keys, a six-pixel snap distance, the strength of the wave and glow, and which links persist. These are all open to another pass.
- **Left out** — scheduling one generation after another. This scene has prepared pictures and a real voiceover assignment to try the relationship on. It doesn't run a generation queue.
