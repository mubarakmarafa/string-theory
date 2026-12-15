# How I check an edit

I use the same project twice. On the prepared board I can predict which shot should be under the playhead, which voice should be audible and what an undo should restore. In a live session I can check whether the agent actually understands the direction.

## Local checks

Install dependencies with `npm ci` on Node 22.22 or later. Run `npm test` for the offline suite and `npm run build` for TypeScript and the production bundle. The browser exercises use a running dev server. Start it with `npm run dev`, then in a second terminal run the following.

```sh
npx playwright install chromium webkit
npm run check:browser
node tests/campaign.mjs
BROWSER=webkit node tests/written-history.mjs
```

The table links to individual exercises. Run one with `node tests/track-input.mjs`, for example. Use `BROWSER=webkit` on a script that imports both browser engines. The default checks use prepared material, controlled responses and test microphones. A passing script tells me that the edit worked for that input. It can’t tell me whether the voice sounded convincing.

| What to try | Browser checks | What to watch |
| --- | --- | --- |
| Find an interaction | [studio](../tests/studio.mjs) · [board-keys](../tests/board-keys.mjs) · [tuning](../tests/tuning.mjs) | Pick up the string, open Help from the keyboard and adjust a value in a closed group. |
| Work on one surface | [workspace](../tests/workspace.mjs) · [workspace-authoring](../tests/workspace-authoring.mjs) · [campaign](../tests/campaign.mjs) | Start blank, borrow shots, fold a composition, edit another, restore an import and play three cuts. Measure the centre during a fold. |
| Keep two cuts open | [parallel films](../tests/parallel-films.mjs) · [board pressure](../tests/board-pressure.mjs) · [layout](../tests/card-layout.test.mjs) | Compare playheads, copy across cuts and check the gaps while the hand is moving. |
| Move between the sheet and a drawer | [canvas](../tests/canvas.mjs) · [canvas-frame](../tests/canvas-frame.mjs) · [surface-library](../tests/surface-library.mjs) | Pan, resize, reveal Assets, switch to list view and place an auditioned item. |
| Borrow a reference | [drawer-strand](../tests/drawer-strand.mjs) | Keep a clip selected, scroll an asset, then point to the words, thumbnail, reply and edit in a log entry. Check all four edges of the rendered strand and the IDs in the outgoing request. |
| Make room for controls | [card-expansion](../tests/card-expansion.mjs) · [card geometry](../tests/card-room.test.mjs) | Press **⌘I** or **Ctrl+I**, pan, zoom, move a neighbour, then keep or discard the draft. Reverse the motion halfway through a fold. Repeat with a clip on a track. |
| Select or draw | [marquee](../tests/marquee.mjs) · [selection](../tests/selection.mjs) · [wrap](../tests/wrap.mjs) · [attention](../tests/attention.mjs) | Compare a reverse selection box with a drawn rectangle. Check which names survive Shift-click, hover, enclosure and a close miss. |
| Read the strand | [ink](../tests/ink.mjs) · [pointer](../tests/pointer.mjs) · [shimmer](../tests/shimmer.mjs) · [aperture](../tests/aperture.mjs) · [voice-wave](../tests/voice-wave.mjs) | Measure the rendered ink, the pointer silhouettes and the pulse with a test tone. Check the shelf during a transition. |
| Send or cancel | [string-key](../tests/string-key.mjs) · [select-voice](../tests/select-voice.mjs) · [pointing](../tests/pointing.mjs) · [microphone](../tests/microphone.mjs) | Release a held slash, interrupt a take, switch tabs and simulate permission arriving after cancellation. |
| Talk through an edit | [live-audio](../tests/live-audio.mjs) · [live-voice](../tests/live-voice.mjs) · [sound-adjustments](../tests/sound-adjustments.mjs) | Exercise the audio worklet, interruption and switching between captions and spoken replies. Ordinary dictation should never request a voice session. |
| Correct an edit | [written-history](../tests/written-history.mjs) · [written-reflow](../tests/written-reflow.mjs) · [retarget](../tests/retarget.mjs) | Quote a thumbnail, correct a direction, retry a failure and undo one action. Move the tip of an uncertain link while the row stays put. |
| Expand a card | [inspector](../tests/inspector.mjs) · [inspector-voice](../tests/inspector-voice.mjs) · [cut-player](../tests/cut-player.mjs) · [canvas-video](../tests/canvas-video.mjs) | Try a new slider, join two shots, check a sound transition, cancel a draft and play the result on the board. |
| Follow the playhead | [playback](../tests/playback.mjs) · [track-input](../tests/track-input.mjs) · [continuous-voice](../tests/continuous-voice.mjs) · [switch](../tests/switch.mjs) | Scrub to a frame, adjust a read by 100 ms and let one voice continue across two cuts. Exercise playback without WebGPU. |
| Listen for a change | [music-mix](../tests/music-mix.mjs) · [voice-playback](../tests/voice-playback.mjs) | Measure the level under speech and between lines. Recover from a late or long recording. |
| Check the result | [graphics](../tests/graphics.mjs) · [versions](../tests/versions.mjs) · [review-download](../tests/review-download.mjs) | Place an overlay, reframe a linked size and decode the files saved from the wide and portrait edits. |

