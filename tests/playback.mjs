import { boardReady } from "./board-ready.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";

const browser = await chromium.launch({
  channel: "chromium",
  args: ["--disable-webgpu"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 720 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "gpu", { value: undefined });
    window.takes = [];
    window.pictures = [];
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      const track =
        this instanceof HTMLVideoElement ? window.pictures : window.takes;
      track.push(new URL(this.src).pathname);
      return play.call(this);
    };
  });
  await page.goto(process.env.STUDIO_URL || "http://127.0.0.1:5187");
  await boardReady(page);
  await page.locator(".preview").click();
  await page.waitForSelector(".progress");
  await page.screenshot({ path: "/tmp/playback.png" });
  await page.waitForSelector(".progress", {
    state: "detached",
    timeout: 34000,
  });
  assert.deepEqual(
    await page.evaluate(() => window.takes),
    [0, 1, 2, 3].map((i) => "/take-0-" + i + ".mp3"),
  );
  assert.deepEqual(
    await page.evaluate(() => window.pictures),
    [0, 1, 2, 3].map((i) => "/clip-" + i + ".webm"),
  );
  assert.deepEqual(errors, []);
  console.log(
    "Four prepared clips played across 30 seconds with WebGPU unavailable.",
  );
} finally {
  await browser.close();
}
