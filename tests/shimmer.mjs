// Run against the local dev server. Exercise the shader without needing a mic,
// a paid request or a particular position of the travelling thread.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { boardReady, solaURL } from "./board-ready.mjs";

const browser = await chromium.launch({ channel: "chromium" });
const page = await browser.newPage();
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));
try {
  await page.route("**/api/**", (route) => {
    const { action } = route.request().postDataJSON();
    if (action === "status") return route.fulfill({ json: { access: "open" } });
    errors.push("Unexpected API call " + action);
    return route.abort();
  });
  await page.route("**/light-test", (route) =>
    route.fulfill({ contentType: "text/html", body: "<canvas></canvas>" }),
  );
  await page.goto(new URL("/light-test", solaURL).href);
  const result = await page.evaluate(async () => {
    const { createShimmer } = await import("/src/shimmer.ts");
    const { knots } = await import("/src/budget.mjs");
    const canvas = document.querySelector("canvas");
    const path = Array.from({ length: knots }, (_, i) => ({
      x: 80 + i * 4,
      y: 200,
    }));
    if (!(await navigator.gpu?.requestAdapter())) return;
    const layer = createShimmer(canvas);
    for (let i = 0; i < 180 && !canvas.dataset.engine; i++)
      await new Promise(requestAnimationFrame);
    if (canvas.dataset.engine !== "vgpu")
      throw Error("Shader did not initialise");
    const copy = document.createElement("canvas");
    copy.width = canvas.width;
    copy.height = canvas.height;
    const ctx = copy.getContext("2d", { willReadFrequently: true });
    ctx.globalCompositeOperation = "copy";
    function measure(energy) {
      layer.draw(path, 300, energy);
      // Sample in the submission frame, before the compositor takes the texture.
      ctx.drawImage(canvas, 0, 0);
      const { width, height, data } = ctx.getImageData(
        0,
        0,
        copy.width,
        copy.height,
      );
      let light = 0,
        far = 0;
      for (let i = 3; i < data.length; i += 4) {
        light += data[i];
        if (Math.abs(Math.floor((i >> 2) / width) - height / 2) > 26)
          far += data[i];
      }
      return { light, far };
    }
    const quiet = measure(0),
      loud = measure(1);
    const visible = !canvas.hidden;
    layer.draw([], 400, 0);
    const cleared = canvas.hidden;
    layer.dispose();
    layer.draw(path, 500, 1);
    return {
      quiet,
      loud,
      visible,
      cleared,
      disposed: canvas.hidden && !canvas.dataset.engine,
    };
  });
  if (result) {
    console.log(result);
    assert.ok(result.visible && result.cleared && result.disposed);
    assert.ok(
      result.quiet.light > 0 && result.loud.light > result.quiet.light * 2,
    );
    assert.equal(result.quiet.far + result.loud.far, 0);
  } else console.log("No WebGPU adapter, checking fallback only");
  for (const mode of ["reduce", "no-preference"]) {
    await page.emulateMedia({ reducedMotion: mode });
    const hidden = await page.evaluate(async (mode) => {
      const { createShimmer } = await import("/src/shimmer.ts");
      let requested = false;
      const gpu = {
        async requestAdapter() {
          requested = true;
          return null;
        },
      };
      Object.defineProperty(navigator, "gpu", {
        configurable: true,
        value: mode === "reduce" ? gpu : undefined,
      });
      const canvas = document.createElement("canvas");
      const layer = createShimmer(canvas);
      await new Promise(requestAnimationFrame);
      const { knots } = await import("/src/budget.mjs");
      layer.draw(Array(knots).fill({ x: 80, y: 100 }), 0, 1);
      const hidden = canvas.hidden && !canvas.dataset.engine;
      layer.dispose();
      return hidden && !requested;
    }, mode);
    assert.ok(hidden);
  }
  // Switch to the actual composition and exercise a live preference change
  // while the pointer is already out. Drawing must survive the shader teardown.
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () => new Promise(() => {});
  });
  await page.goto(solaURL);
  await boardReady(page);
  await page.mouse.move(210, 360);
  await page.keyboard.press("/");
  await page.locator(".strand.plan").waitFor();
  if (result) await page.locator('.shimmer[data-engine="vgpu"]').waitFor();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page
    .locator(".shimmer[hidden]:not([data-engine])")
    .waitFor({ state: "attached" });
  await page.locator(".strand.plan[data-engine=rive]").waitFor();
  await page.keyboard.press("Escape");
  await page.locator(".dock.idle").waitFor();
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