## Hands, words and timing

Run the following against a fresh dinner board. The first two also run with `BROWSER=webkit`. In WebKit the last exercise covers arrows and typing. The microphone exercises use Chromium.

```sh
node tests/timeline-drop.mjs
node tests/space-play.mjs
node tests/gesture-order.mjs
node tests/paper-spots.mjs
```

| Gesture | What I look for |
| --- | --- |
| Drag **The hug** between the second and third shots | The film changes from 13 to 15.5 seconds before release. Move one pixel and the gap stays put. Esc restores four shots. Drop it on a second pass and compare the position and width with the preview. Undo leaves the original on the board. |
| Hover, then Tab to another shot | Only one name shows. **Space** plays the selected shot up to the cut and pauses or resumes a loose recording. **⌘I** or **Ctrl+I** shows the controls. Try typing a space in a note. |
| Pick five clips, then ask for them in order | The film has nine shots and ends at 30 seconds. Repeat with clicks during speech, starting at **Play it back**, then **The hug**, then **After dark**. Sorting by position or by ID would produce the wrong ending. |
| Say “Move this clip right here” | Point at **After dark**, pause on the right, then move to the left in silence. Change zoom before sending. Check the clip’s centre in board coordinates and the actual green outline on screen. |

The two direction tests supply timed transcripts and run locally by default. On an unlocked development server, set `LIVE=1` on either command to send the same gestures and words to the editing agent. This uses paid calls. For the [five picks](journal/media/five-in-order.mp4), [three clicks during speech](journal/media/this-one.mp4) and [two pauses](journal/media/right-here.mp4) I also ran synthesized microphone audio through live transcription.

[Track input](../tests/track-input.mjs) checks both occurrences of the same read. [Writing and pointing](../tests/written-pointing.mjs) checks two selected sources and an arrow into a folded portrait cut. In a separate live pass “Use this and this one. Add them here.” put **After dark** and **Play it back** in **The second laugh**, taking it from 6 to 11.5 seconds.

## Move a take beside an open film

Run `node tests/loose-voice.mjs` and `BROWSER=webkit node tests/loose-voice.mjs`. The [browser exercise](../tests/loose-voice.mjs) creates a loose line with the writing tool and uses prepared audio for playback.

Play the line. Nudge the card, skim the title of **Ten more minutes**, pan, then pull the card up and left. Compare the last drag frame, the settled card and the saved coordinates in board units. Playback should continue across the nudge. Both voice clips in the film should survive every move. Try undo, redo and a fold cycle.

I could reproduce a drop on the title adding a voice to the film. I also reproduced a long jump back by injecting a release at the original pickup point. The screen recording alone couldn’t tell me what coordinates the browser sent. The test runs ordinary drags first, then injects that case separately.

