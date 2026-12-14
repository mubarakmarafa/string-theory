// Seek the real preview motion by fraction. The checks should be the same
// on a high-refresh display and on a machine busy decoding a second film.
import assert from "node:assert/strict";
import { stringFlow } from "./string-flow.mjs";

const { page, browser, open, key, errors } = await stringFlow({
  safari: process.env.BROWSER === "webkit",
});
const dialog = page.locator("dialog.media-preview");
const trigger = (id) => page.locator(`[data-card="${id}"] .preview-open`);

async function travel(id, source, back = false) {
  const path = await trigger(id).evaluate(
    async (button, { source, back }) => {
      const face = button.parentElement.querySelector(source);
      const rect = face.getBoundingClientRect();
      const view = () => document.querySelector("dialog.media-preview");
      if (back) view().querySelector(".preview-close").click();
      else button.click();
      await new Promise(requestAnimationFrame);
      const player = view().querySelector(".preview-screen");
      const wave = player.querySelector(".preview-wave");
      const moving = wave ?? player;
      const [lift] = moving.getAnimations();
      lift.pause();
      await lift.ready;
      const duration = lift.effect.getTiming().duration;
      function at(fraction) {
        lift.currentTime = duration * fraction;
        const r = moving.getBoundingClientRect();
        return {
          x: r.x + r.width / 2,
          y: r.y + r.height / 2,
          w: r.width,
          h: r.height,
        };
      }
      const start = at(back ? 1 : 0);
      const mid = at(0.35);
      const end = at(back ? 0 : 1);
      lift.finish();
      return {
        start,
        mid,
        end,
        wave: !!wave,
        face: {
          x: rect.x + rect.width / 2,
          y: rect.y + rect.height / 2,
          w: rect.width,
          h: rect.height,
        },
      };
    },
    { source, back },
  );
  const { start, mid, end, face, wave } = path;
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1, `${id} · ${a} vs ${b}`);
  near(start.x, face.x);
  near(start.y, face.y);
  if (wave) {
    near(start.w, face.w);
    near(start.h, face.h);
  } else {
    // A cropped face can be narrower than its picture. Keep its aspect
    // throughout, and match whichever edge fills the original card.
    near(start.w / (end.w / end.h), start.h);
    near(mid.w / (end.w / end.h), mid.h);
    near(Math.min(start.w - face.w, start.h - face.h), 0);
  }
  assert.ok(start.w < mid.w && mid.w < end.w);
  if (back) await dialog.waitFor({ state: "detached" });
}

try {
  await open();
  for (const [id, source] of [
    ["shot5", ".shot"],
    ["line3", ".wave"],
    ["music4", ".library-wave"],
    ["asset2", ".reel-picture"],
    ["graphic1", ".art-mat"],
  ]) {
    await travel(id, source);
    if (id === "asset2")
      await page.setViewportSize({ width: 1190, height: 826 });
    await travel(id, source, true);
  }

  // Dismiss before the lift finishes. A new animation from the full
  // player would jump forward to the width of the screen for a frame.
  const reversal = await trigger("shot5").evaluate(async (button) => {
    const frame = () => new Promise(requestAnimationFrame);
    button.click();
    await frame();
    const viewer = document.querySelector("dialog.media-preview");
    const picture = viewer.querySelector(".preview-screen");
    const [lift] = picture.getAnimations();
    lift.currentTime = lift.effect.getTiming().duration * 0.25;
    const width = () => picture.getBoundingClientRect().width;
    const before = width();
    viewer.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Escape",
        bubbles: true,
        cancelable: true,
      }),
    );
    const sizes = [];
    for (let i = 0; i < 60 && viewer.isConnected; i++) {
      sizes.push(width());
      await frame();
    }
    return {
      before,
      max: Math.max(...sizes),
      focused: document.activeElement === button,
    };
  });
  assert.ok(reversal.max < reversal.before + 20);
  assert.ok(reversal.focused);

  // The board crops this tall image to a landscape thumbnail. The
  // preview must know its natural proportions even on the first frame.
  const portrait = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 320;
    canvas.height = 480;
    return canvas.toDataURL().split(",")[1];
  });
  await page.getByLabel("Choose images").setInputFiles({
    name: "Portrait.png",
    mimeType: "image/png",
    buffer: Buffer.from(portrait, "base64"),
  });
  const photo = page.getByRole("button", {
    name: "Preview Portrait",
    exact: true,
  });
  const id = await photo.evaluate(async (el) => {
    const tile = el.closest("[data-card]");
    await tile.querySelector(".clip-poster").decode();
    return tile.dataset.card;
  });
  await key("f");
  await travel(id, ".shot");
  const frame = await dialog.locator(".preview-screen").boundingBox();
  assert.ok(Math.abs(frame.width / frame.height - 2 / 3) < 0.01);
  await travel(id, ".shot", true);

  await page.emulateMedia({ reducedMotion: "reduce" });
  await trigger("line3").evaluate((button) => button.click());
  assert.equal(
    await dialog.evaluate((el) => el.getAnimations({ subtree: true }).length),
    0,
  );
  await key("Escape");
  await dialog.waitFor({ state: "detached" });
  assert.deepEqual(errors, []);
  console.log(
    "Picture and waveform origins, resize, reversal and reduced motion passed.",
  );
} finally {
  await browser.close();
}
