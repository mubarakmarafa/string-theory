# A place for the string

I made five studies to see how much of the spot I could keep in view. The [running board](https://string-theory-psi.vercel.app) now has a first pass. The sketches below show where it started.

## What made it onto the board

![The running board. The project title and playback sit above the light canvas. A white coil rests in a complete circle at the bottom.](../journal/media/canvas.png)

**Decided.** I want a dark surface behind the canvas. The title, the way back and playback stay outside the work. One opening stretches from circle to pill. The strand itself reacts to my voice. The little waveforms on sound cards describe the recordings. Difference is the default ink.

**Defaults I’m trying.** On a wide desktop the canvas has a 16 px inset, a 28 px radius and a 288 px library behind its left edge. The 60 px opening leaves 18 px of canvas below it. Allowing a second row for a reply makes it grow upwards. The library takes 240 ms to reveal and the opening takes 280 ms to change shape. The stroke is 1.5× its earlier weight. These dimensions and timings are still open.

**Two ways to keep my place.** The canvas keeps a zoomed selection in reach. Closing Assets restores the previous framing unless I moved the camera myself. When I stop speaking, I can click into the latest transcript and correct a word. Escape discards the active text edit. Enter sends the plan. A correction within one timed phrase keeps its original target. If I rewrite across phrases, the board keeps the pointing times and passes along the full revised direction where the timing is uncertain.

**The pointer.** The rounded black arrow opens into a solid circle. Both SVGs are drawn in a 24 px square. The centre of the 20 px circle takes the exact place of the arrow tip. Rive drives the strand. I’m trying a spring with no bounce for the morph and returning to the arrow when a selection holds. **Tune → Surface → System Cursor** keeps the system pointer everywhere. Pan, resize and text editing already use the system cursor. Reduced motion skips the morph.

**The orbit.** I’m trying a radius of 22 px around the free pointer. The loose end trails a turn and settles into a little over half a circle. With reduced motion, the arc holds still. [Compare the two radii](../journal/README.md#a-wider-orbit). I’ve since given the loose end some inertia. My starting values in **String** are 56 for Follow Lag and 0.88 for Follow Damping. [See the same turn with each motion](../journal/README.md#catching-up).

**The ink.** The coil rests in pure white. On the canvas, Difference inverts the colour under the strand and circle together. It can disappear on middle grey. The alternative in **Tune → String → Ink** chooses black or white. Its starting values are an 18 px sample, a 46% threshold and 7% softness. Only this alternative needs to sample pictures. The artwork stays sharp.

[See the reveal and pickup in motion](../journal/README.md#watch-the-coast) · [Correcting a spoken number](../journal/README.md#one-number) · [Three strokes over the same pictures](../journal/README.md#whose-colour-is-it) · [The pointer in slow motion](../journal/README.md#a-point-you-can-see)

## The five sketches

### Leave the project outside the picture

I want to recognise the edge of the canvas. The name of the piece, the way back and the transport stay on the dark surface. The inside belongs to the material I can move. The bottom edge runs straight across. A band of canvas separates it from a circular hole punched through the card.

![A loose coil sits in a circular hole inside the light canvas](surface-rest.png)

### One opening, four widths

I want to be able to find the strand by feel. At rest I can grab anywhere in the circle. As I pick up the strand, the circle stretches sideways into a pill. It gets wider when I have a selection and wider again for speech. The controls and words live in the same opening. The ends stay round and the strip of canvas below stays intact.

![One circle widens for pickup, selection and a spoken direction. The words start at the left of the pill.](surface-punch.png)

I drew a little meter beside the words. Then I had two things moving to the same voice. The string is already the waveform. I took the bars out and gave the space to the transcript. The mic and send button stay put as the words come in.

The first sketch cut into the lower edge. That made the opening part of the frame. Keeping it inside the card gives the string a place of its own. I would try a fixed centre, 60 px height and 18 px of canvas underneath. The measurements are provisional. On release I want to see the strand travel back as the pill contracts into the circle.

### Reveal what was behind it

When I open Assets, I want to feel the left edge give way. The work stays in sight and the library is close enough to drag from. The opening follows the centre of the remaining canvas. Here it has stretched for a sentence.

![The strand ripples around the coast as I speak. The transcript sits in the pill and the library stays open.](surface-open.png)

The line around the coast is a sample of the [speech motion](../../src/voiceWave.ts) from the board. The little waveforms on the audio cards show the recordings themselves. I still want those when I'm looking for a take.

I would start with thumbnails. A contact sheet works well for choosing a picture. Similar takes are easier to compare by name and duration in a list. Switching between the two should keep the same search and the same card in reach.

![The same shot in a grid and in a compact list](surface-library.png)

### Where is the point?

I want the tip of the arrow to become the centre of a ring when I pick up the strand. I would test going back to an arrow as soon as the selection holds. The wrap tells me what I picked. The arrow tells me I can still move it.

![Three proposed states for the cursor and cutout](surface-detail.png)

The corner radius, the intermediate widths, the cursor on a held selection and the use of Rive for the morph are open questions. I would try this with a long transcript, a zoomed board, a narrow window and reduced motion before settling on any of them.
