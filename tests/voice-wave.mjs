import { boardReady } from "./board-ready.mjs";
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
page.on("pageerror", (e) => errors.push(e.message));
try {
  // Same recorder and analyser as a microphone, with a repeatable quiet / loud input.
  await page.addInitScript(() => {
    const Context = window.AudioContext;
    window.meters = [];
    const capture = HTMLMediaElement.prototype.captureStream;
    HTMLMediaElement.prototype.captureStream = function () {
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
  await page.route("**/api/studio", (route) => {
    const action = route.request().postDataJSON().action;
    calls.push(action);
    if (action === "direct")
      return route.fulfill({
        json: { report: "All set.", review: true, changed: [] },
      });
    if (action === "speak")
      return route.fulfill({
        path: "public/take-0-1.mp3",
        contentType: "audio/mpeg",
      });
    return route.fulfill({
      json: action === "status" ? { access: "open" } : { text: "This one." },
    });
  });
  await page.goto(process.env.STUDIO_URL || "http://127.0.0.1:5187");
  await boardReady(page);
  const card = await page.locator('[data-id="shot2"]').boundingBox();
  await page.mouse.move(card.x + card.width / 2, card.y + card.height / 2);
  await page.keyboard.press("s");
  await page.keyboard.press("v");
  await page.waitForSelector('.hint[data-marks="1"]');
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
  await page.keyboard.press("v");
  await page.waitForSelector(".recording", { state: "hidden" });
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
  await page.keyboard.press("v");
  await page.waitForSelector(".recording");
  await page.keyboard.press("Escape");
  await page.waitForFunction(
    () => window.meters.length === 4 && !window.input.stream.active,
  );
  assert.ok(await closed());
  await page.evaluate(() => window.input.ctx.close());
  // An interrupted spoken response must also release its captured copy.
  await page.keyboard.press("s");
  await page.mouse.click(card.x + 32, card.y + 32);
  await page.keyboard.press("Enter");
  await page.waitForFunction(
    () => window.reply?.active && window.meters.length === 5,
  );
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !window.reply.active);
  assert.ok(await closed());
  assert.deepEqual(calls, [
    "status",
    "captionSession",
    "voiceSession",
    "listen",
    "captionSession",
    "voiceSession",
    "direct",
    "speak",
  ]);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
