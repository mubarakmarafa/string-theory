import { boardReady, solaURL } from "./board-ready.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";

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
  await page.route("**/api/**", (r) => {
    const { action } = r.request().postDataJSON();
    if (action === "status") return r.fulfill({ json: { access: "locked" } });
    errors.push("Unexpected request " + action);
    return r.abort();
  });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "gpu", { value: undefined });
    window.takes = [];
    window.pictures = [];
    const play = HTMLAudioElement.prototype.play;
    HTMLAudioElement.prototype.play = function () {
      window.takes.push(new URL(this.src).pathname);
      return play.call(this);
    };
    // A primed decoder can already be mounted. Count it only when that
    // picture really plays on screen. Seeking may emit "playing" again.
    document.addEventListener(
      "playing",
      (e) => {
        const video = e.target;
        if (
          !(video instanceof HTMLVideoElement) ||
          !video.closest(".reel-screen") ||
          getComputedStyle(video).visibility !== "visible"
        )
          return;
        const file = video.dataset.clip;
        if (file !== window.pictures.at(-1)) window.pictures.push(file);
      },
      true,
    );
  });
  await page.goto(solaURL);
  await boardReady(page);
  const preview = page.locator('.reel[data-expanded="true"]');
  const control = preview.locator(".reel-transport");
  const ruler = preview.getByRole("slider", { name: "Scrub composition" });
  assert.equal(await ruler.getAttribute("aria-valuemax"), "30");
  await control.click();
  await preview.locator('.reel-transport[aria-label^="Pause "]').waitFor();
  await page.waitForFunction(
    () => Number(document.querySelector(".ct-ruler")?.ariaValueNow) > 0.2,
  );
  assert.equal(
    await preview.locator('[data-id="shot1"][aria-current="time"]').count(),
    1,
  );
  if (process.env.SCREENSHOTS) {
    mkdirSync(process.env.SCREENSHOTS, { recursive: true });
    await page.screenshot({ path: process.env.SCREENSHOTS + "/playback.png" });
  }
  await preview
    .locator('.reel-transport[aria-label^="Play "]')
    .waitFor({ timeout: 34000 });
  assert.deepEqual(
    await page.evaluate(() => window.takes),
    [0, 1, 2, 3].map((i) => "/take-0-" + i + ".mp3"),
  );
  assert.deepEqual(
    await page.evaluate(() => window.pictures),
    [0, 1, 2, 3].map((i) => "/clip-" + i + ".webm"),
  );
  assert.equal(await ruler.getAttribute("aria-valuenow"), "0");
  assert.deepEqual(errors, []);
  console.log(
    "Four pictures and reads played over 30 seconds without WebGPU or live tools.",
  );
} finally {
  await browser.close();
}
