# The string, in progress

“Use this line over that shot.”

I keep trying that direction on a thirty-second ad for a made-up orange soda. I want to be able to change the edit by pointing somewhere else, without changing a word.

[Try the board](https://string-theory-psi.vercel.app) · [How it works today](../../README.md)

*I put these entries together from the builds, recordings and my conversation with a coding assistant. The short quotes are things I wrote while trying the board. I’ve marked the one reply I keep coming back to. The clips are silent excerpts, cropped or slowed down to make the gestures easier to see.*

## 12 December 2026

### Drawing a play

> The string is the whiteboard marker.

I was thinking about a coach drawing a play. The useful bit is the few seconds when the whole plan is on the board and nobody has moved yet. I can cross out an arrow, add another one and talk through what I mean.

I gave myself four shots and four lines to play with. Here I’ve drawn from the can to the third line. I can let go of the mouse and both ends still have names.

![The first board, with a single mark connecting First look to Line 3 and Enter still available](../frames/connection.png)

The first decision I’m keeping is that I get to finish the thought. Pull once, let go, make a few marks and talk if it helps. **Enter** is when I hand the plan over. That little pause became important again once the board could talk back.

[The first ten frames](../interaction.md) · [First build](https://github.com/mubarakmarafa/string-theory/pull/1)

### Picking up the same piece of string

The first knot stayed at the bottom of the screen. No matter what I pointed at, the most obvious relationship was between my hand and the toolbar.

| A line back to the knot | A short length in my hand |
| --- | --- |
| ![A long purple strand runs all the way back to its glowing origin](../frames/pulled.png) | ![A loose curl fits in the space between the shots and the script](../pointing/pulled.png) |

In the next recording I spotted something else. A black knot went away and a purple strand appeared. It looked like I’d swapped objects halfway through the gesture. A filter on the resting strand switched off the moment I picked it up.

> it should feel like the same bit of string

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="media/pickup.png">
  <img src="media/pickup.gif" alt="Two pickups side by side. The dark knot on the left changes colour. The violet coil on the right keeps its colour as it unwinds.">
</picture>

*Two early pickups, slowed down. Watch the last turn of each coil.*

I kept the violet all the way through. The last point to leave the disc becomes the first point of the strand at the cursor. I wanted to be able to follow it home, too.

I tried making the dots in the board line up between a shot and a read so the string could leave. I still like the idea. I couldn’t reliably tell which cards the dots were connecting. I [switched that experiment off](../attention.md#one-strand-on-the-board) and kept the gesture.

[The pickup](../pointing.md) · [What the dots did](../movement.md) · [The motion change](https://github.com/mubarakmarafa/string-theory/pull/2)

### Why am I selecting it twice?

I got a single strand to wrap around several cards. I could pick two shots and the line below the second one. The string took the inside corner, leaving an empty space where a fourth card could have been.

Then the board offered me a button called **Use selection**.

> just select and press V.

| The group was already clear | Talking to a selection directly |
| --- | --- |
| ![An L-shaped selection above a Use selection button](../selection/corner.png) | ![Two script lines held by one strand while the microphone listens](../direct/group-listening.png) |

I took the button out. Clicking a card now does the pointing for me. **V** opens the mic. When I kept leaving accidental pen strokes, I gave empty space back to selection too. Drag out a box and the same strand settles around what it caught. **A** lets me draw on purpose. I’m still trying those keys.

[How the edge finds its way around a group](../selection.md) · [The box on release](../direct.md#a-box-that-changes-shape) · [Removing the extra click](https://github.com/mubarakmarafa/string-theory/pull/5)

### What happens when my hand moves on?

I could already tell which card I’d clicked. What I couldn’t predict was which card the string would circle next. I’d started wondering whether everything I hovered over should get a turn.

> **Me**<br>
> if i have one thing selected already with the string occupied there, what happens when i hover over something else...
>
> **Coding assistant**<br>
> A free string follows your attention. An occupied string follows your decisions.

I liked that distinction. A loose strand can start tracing the edge of a picture as I pass over it. An occupied one keeps hold of its selection. I still wanted it to feel my hand moving away.

I tried a slight pull on the nearest edge. Hold **Shift** and the string stretches further, getting thinner with the distance. Let go and it springs back. If I Shift-click, the two ends draw around the next picture.

Then I saw two strings.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="media/shift.png">
  <img src="media/shift.gif" alt="On the left, the string leans towards Citrus burst while another outline stays around Line 2. On the right, a single strand makes the same reach.">
</picture>

*Left, a recording of the bug. Right, a still from the fix. Look at the top right corner of Line 2.*

Shift had brought up a keyboard focus ring almost exactly the colour of the strand. I kept that indicator for people tabbing across the cards and changed how the board remembers a pointer click. The thing that looked like a physics bug turned out to be about focus.

I’m still tuning how far a strand should reach before it seems to be promising another selection.

[The two moving tips](../attention.md#draw-with-the-ends) · [The stretch](https://github.com/mubarakmarafa/string-theory/pull/6) · [The extra outline](https://github.com/mubarakmarafa/string-theory/pull/7)

### A pause before “actually”

I used to have to send a direction to find out what the board had heard. By then it was already trying to do it.

I tried asking for a deeper voice on Line 2. The words appeared as I spoke. The agent suggested Leo. I could interrupt it, say “actually, keep the original voice” and still have a single plan to send.

![A live transcription and a proposed voice sit together while the strand holds Line 2](../voice/reply.png)

*Recorded speech played into a live session. The menu still opened on selection in this build.*

This is where I’m glad I kept **Enter**. A quiet moment can give the agent room to speak. I get to decide when I’ve finished. One thing I’m listening for now is a reply that sounds like the edit already happened.

[What the two voices share](../voice.md) · [The listening pass](https://github.com/mubarakmarafa/string-theory/pull/8)

### What should one click do?

I clicked the can, then went to select the line beneath it. I’d put a menu right over the words I wanted to read.

| The menu I kept opening | The click I kept |
| --- | --- |
| ![The menu below First look covers the words on Line 2](../direct/single-selected.png) | ![The string holds the same shot while the words below it stay in reach](../inspector/selection.png) |

The string was doing enough on the front. I tried putting the controls on the back.

> then flipping it over almost gives you a little app

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="../inspector/shot.png">
  <img src="media/turn.gif" alt="First look turns over on Command I. The image travels into the inspector beside its controls and assigned line.">
</picture>

*The picture comes with me. I can see what I’m adjusting.*

I asked for a [Golden Hour slider](../inspector/custom.png) to warm the picture and soften the contrast together. Getting a control back changed the conversation. I could try ten different amounts without asking ten more times.

I went a little too far hiding things. After joining two clips, I had to turn the new card over just to hear the cut. The voice cards already played where they sat. I gave the duration on the picture the same job. I’m using that as a test for what earns a place on the front.

[Inside the card](../inspector.md) · [Playing the cut](../canvas-playback.md) · [The inspector](https://github.com/mubarakmarafa/string-theory/pull/9) · [Playback on the front](https://github.com/mubarakmarafa/string-theory/pull/11)
