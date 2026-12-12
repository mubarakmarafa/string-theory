# Where the prompt happens

This is the first pass. [The next one](pointing.md) follows a single strand from its resting place to a pair of cards.

I keep coming back to a coach drawing a play. There's a moment when the whole plan is visible, and everyone can still change their mind. That's the moment I want on a creative board.

For a YouTube creator, an artist or someone making something for fun, “this one, over there, a little warmer” is a perfectly reasonable direction. Which thing came first, what sits nearby, the shape of a group and when a word was spoken all help explain it. The broader experiment is whether I can keep the work in front of me and be flexible about how I give that direction. A string is one way to try it.

## 01 · Make space for the work

![The board at rest with four shots and four script lines](frames/shell.png)

I started with a single, timed spot. Four pictures above four readings make the default pairings easy to see. The quiet header, lightly dotted surface and small controls leave space between the rows. That's where a connection and its label can go. The swatch beside the voice name is a control for the cast of the whole spot.

**Decided** — one desktop scene, a real agent, spoken input and brief audio feedback. Prepare the media ahead of time. Leave video editing, other surfaces, branches, multiplayer and mobile out. Each would introduce its own selection and timing problems.

**Working defaults, still open** — a positioned React board, four slots of 8, 7, 7 and 8 seconds, a fictional citrus campaign and two voices. The shell is original. I left a persistent sidebar out because the board only has one destination.

## 02 · Let go before you talk

![A loose strand follows the pointer from the small ball](frames/pulled.png)

Keeping a button held while drawing and reaching for a microphone shortcut made a simple direction feel like a dexterity test. A pull now leaves the string out. Voice toggles independently. Stopping a recording attaches words to the plan. Only **Enter** starts the edit.

I tried letting a drag begin its first stroke as soon as it crossed a card. Pulling up to a shot tended to catch the line below it. The opening drag now selects where it lands. The following strokes keep their entire route.

**Decided** — separate pull and voice gestures, multiple marks before submission and explicit send. An agent running ahead during planning would undermine that pause.

**Working defaults, still open** — **S** for string, **V** for voice, a bottom-center knot and a limit of nine marks per plan. The shortcut mapping lives in [one place](../src/model.ts).

## 03 · Make a relationship legible

![A directed link from the second shot to the third line](frames/connection.png)

My test for the interaction is to keep the words the same and change the destination. “Voice this over that” should produce a different spot if I draw to a different line.

The end follows the pointer. A moving strand adds life, but hit testing uses the recorded pointer. The arrow keeps the direction of the gesture. The label names both objects. A loop can include something it never touches, so I also test whether the object's center falls inside a closed mark.

**Working defaults, still open** — a shot linked to a line assigns the line to that shot in either drawing direction. Two shots exchange pictures. Speech can change the operation. A compact label is my first attempt at making these interpretations inspectable. I haven't settled on a universal meaning for an arrow.

## 04 · Give the plan a pulse

![The Rive path changes shape while the agent is working](frames/working.png)

A silent stroke can hold still. A stroke made during speech has a little tremor. Hovering its label reveals the attached words. After Enter the movement travels along the line while the server works. I wanted the activity to appear near the thing I was asking about.

I bound a set of paths on one Rive artboard to coordinates, widths and opacity. The browser sends 64 points per rendered path and reuses the bindings of settled marks. The agent gets 32 samples, names and IDs, timing and board bounds. It doesn't need to inspect a frame of the animation.

![Hovering the finished link shows the readback](frames/label.png)

The short readback comes from the actions actually applied. Early tests sometimes repeated the board's existing assignments. Unchanged values now stay out of the reply when something else changed.

**Working defaults, still open** — one model turn with narrow function calls and two automatic reads. This keeps the distance from Enter to the first result short. The glow around the knot is optional. Chromium on the development machine supplied a WebGPU adapter. A second pass with WebGPU disabled played all four takes. The recording machine still needs its own check.

## 05 · Keep the edit

![The temporary line has faded, and a small Line 3 playback control stays with First look](frames/result.png)

When the ink falls away, I still want to answer “what's on this shot now?” A changed assignment leaves a small playback control next to the shot. The script cards also say where a line plays and when one is unused. A line can play twice. That makes the side effect of changing just one assignment visible.

![A shot menu with playback, line choice, restore and swap options](frames/object-menu.png)

Selecting a shot gives me the current take, the option to restore its original line and the other shots I can swap in. A script line gives me wording and speaker controls. A rewrite exposes the original wording. These small menus let me finish an edit without having to describe the object again.

**Decided** — keep the controls beside the object. **Working default** — pick controls from the object type and the change the agent left behind. I stopped short of a general system that generates arbitrary controls.

## 06 · Make a mistake easy to see

![A loose red string shows the grove matched to Line 2](frames/wrong-result.png)

I meant to put the line about real blood orange over the grove. I released in the gap, just nearer Line 2. The spoken reply and the label both called out Line 2. The change really happened. The model didn't know my private intent.

I used the gap as a sign of uncertainty. A link can snap up to 18 pixels outside the card. If that happens, the ink goes slack, turns warm and waits. A conflicting assignment or a request for clarification can also leave the plan on screen. That threshold is a default to test, not a measure of model confidence.

![Dragging the label moves the pending endpoint to Line 3](frames/recovery.png)

Dragging the label back onto the intended line rolls back the previous edit and changes the pending connection. I can also redraw, or say “I meant Line 3.” I still press Enter to send the correction.

![The corrected readback pairs the grove with Line 3](frames/corrected.png)

Some mistakes look completely reasonable to the software. I left **Pull back last string** available after the happy path as well. It restores the last plan and undoes its whole batch. The next experiment I'd try is whether a person expects to undo one mark in a multi-mark plan or the whole play.

## Reproducing the study

These frames came from the running board with live tool calls. The [browser check](../tests/studio.mjs) draws the near miss, retargets it and checks the underlying assignment after undo. The [microphone check](../tests/microphone.mjs) uses a prerecorded instruction through Chromium's microphone input to separate speech recognition from the timing of Enter.

To change the motion budget, edit [the shared counts](../src/budget.mjs), run `node motion/author.mjs`, then `rive motion --verify` and `rive inspect motion --summary`. Export with `rive motion --publish` using a signed-in CLI and copy the resulting strand file to the public assets. The current export opens straight onto the board. I want the first thing you see to be the work. The board doesn't need the authoring CLI to run. To refresh the waveform envelopes after replacing clips, run `node motion/peaks.mjs` with FFmpeg installed.