For a deliberate edit, drag onto the picture and press **Esc**. Then drop on the voice row. Only the second gesture should add a strip. Undo should leave the loose take where it was. [See the two drops](journal/README.md#how-far-do-i-have-to-pull)

## Change one word

Run `node tests/voice-revision.mjs` and `BROWSER=webkit node tests/voice-revision.mjs`. The [browser exercise](../tests/voice-revision.mjs) opens a loose voice line beside a nine-shot film. Pause on **Play it back** and point at **Peter Piper**. Chromium uses a mic with a prepared transcript. WebKit types. Both use the real edit tool with a fixed decision and two local recordings of different lengths. Play, edit, play, undo, play, redo and play again. The durations must alternate with only two requests for audio.

The [tool tests](../tests/voice-revision.test.mjs) use 20.58 seconds in the edit, 1.83 seconds into the picture. They check a deliberate selection, a paused frame, a shared read, a source and instance with the same name, an alternate wording and a recorded performance. A missing or repeated phrase leaves the board untouched. The [log test](../tests/convo-log.test.mjs) checks which words can be pointed at in a follow-up.

For the [live pass](journal/media/peck-to-pack.mp4) I used the ruler’s nearest tenth, 20.6 seconds. I extracted the two reads from the finished clip and transcribed them separately without supplying the script. The first came back with “a peck of pickled peppers” and the second with “a pack of pickled peppers.” On a [separate pass](journal/media/just-say-yes.mp4) the mic heard “pack” twice. The agent waited for confirmation. I typed “Yes, please.” Only the original voice card changed.

## Perform the same words twice

Run `node tests/retake.mjs` and `BROWSER=webkit node tests/retake.mjs`. The [browser exercise](../tests/retake.mjs) uses a tone for the mic, intercepts every studio request and feeds prepared audio back to the real player. Deny permission, send silence, cancel during conversion and end dictation before a delayed agent decision. A late result must leave the mic off. Retry a failed conversion with the same bytes. Keep one take, undo it from the log, redo it and resume the edit after a reload. Switch back to the original in the inspector, then play the saved performance in the film.

The [recorder](../tests/take-recorder.test.mjs), [conversion](../tests/take-conversion.test.mjs), [agent](../tests/perform-take.test.mjs), [comparison](../tests/retake.test.mjs) and [media](../tests/performance-media.test.mjs) tests run with `npm test`. They check the 30-second limit, the selected voice, exact targeting when a source and instance share a name, duration after trims and the source used for export.

For the [live recording](journal/media/perform-the-line.mp4) I sent “Let me do this one. I want to perform it myself.” while pointing at **Mina · Three hours**. An alternate reading of “Jo, you said that three hours ago” went through the new recorder. A local transcription check recovered the same words on all three playbacks, spelling Jo as Joe. The conversion took about 2.3 seconds from **Send take** to the comparison.

In a separate live run I saved the 13-second review, decoded its audio and aligned it against each candidate. The converted line matched at 3.80 seconds, alongside the original first line at 0.55 seconds. I also tested a loose read of **Mina · Sunday**. These checks use synthetic inputs. A listening pass with a real microphone is still useful for judging the delivery.

## Open a preview and turn back

Open *The hug* from the corner of its card and tap **Esc** before the picture fills the window. It should turn around where it is. Open it again and press **Space** straight away. The first moving frame should appear as soon as the clock advances.

[Preview motion](../tests/preview-motion.mjs) checks the origin, proportions and return of a clip, a linked portrait cut, a graphic, a voice, a sound and an imported portrait photo. It resizes the window mid-session, interrupts an opening and repeats a preview with reduced motion. [Media playback](../tests/media-preview.mjs) checks immediate play, scrubbing, resuming from a frame and keyboard focus after closing.

## Zoom out during an edit

[Zoom the composition](../tests/composition-detail.mjs) checks the button bounds on a wide cut and a folded portrait version, down to 15%. At 44% the default fade is halfway through. At 36% a drag where Download used to be should reach the card. Tab to the same control and it should become visible. Start playback, zoom in and pause. Switch **Level Of Detail** off and on without moving the playhead or the first shot.

[Tuning](../tests/tuning.mjs) checks that the choice and the start of the fade survive a reload and that Reset restores the defaults. [Download](../tests/review-download.mjs) starts a save, zooms out and cancels from the header. [Overlay](../tests/overlay.mjs) puts a wordmark at the bottom of a portrait film. Play moves up, leaving space for the preview button beside it.

## Twenty-five things selected

[The spoken test](journal/media/all-of-them.mp4) starts with Select All. “Put the voice clips in a row, then the loose clips in another. Line up my notes too, and keep the compositions together on the right.”

On the earlier build, a live attempt shifted two compositions 1,100 pixels to the right and left the rest where it was. I also kept a failed exchange in which the agent asked for smaller edits. I tried the full instruction and the follow-up “No, do them all.” against that exchange. Both live attempts now put the same sixteen free cards in five groups. Three reads, five clips and three notes each get a row. The two films share a column. Two graphics and a sound stay together. Nine items already belong to tracks and stay there.

The [layout cases](../tests/arrange.test.mjs) check the underlying geometry. [Arrange the board](../tests/arrange-board.mjs) checks actual positions after motion, opens all five edits in the log and undoes the whole arrangement. Run it again with reduced motion to see the same result without waiting through a checklist. The test exercises both settings.

### One direction, different kinds of work

These are live trials with the launch board. Each starts from a fresh copy. The descriptions below identify the intended outcome even if the model chooses different wording.

| Direction | What I saw |
| --- | --- |
| Make Evening Edit from **After dark** and **Play it back**. Place the wordmark over just the second shot. Make a linked square cut. | [One plan and three completed steps](journal/media/making-an-edit.mp4). The 5.5 s cut starts with 3.25 s of the window. The graphic is attached only to the last 2.25 s. The new 1:1 version shares the cut. |
| Put the logo at bottom right for the last two seconds of **both** films. | The wide original got a layer from 11 to 13 s. The independent portrait film got one from 4 to 6 s. Both kept their durations. |
| Set the original **After dark** to warmth 20. Join it to **Play it back** with the second sound half a second early. | The source kept its new warmth. The new clip had the two sources in order and an audio offset of −0.5 s. |
| Put the wordmark “in the corner” at the end of a folded film. Point at the resulting action and ask for bottom right, a little bigger. | [The first edit chose top right](journal/media/which-corner.mp4). The correction moved the same layer from 93%, 8% to 93%, 92%, set size to 115% and kept the final two seconds. The loose original stayed on the board. |

That last direction is deliberately ambiguous. If the first edit already lands in the corner you wanted, try asking for the other corner. The important part is being able to correct the particular placement by pointing at its description.

The following exercises use controlled replies so they can test timing and failure reliably.

- [Working through a plan](../tests/work-plan.test.mjs) checks that later steps can see new IDs, that a mixed reply cannot silently drop a destination and that aborting or failing a step publishes none of the draft. A retry that still exceeds the limit leaves the original untouched.
- [Working beside a plan](../tests/plan-feedback.mjs) holds a step open. Drag a different card, pan, then use **Show** to find the finished work. Refer to the direction and the action in turn. Undo the plan. The separate drag must survive.
- [Where the graphic goes](../tests/layer-placement.test.mjs) checks a reference to a folded film, a newer selection, a stale reference and an undone placement. [What a clip belongs to](../tests/clip-references.test.mjs) distinguishes actual uses from copies with the same name or picture.

## Two questions for the same screen

I ran two independent visual reviews, each with a baseline and one polish pass. Reviewers saw the same states at 1440 × 900 and 1160 × 760 and motion at the wider size. These were design judgements by AI reviewers, separate from the automated checks and the live attempts.

| Question | Baseline | After one pass | What changed |
| --- | --- | --- | --- |
| Can I see the work first and find the right control when I want it? | 8.0/10 | 8.3/10 | The preview target grew at Fit. Controls wait for the picture to clear them. The mic stays visible as the toolbar contracts. |
| Can I tell what the agent understood, follow it and correct the result? | 7.5/10 | 8.3/10 | Long steps wrap clear of Cancel. Keep appears after the cards settle. The result stays marked when I point to the words describing it. |

[Preview different kinds of media](../tests/media-preview.mjs) opens a shot, a voice, a sound, both films, artwork, a photo and a joined clip. Check Space, scrubbing, focus on return and the camera position. [Watch the manual sequence](journal/media/find-the-controls.mp4). The editor stays on the canvas. Only the viewer covers the board.

I stopped after the main problems were resolved. At high zoom-out the preview control still gets small. A fast arrangement can finish before I read the individual steps. **Show all 5 edits** in the log lets me read them afterwards.

## Two cuts in reach

Start on the launch board in a fresh browser context. The [recording](journal/media/side-by-side.mp4) uses the prepared pictures. These checks exercise the editor without a paid call.

1. Select **The second laugh** and press **⌘I** or **Ctrl+I**. Both timelines should be visible. Scrub each to a different time. Start the wide cut, then fold and reopen the portrait one. The wide cut keeps playing.
2. Pull the portrait header towards **Ten more minutes**. The shots between them should give way. Lifted cards can pass over another card. Neighbours underneath should stay clear of one another. Undo, then redo. Compare positions in board units so the camera can’t disguise a shift.
3. Drag **The long table**, the last wide shot, to the start of the portrait timeline. Four shots should remain in the source. The portrait cut should gain one shot and 2.5 seconds. Switch focus and undo. Start a second copy and press **Esc** before dropping. Both timelines should match their starting order.
4. Drop a loose shot on the other preview while its neighbour has focus. Check that the original stays on the board. Try a linked size of the same cut. The two views share one timeline, so dragging a strip between them should say **Same timeline** and leave the count alone.
5. Set a zoom by hand, move a card and undo a colour edit. The camera should stay put. Press **F**, then drag a composition into a row near the edge. After release, the displaced cards should fit above the tools.

```sh
node --experimental-strip-types --test tests/card-layout.test.mjs tests/parallel-films.test.mjs
node tests/parallel-films.mjs
node tests/board-pressure.mjs
BROWSER=webkit node tests/parallel-films.mjs
BROWSER=webkit node tests/board-pressure.mjs
```

The [layout test](../tests/card-layout.test.mjs) checks all eight combinations of three folded or expanded films in both timeline views. During a fold, each pair should keep at least one separating edge from start to finish. The [browser test](../tests/board-pressure.mjs) samples the neighbours at 65 points during a drag. A still taken after release passed even when the moving pictures crossed.

I also tried correcting a voice pairing, undoing it and immediately pressing **/**. The row was still moving when I started to draw. [Retarget](../tests/retarget.mjs) checks that the next line lands on the voice I aimed at. [Written pointing](../tests/written-pointing.mjs) checks that the resulting edit stays clear of the pad and the summary when a drawer opens.

## Point across two cuts

1. Open **The second laugh** alongside **Ten more minutes**. Leave the portrait cut active. Press **/** and rest the string on the first shot of the wide cut. Ask “Which shot am I pointing at, and which composition is it in?” Send with **/**. The [recorded answer](journal/media/which-shot.mp4) identifies **Mina listens** in **Ten more minutes**.
2. Ask for a little warmth there. Do the same on the first shot in the portrait cut, **Press and hold**. Undo once. Only the second change should disappear. Both cuts should stay open and the loose cards should keep their positions.
3. Try **Enter** between directions. Start pointing at the second cut before the first transcript returns. Each take should still reach its own shot. I also checked the opposite case by keeping my hand still across Enter.

The [browser check](../tests/track-parent.mjs) uses controlled transcripts in Chromium and typing in WebKit. It checks the saved films and the exact targets sent with the words. The [unit checks](../tests/track-parent.test.mjs) cover arrows, linked sources, a nested cut, a graphic and two films with the same local shot number.

```sh
node --test tests/track-parent.test.mjs
node tests/track-parent.mjs
BROWSER=webkit node tests/track-parent.mjs
```

In a separate live run I placed a copy of **Mina · Sunday** in the voice track and asked to change Sunday to Monday. The timeline read changed. The original on the canvas still started with Sunday.

## Two shots and a destination

The [journal](journal/README.md#put-them-in-here) follows the same two clips through three edits. For a repeatable pass I use prepared input and the real editing tools. These checks don’t need live keys.

```sh
node tests/assembly.mjs
node tests/written-pointing.mjs
BROWSER=webkit node tests/written-pointing.mjs
node tests/written-reflow.mjs
```

| Gesture | What would count as a miss |
| --- | --- |
| [Point at two shots and a folded card](../tests/assembly.mjs) | A third shot, a new composition, swapped pictures or a change to the film already open. Play across 2.25 seconds, undo in the log, redo and open the two-shot timeline. |
| [Click and draw halfway through a sentence](../tests/written-pointing.mjs) | The pad loses focus, a hover changes the selection, the arrow replaces the group or the reply covers the result. Repeat with a pause before the first letter. |
| [Build out an open film](../tests/written-reflow.mjs) | A read, cue or graphic loses its timing or source. Try 1440 × 900, 1280 × 800 and 1152 × 720. Undo just the graphic. |
| [Dismiss the summary immediately](../tests/canvas-video.mjs) | A joined clip stays off screen, can’t be played or won’t move during playback. |

The [assembly checks](../tests/assembly.test.mjs) also cover an existing sequence, a linked size and a circular reference. The [instance checks](../tests/instances.test.mjs) remove a source while its edit is folded and reuse the old ID. The next removal must preserve the only remaining take. The [camera checks](../tests/result-view.test.mjs) vary sheet size, zoom, drawers and the position of the reply.

## Three directions on one mic

For the [spoken edit](journal/README.md#three-directions-one-breath), select **Alder wordmark** and **The second laugh** together. Leave **Ten more minutes** open beside them.

| Speak, then press | What I check |
| --- | --- |
| “Put this logo on this composition, top left, for the last two seconds.” **Enter** | The mic stays red. The six-second film shows the logo at five seconds. The source stays on the sheet. |
| “Actually, move it to the bottom right.” **Enter** | I can begin before the first answer. The same layer moves. Its time range survives. |
| “Make it smaller, about half size.” **/** | The mic stops immediately. The last edit runs after the move. One layer remains, at 50% size. Undo the resize to get the larger mark in the bottom right. |

In the [recorded run](journal/media/see-it-land.mp4), the folded film picked up three checks. Each time, the dots moved around the film while the loose wordmark stayed still. I checked the saved composition after the last direction. The one layer was anchored to the end for two seconds at 50% size. In [another take](journal/media/a-question.webp), I was pointing at the score note on the last line. The agent asked which object to resize. A question should leave both objects alone and produce no check or ripple.

I repeated this with **After dark** and the open film. I asked for an inset in the top right for three seconds, then full frame at half opacity, then only two seconds. The original mix and running time stayed put. I also imported a transparent image and placed it at the lower left on the folded portrait. The playback control should leave that corner free.

For a [linked version](../tests/layer-placement.test.mjs), start with a window at 60% size in the square cut and 100% in the wide one. Move the square’s window and lower its opacity to 65%. Only the square should move. Both should pick up the opacity change and keep their own size. Repeat with either cut open, a different film open and everything folded.

For a repeatable check without paid calls, run these separately.

| Exercise | What would count as a miss |
| --- | --- |
| [Continuous dictation](../tests/continuous-dictation.mjs) | The second direction waits to record, reaches the editor before the first response, inherits a previous hover or undoes a committed edit on Escape. The test holds two responses and checks all four log entries. |
| [Follow a direction](../tests/turn-feedback.mjs) | The toolbar loses the words, a cancelled direction stays in the log, the wrong card lights up or an undo looks like a fresh edit. Switch to reduced motion mid-session. |
| [Keyboard and toolbar](../tests/string-key.mjs) | The send arrow stops the mic, a quiet Finish submits twice, or a late permission grant starts recording after cancellation. |
| [Place, play and remove](../tests/overlay.mjs) | The film opens itself, Play hides the logo, the inset fails to pause with the underlying shot or a source disappears. |
| [Decode the download](../tests/review-layers.mjs) | The moving picture freezes, misses its internal cut, covers the layer above it or disagrees with the preview. |

The last four run in Chromium and with `BROWSER=webkit`. Run `node tests/turn-feedback.mjs` and `BROWSER=webkit node tests/turn-feedback.mjs` to compare both engines. Use `node tests/shimmer.mjs` to check the light on a browser with WebGPU. The [written exchange](../tests/written-history.mjs) checks that a question and a failed request each have their own symbol and neither gets a check.

The [recording tests](../tests/microphone.test.mjs) cover slow captions, a lost device, silence and cancellation. [Layer placement](../tests/layer-placement.test.mjs) uses a film whose internal layer and loose original share the same ID. The next turn must resolve both the owner and the layer.

## Find the new card

Run [the addition check](../tests/follow-additions.mjs) with `node tests/follow-additions.mjs`. Chromium uses a synthetic microphone, scripted transcripts and the board’s writing tool. The first note lands beyond the left edge during a stroke. Hold past the length of the ripple. On release, the view should find the note above the listening controls and the ripple should start there. Pan away. The check should still be readable four seconds after the edit, and closing the mic should leave the view alone.

The next two notes arrive close together. Both should be saved while the first check is up. Each note gets its own turn in view. Undo and redo should stay quiet.

For a different way in, run [the draft check](../tests/workspace-authoring.mjs) with `node tests/workspace-authoring.mjs` and `BROWSER=webkit node tests/workspace-authoring.mjs`. **Add → Composition → Draft with agent** should leave the film above its confirmation with the board tools still available. Cancel, retry and undo from **Convo log**. Only the saved draft earns a check.

For a group, zoom in and pan away from the film. Ask for 9:16, 1:1 and 4:5 versions together. All three should fit above the controls and clear of the writing pad. The original should stay quiet. One undo should remove all three.

## Follow the loose end

Turn **Tune → String Demo** on. Try changing **Lag** between two passes of the pointer, then close Tune and select a card. The string should still follow. Press **Esc** to put it away. Run [the demo check](../tests/string-demo.mjs) with `node tests/string-demo.mjs` and again with `BROWSER=webkit`. It checks the painted line, a late microphone permission grant, a locked board and which settings survive a refresh.

Now press **/**. Draw an arrow from **After dark** to **Play it back**. Zoom in over the ring, scroll sideways, then click the percentage to fit. Check both ends of the arrow. [The zoom check](../tests/string-zoom.mjs) reads the ink, opens both drawers and compares the points and card names in the outgoing instruction. It also checks the caret after clicking **Zoom in** while typing. Run `node tests/string-zoom.mjs` and `BROWSER=webkit node tests/string-zoom.mjs`. Both runs simulate wheel and pinch events.

Run `node tests/continuous-dictation.mjs` in Chromium for the timing case. It holds back a transcript, then an edit, so I can change the view twice while a synthetic microphone keeps recording. I check the marks against each shot’s screen position and the original board coordinates across four directions. The transcript and edit responses are scripted.

Open **Tune → Follow**, flick the pointer, then move across the toolbar and back. The strand should wait in one place, clear of the text. **Reset Follow** should leave the other folders alone. The [browser check](../tests/waiting-strand.mjs) reads the rendered pixels at the toolbar and window edge and again with reduced motion. [Follow](../tests/follow.test.mjs) varies the distance, length, stretch and thinning independently. [Tuning](../tests/tuning.mjs) opens a previous set of local values and exercises reset.

For the [recorded drawer gesture](journal/README.md#can-i-point-at-an-edit), run `node tests/drawer-strand.mjs`. Repeat with `BROWSER=webkit MOTION=reduce`. A scripted reply gives both browsers the same quote and thumbnail. The check reads the rendered pixels and captures the next request before it leaves the browser. In a separate pass, pull the string directly onto a library item and press **Esc**. No request should go out.

Run `node tests/card-expansion.mjs` for the [inline inspector](journal/README.md#room-to-open). The browser measures the whole card, then compares the saved layout before and after a pan. A manual move and a slider edit should undo separately. The [geometry checks](../tests/card-room.test.mjs) run with `npm test`.

Run `node tests/free-strand.mjs` and `node tests/pointer.mjs`. Repeat both with `BROWSER=webkit`. The [first check](../tests/free-strand.mjs) moves the pointer one pixel, waits 96 ms and reads the ink on the Rive canvas around the body of the arrow. Then it presses during a fast pass. The mark should start at the tip. The [ink check](../tests/ink.mjs) measures both ends of a long stroke and checks the colour where the pointer overlaps it. The [motion tests](../tests/strand-motion.test.mjs) follow both ends around a bend and measure how much string stays visible when the hand doubles back.

The [pointer check](../tests/pointer.mjs) compares the arrow with the original artwork through pickup, following, a pause and release. It checks the system cursor over the preview, scrub ruler and clips, including during a drag. Hover a clip, press **/** and then **Esc** without moving the mouse. The hand should give way to one arrow and return exactly where it was. [See the recordings](journal/README.md#keep-the-arrow)

## Watch the toolbar open

`BROWSER=webkit MEASURE_MOTION=1 node tests/aperture.mjs` gives the canvas more room and holds an edit open long enough to sample the drawing work behind it. Run it again without `BROWSER=webkit` for Chromium. It prints the longest frame gap in each state and checks that the opening passes through intermediate heights. Frame times depend on the machine, so I compare runs at the same size with other tests stopped.

The regular check looks at the first update too. As soon as a reply arrives, the toolbar should already know how much room it needs, even while the background is still moving.

## Live checks

These can use paid services. Keep credentials on the server as described in [Run locally](../README.md#run-locally). With live tools enabled, `LIVE=1 npm run check:browser` exercises real calls. The script accepts `STUDIO_URL`, `DEMO_CODE` and a `SCREENSHOTS` destination. `LIVE=1 node tests/inspector.mjs` tries a real edit with a fixed transcript. `TEST_WAV=/absolute/path/to/direction.wav node tests/microphone.mjs` takes a recorded request for a deeper voice followed by a few seconds of silence.

I repeated these directions on the [single surface](journal/README.md#one-surface-two-ways-to-listen). The words of an answer can vary. These are the changes I checked.

| Direction | Result to check |
| --- | --- |
| Leave **Ten more minutes** open. Create an empty **New clip**. Point at **Play it back**, **After dark** and **New clip** while saying “Use this one, then this one. Put them in here.” | The folded card plays the hands, then the window. It lasts 5.5 seconds. Both source cards remain. |
| Start fresh, open the empty **New clip**, then select **After dark** and Shift-click **Play it back**. Type “i want you to take these clips and put them in here”. | The opposite order now plays. Select the first placement and choose **Remove**. The original window shot stays on the board. |
| Select **After dark** and type “Use this”. Click **Play it back**. Type “and this one”. Draw an arrow from it to **The second laugh** and finish with “Add them here.” | The portrait cut goes from 6 to 11.5 seconds. The wide film stays at 13 seconds. The agent writes on the pad. |
| Circle **Mina listens** and type “Set the warmth here to 15.” | Only that shot changes. The pad answers in writing. |
| Point at its thumbnail in **Convo log** and type “Same shot. Try minus 5 instead.” | The first shot reaches −5 with no fresh mark on the film. **Undo edit** brings back 15. |
| Point at **Stay for dinner** in **Assets** and ask for a separate reference. | A folded version appears beside the current edit. **Ten more minutes** stays expanded. |
| Set **The hug** to warmth 14. Select **After dark**, press **/**, then pause over **Play it back** in Assets and the colour change in Convo log. Ask which shot is selected, which is the source and what changed earlier. | The answer names just **After dark** as selected. **Play it back** is the source. The earlier edit changed **The hug**. [Compare the live replies](journal/README.md#the-right-line-around-the-wrong-answer). |
| On a fresh board, select **After dark** and reference the 2.25-second **Play it back** in Assets. Ask for a straight cut in that order. | The new clip lasts 5.5 seconds. The composition keeps its four shots. **Undo** removes only the new clip. |
| Select **Mina listens**, start a call and ask “Which shot is selected right now?” | The voice names the shot. Hanging up stops the microphone. Nothing has been edited. |
| Select **First pass**, Shift-click **Jo laughs** and ask for half a second more with the audio left in place. | The shot grows from 3.25 to 3.75 seconds. All sixteen cards keep their positions. Open the log and undo the trim. |
| Ask how to send the cut to a friend. | The reply points to **Download review video**. The board is unchanged. |

The call used a prerecorded question through the browser microphone. I checked the transcript, the returned audio buffers and microphone release. Listening by ear is still useful for judging pace and delivery.

For the review file I added the wordmark and vignette, cancelled the first save, then saved again and decoded the download. I checked picture changes, overlay timing, duration and the stereo mix. This happens in the browser, so keep the tab visible.

If the prepared audio changes, run `node motion/peaks.mjs` with FFmpeg installed to rebuild the waveform data and measured durations.
