// Run locally with node tests/review-download.mjs. Nothing is sent for
// synthesis and downloads live only in the test browser's temporary profile.
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { workspaceReady } from "./board-ready.mjs";

const browser =
  process.env.BROWSER === "webkit"
    ? await webkit.launch()
    : await chromium.launch({ channel: "chromium" });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const button = (name) => page.getByRole("button", { name, exact: true });
const errors = [],
  files = [];
page.on("pageerror", (error) => errors.push(error.message));
page.on("download", (file) => files.push(file));
page.setDefaultTimeout(12000);
await page.route("**/api/studio", (route) => {
  const { action } = route.request().postDataJSON();
  if (action !== "status") errors.push(action);
  return route.fulfill({ json: { access: "locked" } });
});
try {
  await page.goto(process.env.STUDIO_URL || "http://127.0.0.1:5187/");
  await workspaceReady(page);
  const save = page
    .locator(".reel[data-current]")
    .getByRole("button", { name: "Download review video", exact: true });
  await save.click();
  // Going to overview must not take away the only way to cancel a save.
  for (let i = 0; i < 5; i++) await button("Zoom out").click();
  await page.waitForFunction(
    () =>
      getComputedStyle(document.querySelector(".reel-settings")).opacity ===
      "0",
  );
  const cancel = button("Cancel video export");
  assert.equal(
    await cancel.evaluate((el) => getComputedStyle(el).opacity),
    "1",
  );
  await cancel.click();
  await page.getByTitle("Fit board (F)").click();
  await save.waitFor();
  assert.equal(files.length, 0);
  async function download(width, height, duration) {
    const next = page.waitForEvent("download", { timeout: 60000 });
    await save.click();
    const file = await next;
    assert.match(file.suggestedFilename(), /\.(mp4|webm)$/);
    const bytes = await readFile(await file.path());
    assert.ok(bytes.byteLength > 50000);
    // Play the actual saved bytes. File presence alone does not prove that the
    // recorder captured decodable pictures in the requested format.
    const video = await page.evaluate(
      async ({ encoded, type }) => {
        const el = document.createElement("video");
        el.muted = true;
        el.playsInline = true;
        const url = URL.createObjectURL(
          new Blob([Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0))], {
            type,
          }),
        );
        el.src = url;
        try {
          await el.play();
          await new Promise((resolve, reject) => {
            const guard = setTimeout(
              () => reject(Error("No frames played")),
              8000,
            );
            el.ontimeupdate = () => {
              if (el.currentTime > 0.25) {
                clearTimeout(guard);
                resolve();
              }
            };
          });
          return {
            width: el.videoWidth,
            height: el.videoHeight,
            duration: el.duration,
          };
        } finally {
          el.pause();
          URL.revokeObjectURL(url);
        }
      },
      {
        encoded: bytes.toString("base64"),
        type: file.suggestedFilename().endsWith(".mp4")
          ? "video/mp4"
          : "video/webm",
      },
    );
    assert.equal(video.width, width);
    assert.equal(video.height, height);
    // A streamed WebM may advertise a duration only once it reaches the end.
    if (Number.isFinite(video.duration))
      assert.ok(
        Math.abs(video.duration - duration) < 0.5,
        JSON.stringify(video),
      );
    console.log(file.suggestedFilename(), video, bytes.length);
  }
  await download(1280, 720, 13);
  await page.locator('[data-id="asset2"] [title="Expand (Space)"]').click();
  await page.locator('.reel[data-expanded][data-format="9:16"]').waitFor();
  await download(720, 1280, 6);
  assert.equal(files.length, 2);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
