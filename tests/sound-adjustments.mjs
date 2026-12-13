import assert from "node:assert/strict";
import { chromium } from "playwright";
import { boardReady } from "./board-ready.mjs";

const browser = await chromium.launch({ channel: "chromium" });
try {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));
  await page.route("**/api/studio", (route) => {
    const { action, board } = route.request().postDataJSON();
    if (action === "status") return route.fulfill({ json: { access: "open" } });
    if (action === "speak")
      return route.fulfill({
        path: "public/take-0-0.mp3",
        contentType: "audio/mpeg",
      });
    assert.equal(action, "direct");
    board.shots[0].line = "line3";
    board.lines[0].sound = { volume: 0 };
    board.lines[2].sound = { rate: 0.85, volume: 0.25, start: 0.45 };
    return route.fulfill({
      json: { board, report: "Ready.", changed: ["line3"] },
    });
  });
  // Observe real playback after source loading, when the browser can reset the rate.
  await page.addInitScript(() => {
    window.takes = [];
    // The muted picture decoder starts at its own 1.5s handle. Listen
    // to the actual voice player so that it cannot count as a second cue.
    const play = HTMLAudioElement.prototype.play;
    HTMLAudioElement.prototype.play = function () {
      this.addEventListener(
        "playing",
        () => {
          window.takes.push([
            this.playbackRate,
            this.volume,
            this.currentTime,
            this.src,
          ]);
        },
        { once: true },
      );
      return play.call(this);
    };
  });

  await page.goto(process.env.STUDIO_URL || "http://127.0.0.1:5187");
  await boardReady(page);
  let index = 0;
  async function check(rate = 1, volume = 1, start = 0, file) {
    await page.waitForFunction((i) => window.takes.length > i, index, {
      timeout: 12000,
    });
    const [speed, level, at, source] = await page.evaluate(
      (i) => window.takes[i],
      index++,
    );
    if (file) assert.ok(source.endsWith(file), source);
    assert.equal(speed, rate);
    assert.equal(level, volume);
    assert.ok(Math.abs(at - start) < 0.15, `Expected ${start}s, got ${at}s`);
  }
  async function plan() {
    await page.locator('[data-id="shot1"]').click();
    await page.keyboard.press("s");
    await page.keyboard.press("Enter");
    await check();
    await page.locator(".pull").waitFor();
  }

  await plan();
  await page.getByLabel("Play line1").click();
  await check(1, 0);
  await page.getByLabel("Play line3").click();
  await check(0.85, 0.25, 0.45);
  await page.locator('[data-card="shot1"] .assigned').click();
  await check(0.85, 0.25, 0.45);
  await plan();
  await page.locator(".preview").click();
  await check(0.85, 0.25, 0.45, "/take-0-2.mp3");
  await check(1, 1, 0, "/take-0-1.mp3");
  assert.deepEqual(errors, []);
  console.log("Line, assigned shot, confirmation and board cues passed.");
} finally {
  await browser.close();
}
