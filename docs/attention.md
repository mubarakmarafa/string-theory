# Which card has the string?

I moved from one line of the script to the next. The string wrapped the first line, ignored the second, then came to life when I went back. I knew which card I'd clicked earlier. I couldn't tell which one the board thought I was talking about.

I kept coming back to one rule.

> A free string follows your attention. An occupied string follows your decisions.

[I separated pickup from selection](journal/README.md#when-i-just-want-to-move-a-card) after trying this. To repeat the examples below, pick up the string with **/** first. The captures show an earlier ink colour.

## Before a click

Every card casts a deeper shadow on hover. A little light follows the pointer along its edge. I kept the card itself still so that its visible bounds and its hit area agree.

With the string at home, that's the whole interaction. Pull it out with **/** and it starts tracing an open arc around whichever card I pause on. Moving on takes the loose end with me. I can pass over all eight cards without adding anything to a plan.

![A loose arc catches the top and right side of Citrus burst](attention/free-hover.png)

Voice makes this distinction useful. If I'm pointing while talking, a pause on a card helps the agent place my words. If I select Line 2 and press **/**, I can look around while I talk. My selection still owns the instruction. **Enter** sends it.

## How far can I pull?

I wanted to keep the strand responsive even when it was busy holding a selection. Here I picked Line 2 and moved up to the can. The top edge bowed about five pixels towards the picture. The opposite edge stayed put.

![The top of the loop around Line 2 bows towards First look](attention/attracted.png)

Holding **Shift** stretches the same section further. The strand gets thinner as it stretches, like a rubber band. Let go and both the shape and the stroke recover. Nothing has joined the selection yet.

![Shift pulls a thinner arc towards the picture above](attention/stretch.png)

## Draw with the ends

I tried interpolating between two outlines. Partway through, the corners slid across the card I'd already chosen. It looked as though the whole selection was changing size.

Now a Shift-click moves the opening the shorter way around to the edge facing the new card. The two tips peel back, then trace the outside of the new group in opposite directions. The [path calculation](../src/thread.ts) keeps the longest shared stretch in place. This frame catches the ends halfway up the picture.

![Two exposed tips trace the left and right edges of the shot](attention/tips.png)

The opening settles on the far side. Shift-clicking a member again draws the strand back around the remaining cards. The [box gesture](direct.md) still starts with a complete loop. The distinction is whether I am gathering cards in one sweep or reaching out from one I've already picked.

![A single enclosure around the picture and Line 2](attention/joined.png)

## Values I'm trying

I chose the relationship between hover, selection and speech. The amounts and timings are experiments. Open the sliders beside Help to tune them. Each folder starts closed and the values stay in this browser.

| Folder | What to try |
| --- | --- |
| String | Lower **Tautness** from 0.92 for more slack. **Gap** sets clearance, **Rounding** sets the corner radius and **Opening** sets the distance left between the tips. |
| Magnet | **Strength** and **Radius** govern attraction. **Displacement** starts at 6 px and Shift **Stretch** at 54 px. **Elasticity** and **Damping** govern the return. Set **Thinning** to zero for a constant stroke. |
| Wrapping | **Retract** starts at 100 ms and **Draw** at 185 ms. Higher **Ease** moves the tips faster at the start of each pass. |
| Hover | **Delay** and **Release** control how long the free string waits in milliseconds. **Coverage** sets how much of the perimeter it tries to trace. |

![Tautness at zero makes the slack between corners easy to see](attention/slack.png)

The [spring motion](../src/magnet.ts) only affects the rendered path. The agent reads the selected IDs. With reduced motion, the board skips the magnetic stretch and shows the new outline immediately.

## One strand on the board

I clicked Line 2, held Shift and reached diagonally towards Citrus burst. One purple line followed my hand and another stayed behind. Pressing Shift had made the browser show its keyboard focus outline around a card I had clicked. It was almost exactly the same colour and size as the strand.

The board now remembers how focus reached the card. Only the string moves when I hold Shift after a click. Tabbing back to the card still gives me a visible keyboard focus indicator.

![One strand stretching from Line 2 towards Citrus burst](attention/diagonal.png)

I also put the [dotted connection experiment](movement.md) aside. I want to revisit how the dots line up between cards. The grid stays visible. A drag from a shot to a line still records both names and their order, and I can still correct the destination.

**Tune → Surface → Dot Links** brings the paths back, even halfway through a plan. I left the intensity slider there for another pass. The switch starts off, remembers the setting in this browser and returns to off with **Reset tuning**.

![The Surface folder with Dot Links turned off](attention/surface.png)
