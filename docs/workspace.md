# A card I can step into

*This entry records the two-level experiment. I’ve since put the preview and its tracks on [one surface](journal/README.md#one-surface-two-ways-to-listen). Press **⌘I** or **Ctrl+I** on a composition to fold or unfold it.*

I was looking at four shots and four lines of copy. The button in the corner said **Play ad**. It took a moment to realise I was already inside a single ad. Where would I put a second version?

I gave the ad a card of its own. I can play it, put another version beside it and listen to them in turn. Double-clicking the picture or pressing **Enter** with the card selected takes me inside. **Space** lets me [look at the back](journal/README.md#where-does-space-take-me) first. The breadcrumb takes me back. If I opened the library and made the canvas narrower, the workspace fits the cards to the space I have left.

![The original summer spot beside a shorter cut, each with its own play control](workspace/versions.png)

## Keep the workspace useful

I wanted the freedom to think at either level. I can put a brief between two cuts, draft a voice line or point at a shot and ask for a warmer version. The string, the inspector and the camera work the same way inside an asset.

**New asset** takes a name and an optional description. Sometimes I just want to keep a place for an idea. I can leave the card empty. With live tools available, **Draft with agent** assembles a first cut from the brief.

![The creation dialog with a description and two ways to begin](workspace/brief.png)

## The edge of the edit

Moving a shot around used to tell me very little. I could cover a heading and the ad kept playing in its original order. I made each heading part of a section. A section owns its name, metadata and members. Drag the heading and everything comes with it. Double-click the name to change it.

![Shots and Voiceover each hold their own cards, counts and controls](workspace/sections.png)

Dragging within **Shots** changes the cut. Pull a shot out and its duration comes off the clock. If that shot was the only one using a particular read, the read goes with it. Bringing the shot back restores the pair. A shared line keeps playing wherever it is still needed.

I called this **Set aside** and used hover to show which read would come along. I tried putting one above the edit and the other below it. The camera zoomed so far out that the words became hard to read. I put the pair beside the two rows.

![A seven-second shot and its read set aside while the shorter edit remains playable](workspace/aside.png)

I’ve since [changed what goes into a composition](journal/README.md#what-am-i-removing). A shot brought in from the sheet keeps its original there. **Remove** takes out that use. **Move to canvas** is for the case above, where there’s no original outside the edit.

While I was dragging a shot back in, the picture in my hand covered the very line I was aiming for. I made the other cards slide apart to show the proposed slot. That exposed a different problem. Moving the pointer six pixels across a slot boundary could make the shot jump over two hundred. Now the opening moves independently, and the picture stays under the exact spot where I picked it up. The clock previews the change. **Esc** cancels the drag.

![A lifted shot and a numbered space between two pictures for the drop](workspace/insert.png)

The distinction between placement and playback matters for the agent too. When I ask it to line up two voice cards under their shots, the edit needs those reads back in the right playback slots. The first attempt got the coordinates roughly right and left the lines silent. The director now checks each assignment and puts the reads into the section. If a line has two possible homes it asks which one I mean.

## Borrow one piece or the whole cut

I can open **Assets** from any board. Dragging a shot onto open space gives me a copy I can change. Dragging it straight into **Shots** makes it part of the cut. A click takes the shorter route into the matching section when there is one.

I added a read, pressed **Esc** to get back to the board and lost the selection I wanted to speak about. Now the first **Esc** clears any search or filter. With the library unfiltered it closes the drawer and leaves the new card selected, ready for **V**.

![The asset library open in a second composition with borrowed material](workspace/reuse.png)

I kept whole assets linked. If I put an opening sequence into another cut, I want to be able to fix the opening once. Both cards point to the same board. Its new duration travels back up to every composition that uses it. The library prevents a link that would lead back to the board I'm editing. Removing the last card from the workspace still leaves the asset available in the library.

This led to an interesting undo case. I created an ending, used it inside another board, then undid the link and the creation in two different places. Redoing the link needs the contents of that ending, even though its original card is gone. History now holds onto that source until it can restore the link. Redoing the original card keeps any edits made through the link.

## What I settled on and what I'm still trying

- **Decisions.** The workspace is a working canvas. Each finished piece is playable there and opens into its own board. Sections define the edit. The space around them holds experiments. The same library is available throughout.
- **Defaults to test.** Individual items copy, whole assets link. A new asset starts with empty Shots and Voiceover sections. Music can be added when needed. Each role has one section with up to four cards per row. Setting a picture aside takes an exclusive read with it. A voice-only asset gets eight seconds per read. These choices are provisional.
- **Deliberate limits.** Footage, two instrumental beds and the original readings are prepared. The agent can make a new arrangement and write narration. Playback runs from that arrangement in the browser. There's no render queue, export, shared account or live video generation. Notes and imported text stay beside the performance.
- **Local state.** Each site keeps its own workspace in browser storage. A refresh opens the outer board. Undo history and view positions last for the open tab. Clearing the site's storage removes the saved work.

## What I checked

A live brief asked for three silent five-second shots. The first cut had no music or speech, yet I could hear the original location sound. The draft now has an explicit source mute. I repeated the same brief, reloaded and checked all three shot previews and both complete players. They were silent for the full cut.

I made a voice-only board, put it beside a music-only board and linked them into a 38-second piece. When I used the old **Space** shortcut to enter the third card right after making it, I sometimes came back to find it offscreen. Fitting it before the next keystroke fixed the return trip in Chromium and WebKit.

I also replayed [thirteen editing sessions](creative-workflows.md) inside the new structure. Those checks use saved decisions and audio to isolate how the board interprets a plan. The [workspace browser test](../tests/workspace.mjs) covers a blank cut, individual copies, nested playback, circular links, independent undo and reload.
