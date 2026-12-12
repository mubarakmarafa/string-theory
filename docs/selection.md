# One outline for several things

This was the first pass at grouping. In the [next iteration](direct.md) I removed the extra button and let the string do the selecting.

I clicked the can and Shift-clicked the line below it. The first click opened a menu over the very thing I wanted to select next. When I tried the same gesture with the string out, I got two little name tags. I already knew their names. I wanted to see what I had gathered.

![One strand around two shots and the line under the second one](selection/corner.png)

Holding Shift now moves the menu out of the way. Let go without selecting anything and it comes back. A click still opens the controls for one card. A Shift-click adds or removes a member. Once I have a group I can move it, press **S** or click **Use selection**. I can also start with the string out and build the group as I go.

![The same three cards carried into a plan without a label on any of them](selection/carry.png)

## Finding the edge

Two neighbouring cards share a boundary. Adding a third below one of them leaves an inside corner. A rectangle around all three would also claim the empty space under the other card. I want to keep that space available.

The [outline](../src/contour.ts) starts with a little clearance around each face. It joins facing edges, finds narrow routes around other cards and rounds the turns of the outside path. A small opening travels along it so the two ends are still visible. The same strand can travel home.

![The strand takes a detour above the middle shot](selection/around.png)

If cards overlap or block a passage, the outline can be ambiguous. The actual selection is exact. A group carries the IDs of the chosen cards in click order. The agent reads their names. With no spoken instruction, the only available action for a group alone is to ask what to do. Pressing Enter remains the moment the plan goes out.

## Two gestures with different meanings

Shift-click says “these.” A drag with the string from one card to another says “use this with that.” The [moving dots](movement.md) still show the direction of a link.

![Dots between the can and the third line, with the cards clear of tags](selection/connection.png)

I removed the floating labels. Rest over a card after talking to see the words attached to that visit in the bottom bar. When a link lands in a gap, the readback below the work names the tentative match. Here the string stayed on Line 2.

![The tentative destination and correction instruction in the bottom bar](selection/wrong-result.png)

Drag from Line 2 to Line 3. The first edit rolls back, the dots move and I can send the corrected plan. These frames use the live agent.

![The new row of dots ends at Line 3](selection/recovery.png)

## Tuning the feel

The sliders button beside Help opens DialKit. The editor starts closed and each section starts folded. Local values and saved versions survive a refresh in the same browser on the same site. **New version** gives me another variation to try. **Copy prompt** lets me share my settings. **Reset tuning** restores the starting values.

![The three folders when the editor first opens](selection/tuning.png)

- **Orb** changes the resting stroke between Coil, Loop and Orbit, with a size and speed control.
- **String** changes stroke weight, tail length, pace, clearance, corner radius, voice movement and light.
- **Surface** changes card rounding, paper colour and the strength of the dots and links.

![The circular Orbit variation in the white disc](selection/orb.png)

![Adjusting clearance with the string out](selection/tuning-string.png)

The group gesture and clear card faces are decisions. The starting coil, five-pixel clearance, 19-pixel rounding, travelling opening and temporary keyboard bindings are defaults to try. Tuning stays local. It leaves the source and everyone else's board alone.
