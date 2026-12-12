# String Theory

I want to point at a picture, move to a sentence and say “use this one.” By the time I've described both things in a text box, I've already done most of the work of selecting them.

[Try the desktop board](https://string-theory-psi.vercel.app) · [Read the illustrated design notes](docs/voice.md) · [Look inside the agent](server/agent.mjs)

![A single strand gathers two shots after a box selection](docs/direct/marquee-selection.png)

## Point, speak, send

The board holds a 30-second spot for Sola, a fictional orange soda. Play it once to hear which lines go with which pictures. Select any shot or line to make a local change. Those controls and the eight prepared takes work without a code. On the hosted demo, **Unlock live tools** enables the agent, microphone and new speech for this tab.

1. Click **Line 2**. The string wraps it. Shift-click to add or remove a card, or drag from empty space to stretch the string into a box. Release and it settles around the cards the box touched.
2. Press **V** and say “use the deeper voice for this line.” Your words appear beside the controls as you speak. Listen for a reply and talk over it to correct the plan. Press **V** again to stop, or leave the microphone open until you send. [See the conversation in the toolbar](docs/voice.md).
3. Press **Enter** to send. Listen for a short confirmation and watch the strand wind back into the disc. Select the line to check its new speaker or play it back.

To point as you talk, press **S** or pull the strand from the white disc, then press **V**. Rest over a card as you speak. To pair two objects, press **S** and drag from **First look** to **Line 3**. Press **A** to draw a circle, underline or scribble. Press **A** again to go back to selecting. Enter sends the whole plan.

While arranging the board, drag a selected card to move the group. Scroll or Space-drag to pan, pinch to zoom and press **F** to fit. Moving a shot keeps its place in the ad.

Try selecting **Line 2** and hovering over **First look**. Hold **Shift**. The strand stretches towards the picture and thins. Release Shift to let it spring back or Shift-click to draw around both cards. [See the tips in motion, frame by frame](docs/attention.md).

Open the sliders beside Help to try **Coil**, **Loop** or **Orbit** and tune the string and surface. Adjust **String** for slack and fit, **Magnet** for pull and thinning, **Wrapping** for the speed of the tips and **Hover** for the free arc. DialKit starts folded and saves your variations in this browser on this site. **Surface → Dot Links** brings back the experimental dotted paths between paired cards. They start off.

**S**, **V** and **A** are temporary bindings in [the scene model](src/model.ts). **Backspace** removes a pending mark. **Esc** exits drawing or dismisses the plan. **⌘ Z** undoes an edit. The project title opens the reset control.

## Try a miss

Start with a fresh board. Press **S**, drag from **The grove** and let go in the gap between Lines 2 and 3, a few pixels nearer Line 2. Imagine you wanted Line 3. Press Enter.

The agent uses the snapped line. Because the pointer landed outside the card, the string changes colour and stays. The bottom bar names the match. **Drag from Line 2 onto Line 3** and hit Enter again. That first change is rolled back before the new one is applied. You can also redraw or give a spoken correction.

![The tentative destination and correction below the work](docs/selection/wrong-result.png)

A confident edit can still be wrong. After the strand returns, **Pull back last string** restores the previous board and the editable plan. The app makes no attempt to read your mind.

## What the agent sees

The board gives every object a stable ID and a human name. While you speak, a voice model can discuss the current selection and ask questions. It has no editing tools. The browser records gesture order, endpoints, the objects touched or enclosed, sampled points, hover timing and speech. When word timing is available the browser also groups the words by visit. The server makes two small reads before calling the model. No screenshot is sent.

| Operation | What it contributes |
| --- | --- |
| Read board | Object types, names, bounds, shot positions, current assignments and words |
| Read string | Ordered marks, named endpoints, speech segments, separate replies and timed focus |
| Assign, swap, rewrite, cast | Change a pairing, exchange pictures, edit one line or switch a voice |
| Report | Read back the actual change or ask a question when the request is unclear |
| Undo | Restore the last board snapshot, including all changes in a single plan |

A real language model chooses tools. For a single link without speech, the server offers just the edit for those two endpoints and a way to ask a question. The server checks arguments and applies them to a copy. The browser owns history, so the same rollback works for a menu edit or a spoken correction. I kept the shell spare to leave room for gestures. The small menus sit on the content and change with it.

## Run locally

Use Node 22.22 or newer and npm. Run `npm ci`, then `npm run dev`. Open `http://127.0.0.1:5187`. This starts the board with prepared playback. `npm run build` checks types and makes the web bundle. The hosted function is [api/studio.mjs](api/studio.mjs).

For live calls, supply environment variables to the **server process** before starting it. A private shell environment or secret manager works. Keep all credentials out of the client bundle.

| Variable | Purpose |
| --- | --- |
| `AGENT_KEY` | API key for the model and fallback transcription |
| `SPEECH_URL` | Speech service base URL, including its version path and no trailing slash |
| `SPEECH_KEY` | Server key with access to synthesis, transcription, realtime transcription tokens and realtime voice sessions |
| `SPEECH_MODEL` | Optional synthesis model ID |
| `LIVE_VOICE_MODEL` | Optional override for the service’s default realtime model |
| `DEMO_CODE` | Shared live access code for the hosted function |
| `LOCAL_STUDIO=1` | Skip the code on a trusted local development server only |

Use HTTPS or loopback for the microphone. After unlocking, the browser asks the server for short-lived access to two WebSockets. It streams 24 kHz mono audio for captions and conversation. Both connections can incur charges while the microphone is open. A take ends after 45 seconds. The browser keeps a temporary recording in memory and uploads it for transcription only if the caption stream fails. If the speech service denies transcription permission, the server retries with the model provider. The board and prepared playback work without any live services.

- `npm test` checks geometry, tool behavior and rollback without network calls.
- `npx playwright install chromium` and `npm run check:browser` exercise the board with a running dev server. Set `LIVE=1` to test paid calls, correction and undo. The test also accepts `STUDIO_URL`, `DEMO_CODE` and a `SCREENSHOTS` output directory.
- `node tests/selection.mjs` and `node tests/wrap.mjs` check Shift-click, group membership and the rendered ink. `node tests/tuning.mjs` checks the editor, saved values and keyboard handling.
- `node tests/attention.mjs` measures the rendered bow, stretch, thinning and release, then verifies which cards reached the agent.
- `node tests/select-voice.mjs` checks voice on one or several cards, typing and demo access. `node tests/marquee.mjs` checks all four edges of the string box, selection while speaking and deliberate drawing.
- `node tests/canvas.mjs` checks moved targets, group selection, the camera, dot links and history with a controlled agent response.
- `node tests/live-voice.mjs` checks captions, interruption and Enter with mocked services at two desktop sizes. `node tests/live-audio.mjs` tests the worklet and playback against the dev server.
- `node tests/voice-wave.mjs` measures the curve against a test tone and checks audio cleanup. `node tests/shimmer.mjs` checks the optional lighting against the dev server.
- `node tests/pointing.mjs` checks voice timing, passing over a card, undo and freehand drawing with a controlled transcript.
- `node tests/playback.mjs` runs a 30-second pass without WebGPU. `TEST_WAV=/absolute/path/to/direction.wav node tests/microphone.mjs` exercises live speech with a recording asking for a deeper voice followed by a few seconds of silence. This makes paid calls.

## What I prepared

I made four stills and two sets of spoken takes ahead of time. The timing is fixed. Play ad walks the board with audio. There is no video render or live image generation. The agent, transcription, readback, revised speech, gesture handling and undo run live. Changes last for this page session.

The motion uses one Rive artboard. [The authoring script](motion/author.mjs) creates its bindings. The exported file is included. One path unwinds from the disc, follows the pointer and traces the sides of the cards. The dot field can show links when enabled. A small vgpu shader adds light around the strand where WebGPU is available. [Earlier sketches](docs/pointing.md) show how the pickup evolved. [Handwritten replies](docs/handwriting.md) are a separate experiment.

I used AI tools to help write and test the software, explore the interaction and prepare the product imagery and synthetic voices.
