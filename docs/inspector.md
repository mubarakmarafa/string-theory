# The other side of a card

I kept opening a menu by accident. Sometimes I was just moving a shot a little closer to a line. Sometimes I was halfway through picking two things. In both cases the first click put controls in front of the next thing I wanted to see.

I made selection quiet. Click once to give the string a target. Keep arranging things, add a second card with Shift or press **/** to listen and draw. The first study below shows how it used to wrap on click.

![The string holds First look, with the other shots still in reach](inspector/selection.png)

## Flip the work over

In this version I could turn a card over, even a whole asset. I wanted the picture to travel with the turn so I could keep looking at it as I adjusted it. A script card put the words and a voice preview in the same place. [See the earlier backs](journal/README.md#where-does-space-take-me).

Today **⌘I** on Mac or **Ctrl+I** elsewhere [opens the controls in place](journal/README.md#where-do-the-controls-go). **Done** or a second press keeps the visit as one edit. **Esc** discards the draft. On a composition the same shortcut shows or hides the tracks. [Space now plays the selection](journal/README.md#before-i-let-go).

![The picture, grade and assigned line on the back of a shot](inspector/shot.png)

I asked for a single Golden Hour slider that warms the image and lowers contrast together. A pair of sliders would have left me trying to find the same balance every time I moved one. Here I can drag all the way through the effect, compare the original, and throw the experiment away.

![A custom control combining warmth and contrast, with other adjustments still available](inspector/custom.png)

## Two shots, a third card

I drew around the middle shots and asked for a half-second J-cut. The **Enter** key still separates planning from editing. The circle tells the agent which shots to use. There is no need to call them by name.

![A drawn loop and a direction waiting in the voice bar](inspector/circle.png)

The cut gets its own place. The string lands on it, ready for the next instruction. I can move the result out of the way or flip it over immediately. The original spot still plays in its original order. The cut refers back to the two shot slots, so a later change to either picture shows up here too.

![The first version used a split thumbnail for the new 14-second cut](inspector/joined.png)

I later replaced this split thumbnail with the opening frame and [a play button on the canvas](canvas-playback.md). I can hear the whole edit before deciding whether it needs work.

**Preview cut** starts near the join. Listen for the bubbles to arrive just before the orange fills the frame. Try **L-cut** to hear the first shot carry over instead. The two marks on the scrubber separate the picture change from the sound change.

![Incoming sound begins half a second early](inspector/transition.png)

I wanted a softer change in sound. I typed “Add a crossfade slider” on the back of the cut. Now the slider stays with this clip, even when I flip it over again. Dragging it changes the overlap during playback. No other card needs that control.

![The same cut with late sound and a new fade control](inspector/crossfade.png)

## What the agent makes

I built a few useful parts by hand. The agent can choose the image adjustments, add a playback control or choose a sound mix preset. It can also write a small function for a new slider. The server evaluates that function at all 101 positions in an isolated WebAssembly runtime with time and memory limits. Every position has to produce the same supported settings within their ranges. Only the checked numbers and the slider description travel back to the browser. Dragging a slider then works locally.

In one trial the agent made a good cut and quietly switched a voiceover assignment. I tightened the tool choices. When a pair is already selected, the join only needs the sound timing. A plan that also changes the original ad gets one retry with fewer tools. If it still fails, the board keeps its old state. Inside the inspector the agent can only adjust the open card.

## Defaults I’m trying

- Shift-click gives an explicit order. A drawn loop takes the centres it encloses and reads left to right. I still want to try this with less orderly arrangements.
- The board fits a new cut above the source row. For this scene I capped it at four two-shot cuts. The new card stays separate from the 30-second ad.
- The prepared clips use motion over the stills and separate sound beds. Each has 1.5 seconds of spare material for audio timing. Clicking a cut type from centre starts at 0.6 seconds. Crossfade has a one-second range.
- I kept the inspector frame and playback controls fixed. The agent can compose adjustments within those bounds. A new slider takes over the settings it drives so two controls never compete. Free-form app code, footage generation and file export are outside this pass.

The screenshots come from [a browser run](../tests/inspector.mjs) with the live edit agent and a repeatable transcript. [The playback test](../tests/cut-player.mjs) checks the real sound levels against picture time.
