# The selection is the string

*This was the point where I tried making every selection a prompt. [A later pass](journal/README.md#following-a-slow-hand) gave the string its own tool. Today I drag to select, press **/** and drag to draw.*

I kept clicking a card, then telling the board to use the thing I had just clicked. The [first pass at grouping](selection.md) made that extra step particularly obvious. The string already knew which cards I meant. I took the button away.

![The string around First look, with its local menu open and Voice ready below](direct/single-selected.png)

I can still move the card or change its voiceover in the menu. Pressing **V** starts listening to the selection. I can move the pointer out of the way before I speak. The board remembers what I picked, even if the pointer happens to be over another picture when recording begins.

![Two selected script lines share one moving edge while the microphone is on](direct/group-listening.png)

## A box that changes shape

I kept leaving little strokes in empty space when all I wanted was to gather a couple of shots. Now I can drag from a gap in the board, even in the middle of a spoken instruction.

![The strand stretched across two shots during a drag](direct/marquee.png)

The box tells me where my hand went. When I let go, I want to see exactly what I caught. The board checks which card faces the box touched. The [moving strand](../src/thread.ts) then matches points along the box to points around the outside of those cards. Keeping the full length visible through the turn makes it easier to follow the change.

![The same strand following the outside edges of the two shots on release](direct/marquee-selection.png)

**Shift** adds to the selection. A fresh box can replace a silent selection. If I have already spoken about the first pair, the board keeps those words with the pair so I can point somewhere else and give a second instruction. Only **Enter** sends the plan.

## Drawing on purpose

![A hand-drawn loop around the can with the pencil active](direct/annotation.png)

I kept drawing for the cases where the shape matters. With the pencil active, a stroke across two cards stays a stroke. For a directed link I can still press **S** and drag between the cards. The dots carry that connection.

### What I'm trying

I settled on selection as the starting point and an explicit gesture for drawing. The shortcuts are provisional. For this pass **A** toggles the pencil, so several marks take one keypress to start and one to finish. **Esc** also exits the pencil. I'm trying a four-pixel drag threshold and a quarter-second transition from box to outline. The question for the next pass is whether I remember to put the pencil away after a single mark.

The screenshots come from the running board with controlled microphone input. I also tested a recorded spoken direction through live transcription, the agent and spoken confirmation.
