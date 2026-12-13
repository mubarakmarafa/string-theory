# Picking up the string

This entry follows the first experiments with a continuous strand. In the [next pass](movement.md), the board takes over connections and the string travels home.

In the [first pass](interaction.md), a bright knot sat at the bottom of the board. Pulling it left a long line back to the toolbar. Even when I was talking about a shot, the strongest connection on screen was to a button.

## One strand

![One loose curl on a white disc below the ad](pointing/shell.png)

I tried darkening the strand while it rested in the toolbar. In motion, the dark curl seemed to disappear and a new purple line took its place. I want to be able to follow the same piece of string all the way out of the disc. It keeps its violet color now, with a little transparency at the back of the coil.

| At rest | On hover |
| --- | --- |
| ![A loose violet coil with two open ends](pointing/coil.png) | ![The turns open slightly as the pointer approaches](pointing/hover.png) |

The tilted coil and its six-second rhythm are working defaults. One end moves a little ahead of the other. Hovering opens the turns, leaving the end easy to pick out. With reduced motion the coil stays still.

Pickup starts with the length of thread visible at that instant. A fixed length had clipped the first turn before it could unwind. Now the curve erases from the tail and the last point on the disc becomes the leading end at the pointer. A click, a drag and the keyboard shortcut all use that handoff.

![The short curl between the two rows after pickup](pointing/pulled.png)

The [motion code](../src/thread.ts) measures how much thread to keep by distance. Fling the pointer across the screen and only a short tail comes along. Stop and it curls around the pointer. The animation and the recorded gesture are separate, so none of those little turns reach the agent.

## Point first

![A moving section of thread on the rim of First look](pointing/orbit.png)

Clicking a shot sends the strand around its edge. Move away and it follows, leaving a small removable label. The usual selection outline still belongs to the object menu when the string is put away.

![First look paired with Line 3 through the space between rows](pointing/connection.png)

A drag between cards gives the strand a longer route. It visits both rims, crossing the space between them. The arrow in the label keeps the order I pointed in, even on the return trip.

![A hand-drawn loop around the second shot](pointing/freehand.png)

I still want to draw sometimes. A drag starting in open space follows my hand. In a tight row, my loop brushed two neighboring shots. Giving the enclosed centers priority fixed that without asking me to draw more carefully.

## Talk across the board

![Small microphone pins on the can and the third script line](pointing/listening.png)

Resting over a card while recording leaves a small microphone pin. The pin means the pointer paused there. It makes no claim about what I meant.

![The words “Use this one” on the first pin while the rest of the sentence remains below](pointing/speech.png)

The first visit gets “Use this one” and the second gets “here.” Word timestamps let me inspect the split. A visit can be early or late, so the agent also receives the whole sentence. If timing is missing, each pin shows the full transcript. These two frames use a controlled transcript to make the timing repeatable. I tested live transcription separately with a request to change Line 2's voice.

## Send and repair

![The strand moving while the agent reads the plan](pointing/working.png)

**Enter** starts the edit. Ending a recording only transcribes it. That pause gives me time to add a connection, remove a pin or change my mind.

![The agent's readback above the link](pointing/label.png)

![The strand gone and Line 3 assigned to First look](pointing/result.png)

![An uncertain drop picked Line 2 and held the string in place](pointing/wrong-result.png)

Here I let go between two lines. The warm color and the question keep the choice in view. Pulling the label to another line rolls the tentative change back and lets me send again.

![The same link redirected to Line 3 before resubmission](pointing/recovery.png)

One test revealed another kind of miss. The corrected link pointed at a shot and a script line, yet the agent swapped two shots. Now a single silent link between a picture and a line only offers the exact assignment or a question. The server checks that choice again before applying it. Adding speech opens up the other tools so I can explain an exception.

![The shot menu shows the new voiceover assignment](pointing/object-menu.png)

The edit lives with the shot. I can play it or change the assignment in its own menu once the strand has fallen away.

## Decisions and working defaults

**Decided** — one continuous pickup, a short trail, card orbits, optional freehand drawing and an explicit send. I removed the glowing bundle and the permanent tether. A spoken thought can cover several objects.

**Defaults to try** — 300 milliseconds of rest, a maximum cursor trail of 92 pixels and one active orbit at a time. The white disc sits below the board. S and V are temporary. The positioned React board and nine-mark limit are still experiments. Reduced motion keeps the curve still and shows the route without chasing it.

**Another way in** — [type where you point and get a handwritten reply](handwriting.md).
