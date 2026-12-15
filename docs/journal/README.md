# Designing the string

“Use this line over that shot.”

I tried that direction on a thirty-second ad for a made-up orange soda. I wanted to be able to change the edit by pointing somewhere else, without changing a word.

I drew a line from a picture to a sentence and called it *the string*. As long as I could see both ends, I could tell what I’d shown the agent. Then I tried moving the picture. Did that count as an instruction too?

[Try the board](https://string-theory-psi.vercel.app) · [Where I landed](#where-i-landed) · [About the prototype](../../README.md) · [Current controls](../guide.md)

## Four days on one canvas

| Day | A question I tried to answer | See it move |
| --- | --- | --- |
| [12 Dec](#12-december-2026) | [If I’ve selected a shot, haven’t I already pointed at it?](#why-am-i-selecting-it-twice) | [Picking up the line](#picking-up-the-same-piece-of-string) |
| [13 Dec](#13-december-2026) | [What if I just want to move the shot?](#when-i-just-want-to-move-a-card) | [Typing and pointing in one sentence](media/write-and-point.mp4) |
| [14 Dec](#14-december-2026) | [How do I correct an edit the agent thinks went well?](#which-corner) | [A logo in the wrong corner](media/which-corner.mp4) |
| [15 Dec](#15-december-2026) | [Can the order of my clicks stand in for a list?](#five-without-saying-their-names) | [Five shots in sixteen seconds](media/five-in-order.mp4) |

I’ve kept the controls as they were in each recording. On the board today, **/** picks up the string, **Space** plays the selection and **⌘I** or **Ctrl+I** opens its controls.

*I assembled these entries from the builds, screen recordings and my conversations with a coding assistant. The quoted prompts are mine. I’ve marked the reply I kept coming back to. Some recordings are cropped or slowed down. I’ve noted where I used scripted gestures, synthetic speech or a controlled response to repeat a test.*

## 12 December 2026

[First mark](#drawing-a-play) · [Pickup](#picking-up-the-same-piece-of-string) · [Selection](#why-am-i-selecting-it-twice) · [Hover](#what-happens-when-my-hand-moves-on) · [Voice](#a-pause-before-actually) · [Inspector](#what-should-one-click-do) · [Thirteen tasks](#the-picture-at-nine-seconds)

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

<details>
<summary>The two prompts I wrote as I tried this</summary>

> nice i really like the selection actually! let's make the string always be the one selecting! that's pretty cool! then we don't need the. "use selection" button, selecting in itself is the same as using the string, just without having to invoke or pull the string, know what i mean? the concepts become one. that way, i still have the freedom to just click select and what i do is just press v to use voice... reducing one click... no need to first enable the string and then use voice. just select and press V.

Then I tried dragging on the paper.

> i actually don't like annotating being assumed when clicking on the canvas, i find myself accidentally annotating quite a few times... i wonder is pressing a can be for annotating? but no matter what, doing the lasso select is actually making a box out of the string? again, unifying the concepts.

</details>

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

### The picture at nine seconds

> remember that it would be a human doing this.

I’d been testing whether the agent could join two shots. I wanted to know what would happen if I watched the cut, paused on a picture and asked for a little more warmth.

I put the bubbles first and the can second, the reverse of their order on the board. At nine seconds I was looking at the can. The agent knew the names of both shots and had to ask which one I meant.

![The joined clip holds on the can above the two sources, which sit in the opposite order](../workflows/held-frame.png)

I wondered if I needed to send a screenshot. The player already knew exactly where I was. I started passing the time on the card, the visible picture and the audible source. The last two can differ when the sound comes in early.

The next edit warmed the right shot. Then the player jumped back to the opening poster, hiding the change I’d asked for. I made the frame hold through the edit, undo and redo. I’d have called that a pass if I’d stopped at the agent’s answer.

I tried ten multi-step edits, then three I’d saved until the first ten worked. Six of the ten and one of the three worked first time. All thirteen reached the intended board state after fixes. Those were scripted sessions with real editing calls, fixed transcripts for repeatable gestures and separate checks with recorded speech.

My favourite was the sign-off. I wanted to keep the original and flip back and forth to a drier take. The first reply offered to replace it. Once I had a switch, I could keep the original and keep pushing the other one. “Yep. It’s orange.” became “Orange.”

[All thirteen attempts and what broke](../creative-workflows.md) · [The one-word take](../workflows/alternate.png) · [Changes to the agent and player](https://github.com/mubarakmarafa/string-theory/pull/12)

## 13 December 2026

[Boards inside boards](#going-inside-the-ad) · [Changing my mind about selection](#when-i-just-want-to-move-a-card) · [The two sisters](#which-sound-would-i-keep) · [Back to one surface](#one-surface-two-ways-to-listen) · [Typing and pointing](#the-next-word-can-be-a-gesture)

<details>
<summary>More experiments from 13 December</summary>

- [Sound across a cut](#the-sentence-went-with-it) · [The first attempt at recovery](#keep-the-mistake-still) · [Three directions to finish a film](#three-directions)
- [A sketch of the shell](#the-opening-at-the-bottom) · [The working shell](#watch-the-coast) · [Speech](#one-number) · [Ink colour](#whose-colour-is-it)
- [The pointer](#a-point-you-can-see) · [Orbit](#a-wider-orbit) · [Inertia](#catching-up) · [Slow movement](#following-a-slow-hand) · [The first pixel](#the-first-pixel)
- [The Space key](#where-does-space-take-me) · [The first rough cut](#the-chair-is-the-point) · [A record of the conversation](#can-i-point-at-something-we-said) · [Calls](#speak-to-it-or-speak-with-it) · [Correction](#same-shot-try-minus-five)
- [Room to open](#room-to-open) · [Drawing the microphone](#drawing-the-microphone) · [Pointing into the drawers](#can-i-point-at-an-edit) · [Three gestures on film](media/on-the-board.mp4)
- [Adding shots](#put-them-in-here) · [Removing a shot](#what-am-i-removing) · [Room for the answer](#room-for-the-answer)

</details>

### Going inside the ad

> now i sort of understand why there's a play ad button at the top right.

I’d been looking at four shots and four lines. It finally clicked that the whole board was the inside of one thing. If I stepped out, what would I be holding?

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="../workspace/sections.png">
  <img src="media/inside.gif" alt="One playable ad opens into a board of shots and voice lines, then closes back into a single card.">
</picture>

*The same spot from outside and in. I can play it in either place.*

That gave me somewhere to put a second cut. I can borrow a shot from the library and change my copy. If I bring over a whole composition, it stays linked. I can fix an opening once and hear the change everywhere I’ve used it.

Inside, I’d been able to move a shot right over the heading **Shots** without changing the ad. I turned the heading and the row into a section. Now where I drop something matters. Inside the section it plays. Outside, I can leave an idea lying around without deciding to use it.

[The two levels and the library](../workspace.md) · [Opening an asset](https://github.com/mubarakmarafa/string-theory/pull/13)

### The sentence went with it

> What is linking both?

I took the can out of the cut. The board lost seven seconds and a voice card came along for the ride.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="../workspace/aside.png">
  <img src="media/set-aside.gif" alt="The can and Line 2 move out of their sections. As the can goes back, the other pictures part to show the drop position.">
</picture>

*Watch the second line. The can is the only shot using it here.*

The picture cues the read. I like that the first word follows the shot when I move it. I’m less convinced the last word owes that shot anything.

I started again with three two-second pictures and one sentence. The draft asked for seven and a half seconds. The actual recording was under four. I let the read carry through the cuts and put **Start on** and **Finish by** behind the voice card. By default the next read, a linked composition or the end of the cut sets the limit.

| Where the sentence can run | Where the music gets quieter |
| --- | --- |
| ![A read starts on the grove with four and a half seconds across three pictures in this shorter timing test](../mix/line-timing.png) | ![The music inspector shows a dip under the second read alone](../mix/mix-live.png) |

I’m trying to keep time near the decision that needs it. To lower music under a particular voice, I turn over the music card and listen while I adjust the dip. To move a badge clear of the lettering on the can in one vertical cut, I change its position on that version. The other sizes keep their own placement.

I’m curious how far I can get with these little slices of time before I want to see them all together.

[Voice and music](../mix.md) · [Graphics and linked versions](../formats.md) · [Three frames of the same edit](../formats/formats.png)

### Keep the mistake still

I let go between two lines and the string picked Line 2. It asked if that was the right match. I reached for Line 2 to drag the end over to Line 3.

By the time I got there, Line 2 had moved.

| My first attempt at a preview | The same guess with the row held still |
| --- | --- |
| ![Line 2 jumps into the first slot. Line 1 drops below the row.](media/moving-target.png) | ![All four lines stay in their slots and a red strand shows the proposed match on Line 2.](../asking/tentative.png) |

The first preview had already tidied the board around a guess. That was a particularly bad time to move anything. I need the arrangement I remember so I can show the agent where I meant to land.

Now I can [drag the end to Line 3](../asking/retarget.png), correct it out loud or keep the original pairing. One undo gets me back to where I started. I’m still interested in [a small handwritten question](../handwriting.md) for a genuinely ambiguous mark. That’s a separate experiment. Most of the time I think seeing the target is enough.

[The correction and its follow-up](../asking.md) · [What changed in the agent](https://github.com/mubarakmarafa/string-theory/pull/19)

### The opening at the bottom

I sketched the canvas as a big light card resting on a dark surface. I wanted to punch a hole through it for the string. The first drawing took a bite out of the edge.

![The original notch opens through the lower edge. The next sketch leaves canvas below the circular opening.](media/edge.png)

One suggestion was to leave the circle alone and open the controls beside it. I had something else in mind.

> no just make it into a pill, like stretch it and contract it

One opening, widening as I need more room. Then I noticed the little bars I’d put next to the transcript.

> the string is already the wave form.

![Two studies of the same spoken direction. The lower one gives the space occupied by a second meter back to the words.](media/listening.png)

The words tell me what the board heard. The strand moving around the coast tells me where those words are going. I want to see how that feels when I’m talking and looking at the shot, with the asset library sliding out underneath the canvas.

*These are sketches. I wanted to try interrupting the motion halfway through. Where does the strand go if I pick it up and put it straight back?*

[Five shell studies](../surface-studies/README.md) · [The design questions](https://github.com/mubarakmarafa/string-theory/issues/15)

### Watch the coast

Here’s the opening on the running board. Watch the last picture as the library opens. I’ve already picked the coast. I want to go looking for another take without losing my place.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="media/library.png">
  <img src="media/library.gif" alt="The canvas gives way on the left. The coast stays wrapped as the library switches from thumbnails to a list and closes.">
</picture>

The right edge stays put. The opening at the bottom follows the middle of the space I have left. If I move the board while the library is open, that’s where I want to come back to.

There’s a smaller version of the same problem at my fingertip. If I’m about to pick a word and the arrow turns into a ring, which pixel am I pointing at?

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="media/hand.png">
  <img src="media/hand.gif" alt="The coil unwinds from the circle into a small ring at the pointer. It wraps Line 3, then travels back as the pill closes.">
</picture>

The tip becomes the centre of the ring. I’m trying the arrow again as soon as the strand takes hold. I can still move that card or reach for another one.

### One number

A useful test for the opening was to give it a direction, let the agent read it back, then change just one number.

![During a recorded voice test, the strand holds Line 3 and the words in the opening ask for 75% volume. The asset library stays open.](media/live-pill.png)

The voice heard **75%** and repeated it. With the mic stopped, the words looked like text I could fix. At first I could highlight the number and that was it.

Now I can type over it. Here’s the same run after narrowing the window.

| Before Enter | After Enter |
| --- | --- |
| ![The stopped transcript now asks for 65% volume.](media/pill-correction.png) | ![The reply confirms Line 3 at 0.9 times speed and 65% volume.](media/pill-reply.png) |

I ran a recorded direction through the live agent. It made one edit, to Line 3, at **65%**. Even after hearing the old number back, I could still change my mind.

### Whose colour is it?

> the violet holds too much of an opinion

<details>
<summary>My original prompt about colour</summary>

> hey, i think we should move away from the violet colour... maybe during the work on the revamped design, i'd like you to make the string black and white, basically it's a blending mode effect applied to it, the difference effect so when the string is inverted no matter what colour it's on. i feel like i dont want a brand colour with the ui, so that the users own content is the main source of brand and colours. the violet holds too much of an opinion, what do you think?

</details>

For a while, every picture I put on the board ended up next to the same violet. I wanted to see what would happen if the work got to choose the colour. I tried the same stroke across the four pictures three ways.

**Pick black or white at every pixel.** Look at the rim of the can. Every glint of light puts a tiny break in the line.

![A hard brightness threshold puts white flecks in the black stroke over the can and the cut orange.](media/ink-threshold.png)

**Look a little further around each point.** The flecks go away. The line still changes abruptly when it crosses the can.

![A wider sample removes the short reversals. The line turns black, then white again as it crosses the picture.](media/ink-sampled.png)

**Difference.** A white strand inverts what it crosses. It’s dark on the paper, light in the opening and blue over an orange. That blue only turns up because there’s an orange there.

![The same curve borrows its colours from the four pictures, turning orange over the sea and blue over the fruit.](media/ink-difference.png)

I’m keeping **Difference** as the default. The place I still lose it is half-grey. I left **Black & white** in **Tune → String → Ink** so I can try both on a different edit.

### A point you can see

> the string looks grey

It was. The strand was white, but Difference was still running inside the opening. The inverse of the charcoal behind it is a pale grey. I know what’s under the coil while it’s home, so I let it stay white there.

| First pass | This pass |
| --- | --- |
| ![Grey coil, outlined arrow and a ring with a dot in the middle.](media/pointer-before.png) | ![White coil, rounded black arrow and a solid circle inverting the sky.](media/pointer-after.png) |

The pointer was wearing a white border, a second stroke and a shadow. The ring had a dot inside it. I took all of that away and tried two filled shapes.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="media/pointer-morph.png">
  <img src="media/pointer-morph.gif" alt="The tip of a rounded black arrow becomes the centre of a solid circle. It turns blue on the can and orange on the sky, then folds back into an arrow.">
</picture>

*Slowed down on the edge of the can. The mouse stays still for the whole recording.*

The part I wanted to keep was the point. If the arrow is touching a seam when I press **S**, the centre of the circle should land exactly on that seam. I split the curves so the little notch in the arrow can open up into the far side of the circle.

I nearly missed a difference between the shortcut and clicking the coil. When I paused on the button, the whole change happened out of sight. Now it waits for my hand to come back onto the canvas. Passing over the controls again leaves it alone.

The circle and strand invert the picture together. If I do that twice where they meet, a sliver of the original picture cuts into the circle. Once is enough.

### A wider orbit

> it's about the same size as the circle now

I liked the solid dot. Then I picked up the string and the two looked like one lumpy dot. The circle had a radius of 10 px. The middle of the stroke was only 1.5 px beyond that, and the stroke itself was almost 4 px thick.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="media/cursor-orbit.png">
  <img src="media/cursor-orbit.gif" alt="The same pointer changes direction twice. On the left the strand touches the dot and crosses it. On the right the loose end trails the turn while the dot stays clear.">
</picture>

*Same 20 px dot, same gesture. The orbit on the left starts at 11.5 px. On the right I’m trying 22 px.*

Widening it helped until I moved my hand. On the way back I could still run over the tail. Now the curve travels with the dot and the loose end stretches behind it. When I leave a card, the part still unwinding stays on the card.

I left the radius in **Tune → String → Orbit Radius**. I want to be able to try a little more space here without changing how tightly the string hugs a picture.

### Catching up

> the string perfectly orbiting around the circle feels a bit odd no?

I could see it most clearly when I changed direction. The tail seemed to know about the turn at the same time my hand did.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="media/cursor-follow.png">
  <img src="media/cursor-follow.gif" alt="Two recordings of the same pointer motion. Above, the strand turns with the circle. Below, it trails behind and curls back when the pointer slows down.">
</picture>

*Same pointer positions, played together. The first attempt is on top.*

I gave the loose end some weight. Pull quickly and the curve unrolls. Stop and the end catches up, overshoots a little and finds its way around the dot. The dot itself is always where my hand put it. If I flick from one word to the next and start talking, the new word gets my voice even while the tail is catching up.

I’m trying **56** for Follow Lag and **0.88** for Follow Damping. A slow turn and a sudden reversal tell me more about those numbers than watching the string at rest.

### When I just want to move a card

> you know what... maybe we dont encircle on clicks... maybe we only select that's it, we'll have the string as something that pops up intentionally when the user presses S

Earlier I took out a button called *Use selection*. I still like being able to click a picture and go straight to speaking. What I missed was how often I click a picture to move it an inch.

![A shot and the line below it lift above the board. The strand rests in the opening.](media/picked.png)

*Two clicks, the second with Shift held. I can drag the pair around the board.*

![The string runs around the same two cards after a tap of S.](media/invited.png)

*One tap of S. I can now point from the pair to another picture.*

At this point I still had two shortcuts. **V** took me straight from a selection to speaking. Holding **S** picked up the string and started listening. I could let go mid-thought and still have a draft. **Enter** sent it.

Clicking empty space put the loose end back in my hand. One more tap of **S** took it home. I tried a 230 ms hold and kept wondering how often I’d start talking when I meant to put it away. [I eventually gave both jobs to the slash key.](#following-a-slow-hand)

### Where does Space take me?

> maybe my asset isnt a video, maybe it's some photos, then what does space do...

On one board Space took me inside a card. On the next it started playing everything, even if I’d picked just one shot. A still picture made the problem obvious. I needed a way to look at one thing wherever I happened to be.

![The back of the whole spot, with a picture, playhead, contents, name and brief.](media/asset-inspector.png)

I borrowed the split between [a quick look and opening a file](https://support.apple.com/guide/mac-help/preview-a-file-mchlgtd_prev01/mac). In this version **Space** turned a card over. I could read the brief on an empty board, scrub a whole edit or check a line. A second Space from the preview played what I was looking at.

**Enter** or a double-click took me inside an asset. Dragging with Space down panned the board, even on a very short drag. With two cards selected, Space left both in place. I kept a small play control beside the duration so I could still hear the whole thing while I worked.

![The keyboard reference opened over the canvas in a short laptop window.](media/shortcuts.png)

I went through the same 24 steps twice after the first recording. The first revision fixed what the keys did, but **Tab** had nowhere useful to go after I put the string away. I also clipped the end of *Set aside* trying to fit *Space* on a keycap. The second revision gives focus back to the board and makes a little more room in the opening.

Once I’d used it to cut a few more shots, [I changed what a single press of Space did](#before-i-let-go).

[What’s adjustable](../surface-studies/README.md#what-made-it-onto-the-board) · [Try the current board](https://string-theory-psi.vercel.app) · [The first rough cut](#the-chair-is-the-point)

### The chair is the point

> “They’ve tinkered, they’ve created some assets, they’ve brought some stuff in, and they’re mid-work.”

Almost every decision on the soda board had already been made. That made it easy to show a change. It made it surprisingly hard to show how I’d decide what to do next.

I tried starting on day two. The script on that first board was called *Bowl · script 03*. The film stops at twelve seconds, well before the punchline. The tall crop and the feed crop are little edits with their own sources. I wanted room to disagree about the story before tying all three versions to one cut.

![A note about the scrape, a script, three playable edits, two loose shots, music, copy and a still of the ring.](media/alder-board.png)

I made up a ring that saves a sound when you press and hold it. I tried writing about how that works, but the story I liked was a friend dropping off an empty bowl, insisting she couldn't stay. Someone pulls out her usual chair. I thought the scrape of that chair was the sound worth keeping. On the way out, the bowl is full.

I started with stills so I could check the sleeves, the hand, the bowl and the evening light before making moving shots. I kept the grain fine. The scene needs to feel like a memory and the ring still has to read in a close-up. I tried the dialogue both ways round. One reading of “bowl” disappeared into the guitar. Swapping the voices made the word clearer in the mix.

![Inside the film, the first four shots are in sequence. Two lines, the ending, room sound and two graphics are waiting nearby.](media/alder-rough.png)

Then I asked for the laugh, the full bowl, the window and the ring, with the memory over the laugh and the last joke over the bowl. I got thirty seconds and lost the moment the whole film was about. The next two lines had filled the two empty places in the voice track. One of those places was the sound of the chair.

I changed what a placement can say. A read can name the picture where it starts, even if there’s a gap before that picture. If the placement would displace another read, the board asks first.

I tried “Bring the chair scrape back at fourteen seconds, much softer this time. Leave the first scrape where it is.” The board gave me another sound card. I pressed play. Nothing. It was sitting outside the edit. I gave the repeat its own level and start time inside the mix. I can move it without touching the first one.

![One possible thirty-second cut. The quiet third and fourth shots survive. Chair on oak appears twice, at 86% and 30%.](media/alder-finished.png)

I left the wordmark loose. Turning it over lets me scrub with it in place before I commit. I can try it over the chair, decide it’s too soon and take it out of the running simply by closing the preview.

![The back of the wordmark shows it over the chair and offers Add to Graphics.](media/alder-wordmark.png)

I left the board at that twelve-second decision. I could start again with my own photos or return to this table. What I hadn’t tried yet was [listening the way the person wearing the ring would](#which-sound-would-i-keep).

### Can I point at something we said?

> “this isn’t a chat thread, it’s a sort of rich media transcription.”

I called the drawer **History** at first. It became the **Convo log**. I was thinking about games that let me open a menu and read the last few lines of dialogue. On a canvas, “use this one” only makes sense if I can see what I was pointing at when I said it.

I tried an ordinary spoken change first. I asked for a deeper voice. The reply while I was talking was a plan. The one after I pressed Enter was the change. I wanted to be able to tell those apart later.

![Line 2 in History with its waveform, a live suggestion to use Leo and the shorter confirmation after the edit.](media/two-replies.png)

Then I wondered what would happen if I didn’t want to speak at all. I’d already tried making the strand [write a question](../handwriting.md). This time I let the first keystroke be the reason to write. If I’m typing quietly, I probably want a quiet reply too.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="media/write-back.png">
  <img src="media/write-back.gif" alt="The string writes add 14 points of warmth, turns the corner and answers Warmth +14 on First look.">
</picture>

I put fourteen points of warmth on **First look**. Then I pulled the tip onto my earlier sentence, pointed to **The coast** and wrote “same here, only 7 points”. There are two pictures and two numbers in that instruction if you count the reference. I want the earlier words to explain *what*, and my hand to say *where*.

![The first sentence is highlighted in History. The coast is wrapped. The new direction sits under the shot with the earlier exchange still in view.](media/quote-in-place.png)

The first time through, a little copy of the quotation floated above the controls and covered half the agent’s handwriting. I moved it into the bottom of History. Close the drawer and it comes with you.

<details>
<summary>See where the quote got in the way</summary>

![The floating quotation covers the last words of the earlier handwritten reply.](media/quote-too-close.png)

</details>

![The two handwritten exchanges remain below the pictures. History keeps the first selection and the later point separate.](media/write-back.png)

The two changes came from live requests. I checked the silence too. Two edits went to the agent and neither requested speech. I also tried reopening a misunderstood direction. I caught a second copy of the same words being left on the board. Now **Edit words** lifts the earlier ink back into a draft. The original exchange stays in the log.

For now I keep the last sixty exchanges per board, up to a hundred and twenty across the session. A reference can carry a name, an order of pointing and a frame time. If I’ve removed the original card I can still use the words. Reusing its old slot for another picture shouldn’t make that picture a target.

I’m still trying the timing of the first letter. “Same” starts with the same key I use to put the string away. I can feel the difference when I hesitate. I also want to see how many notes I leave around before I start tidying them.

#### A little warmer

I tried that hesitation again on a second browser. I typed “a little warmer” and saw “rmer”. A pause of just over a second between pressing and releasing **A** had turned on drawing. The next **a** in “warmer” turned it off again.

![The whole phrase a little warmer on the board with Citrus burst still selected after holding the first key.](media/a-little-warmer.png)

I’d measured how long the key was down. I switched to measuring the gap *after* it came up. I tried 260 ms, with **Space** as a deliberate way to start a written note and **S** still free for its hold gesture.

### Which sound would I keep?

> “who would want the sound of a chair recorded”

I’d spent quite a while getting a chair to sound right. I couldn’t imagine coming home after dinner and wanting to hear it again.

> “it’s their life around them”

What I wanted was a particular kind of laugh. The one that starts up a second time just when you think it’s over.

![The launch board now opens on Jo at dinner. A question on the left asks whether we can bring her laugh back when Mina is alone.](media/sisters-board.png)

Jo is moving to Lisbon. She’s been telling her sister Mina she’s leaving in ten minutes for the last three hours. Mina presses her thumb against the ring. Jo laughs.

The board stops there. I left the rest of the film in pieces. What happens if I hear that laugh again in the kitchen, when only Mina is there?

![The thirteen-second opening. The hug, the street at night, the kitchen, three parts of a voice note and the replay are all outside the sections.](media/sisters-rough.png)

I tried two laughs. The second had a little intake of breath and a high, almost separate giggle right at the end. I kept that performance in both places. [At dinner](../../public/music-8.mp3) I hear her start to breathe in. [On the replay](../../public/music-9.mp3) I come in a little later. The two cards have independent start times and levels.

The tune is *Daisy Bell*. I liked the thought of a melody I associate with a computer singing turning up in a film about saving a human voice. I used [Harry Dacre’s 1892 sheet music](https://levysheetmusic.mse.jhu.edu/collection/140/090) and individual [Steinway notes](https://versilian-studios.com/vcsl/) for a new performance. I tried a [long phrase](../../public/music-7.mp3) and a [shorter ending](../../public/music-10.mp3). I left the piano quiet enough to play straight through the laughter.

#### How big is the ring?

> “the ring looks enormous in the cloth”

| My first close-up | The next take |
| --- | --- |
| ![An oversized band propped up by folds in a napkin.](media/scale-old.jpg) | ![The ring lies flat on a tea towel beside a teaspoon and the edge of a cup.](media/scale-final.jpg) |

The teaspoon did more for the shot than a more detailed description of the ring. I could tell how small it was without a hand in the picture. I discarded a take where the metal lit up and left the light moving across the cloth.

#### Ninety milliseconds

I got all nine shots into thirty seconds and pressed play. Nothing. “Sunday. Last dinner before Jo moves to Lisbon” needed 4.04 seconds. I’d left 3.95.

I borrowed a quarter of a second from the next shot and gave it to the street at night. I wanted the first word to come a little way into the hug. Moving the start of the recording had been cutting the word off. Now **Delay** moves the entrance and keeps the word.

| Too late | With room to spare |
| --- | --- |
| ![In the opening shot, Jo has only 2.85 seconds. The inspector suggests a delay of 0.65 seconds or less.](media/sisters-too-late.png) | ![A shorter delay leaves 3.4 seconds for a 3.095-second recording.](media/sisters-pause.png) |

The pause moves with the shot. If I put a different voice line on that picture, it gets a fresh start. I gave the agent the same timing information as the inspector. The length comes from decoding each prepared recording, since two browsers disagreed about how much silence to count at the ends of the files.

#### Three directions

I made this cut with the live agent while the film still had its own board. I double-clicked **Ten more minutes**, tapped **S** in open space and typed the first direction. I sent each one with **Enter** and waited to see the edit before choosing the next thing.

1. “Add the loose shots in order. Sunday 1s into the hug. Every day on Play it back. This bit 3.4s into Kitchen light, across the cut.”
2. I selected **The replay**. “Bring this back at 21.2s, 48%.”
3. I selected **Alder wordmark** and Shift-clicked **Silver on linen**. “Fade this in over the last 2.5s.”

That first direction gave me a good reason to record the whole thing. I’d made room for an answer exactly where three new voice cards were about to land.

![The first attempt. The request and the reply run over the voice cards and the bottom of the edit is out of view.](media/ink-under-cards.png)

I had measured the old board. Here’s the same change after waiting for the new rows. The writing slips into the margin as a pair. Panning stays under my control.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="media/room-for-an-answer.png">
  <img src="media/room-for-an-answer.gif" alt="Four shots become nine. The board pulls back and the string writes its reply below the request, clear of the voice cards.">
</picture>

![The three handwritten requests beside the thirty-second cut, with the second laugh in Music and one wordmark in Graphics.](media/three-directions.png)

Back on the parent board I can watch those choices play out on the card. The wordmark stays in the corner, well away from the ring.

![The last two seconds on the parent board. A small white wordmark sits above the handle of the spoon.](media/last-shot.png)

I left a note about bringing the laugh back. I wondered whether someone hearing the opening for the first time would pick up *The replay* without it.

[How I gave the first direction with five clicks](#five-without-saying-their-names) · [How the timing works](../mix.md)

### One surface, two ways to listen

> The string is confusing to use. We need to convert it into a proper tool.

I watched somebody play the film and then go looking for its clips. They were already looking at the right thing. I’d put the clips one board away.

[Watch the 59-second walkthrough](media/one-surface.mp4) · [Try the current board](https://string-theory-psi.vercel.app)

| Where I started | Where I can work on the cut |
| --- | --- |
| ![The previous board with a poster for each film. The four clips are inside the large card.](media/sisters-board.png) | ![The same dinner with its four shots, two reads, piano and two small sounds under the picture.](media/one-surface.webp) |

I kept the frame around a composition. It tells me where the film ends and the scraps begin. **The hug** sits close to the picture because I love the way Jo closes her eyes. That’s quite different from saying it belongs in the cut. I have to put it on the picture row for that.

The note at the left finally sounds like a note I’d leave for myself. “Love this bit. Can we linger on Jo a little longer before we cut away?” On the other side of the script I left a small clue about the score. *Daisy Bell*. A computer learned to sing it. Now it’s under a voice she wants to keep.

#### Where do the controls go?

I tried **Space** as a way to fold up the rows of a composition. I could still move the film, play it or use it in another cut. On a loose clip the same key opened the picture and its controls. I moved the neighbours just far enough to make room. If I hadn’t moved a card myself, it could go back where I left it.

![The hug opens on the sheet. The source, four alternatives and image controls sit together while the film moves down.](media/controls.webp)

I kept two ways of reading time. The storyboard gives every picture an equal chance of catching my eye. Under **Tune → Surface → Timeline**, width tells me how long I’ll see it. The playhead and the sound under it stay the same when I switch.

![At 8.84 seconds Jo is laughing. The playhead cuts across the third picture, the piano and the recording of the laugh.](media/timeline.webp)

The second view answered a question I’d been trying to solve with more text on the voice cards. How much space is there between the end of Mina’s sentence and Jo’s laugh? I can see it in the waveforms. I can move a read a tenth of a second with **Option + ← / →** and listen again.

#### Following a slow hand

> when the cursor is stationary, we orbit, and when it's moving the string smoothly transitions into following mode.

The trouble was most obvious when I was taking care. The slower I went, the more the string wanted to turn circles. I’d made the decision depend on speed. Now any movement counts, down to a fraction of a pixel. I’m trying a **120 ms** pause before the strand winds up again. That bridges the gaps between slow trackpad events. The tail has weight. The point that hits a card stays under my hand.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="media/trail.png">
  <img src="media/trail.gif" alt="The strand trails a slow movement to the right, curls around the resting cursor, then folds back on the return trip.">
</picture>

I separated dragging to select from dragging to draw. I can still gather three cards with a box, then press **/**. Once I’m holding the string, a drag leaves a mark. The little microphone unfolds into the pen, a circle, a rectangle and an arrow. A pause gives me time to point at one more thing. **Enter** or **/** sends the plan. Holding **/** from rest lets me say something short and send on release. **Esc** cancels.

#### Speak to it, or speak with it

I wanted to be able to say “a little warmer” without a voice suddenly coming out of my speakers. Picking up the string starts listening. The phone is my invitation to talk back.

![A call on Mina listens with the reply beneath the question, a small lit sphere, three voice choices and a pace control.](media/phone.webp)

For this check I fed a recorded question into the microphone. “Which shot is selected right now?” The live voice answered “The shot currently selected is Mina listens.” I could still draw. Hanging up released the mic and left the words there for me to decide what to do with. The conversation can discuss an edit. It takes a separate send to change the film.

#### Same shot, try minus five

The earlier lettering looked for empty space. My eyes had to find it every time. I let the first letter put down a little sheet of paper instead. It can cover something for a moment. Typing pauses the microphone, the answer comes back on the same paper, and the paper goes away with the tools.

| I circled the first shot | The agent changed the grade |
| --- | --- |
| ![Set the warmth here to 15, handwritten beside the circled first clip.](media/pad-direction.webp) | ![Warmth 15 on Mina listens. The toolbar shows the request and the change with Undo edit, Edit words and Keep.](media/pad-response.webp) |

I tried the next edit without touching the film at all. I opened **Convo log**, pressed **/** and pointed at the little picture beside my first instruction. “Same shot. Try minus 5 instead.”

| Point at an ingredient | Point at an earlier choice |
| --- | --- |
| ![The strand over Stay for dinner in Assets. The toolbar carries the composition name.](media/point-left.webp) | ![The same strand over Mina listens in the Convo log. That earlier picture is the only reference.](media/point-right.webp) |

Both trials used the live editor. On the left I asked it to bring in *Stay for dinner* as a separate reference. The original stayed open. On the right it changed *Mina listens* to −5. It got the original shot from the log alone.

| Two changes to the same setting | Undo the second |
| --- | --- |
| ![The latest reply reads Warmth −5. The first edit cannot be reversed while the second one depends on it.](media/pad-correction.webp) | ![The second change is marked Undone and the first is available again. The grade is back at 15.](media/pad-undo.webp) |

I wanted to be able to trust the little check marks. They come from comparing the board before and after the edit. An idea that the agent considered and dropped leaves no check mark. I can undo an earlier edit when the changes since then are independent. If two edits changed the same field, I have to deal with the newer one first.

#### Leave the wrong answer within reach

I went back to the orange spot and deliberately missed a line. The new response panel was big enough to cover the very thing I needed to correct. It now measures the row and moves aside. The row holds still.

| Land just outside Line 2 | Drag the end to Line 3 and send |
| --- | --- |
| ![The agent asks about Line 2. The response panel has moved above the four sound clips.](media/tentative.webp) | ![The confirmed result names Line 3 and The grove. The displaced read is now beside the cut.](media/repair.webp) |

The first guess is a preview. Only the corrected pairing enters the edit history. [Repeat the miss](../../tests/retarget.mjs) or [try it by hand](https://string-theory-psi.vercel.app/?workspace=sola).

#### What the stills missed

I made two passes over the board and toolbar at desktop and laptop sizes. Adjusting the playback contrast and giving the inspector four complete thumbnails helped. The film looked centred in both the open and folded screenshots, but when I watched the frames in between, it darted across the next column. The microphone blinked out too.

I gave the edges the same timing, let the rows fade inside the closing frame and kept the resting strand registered to its button. [The browser check](../../tests/campaign.mjs) now measures the centre **during** the fold. A row stops taking clicks as soon as it starts to disappear.

#### Give the reply room to open

On one run I saw the buttons arrive while the black background was still the size of “Reading your marks…”. I was waiting a frame to measure the words. On a slow frame that was enough to leave **Undo edit** floating on white.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="media/reply.png">
  <img src="media/reply.gif" alt="The short progress bar opens into a reply about the colour of Mina listens. Undo edit returns the tools and the strand travels back into the microphone.">
</picture>

*An edit and its undo, cropped from a live run in WebKit.*

The reply now measures itself before it appears. I also tried the same edit with different parts of the drawing switched off. Moving dots across the whole sheet was taking time away from the opening. I kept a brief pulse along the edges of the changed clips. That feels like a better place to look anyway.

[Repeat the motion check](../testing.md#watch-the-toolbar-open)

#### Half a second more

The first yellow note asks if we can linger on Jo. I selected the note, Shift-clicked **Jo laughs** and pressed **/**. I typed “Try the First pass note here. Give Jo half a second more before we cut away. Keep the audio where it is.”

Jo got the extra half-second. Three other clips moved across the board. Look at the night window in *After dark*. It started between the hug and the close-up of the ring. Somehow it ended up underneath the film.

| First try | Same direction after the fix |
| --- | --- |
| ![After dark has moved underneath the cut, leaving a gap between the other two shots. The log says the only change was to Jo laughs.](media/half-second-jump.webp) | ![The night window is between the hug and the ring again. Jo laughs is 3.75 seconds long, and the note and clip both appear in the log.](media/half-second.webp) |

Opening a film makes room around it. I send the agent those positions so “above this clip” makes sense. When the same coordinates came back, I compared them with the folded layout and accidentally saved a move. Now I compare them with the sheet the agent saw.

I repeated the direction with the live editor. The third shot ran from 7.25 to 11 seconds. The soundtrack, voice lines and positions of all sixteen cards stayed put. **Undo** in the log put the cut back at 10.5 seconds.

[Check the positions in both views](../../tests/surface.test.mjs) · [Try the edit in a browser](../../tests/written-reflow.mjs)

I let one composition open at a time, with the storyboard showing first. [That got in the way as soon as I tried to compare two edits.](#leave-both-open) I was also trying a 320 ms hold and sizing the paper. On a small screen it could hide the play button on a neighbouring cut. I kept the [review download](../../src/reviewVideo.ts) simple. It saves a file I can pass to somebody.

### The first pixel

> it should look like it's naturally trailing behind not wagging off of the cursor.

I liked the [pause before the orbit came back](#following-a-slow-hand). Then I tried moving just one pixel. In the next tenth of a second the loose end reached about 88 pixels from the dot. I’d barely moved and I was already pulling a whole length of string.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="media/loose-strand.png">
  <img src="media/loose-strand.gif" alt="Above, the first movement flicks the string straight and a sharp turn swings it wide. Below, the coil opens gradually and doubles back in a small fold.">
</picture>

*Two details from the running board. A slow start at actual speed on the left, a reversal at quarter speed on the right.* [Watch the whole gesture at speed](media/loose-strand.mp4)

I let the first pixel interrupt the orbit. How far I move away from the coil determines how much string comes out. A bend reaches the near end first, then the middle, then the far end. That same one-pixel test now leaves the ink within about 24 pixels of the dot.

The first time I doubled back, I liked the way it gathered. On the recording I saw the fold almost disappear, then flick open. I kept more length in the bend and let my hand draw it back out. I can still start a mark in the middle of a turn. The first bit of ink goes exactly where I press.

I’m keeping **Follow Lag** at **56** and **Follow Damping** at **0.88** in **Tune → String** for now. The next thing I’d try is making very small, fast circles. The loose end still swings wider there.

#### Whose cursor is it?

I stopped on Jo’s laugh at 8.76 seconds. On that strip the hand tells me I can pick up the shot. One row up the sideways arrows tell me I can scrub. I was drawing my own arrow over both of them.

| Ready to move the clip | Ready to point at it |
| --- | --- |
| ![The playhead rests on Jo laughs. The string is wound into the microphone at the bottom of the board.](media/clip-grab.webp) | ![The pointer stays over the same frame. The dot and strand appear on the clip and the shelf opens to the drawing tools.](media/clip-point.webp) |

*Same mouse position. The browser capture leaves out the system hand. I checked which cursor the browser chose and whether either layer of my pointer was still visible.*

The control keeps its cursor until I let go, even if I cross a loose card. If I press **/** while hovering, I can point at that exact frame. **Esc** hands it back to the clip.

I used the round outlined set from [Central Icons](https://iconists.co/central) for the controls, with a corner radius of 2 and a 1.5 stroke. The microphone in the opening is still a drawing. I like that I can follow the end of its cable all the way out onto the paper.

### Room to open

> i dont want the fade away or treating the item like a modal

I opened **The hug** to compare its colour with the film. The preview slid out of the way, so I panned to bring it back. The picture and sliders stayed stuck to the window. I measured the move. The board went 80 pixels left and 70 up. The open card moved zero.

| The controls stayed here when I panned | A note opens on its own paper now |
| --- | --- |
| ![The old inspector covers the top of the film while the other material has moved underneath it.](media/fixed-controls.webp) | ![First pass opens as a yellow sheet. The hug moves a little to its right and the portrait cut stays below.](media/note-on-paper.webp) |

I wanted **Space** to give me a larger version of the thing I’m looking at. I tried finding the nearest empty spot for each neighbour. Sometimes a shot crossed to the other side of the one I was opening. It felt as if I’d changed the order of the cut.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="media/room-to-open.webp">
  <img src="media/room-to-open.gif" alt="The hug expands, pushing the film right and After dark down. A pan carries every item together. The shot folds back under the pointer.">
</picture>

Now **After dark** uses the space below it first. If it needs more, it nudges **Play it back** down too. The film moves sideways with its sound and pictures together. I can pan with the controls open and the card travels the same 80 pixels left and 70 up as everything else.

Folding the card releases the space. If I move a neighbour myself, that move sticks. I can undo a colour adjustment and leave the move alone.

I’m trying 400 ms to open and about 276 ms to fold. A crowded edge can push a neighbour out of view. I’ve left the camera where I put it so I can decide whether to follow.

### Drawing the microphone

The icon I liked came in three strokes. The hard part was getting from the cradle to the capsule without introducing a little diagonal slash. I tried six joins. Doubling back up the stand lets me hide the join right down the middle.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="media/mic-gesture.webp">
  <img src="media/mic-gesture.gif" width="448" alt="A single white line traces a microphone, sweeps over the top of its circle and draws the microphone again. Undo and Redo face one another.">
</picture>

I set the opening to **45 px**, the **Stroke** control to **1.25** and turned Redo upright. I’m trying a six-second loop. The mic holds for 4.35 seconds so there’s time to read it. The right tip then sweeps over the top to start the next pass on the left.

Pick it up in the middle of that sweep. The last visible tip is where the string leaves. On **Esc** the returning strand draws the whole mic back in. With reduced motion it waits fully drawn.

### Can I point at an edit?

> is there any way for the string to also encircle the items in the library as well as the lines or objects in the convo log as well?

“Do that to this one.” I’d already selected **After dark**. I could see **The hug** in the log, the words I’d used and the adjustment itself. When all three were under one heading, which part of “that” was I giving the agent?

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="media/asset-visit.webp">
  <img src="media/drawer-gesture.gif" alt="The string circles Play it back, then visits my request, the thumbnail of The hug, the agent’s reply and the colour adjustment in the log.">
</picture>

*Both edges of the same recording with the middle cropped out. [See the whole board](media/asset-visit.webp) or pause on [the shot in Assets](media/library-gesture.webp) and [the earlier thumbnail](media/log-gesture.webp).*

I gave each part its own edge. With the string out, a short hover starts the wrap. Clicking or resting there for 420 ms finishes it. Scrolling keeps the line with the item I chose. The rows passing under my hand stay out of the plan.

When I cross back onto the board the string finds **After dark** again. The plan can carry one library item and one part of the log along with that selection. I’m still trying the pause length. It should leave me enough time to skim the replies.

[Watch the 29-second recording](media/on-the-board.mp4) · [Repeat the checks](../testing.md#follow-the-loose-end)

*I used a scripted reply and silent microphone for the recording. The board, pointer and string ran in the browser.*

#### The right line around the wrong answer

I ran the gesture again with the live agent. I asked it to tell me which shot I’d selected, which one I was pointing at in Assets and which edit I meant in the log. It knew all three names. It also thought I’d selected two shots.

| The first answer | The same question after the fix |
| --- | --- |
| ![Only After dark appears under Selected. The agent calls both After dark and Play it back selected.](media/two-selections.webp) | ![The answer identifies After dark as the selection, Play it back as the source and warmth 14 on The hug as the edit.](media/one-selection.webp) |

I’d put the source and the selection together so the editor could use both. That extra group had slipped into the list of things I’d actually marked. Now the agent sees my original gestures. I give the editing tools a separate list of the cards they can use.

I pointed at the earlier thumbnail and asked it to match the warmth. Only **After dark** changed. Then I tried a different direction on a fresh board.

> Join my selected shot and the one I pointed to in Assets, in that order. Make a new clip with a straight cut.

![Cut 1 is a loose 5.5-second clip above the film. The original shots stay in their column and the film still runs for 13 seconds.](media/library-cut.webp)

There are two shots called **Play it back** in Assets. The one I pointed to runs 2.25 seconds. I got the 3.25 seconds of **After dark** first, then those 2.25 seconds. **Undo** took just the new cut off the board.

#### The orange came in late

I went back to the orange to check the thinner string. On the public board I could see the tiny white flecks again in **Black & white**. Moving the sample size slider a little made them disappear.

| After a slow load | Same stroke, same settings |
| --- | --- |
| ![The black stroke breaks up around the glints on the fruit.](media/ink-arrival-before.png) | ![A continuous dark stroke changes to white across the darker centre of the orange.](media/ink-arrival-after.png) |

The browser knew the size of the photo before it had the pixels. I was saving that empty first sample and using it over and over. I now wait for the photo to load before keeping a sample. The [check](../../tests/ink.mjs) slows down just this shot in Chromium. The other three can arrive first.

### Put them in here

> i should be able to do this no...? why does a composition have to be expanded before i work with it...?

I had three things to point at. **Play it back** was the close-up of the hands. **After dark** was the view through the window. **New clip** was an empty composition above the film I already had open.

I wanted the hands first, then the window. I ended the sentence over the empty card. The agent had the order right. It even had the name of the card.

<img src="media/expand-first.webp" width="420" alt="The earlier reply asks me to expand New clip before it can add Play it back followed by After dark.">

*I ran the original instruction through the earlier build and replayed that answer in its interface.*

I’d made a folded composition playable. Why could I watch it from out here if I couldn’t put anything in it? The agent could arrange things on the sheet or put them on the open timeline. On another try it moved the two shots **beside** New clip.

I gave it one more action. It can take an ordered list of things and a destination. Now I can leave the main film open while I put together a second cut.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="media/folded-assembly.webp">
  <img src="media/in-here.gif" alt="The string visits the hands, the window and an empty card. After Enter the card fills with the first shot and moves into view above the answer.">
</picture>

[Watch the 27-second recording, including playback, Undo and Redo](media/in-here.mp4)

I made the replay shorter so I could see which word landed on which card. The third point does a different job from the first two. It tells the agent **where** the edit goes.

<img src="media/order-in-log.webp" width="320" alt="The Convo log pairs Use this one with Play it back, then this one with After dark, and Put them in here with New clip. The edit below names both shots in order.">

The hands play for 2.25 seconds and the window for 3.25. I can undo the whole 5.5-second edit in the log. The empty card stays. The original film still runs for 13 seconds.

### What am I removing?

> i did the same thing just now with an expanded card and it removed the clips from the board... i kind of think that since compositions are just referencing things on the board, we should instance them in the composition, not move them... notice that the clips arent on the canvas anymore?

I tried the other way around. I opened **New clip**, selected the window first, then the hands, and typed “i want you to take these clips and put them in here”.

Both builds gave me the cut I asked for. Look at the space under **The hug**.

| The first time | After changing what a track holds |
| --- | --- |
| ![Two shots on the timeline. A gap under The hug marks where the originals had been.](media/missing-shots.webp) | ![The same two shots appear on the timeline and in the column under The hug.](media/kept-shots.webp) |

The first time I was tidying up after myself without meaning to. I might still want those two shots laid out there while I try a different ending.

> let's do a pass on copywriting... for example "set aside" is super confusing... it should be like remove or extract... right? or... i mean if the clip exists on the board already and the clips in the composition are instances or references, it should just be remove...

That question about a label turned into a question about ownership. Each use of a shot now has its own timing and controls. It plays the same footage. I can shorten the first use, leave the second alone and still find the full take where I put it.

| I already have the original on the sheet | The only copy is in the edit |
| --- | --- |
| ![The selected timeline item offers Remove.](media/remove-instance.webp) | ![The selected timeline item offers Move to canvas.](media/move-to-canvas.webp) |
| **Remove** drops this use from the timeline. | **Move to canvas** brings the take out where I can keep it. |

I kept that second case for shots that started inside the film and for old edits where I can’t tell which loose card was the source. Guessing by name would be risky. There are already two shots called **Play it back** in Assets.

### The next word can be a gesture

> when typing, the string shouldnt rush back to the selection so fast hahaha right now it's so eager to go back... add a tiny bit of delay...

I kept stopping halfway through “Use this and this one”. My hand had to leave the keyboard to show which one I meant. The string had already gone back to the first shot, and clicking the second could lose the first.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="media/add-them-here.webp">
  <img src="media/write-and-point.gif" alt="I type Use this beside After dark. The string reaches towards Play it back. I click it, finish the thought, draw an arrow to the portrait and keep typing.">
</picture>

[Watch the 18-second recording with the toolbar and the written answer](media/write-and-point.mp4)

<details>
<summary>What I asked for while testing the first version</summary>

> also if i selected things, and my cursor is hovering over something else it doesnt give me feedback that my cursor is also pointing elsewhere, i tried clicking and it seems to not want to select while im writing... we should still have that magnetic effect from before when i move my cursor, and i should still be able to select additional thing, or maybe still be able to use the toolbar to draw and point at something else, and the agent understands my intent.

</details>

I’m trying a short rest at the end of a word. The pen waits 350 ms, then lifts over 160 ms. Moving my hand takes it back straight away. The slight pull towards another card lets me try the sentence out before I commit to it. A click adds the card. Another click takes it out. I can still choose **Arrow** and finish typing on the same piece of paper.

I found a smaller timing problem by doing nothing. If I paused over a shot before typing, the microphone had time to register a visit. Switching to text discarded that quiet take and the shot went with it. Now the first letter remembers what was underneath it if I haven’t made another mark.

| I can speak | I’ve started writing |
| --- | --- |
| ![The toolbar says Listening and the microphone is red in a faint red circle.](media/mic-listening.webp) | ![The microphone is crossed out and the toolbar offers to add Play it back.](media/mic-muted.webp) |

Red means the microphone is actually recording. It stays off while permission is pending. I wanted it to be easy to tell which part of the conversation the board could hear.

### Room for the answer

> let's also gently move the end result of an agent run to the middle of the screen so the summary at the bottom isnt blocking the user.

Centring the card under a piece of paper was still a good way to hide it. I tried leaving the paper where I’d been writing and moving the view until I could read the answer and see what happened.

![The handwritten reply stays beside the portrait film. Its clock now reads 11.5 seconds. Both source shots remain on the right and the summary is clear of the result.](media/room-for-reply.webp)

The portrait already had six seconds of material. This time “Add them here” put the window and the hands **after** those six seconds. For now, pointing at the cover adds material at the end. I still want to try pointing at a particular beat.

I’m giving the camera 380 ms. I can grab the sheet to interrupt it. Closing the summary quickly used to stop the move too, sometimes leaving a new clip just above the window. Now it finishes the trip. A question or a tentative correction leaves the view alone. **F** brings the whole board back.

<details>
<summary>Does the whole timeline still fit on a small screen?</summary>

I filled out the wide cut and asked for the wordmark to fade in at the end. At 1152 × 720 there are 29 pixels between the bottom of the composition and the summary. The reply fits beside the picture. On an earlier pass a microphone warning was sitting on the title even though I’d already taken its advice and started typing. The first keystroke clears it now.

![The wide composition with nine shots, voice and music rows. The summary sits below the timeline and the note about the wordmark sits to its right.](media/room-for-tracks.webp)

*I replayed the same set of edits at three window sizes with a [scripted response](../../tests/written-reflow.mjs). The board lays out the result each time.*

</details>

*Both recordings use the running board and a live editing agent. I drove the pointer and keyboard with a browser script. The first recording feeds in timed captions through a test microphone session. The second sends the typed words, the two selected cards and the arrow. The footage was prepared ahead of time. The recordings are silent.*

[Repeat the edits](../testing.md#two-shots-and-a-destination) · [See the earlier version of the workspace](../workspace.md#the-edge-of-the-edit)

## 14 December 2026

[Picture layers](#on-top-of-this) · [Keep listening](#three-directions-one-breath) · [Two films open](#leave-both-open) · [A longer job](#all-of-them) · [The wrong corner](#which-corner) · [A voice retake](#let-me-do-this-one)

<details>
<summary>More experiments from 14 December</summary>

- [Waiting for the hand](#when-the-cursor-goes-somewhere-the-string-cant) · [Keep the arrow](#keep-the-arrow) · [String demo](#one-turn-of-the-wrist) · [Get closer](#can-i-get-closer)
- [Did that one land?](#did-that-one-land) · [Four seconds later](#four-seconds-later) · [A job with a middle](#a-job-with-a-middle)
- [Where the controls belong](#where-the-controls-belong) · [Zoom out](#what-can-i-still-do-from-here) · [Preview motion](#back-to-the-card) · [Loose takes](#how-far-do-i-have-to-pull)

</details>

### On top of this

> i should be able to add layers of footage or static assets on top of my footage.

I had a logo. I had a six-second film. I pointed at both and asked for the logo in the top left for the last two seconds. The board told me to put the picture in Shots first. I checked. There were already two shots in there.

| First try | Same words, same two cards |
| --- | --- |
| ![The handwritten answer tells me to add the selected picture to Shots first.](media/told-to-add-a-shot.webp) | ![The folded portrait film shows the white mark on Jo at five seconds.](media/on-the-last-two.webp) |

I’d taught the board a good answer to “put these two clips in here.” It could add time. I needed a way to use time I already had.

I tried the same distinction with the window shot. **Add to Shots** makes it the next thing I see. **Overlay** lets me see it while Mina listens to Jo. Both choices leave the original window on the sheet.

<a href="media/a-window.mp4"><img src="media/a-window.gif" width="652" alt="In the layer controls I make the window smaller, drag it down to the right, then try filling the frame at half opacity."></a>

[Watch the whole edit and play both pictures together · 20 seconds](media/a-window.mp4)

Full frame at half opacity gave me a reflection across Mina’s face. I went back to the little window, smaller this time. There’s a moment when I can see the table from outside and inside at once.

![After dark plays in the bottom right over Mina. Its original card sits on the left. All four shots and the thirteen-second running time are intact.](media/inside-the-shot.webp)

Two details I missed the first time. If I put a logo at the end, the cover still looks exactly the same. Now the board shows me a frame where the change is visible. **Play** still starts at the beginning. And if I put it in the lower left, the play button can cover the entire thing. I let the button take another corner and stay there through playback.

*Defaults I’m trying.* A new clip comes in as a small, silent picture in the upper right. It plays once, for as much of the clip as fits. A photo can hold. I gave the layer its own controls for size, timing, opacity and order. I can place it over selected shots or the whole cut. The [review file](../../tests/review-layers.mjs) carries the same stack.

### When the cursor goes somewhere the string can’t

> just chilling and swirling around like it’s waiting for the cursor to come back.

I like the moment my hand leaves the sheet to reach for a tool. I want the tool to feel entirely ordinary under the pointer. I also want to know where I left the string.

<a href="media/at-the-edge.mp4"><img src="media/at-the-edge.gif" width="558" alt="The cursor goes over the toolbar. The strand waits just above it, curling over itself, then follows the hand away."></a>

[Watch the hand cross the board at full speed · 8 seconds](media/at-the-edge.mp4)

I tried a little orbit by the controls. It looked like the string was circling an invisible button. I prefer this unfinished figure eight. On the way back, the hand can get ahead of it for a moment. The pointer still lands exactly where I click.

![Tune is open to Follow. The board stays live beside the sliders, with Reset Follow at the bottom.](media/follow-settings.webp)

I split **Tune → Follow** into the things I can feel separately. **Distance** gives the tip room to fall behind. **Lag** changes how quickly it catches up. **Damping** changes how it settles. A quick flick can stretch a short strand and thin it out. I can change the speed where that thinning tops out.

I started with a 65 px strand, 56 ms of lag and 210 ms before the orbit returns. I left all three adjustable. **Reset Follow** puts this experiment back without changing the microphone or the way the line wraps a selection. With reduced motion, it waits still.

### Three directions, one breath

> Like maybe enter is send but the agent is still listening?

I tried to give the last two seconds of the film a little more art direction.

1. “Put this logo on this composition, top left, for the last two seconds.” **Enter**
2. “Actually, move it to the bottom right.” **Enter**
3. “Make it smaller, about half size.” **/**

<a href="media/still-listening.mp4"><img src="media/still-listening.gif" width="474" alt="One red mic stays on while the first instruction gives way to the next two. A narrow row below the words reports the last edit."></a>

[Watch the three directions and open the log · 23 seconds](media/still-listening.mp4)

I could start the next sentence straight away. The second sentence broke the edit.

<img src="media/which-graphic.webp" width="320" alt="The first run asks which graphic to move, then whether to resize the original or the copy in the film.">

The agent knew I’d changed the portrait film. It didn’t know which part of it I’d just touched. The original logo and the first graphic in the portrait film even had the same short ID. To me, “it” was obviously the one I’d just put on Jo’s face.

![The first change is visible on the portrait film while the red mic is already taking the correction.](media/two-directions.webp)

I gave the next instruction one extra detail. The previous edit can point to a particular layer **inside a particular film**. I can still change my mind by pointing at something else. I repeated the three lines without selecting the logo again.

I ran into a quieter failure with a square version. I’d already moved the window to fit the square. I asked to move it again. The wide cut changed and the square sat still. Now I can move and resize the window in the square and leave the wide shot alone. The two still share timing and opacity.

<img src="media/size-and-place.webp" width="320" alt="The new log shows a move and a resize to fifty percent. Both entries have their own undo.">

The part I care about is when each decision takes effect. **Enter** keeps the words and gestures I’ve made so far. The next recording starts immediately on the same mic. The next edit waits for the first one to land. That way I can refer to something that didn’t exist when I started speaking.

**/** sends the last direction and switches the mic off. If I have nothing more to say, it simply finishes. **Escape** drops the unfinished thought. I can undo a direction I already sent from the log. Pausing to think does nothing.

![The portrait still runs six seconds. One small white mark sits in the lower right. The Convo log shows how it got there.](media/one-mic-three-edits.webp)

*How I recorded this.* I used the running board, a scripted pointer and synthetic speech fed through a browser microphone. The captions, editing calls and changes in the spoken run are live. I’ve left the provisional captions in. The clip of the window uses the manual controls. For the [slow-response check](../../tests/continuous-dictation.mjs) I held the first answer until I’d finished speaking all three directions.

[Repeat the layer and listening checks](../testing.md#three-directions-on-one-mic) · [Try the earlier single direction](#put-them-in-here)

### Keep the arrow

> let's get rid of the circle, and instead keep the pointer when the string is following...

I spent a while trying to get the distance between the dot and the string right. Then I watched them move together. Once I saw a little creature swimming across the board, I couldn't unsee it.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="media/keep-the-arrow.png">
  <img src="media/keep-the-arrow.gif" width="564" alt="The same sweep twice. Above, a round dot leads the line. Below, the arrow keeps its shape as the strand catches up and circles it.">
</picture>

[Watch the arrow alone · 6.5 seconds](media/keep-the-arrow.mp4)

My first pass kept the orbit centred on the tip. On a tight turn the loose end caught up and touched the back of the arrow. I moved the centre of the orbit eight pixels down and right, into the body of the arrow. The tip still decides where I point.

<img src="media/pen-tip.png" width="524" alt="An enlarged test stroke on orange. On the left a gap separates the stroke and the arrow. On the right they meet at the tip.">

The dot had been hiding something. I drew a long underline and found eight pixels of air between the pen and the line. Rounding the bends in the string had also shortened both ends. I pinned the first and last points of the stroke. Now I can put the arrow exactly where I want the underline to finish.

One more thing showed up on the public build. I held the mouse still and froze the instant I pressed **/**. For one frame the arrow borrowed the white ink of the resting microphone. On white paper it almost disappeared.

<img src="media/first-frame.png" width="468" alt="Three frames across each row, before pickup, during pickup and one frame later. The top middle arrow vanishes against the page. Below it stays dark throughout.">

The microphone gets its white ink only while it’s at rest now. I [stop the clock at pickup](../../tests/pointer.mjs) to check this. Waiting for the string to move would hide the mistake.

### Did that one land?

> it seems to happen so fast and i have no clue...

I asked for a little more warmth on **The hug** and a cooler **After dark**. The first picture changed. The toolbar still said “Working…”. It was telling the truth about the second shot. I’d missed the end of the first.

I held the second answer back and took these at the same point in the edit.

| Before | Keeping the words in view |
| --- | --- |
| ![A spinner and Working under the live caption area.](media/hidden-reply.png) | ![Warm this one up, followed by a check and Adjusted color on The hug.](media/visible-reply.png) |

> maybe having my instructions summarised as a component that settles, then the agent picks it up

I gave each direction two lines. The first is mine. I can spare the “could you please” but I’d like to keep the “only” in “only the last two seconds”. The second line belongs to the board. It can tell me the name of the layer, the corner I put it in and how long it stays there. I already have all that information from the edit. There’s no extra call to summarise it.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="media/first-two-edits.webp">
  <img src="media/first-two-edits.gif" width="818" alt="The logo appears at the top left. While the mic picks up the next sentence, the first check holds. The logo moves to the bottom right and a second check appears.">
</picture>

*Two crops of the same recording, playing together.* [Watch the whole board · 22 seconds](media/see-it-land.mp4)

The warm dot is my end of the string. Two blue threads move towards the agent’s end as it works. A green check appears when the board saves an edit. Turn the same little sequence upright and it runs down the edge of the **Convo log**. I can point back at “Bottom right” long after the toolbar has moved on.

I got the light wrong on the first try.

<img src="media/which-card.png" width="345" alt="Both pictures show the top shot changing. On the left a green glow also surrounds the bottom shot under the pointer. On the right the lower loop stays black.">

I was already pointing at **Play it back** when **The hug** changed. Lighting up the string made it look like I’d changed the wrong shot. I kept the ripple in the dots around the picture I’d edited and let the string stay quiet when it was busy with something else.

In one take I said “Make it smaller” with the string around a yellow note. I meant the logo. There were two good candidates, so the agent asked. The logo stayed where it was. That question needed to be as easy to spot as the check.

![The string surrounds the note about the score. The agent asks whether to resize the wordmark or the note.](media/a-question.webp)

I tried again with the pointer on open canvas. One six-second film, one logo, three changes.

![The small logo sits at the lower right. The open log shows the original placement, the move and the resize to 50%.](media/three-checks.webp)

*How I tried it.* For the two takes with the logo I fed synthetic speech through a browser mic and scripted the pointer. The captions, agent and edit were live. The colour test above used controlled replies so I could repeat the delay. [Repeat the checks](../testing.md#three-directions-on-one-mic)

I first tried 3.4 seconds for a check while I kept talking, down to 1.3 seconds with another direction waiting. The mic and the edit can both get on with it while the check is still there. With reduced motion the words and symbols do the work. Then I tried the same timing with [my eyes on the other side of the board](#four-seconds-later).

### Leave both open

> also the compositions behave like accordions where opening one closes the other...

What if the short cut opened on everyone at dinner, before we see Mina press the ring? I knew exactly where to find that shot. It closes the longer film. Then I opened the short one and the row of shots I was looking at disappeared.

| Opening the short cut folded the long one | Same gesture, both timelines in reach |
| --- | --- |
| ![The portrait timeline is open on the left. Only a small player remains on the right.](media/folding-away.webp) | ![Two open compositions with a column of loose footage between them.](media/side-by-side.webp) |

I’d given one decision two jobs. The board needs to know which film I mean when I hit a key. That’s a poor reason to put the other film away. Now I can park a playhead in each, watch one while I fold the other and drag from one timeline to the other.

> they should be aware of each other, avoid overlapping, shift and push each other and pull them back in etc.

The gap between the two films turned out to be interesting. I like having **The hug** and the other spare shots there while I’m deciding what to use. When I pull the two films together, those shots need somewhere to go.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="media/row-poster.webp">
  <img src="media/side-by-side.gif" width="640" alt="The portrait edit slides right. Loose footage slips out of the gap, the wide edit moves over and Undo brings the row back.">
</picture>

I keep the position I chose for each card. The first neighbour uses up the gap beside it before it nudges the next one. If a shot needs to change sides, it slips underneath the film in my hand. Folding the film frees the space again. I can move one yellow note without reorganising the whole board.

The first pass looked fine when I let go. I stopped two recordings at the same point in the drag. Look at the play button on the right.

| Easing every movement | Moving with the hand |
| --- | --- |
| ![The loose footage covers the start of the title and part of the play button.](media/clipped-in-motion.webp) | ![A narrow gutter separates all three shots from the title, play button and timeline.](media/room-in-motion.webp) |

Each new pointer position restarted the easing. The title and the clips were arriving at different times. Now a row moves with my hand. I save the short glide for a change of sides.

I still had to decide what happens when I drag **The long table** across the gap. Moving a shot within a cut changes its place. I want to try it in a second cut without losing my first edit. So the same drag across two timelines makes a copy. Two crops of the *same* timeline already share that shot.

![The dinner table opens the 8.5-second portrait cut and still closes the 13-second wide one.](media/strip-in-place.webp)

[Watch the move, Undo, copy and scrub · 19 seconds](media/side-by-side.mp4) · [Repeat the checks](../testing.md#two-cuts-in-reach)

*Recording notes.* I scripted the pointer on the running board. The capture adds an arrow and a press indicator where the system cursor would disappear from the recording. The two close-ups come from separate passes through the same gesture.

#### Which cut is “this cut”?

I tried the reverse problem with the string and the live agent. I left the wide cut active, selected **After dark** and Shift-clicked the portrait film. Then I typed “Add this shot to the end of this cut.” Neither name is in the sentence.

![The log shows both selections. After dark is the third picture in the portrait cut and still sits on the canvas beside it.](media/point-across.webp)

The string gave the agent both names. The portrait cut grew from 6 to 9.25 seconds. The wide cut kept all four of its shots. Undo took the night shot out of the portrait cut and left both timelines open.

*What I tried.* I left a gap of 16 board units and allowed 155 ms to change sides. Fit gives the displaced cards room after I let go. Once I pan or zoom by hand, I want the view to stay where I left it. The trade-off shows up when I zoom right in and lose sight of the neighbouring cut.

### One turn of the wrist

> i should be able to make tweaks and changes while testing the strings movement.

I kept picking up the microphone to answer a question I could feel in my hand. When I double back, how far should the string travel before it turns too?

![The strand trails the pointer below the cut. String Demo is on, the mic is crossed out and the Follow sliders are open.](media/string-demo.webp)

I put **String Demo** at the top of **Tune**. The same strand comes out immediately. I can move a card, pan, or slip back into **Follow** to adjust a slider. While I do that, the string waits beside the panel. Nothing I point at becomes an instruction.

[Watch the same turn at 56 and 128 ms of lag · 13 seconds](media/string-demo.mp4) · [Repeat the checks](../testing.md#follow-the-loose-end)

I scripted the two passes and added a pointer over the dials where the recording loses the system cursor. Watch the tip as the arrow changes direction. The second pass exaggerates the delay so I can see it. I’ve kept 56 ms as the starting point.

**Esc** puts the strand away, even with a slider focused. The dials remember my settings. For now, a fresh visit always starts with the demo off.

### Can I get closer?

> i noticed i cant zoom in and out...?
>
> when the string is active?

That second line explained why I’d missed it. I could pinch in the demo. As soon as I picked up the microphone, I’d locked the view along with the cards. Right when I wanted to say “this bit here”, I had to put the string away to get a better look.

![At 95%, the arrow still runs from the lit window in After dark to Mina’s hand in Play it back. The drawing tools are open below the timeline.](media/string-zoom.webp)

Watch the tip of the arrow on Mina’s hand. I drew it at 69%, moved in to 95%, slid the shots sideways and clicked the percentage to see the whole board again. The arrow travels with the pictures. The tools stay within reach.

[Watch the move · 12 seconds](media/string-zoom.mp4) · [Try the same gesture](../testing.md#follow-the-loose-end)

There’s another version of this problem that I can’t see. I can press **Enter** and zoom in on the next shot while the first sentence is still being transcribed. Each direction now remembers the view I had when I sent it. The agent gets the marks and the named cards at the same scale.

I’m trying one limit. While I’m holding the pointer down to draw, the view stays still. The moment I lift, I can pinch or pan again.

*Recording notes.* I scripted the pointer and trackpad gestures on the running board with live tools locked. The capture adds a pointer over controls where the system cursor disappears.

### Four seconds later

> when the agent adds something to the board, we should make the confirmation last longer, as well as move the canvas to what was just added

I asked for a note while I was looking at Jo’s face. Four seconds later I was still looking at Jo’s face. The note was there, one of three yellow cards. I’d missed the check.

| The first try, four seconds after saving | The same request, four seconds after saving |
| --- | --- |
| ![The cursor rests on The hug. The new note is near the top and the toolbar is back to listening.](media/check-before.webp) | ![A little longer sits in the middle of the space above the tools. A check and the title are still visible.](media/check-after.webp) |

The board was waiting for me to finish speaking before it moved. **Enter** lets me keep talking, so I could get several edits ahead of it. Now when the check appears, the view goes to the new card. I gave the dots a little more weight and let the ripple build as the camera settles.

![A ring of green dots around Jo’s smile. The toolbar reads “Added note · Jo’s smile” below the instruction.](media/string-arrival.webp)

The first recording said “Created Jo’s smile”. That sounded like I’d generated a picture. I tried “Added note · Jo’s smile” on the next take. Even if a long title gets cut off, the first two words tell me what happened.

[Watch the note arrive · 14 seconds](media/string-arrival.mp4) · [Repeat the checks](../testing.md#find-the-new-card)

I’m trying six seconds for a single check, 2.4 seconds each when another direction is waiting, and 1.7 seconds for the ripple. The edits keep running. If I’ve started drawing, the board holds still until I lift the pen. If I pan away, I get to stay there.

*Recording notes.* The comparison uses the same scripted instruction and answer in both builds. In the film I scripted the pointer and fed captions to a browser with a synthetic mic. The live agent chose the tool and named the note. The film is silent and runs at the speed I saw.

### All of them

> No, do them all.

That was my entire second prompt. I’d selected the board and asked for the loose voices in a row, the clips in another, the notes lined up and the films together off to the side. The agent asked me to split the job into smaller edits. I tried again. Same question.

When I replayed the long request on the old board, I got a different failure. The agent moved the two films 1,100 pixels to the right and called it a day. Everything it said it had done was true. The rest of the mess was exactly where I’d left it.

| Where I started | One direction later |
| --- | --- |
| ![The half-cut dinner scene with clips, voice takes, notes and art on either side.](media/quiet-edit.webp) | ![Three loose reads above five pictures. The notes are together, the sound and graphics sit below them, and the two films are on the right.](media/voices-in-a-row.webp) |

I’d selected 25 things. Nine of them already had a job inside the film. Pulling the voices out of sync to put all the voice cards in a straight line would have been awful. I gave the agent a way to lay out whole groups. It can say which things go together and where they go. The board knows how much room they need.

I tried the four-word follow-up again with the failed exchange in reach. It put sixteen cards in five groups. The cut played just as it had before.

[Watch the whole board move · 22 seconds](media/all-of-them.mp4) · [What I checked](../testing.md#twenty-five-things-selected)

#### A job with a middle

Then I tried a direction where the last thing I wanted depended on something that didn’t exist yet.

> Make a composition called Evening Edit from After Dark, then play it back. Put the Alder wordmark over just the second shot, then make a linked square version of this new cut.

*Play it back* is the name of a clip. This one made me smile.

![Halfway through the request, the string is waiting on the board. The toolbar and Convo log both show the second step, placing the wordmark.](media/three-steps.webp)

The first step makes a film. Now “the second shot” has an address. The next step can put the wordmark on that use of the shot. The last step sees a film with a logo and makes a square version. I can stop it in the middle. I can also change my mind after I’ve seen both films and undo the whole job once.

On the first recording I panned away to look at something else. When I came back, the two new films were somewhere above the screen. I didn’t want the camera following the agent around while I was working. I added **Show** to the result and tried the same move again.

![After choosing Show, the two new cuts share a green outline. The wordmark is visible on the second shot of the wide film. The log lists all three changes.](media/two-evenings.webp)

[Watch me leave the edit and find it again · 31 seconds](media/making-an-edit.mp4)

I’m trying a limit of six steps for a plan. A simple trim goes straight through. Even the big tidy is a single layout change. Its checklist follows the cards as they move. The last few rows arrive too quickly to read every line, so I left the full list in the log.

### Which corner?

> agents fail successfully

I was thinking about the little green check. How could an agent possibly know I wanted the bottom corner if all I said was “in the corner”?

I folded the film, pointed to the loose artwork and asked for the logo for the last two seconds. The agent chose the top right. It looked perfectly reasonable. I’d wanted it down by the table.

| “Put this logo in the corner for the last two seconds.” | “I meant bottom right. Make it a little bigger too.” |
| --- | --- |
| [![At twelve seconds the small logo sits above the guests.](media/corner-detail-before.png)](media/the-first-corner.webp) | [![At the same moment the logo is larger and sits down by the table.](media/corner-detail-after.png)](media/the-other-corner.webp) |

*Both frames are paused at twelve seconds. Open either one to see the whole board.*

The useful part turned out to be the words **Top right**. They told me exactly which decision to question. I wanted to point at those words as easily as I could point at the picture.

![The string wraps around the edit in the middle of the toolbar. A reference reads Alder wordmark · Top right · Last 2s. The film stays marked in green.](media/the-edit-is-a-target.webp)

My first attempt at correcting it asked me to expand the film. I’d pointed at a sentence that already identified the exact layer in the exact cut. Why send me looking for it again?

Now I can pick up the string, rest it on that action and say what I meant. The same layer moves. The loose artwork stays put. The first edit and the correction each have their own undo.

[Watch the misunderstanding and the correction · 26 seconds](media/which-corner.mp4)

I settled on three little cards. What I asked for. What happened. What I can do next. They run across the toolbar and down the side of the log. I can point at my original direction or the result in either place. **Keep** lets the mark go. The check only says the edit landed. I still get to decide whether it works.

*Recording notes.* The three spoken films above run at the speed of the board. I scripted the pointer and played prepared synthetic speech into the browser microphone. The captions, plans, actions and corrections came from live requests. I included the input audio so you can follow the words against the gestures. The recordings use a pointer marker where the browser capture omits the system cursor.

### Where the controls belong

> why am i looking at a clip and then i can swap other clips into it?

I wanted to see Jo’s expression. I opened the clip and found five other shots competing for my attention.

![A paused full-window view of The hug with a single transport below the image. The board is blurred behind it.](media/look-closer.webp)

I tried separating three reasons to open a clip. The expand button on hover or keyboard focus let me watch it. Pressing **Space** on the card showed me what I could adjust. Pressing it on a shot in the cut let me replace that shot. [The distinction survived the next shortcut change.](#before-i-let-go)

| A place in the cut | The original on the board |
| --- | --- |
| ![The opening shot in Ten more minutes offers five possible replacements.](media/swap-this-use.webp) | ![The original After dark lists Ten more minutes and its linked square version beneath the picture.](media/where-its-used.webp) |

I replaced the opening with *After dark* and made a square version. When I went back to the original, it could finally answer a question I actually had. Where did I use this?

I took the three dots off the clip captions and the cue times off the loose sounds. Timing belongs with the track. I kept the linked version symbol visible even when the film is folded. It tells me something I need to know before I touch the edit.

[Watch the preview, replacement and linked cut · 23 seconds, silent](media/find-the-controls.mp4) · [How I reviewed both interactions](../testing.md#two-questions-for-the-same-screen)

### What can I still do from here?

> i think if they're zoomed out, maybe it means they don't necessarily need to use some of the fine-tuned controls.

I noticed it when I went to fold the film. The grey square behind the arrow was sticking out of the card. At 38% zoom I’d given a 24 pixel button a 19 pixel header.

<img src="media/zoom-overflow.webp" width="340" alt="On the earlier board the hover background around the fold arrow pokes through the top edge of the film.">

I could keep every button inside the card by shrinking it. But what was I zooming out to do? Usually I wanted to see two cuts together, play one or move it. I couldn’t read four little shot lengths from there anyway.

| Level of Detail on · 38% | Level of Detail off · 38% |
| --- | --- |
| ![The title, fold arrow and play button remain. The four pictures and sound waves are easy to compare.](media/zoom-overview.webp) | ![All the controls fit inside the same header. The ruler and individual shot lengths are visible.](media/zoom-scale.webp) |

I kept the first version as the default. The pictures stay in their slots as the numbers fade. Play closes up into a circle. I can still recognise a linked version, scrub the film or fold it away. There’s one exception worth keeping. If I’m already saving a video, I can always see **Cancel**.

I’m trying **50%** for the start of the fade and **12 percentage points** for the distance to the quietest view. Both are adjustable in **Tune → Surface**. I left the second version there to try on a big board where I might still want all the controls.

[Watch the same cut at both settings · 17 seconds, silent](media/less-at-a-distance.mp4) · [Check the controls](../testing.md#zoom-out-during-an-edit)

*Recording notes.* These are close-ups of the running board at the same zoom. The film uses scripted pinches and a pointer marker over the native controls.

### Back to the card

> i like the expand to preview, but bruh bruh, throw in some nice animations in there why dontcha hahah

In the [first preview](media/find-the-controls.mp4), I pressed a corner of *The hug* and a big picture faded in. I liked the size. I was more interested in the trip back. Jo smiles in the loose clip and again in the cut beside it. When I press **Esc**, can my eye follow the one I just watched?

![The hug opens from the upper left, plays and returns to its own card.](media/preview-lift.webp)

I let the picture leave the card first. The board softens behind it, then the name and playback controls settle in. As the crop opens up, I can see more of the room around Jo. Her face keeps its proportions.

| Mina’s voice | The portrait cut |
| --- | --- |
| ![The waveform on its way from the voice card at the upper right.](media/voice-in-flight.webp) | ![The vertical picture leaves the folded composition on the left.](media/portrait-in-flight.webp) |

The first time I tried this with a voice, the waveform disappeared for half the trip. Its player was clipping everything outside the middle of the window. Now the bars can cross the board. The words wait for them.

I’m trying **400 ms** to open and **270 ms** to return. If I change my mind halfway through, the picture turns around there. With reduced motion on, I go straight to the preview.

[Watch the clip, voice and portrait cut · 14.5 seconds, silent](media/from-the-card.mp4) · [Try the interruption](../testing.md#open-a-preview-and-turn-back)

*Recording notes.* The loop and both stills come from the same browser recording. I scripted the pointer and keys and added a pointer marker over native controls. The player is running the board’s own media.

### Let me do this one

> hover over an audio take and perform a line again and have the agent regenerate it for me in the voice meant for the video.

“Jo, you said that **three hours** ago.”

I can put those two words in bold here. Can I do the equivalent in the cut? I can hear the pause I want. I’d like to play it for Mina.

[Watch with sound · 28 seconds](media/perform-the-line.mp4)

I point at the second voice clip. The first time I press **Enter**, the agent works out which line I mean. The string stays around it and the script comes down to the mic. When the red light comes on, I can say the line. The second **Enter** sends just that performance.

| My turn | Mina’s turn |
| --- | --- |
| ![The string holds the second voice clip while the mic records a new read of Mina’s line.](media/retake.webp) | ![The clip plays against the hand on the ring. Current lasts 3.2 seconds and Retake lasts 3.12.](media/hear-both.webp) |

Two things surprised me. I’d been treating the same words in the same voice as the same recording. That’s exactly what I’m trying to vary here. Each delivery now has its own waveform and duration. And when I gave the comparison a little lead-in, I got the last syllable of Jo’s line every time. Now the picture and piano start a little early and Mina gets the first word.

I’m trying a few defaults. A line in the cut plays in context. A loose one plays alone. I can listen as many times as I like before I keep a take. If I run into the next line, I can hear my whole read on its own and try again. The other clips stay where I put them.

![The Convo log keeps the direction, the targeted voice clip and one reversible change beside the cut.](media/kept-read.webp)

I’m still curious whether I could say “like this” and go straight into the performance. For now I like having a clean start. **Esc** throws away the attempt. After **Keep retake** I can undo the edit or switch back to the original in the line’s controls.

*Recording notes.* I scripted the pointer and keys and fed a synthetic direction and an alternate cast reading into the browser mic. The captions, agent decision and voice conversion ran live. The clip combines those inputs with the board’s playback, cropped around the cut with a pointer marker over the comparison controls. Listen for the performance at 7 seconds, the retake at 13, the original at 18 and the retake again at 23. [How I checked the sound](../testing.md#perform-the-same-words-twice)

### How far do I have to pull?

> i wonder if it's because i'm not dragging far away enough from the expanded composition ??

I’d asked for a voice clip. It landed just above the cut. Three times I pulled it into empty space and watched it go straight back. I folded the film, tried again and it stayed put.

That question bothered me. How would I know how much force it takes to get a voice clip away from a film? I hadn’t even put it in the film yet.

[Watch both drops with sound · 10 seconds](media/move-a-take.mp4)

Listen to “I can stay a little longer.” I’m moving the card as she says it. I want to be able to carry on listening while I decide where it goes.

| Sitting beside the edit | Used in the edit |
| --- | --- |
| ![One more cup sits just above the right edge of the open film. Two voices are on the timeline.](media/loose-take.webp) | ![The original stays above the left edge. A third strip named One more cup appears under the pictures.](media/take-in-the-cut.webp) |

On the second drag the card **should** go back. I’ve put a copy on the voice track. When I undo that edit, the strip disappears and the original stays exactly where I left it.

I’m trying the picture and the timeline as the two places that accept a drop. The title and the little bit of paper around the edges give me room to move things. The film can reclaim space as I move away.

*Recording notes.* I asked the live agent for **One more cup** and generated the read. I replayed those responses for this recording, scripted the pointer and synced the audio to the player. A small dot marks the native cursor. The stills are cropped around the film. [What I could reproduce](../testing.md#move-a-take-beside-an-open-film)

## 15 December 2026

[Dropping a shot](#before-i-let-go) · [Five clicks](#five-without-saying-their-names) · [Pointing at empty space](#where-is-here) · [Changing one word](#one-word-in-a-voice-line) · [Two first shots](#two-first-shots) · [Where I landed](#where-i-landed)

### Before I let go

> when im manually dragging and dropping clips into the composition, it would be better if the clip transformed into the timeline version so it's easier for me to see where it goes

I was trying to decide if the hug came before or after the laugh. The picture in my hand covered the laugh.

| Carrying the card | Trying the cut |
| --- | --- |
| ![The loose card covers the shots either side of the cut and the sound below.](media/drop-before.webp) | ![The hug sits at 7.25 seconds. The laugh moves to 9.75 and the film grows to 15.5 seconds.](media/drop-after.webp) |

I let the timeline try the edit while I’m still holding the picture. It makes room, the sound moves with its shot and the clock changes. Pull back out and I have the card again. The tricky part was keeping the **old** ruler under my hand while drawing the **new** one. Otherwise the gap I’d just opened could change which side of the cut I was on.

[Watch me try the middle and settle on the end · 11 seconds](media/into-the-cut.mp4)

> not above it, could it be in the center? but still readable, like a tiny pill maybe with the title inside it?

![Press and hold appears in the centre of its shot. The four neighbouring shots still show their durations.](media/drop-named.webp)

I borrowed the duration label. It gives up its place for a moment so I can read one name. I’m trying a 130 ms wait so I can pass over the row in peace. A very short sound can borrow a little room either side. A read used twice gets a name only where I’m pointing.

I changed my mind about [Space](#room-to-open) too. In the middle of an edit I kept wanting to hear the line or see the clip. **Space** plays or pauses what I picked. Choose the header to play the film. **⌘I** or **Ctrl+I** opens the controls or folds them away. Space still gives me a hand to pan if I drag.

### Five without saying their names

> i wonder if i can just shift click each one in the order i want and the agent understands by counting what i clicked

My first script for the demo included a list of five shot names. I’d already found every one of them on the board to write the list.

[Hear the shorter direction and watch the edit · 16 seconds](media/five-in-order.mp4)

I picked **The hug**, **After dark**, **Play it back**, **Kitchen light** and **Silver on linen**, then said “Let’s finish the commercial. Add these in this order.” The four shots became nine. That gets the pictures to thirty seconds. There’s still a lot of sound to place.

![The wide cut has nine pictures and a thirty-second clock. All five source cards are still on the sheet.](media/nine-shots.webp)

That order happens to be easy to guess from the board. A better test was to start at the bottom of the left column. I clicked **Play it back**, jumped up to **The hug** and came down to **After dark**, saying “this one” as I went. They went in that order too. The first click counts even when the first caption hasn’t arrived yet. I can cross a picture on the way to the next one without adding it.

[Watch the three clicks while I speak · 11 seconds](media/this-one.mp4)

### Where is here?

> sometimes im not even clicking, im hovering in empty space

I tried saying “Move this clip” over **After dark** and “right here” over a patch of empty paper. Then I moved my hand all the way back to the left before sending. Which place did I mean?

[Watch both pauses with sound · 9 seconds](media/right-here.mp4)

I used a fifth of a second at rest as the starting point. I keep the spot on the board and the words spoken there. I can zoom or reach for Send without carrying the destination with me. A click, the point of an arrow or the place I start typing can give me a spot too.

The first recording fooled me. The saved position was right, but the camera immediately took me somewhere else. When I stopped the camera I saw a second problem.

| The string stayed behind | The string arrives with the clip |
| --- | --- |
| ![The green thread surrounds empty paper on the left. After dark has already landed at the lower right.](media/mark-at-start.webp) | ![After dark has the same neighbours and the green thread now wraps the picture at the lower right.](media/mark-at-finish.webp) |

The camera now stays put if I can already see the result clear of the tools. The string follows the picture until it settles. I chose to land the centre of the card under my finger. For a long note I’d probably want the first line there instead.

*Recording notes.* I scripted the pointer and keys in the running board. A small dot stands in for the native cursor during the drag. All three spoken recordings use a synthesized voice through live transcription and the editing agent. I synced that audio to the moment the mic started. [How to repeat the tests](../testing.md#hands-words-and-timing)

### One word in a voice line

> like it's just text hahah

I had the film paused on **Play it back**. I pointed at a voice card above it and asked to change “peck” to “pack” in Peter Piper. The agent offered to make another take. Now I’d have two almost identical cards and I’d need to play both to find out which one to keep.

The log had the right picture, the right words and the right card. The problem was what counted as a selection. The editor had quietly selected the shot under the playhead. Since that shot had no voice assigned, the agent couldn’t see a tool for editing the script.

I still want the frame there. A second later I might ask “What’s playing here?” So I kept the clock and gave the pointer the last word on which line I meant.

[Listen to both reads and the direction between them · 17 seconds](media/peck-to-pack.mp4)

![The same Peter Piper card over the paused film. The toolbar shows the change from peck to pack beside Keep.](media/peck-to-pack.webp)

“Rewrote Peter Piper” was technically true. It also made me reread a tongue twister to check a single vowel. Now the little card shows **“peck” → “pack”**. I get those words by comparing the script before and after the edit.

On another pass the microphone heard **“change pack to pack.”** This time I wanted a question. The card still said *peck*, and the agent had a good guess. I typed two words to confirm it.

| What the agent heard | What I kept |
| --- | --- |
| ![The transcript says change pack to pack. The agent suggests peck to pack and waits.](media/ask-about-word.webp) | ![I type Yes, please. The toolbar shows the two different words and names the card.](media/confirm-word.webp) |

[Watch the question and the correction with sound · 21 seconds](media/just-say-yes.mp4)

I left the new reading until I press play. That lets me try a few revisions in a row without making a recording for each one. The speaker and the cue stay put. The new sentence can still take longer to say. I want to hear it against the cut before I decide whether to move anything.

*Recording notes.* I scripted the pointer and keys in the running board and fed synthesized speech through the mic. Both exchanges used live transcription and the editing agent. I synced the directions and the two generated reads to the recording and playback events. The second run reuses the same reads. [How I checked the sound and undo](../testing.md#change-one-word)

### Two first shots

> if im pointing at something in a composition, make sure the agent knows that im pointing at a child of a parent.

I opened the portrait cut on the left, then reached back into the wide one on the right. “Which shot am I pointing at, and which composition is it in?”

![The string rests on Mina listens in the wide cut. The question in the toolbar names neither the shot nor the film.](media/which-shot-question.webp)

I could see two first shots. The board called both of them `shot1`. Only the film I’d touched last gave its clips to the string. On the first try the words arrived with an empty list of things I’d pointed at. Typing gave me the same result.

I wanted to be able to reach across the board without first clicking to tell it where I was going. Now the strip carries its own address. Here that’s **Mina listens** on the **Shots** track of **Ten more minutes**. The film tells the agent which copy I mean. It doesn’t become a second selection.

![The reply identifies Mina listens as the first shot in Ten more minutes. Both timelines stay open.](media/which-shot-answer.webp)

[Watch with sound · 13 seconds](media/which-shot.mp4) · [Try the two-cut check](../testing.md#point-across-two-cuts)

The trickier case was saying “and this one” while the first direction was still being transcribed. I held the first transcript back in a test and moved to the other film. Both requests named *Mina listens*. Now each visit keeps the film it happened in, even when the answer to the previous question arrives halfway through a sentence.

I gave an explicit selection priority. Otherwise, the last strip I rested on tells the agent which film I’m working in. I can compare shots from both cuts in one question. I kept edits to one timeline at a time.

*Recording notes.* I scripted the pointer and keys and played a synthesized question into the microphone. The captions and answer came from a live run. I synced the question to the start of the recording.

### Where I landed

On the first board, “this” could mean a picture of a can of orange soda or a line of script. By the end I could point at [two words in the toolbar](#which-corner), *Top right*, and mean a decision the agent had just made.

I kept an ordinary click for myself. I can spend ten minutes moving shots around and playing them without giving a single instruction. When I press **/**, the very same click can finish a sentence. I can say “this one”, type a few words, draw an arrow and change my mind about the destination before I send.

I built the prototype over four days with the help of coding agents. I’d try an edit and record the bit that felt odd. Stepping through a recording sometimes showed me that [the edit had worked and I’d missed it](#four-seconds-later).

By [the last interaction change](https://github.com/mubarakmarafa/string-theory/pull/52) I’d merged 50 pull requests. The suite had grown to 523 offline tests. I could [check that a correction moved the same logo](../../tests/layer-placement.test.mjs) and left the loose artwork alone. I still had to watch the film to know which corner I liked.

| Where the board opens | One way I finished the pictures |
| --- | --- |
| [![Four shots fill thirteen seconds. The hug, the night exterior and three more pictures sit loose around the film.](media/quiet-edit.webp)](media/quiet-edit.webp) | [![The same board after five clicks. Nine shots fill thirty seconds, the film is marked in green and the originals are still in place.](media/nine-shots.webp)](media/nine-shots.webp) |

[Watch the five clicks with sound · 16 seconds](media/five-in-order.mp4) · [See a different order · 11 seconds](media/this-one.mp4) · [Correcting the corner · 26 seconds](media/which-corner.mp4)

I left the board on the shorter cut. If I’d finished the film, someone else’s first move would probably be to undo one of mine.

At thirteen seconds Jo has just laughed. Off to the right there’s a little sound card called **The replay**. I can bring [her laugh](../../public/music-9.mp3) back while the sisters are still hugging, or wait until Mina’s alone in the kitchen. I can try both with exactly the same words.

“Put this here.”

[Try the board](https://string-theory-psi.vercel.app) · [How to make a cut](../guide.md#make-one-cut) · [About the prototype](../../README.md) · [Back to the first mark](#drawing-a-play)
