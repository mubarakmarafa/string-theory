# String Theory

I caught myself looking up the names of five shots so I could type them into a prompt. I’d just found all five, in order. Why couldn’t I point as I went and say “Add these”?

[Try the desktop prototype](https://string-theory-psi.vercel.app) · [Five shots in five clicks · 16s](docs/journal/media/five-in-order.mp4) · [Read the design journal](docs/journal/README.md)

**String Theory is a canvas for editing a short film by pointing, drawing and talking.** The string is a line I pick up to show an AI agent what I mean. I can say “this one, then this one” and get a different edit just by reversing the order of my clicks.

![The board for Ten more minutes. Four shots and their sound sit under a preview of two sisters at dinner. Loose footage, a script, alternate readings and notes surround the film.](docs/journal/media/quiet-edit.webp)

## Start in the middle

The board opens on **Ten more minutes**, a film for a fictional ring that keeps an audio journal. It’s the sisters’ last dinner before Jo moves away. Mina wants to keep the sound of her sister laughing. I’ve cut the first 13 seconds. The rest of the film is scattered around it.

The preview and its tracks make up a **composition**. Click its title and press **Space** to play. Drag **The hug** from the left to the end of the picture row. The film gets two and a half seconds longer. The original stays put, ready to try in another cut.

You can do that on the public board and download the result. Live agent edits, including typed requests, need a private demo code. To try the string without a microphone or a code, turn on **Tune → String Demo**. **Esc** puts it away.

## What counts as a direction?

Press **/** to pick up the string. The microphone turns red when it’s listening. Point as you speak, circle a few shots or draw an arrow to a destination. You can stop halfway through a sentence to look around. A pause never sends the edit.

Start typing and the mic goes quiet. Here I type “Use this”, click a second shot, finish the sentence and draw an arrow to the portrait film.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/journal/media/add-them-here.webp">
  <img src="docs/journal/media/write-and-point.gif" alt="The string wraps After dark, reaches for Play it back and draws an arrow from the two shots to The second laugh.">
</picture>

[Watch the written reply and the edit · 18s](docs/journal/media/write-and-point.mp4)

**Enter** sends the direction. If you’re speaking, the mic stays open for the next one. Press **/** again to send and stop listening. **Esc** cancels what you haven’t sent.

## When the agent gets it wrong

I asked for the logo “in the corner” and got a green check. The logo was up by the window. I’d pictured it down by the table.

| “Put this logo in the corner for the last two seconds.” | “I meant bottom right. Make it a little bigger too.” |
| --- | --- |
| [![At twelve seconds the small logo sits above the guests.](docs/journal/media/corner-detail-before.png)](docs/journal/media/the-first-corner.webp) | [![At the same moment the logo is larger and sits down by the table.](docs/journal/media/corner-detail-after.png)](docs/journal/media/the-other-corner.webp) |

The useful part was seeing **Top right** in the summary. I could point at those words to correct the placement. The same logo moved. **Keep** clears the green mark. **Convo log** keeps my words, the things I pointed at and an undo for each edit.

[Watch the correction · 26s](docs/journal/media/which-corner.mp4) · [See how the summary became a target](docs/journal/README.md#which-corner)

## How I built it

I started with [four shots of orange soda](docs/journal/README.md#drawing-a-play). Over four days I tried bringing the string out on every click, putting one board inside another and opening a menu every time I selected a shot. The [design journal](docs/journal/README.md#four-days-on-one-canvas) follows those experiments through to [the version I kept](docs/journal/README.md#where-i-landed).

- **On the canvas**, React and TypeScript keep track of the cards. Code drives a [single Rive artboard](motion/author.mjs) as the string changes from a microphone to a loose strand, a mark or a loop around a selection. Each card keeps its controls tucked away until I press **⌘I** or **Ctrl+I**.
- **When I send a direction**, the [board description](src/grounding.mjs) gives the agent named objects, their positions, the order of my gestures and the timing of my words. It can tell a shot in a particular film from its original. The [agent](server/agent.mjs) chooses editing tools and the board checks the changes before applying them together.
- **In the film**, the footage, music and initial performances were prepared ahead of time. Playback combines the tracks on the board. The live tools can rewrite and voice a line or [use my delivery for a new take](docs/guide.md#perform-a-line).

I tried [13 editing tasks](docs/creative-workflows.md) with the live model. Seven worked on the first try. One failure taught me to tell the agent [which shot was playing at nine seconds](docs/journal/README.md#the-picture-at-nine-seconds). After fixes, all 13 reached the intended board state.

I used AI tools to help build and test the software, explore the interaction and make the film assets. Some recordings use scripted gestures and synthesized speech so I could repeat a direction across builds.

## Run locally

Use Node.js 22.22 or newer and npm.

```sh
npm ci
npm run dev
```

Open [the local board](http://127.0.0.1:5187). The prepared project runs without keys. For live tools, follow the [server setup](docs/guide.md#run-locally). Run `npm test` for the offline suite and `npm run build` to type-check and build.

[Controls and walkthroughs](docs/guide.md) · [Media and credits](docs/guide.md#what-i-prepared) · [How I tested the board](docs/testing.md)
