// Compare visible pixels on either side of the inset's internal cut. The
// browser records the board and decodes the file it actually downloaded.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium, webkit } from "playwright";
import { starter } from "../src/workspace.ts";
import { newGraphic } from "../src/graphics.mjs";
import { addTrack } from "../src/sectionLayout.mjs";
import { solaURL, workspaceReady } from "./board-ready.mjs";

const pages = starter();
const board = pages.a1.board;
board.shots = [
  { id: "shot1", image: 11, name: "After dark", duration: 4, line: "" },
];
board.lines = [];
board.sections = [];
board.graphics = [];
addTrack(board, "shots").items.push("shot1");
function layer(settings) {
  const g = { ...newGraphic(board), text: "", ...settings };
  board.graphics.push(g);
  addTrack(board, "graphics").items.push(g.id);
}
layer({ style: "dot", color: "#ff2020", x: 100, y: 0 });
layer({
  style: "media",
  name: "Product photo",
  fit: "fill",
  media: [{ image: 14, trim: 0, duration: 1 }],
  offset: 0.4,
  duration: 3.2,
  fade: 0.2,
});
layer({
  style: "media",
  name: "A laugh and the window",
  fit: "inset",
  x: 0,
  y: 0,
  media: [
    { image: 16, trim: 0.35, duration: 2.2 },
    { image: 11, trim: 0.25, duration: 1 },
  ],
  offset: 0.4,
});
layer({ style: "dot", color: "#00ff44", x: 0, y: 0 });

const browser =
  process.env.BROWSER === "webkit"
    ? await webkit.launch()
    : await chromium.launch({ channel: "chromium" });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));
page.setDefaultTimeout(12000);
try {
  await page.route("**/api/studio", (r) => {
    const { action } = r.request().postDataJSON();
    if (action !== "status") errors.push(action);
    return r.fulfill({ json: { access: "locked" } });
  });
  await page.addInitScript(
    (data) => localStorage.setItem("studio.workspace.1", JSON.stringify(data)),
    pages,
  );
  await page.goto(solaURL);
  await workspaceReady(page);
  await page.mouse.move(100, 100);
  const slider = page.getByRole("slider", { name: "Scrub composition" });
  const picture = page.locator(".reel-picture");
  const previews = [];
  for (let i = 0; i < 4; i++) {
    await slider.press(i ? "Shift+ArrowRight" : "Home");
    assert.equal(await slider.getAttribute("aria-valuenow"), String(i));
    await page.waitForFunction(
      (count) => {
        const p = document.querySelector(".reel-picture");
        const videos = [...p.querySelectorAll("video")];
        return (
          videos.length === count &&
          videos.every((video) => video.readyState >= 2 && !video.seeking) &&
          [...p.querySelectorAll("img")].every(
            (img) => img.complete && img.naturalWidth > 0,
          )
        );
      },
      i ? 2 : 1,
    );
    previews.push(
      (
        await picture.screenshot({
          style: ".reel-transport{visibility:hidden}",
        })
      ).toString("base64"),
    );
  }

  const download = page.waitForEvent("download", { timeout: 30000 });
  await page.getByRole("button", { name: "Download review video" }).click();
  const file = await download;
  const bytes = await readFile(await file.path());
  const frames = await page.evaluate(
    async ({ previews, encoded, type }) => {
      const canvas = document.createElement("canvas");
      canvas.width = 120;
      canvas.height = 68;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      function sample(source) {
        ctx.drawImage(source, 0, 0, 120, 68);
        return ctx.getImageData(0, 0, 120, 68).data;
      }
      const reference = await Promise.all(
        previews.map(async (png) => {
          const image = new Image();
          image.src = "data:image/png;base64," + png;
          await image.decode();
          return sample(image);
        }),
      );
      const video = document.createElement("video");
      const url = URL.createObjectURL(
        new Blob([Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0))], {
          type,
        }),
      );
      video.muted = video.playsInline = true;
      video.src = url;
      try {
        await video.play();
        const captures = await new Promise((resolve, reject) => {
          const shots = [];
          const guard = setTimeout(
            () => reject(Error("Missing review frames")),
            8000,
          );
          function onFrame(now, { mediaTime }) {
            if (mediaTime >= shots.length - 0.02) shots.push(sample(video));
            if (shots.length === reference.length) {
              clearTimeout(guard);
              resolve(shots);
            } else video.requestVideoFrameCallback(onFrame);
          }
          video.requestVideoFrameCallback(onFrame);
        });
        function difference(a, b, left, top, w, h) {
          let sum = 0;
          for (let y = top; y < top + h; y++)
            for (let x = left; x < left + w; x++) {
              const index = (y * 120 + x) * 4;
              for (let c = index; c < index + 3; c++)
                sum += Math.abs(a[c] - b[c]);
            }
          return +(sum / (w * h * 3)).toFixed(2);
        }
        const inset = [9, 6, 39, 20];
        const full = [51, 5, 63, 55];
        return {
          inset: captures.map((f, i) => difference(f, reference[i], ...inset)),
          full: captures.map((f, i) => difference(f, reference[i], ...full)),
          motion: difference(captures[1], captures[2], ...inset),
          cut: difference(captures[2], captures[3], ...inset),
          still: difference(captures[1], captures[3], ...full),
          layer: difference(captures[0], captures[1], ...full),
          front: captures.map((frame) => frame[(8 * 120 + 11) * 4 + 1]),
          back: captures.map((frame) => frame[(8 * 120 + 109) * 4]),
        };
      } finally {
        video.pause();
        URL.revokeObjectURL(url);
      }
    },
    {
      previews,
      encoded: bytes.toString("base64"),
      type: file.suggestedFilename().endsWith(".mp4")
        ? "video/mp4"
        : "video/webm",
    },
  );
  // Compare patches rather than single pixels. The recorder compresses
  // colour and the first decoded frame can be a few ticks past each mark.
  const why = JSON.stringify(frames);
  assert.ok(
    frames.inset.every((n) => n < 30),
    why,
  );
  assert.ok(
    frames.full.every((n) => n < 16),
    why,
  );
  assert.ok(frames.motion > 15 && frames.cut > 22, why);
  assert.ok(frames.still < 12 && frames.layer > 30, why);
  // The green dot is above the footage. The red one is behind the photo.
  assert.ok(
    frames.front.every((n) => n > 210),
    why,
  );
  assert.ok(
    frames.back[0] > 210 && frames.back.slice(1).every((n) => n < 120),
    why,
  );
  assert.deepEqual(errors, []);
  console.log(
    "The saved video matches the live frame, moving inset, internal cut, fixed photo and layer order.",
  );
} finally {
  await browser.close();
}
