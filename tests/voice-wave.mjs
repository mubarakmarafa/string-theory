import { boardReady, solaURL } from "./board-ready.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

const browser = await chromium.launch({ channel: "chromium" });
const page = await browser.newPage({
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 1,
});
const errors = [];
const calls = [];
const count = (action) => calls.filter((c) => c.action === action).length;
const button = (name) =>
  page.locator(".dock").getByRole("button", { name, exact: true });
page.on("pageerror", (e) => errors.push(e.message));
try {
  // Same recorder and analyser as a microphone, with a repeatable quiet / loud input.
  await page.addInitScript(() => {
    const Context = window.AudioContext;
    window.meters = [];
    const capture = HTMLMediaElement.prototype.captureStream;
    HTMLMediaElement.prototype.captureStream = function () {
      window.replyRate = this.playbackRate;
      window.reply = capture.call(this);
      return window.reply;
    };
    window.AudioContext = class extends Context {
      createAnalyser() {
        window.meters.push(this);
        return super.createAnalyser();
      }
    };
    navigator.mediaDevices.getUserMedia = async () => {
      const ctx = new Context();
      await ctx.resume();
      const tone = ctx.createOscillator(),
        volume = ctx.createGain(),
        sink = ctx.createMediaStreamDestination();
      tone.frequency.value = 185;
      volume.gain.value = 0;
      tone.connect(volume).connect(sink);
      tone.start();
      window.input = { ctx, volume, stream: sink.stream };
      return sink.stream;
    };
  });
  const url = "wss://example.invalid/voice";
  await page.routeWebSocket(url, (socket) =>
    socket.send(JSON.stringify({ type: "session.created" })),
  );
  await page.route("**/api/**", (route) => {
    const { action, voice, board } = route.request().postDataJSON();
    calls.push({ action, voice });
    switch (action) {
      case "status":
        return route.fulfill({ json: { access: "open" } });
      // Force transcription fallback without ever opening an external socket.
      case "captionSession":
        return route.fulfill({ json: {} });
      case "voiceSession":
        return route.fulfill({ json: { url, secret: "test" } });
      case "listen":
        return route.fulfill({ json: { text: "This one.", words: [] } });
      case "direct":
        return route.fulfill({
          json: { board, report: "All set.", review: true, changed: [] },
        });
      case "speak":
        return route.fulfill({
          path: "public/take-0-1.mp3",
          contentType: "audio/mpeg",
        });
      default:
        errors.push("Unexpected action " + action);
        return route.abort();
    }
  });
  await page.goto(solaURL);
  await boardReady(page);
  const shot = page.locator('.composition-tracks [data-id="shot2"]');
  await shot.click();
  await page.mouse.move(45, 130);
  await page.keyboard.press("/");
  await button("Mute microphone").waitFor();
  await page.locator('.strand[data-orbit="shot2"]').waitFor();
  const card = await shot.boundingBox();
  await page.waitForTimeout(950);
  // Measure visible pixels on the long straight edges, ignoring the rounded corners.
  // Comparing position against the card keeps this independent of orbit timing.
  const excursion = async () =>
    page.locator(".strand").evaluate(async (canvas, card) => {
      const ctx = canvas.getContext("2d");
      const x = Math.round(card.x) - 5,
        y = Math.round(card.y) - 5;
      const w = Math.round(card.width) + 10,
        h = Math.round(card.height) + 10;
      let peak = 0;
      for (let i = 0; i < 10; i++) {
        await new Promise(requestAnimationFrame);
        const { width, data } = ctx.getImageData(
          x - 20,
          y - 20,
          w + 40,
          h + 40,
        );
        for (let j = 3; j < data.length; j += 4) {
          if (data[j] < 96) continue;
          const u = ((j >> 2) % width) - 20,
            v = Math.floor((j >> 2) / width) - 20;
          const dx = Math.min(Math.abs(u), Math.abs(w - u));
          const dy = Math.min(Math.abs(v), Math.abs(h - v));
          if ((u > 24 && u < w - 24) || (v > 24 && v < h - 24))
            peak = Math.max(peak, Math.min(dx, dy));
        }
      }
      return peak;
    }, card);
  const volume = async (value) => {
    await page.evaluate((v) => (window.input.volume.gain.value = v), value);
    await page.waitForTimeout(value ? 280 : 650);
  };
  const quiet = await excursion();
  await volume(0.34);
  const loud = await excursion();
  if (process.env.SCREENSHOTS) {
    mkdirSync(process.env.SCREENSHOTS, { recursive: true });
    await page.screenshot({
      path: process.env.SCREENSHOTS + "/voice-wave.png",
    });
  }
  await volume(0);
  const pause = await excursion();
  await volume(0.34);
  const resumed = await excursion();
  await button("Mute microphone").click();
  await page
    .locator(".dock .user-words")
    .filter({ hasText: "This one." })
    .waitFor();
  await button("Turn on microphone").waitFor();
  await page.waitForTimeout(650);
  const released = await excursion();
  console.log({ quiet, loud, pause, resumed, released });
  // The orbit rounds bends and has a stroke of its own. Allow a few edge
  // pixels, then require a clear jump above every quiet measurement.
  const baseline = Math.max(quiet, pause, released);
  assert.ok(quiet > 0 && baseline <= 5);
  assert.ok(Math.min(loud, resumed) >= baseline + 4);
  const closed = () =>
    page.evaluate(
      () =>
        window.meters.length > 0 &&
        window.meters.every((m) => m.state === "closed") &&
        !window.input.stream.active,
    );
  assert.ok(await closed());
  await page.evaluate(() => window.input.ctx.close());
  assert.equal(count("voiceSession"), 0);
  assert.equal(count("speak"), 0);
  assert.equal(count("direct"), 0);

  // Hangup releases capture, including when a call began inside dictation.
  // It keeps the words available to review without submitting them.
  await button("Turn on microphone").click();
  await button("Mute microphone").waitFor();
  await button("Start call").click();
  await volume(0.34);
  await button("End call").click();
  await button("Turn on microphone").waitFor();
  await page.waitForFunction(() => !window.input.stream.active);
  await page
    .locator(".dock .user-words")
    .filter({ hasText: "This one." })
    .waitFor();
  assert.equal(count("direct"), 0);
  await page.keyboard.press("Escape");
  await page.locator(".dock.idle").waitFor();
  await page.waitForFunction(() => !window.input.stream.active);
  assert.ok(await closed());
  await page.evaluate(() => window.input.ctx.close());
  assert.equal(count("captionSession"), 2);
  assert.equal(count("direct"), 0);

  // A call started from rest has the same controls. Changing the speaker
  // starts a fresh voice session. Pace is local and does not reconnect.
  await button("Start call").click();
  await button("Mute microphone").waitFor();
  await button("Voice settings").click();
  await button("Leo").click();
  const speed = page.getByRole("slider", { name: "Speaking pace" });
  await speed.press("ArrowRight");
  await speed.press("ArrowRight");
  assert.equal(await speed.inputValue(), "1.1");
  await page.keyboard.press("Escape");
  await button("End call").waitFor();
  await volume(0.34);
  await button("Send and finish").click();
  await page.locator(".dock.review").waitFor();
  await page.waitForFunction(() => window.reply?.active);
  assert.equal(await page.evaluate(() => window.replyRate), 1.1);
  await button("End call").click();
  await page.waitForFunction(() => !window.reply.active);
  assert.ok(await closed());
  await page.evaluate(() => window.input.ctx.close());
  assert.equal(count("captionSession"), 3);
  assert.equal(count("listen"), 3);
  assert.equal(count("direct"), 1);
  assert.deepEqual(
    calls.filter((c) => c.action === "voiceSession").map((c) => c.voice),
    [0, 0, 1],
  );
  assert.deepEqual(
    calls.filter((c) => c.action === "speak").map((c) => c.voice),
    [1],
  );
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
