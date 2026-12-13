import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium, webkit } from "playwright";
import { boardReady } from "./board-ready.mjs";

const safari = process.env.BROWSER === "webkit";
const browser = safari
  ? await webkit.launch()
  : await chromium.launch({ channel: "chromium" });
const page = await browser.newPage({
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 2,
});
const button = (name) => page.getByRole("button", { name, exact: true });
const card = page.locator("[data-id=shot2]");
const cursor = page.locator(".canvas-pointer");
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const save = async (name) => {
  if (!process.env.SCREENSHOTS) return;
  mkdirSync(process.env.SCREENSHOTS, { recursive: true });
  await page.screenshot({
    path: process.env.SCREENSHOTS + "/pointer-" + name + ".png",
  });
};

async function point() {
  const box = await card.boundingBox();
  const x = Math.round(box.x + box.width * 0.76);
  const y = Math.round(box.y + box.height * 0.47);
  await page.mouse.move(x, y);
  return { x, y };
}

// Measure the painted tip or circle in viewport pixels, not just the requested
// transform. A stale camera scale, wrong viewBox or double cursor must fail.
async function aligned(shape, at) {
  await cursor.waitFor();
  await page.waitForFunction(
    (shape) => {
      const svg = document.querySelector(".canvas-pointer");
      const start = svg.querySelector("path").getPointAtLength(0);
      return (
        svg.dataset.shape === shape &&
        (shape === "arrow" ? start.x === 0 : start.x < -8.48)
      );
    },
    shape,
    { timeout: 2000 },
  );
  const actual = await cursor.evaluate((svg, { x, y }) => {
    const path = svg.querySelector("path:last-of-type");
    const box = path.getBBox();
    const tip =
      svg.dataset.shape === "arrow"
        ? path.getPointAtLength(0)
        : new DOMPoint(box.x + box.width / 2, box.y + box.height / 2);
    const p = tip.matrixTransform(path.getScreenCTM());
    return {
      offset: Math.hypot(p.x - x, p.y - y),
      native: getComputedStyle(document.elementFromPoint(x, y)).cursor,
    };
  }, at);
  assert.ok(actual.offset < 0.1, shape + " offset " + actual.offset);
  assert.equal(actual.native, "none");
}

async function native(at, tab = page) {
  await tab
    .locator(".canvas-pointer")
    .waitFor({ state: "hidden", timeout: 2000 });
  assert.notEqual(
    await tab.evaluate(
      ({ x, y }) => getComputedStyle(document.elementFromPoint(x, y)).cursor,
      at,
    ),
    "none",
  );
}

try {
  const status = (route) => route.fulfill({ json: { access: "open" } });
  await page.route("**/api/studio", status);
  await page.goto(process.env.STUDIO_URL || "http://127.0.0.1:5187");
  await boardReady(page);
  const zooms = new Set();
  for (const zoom of [null, "Zoom out", "Zoom in", "Zoom in"]) {
    if (zoom) await button(zoom).click();
    zooms.add(await page.locator(".zoom").innerText());
    let at = await point();
    await aligned("arrow", at);
    if (!zoom) await save("arrow");
    await page.keyboard.press("s");
    await page.mouse.move(125, 145);
    at = await point();
    await aligned("ring", at);
    if (!zoom) await save("ring");
    await page.mouse.click(at.x, at.y);
    await page.locator(".strand[data-orbit=shot2]").waitFor();
    await aligned("arrow", at);
    if (!zoom) await save("held");
    await page.keyboard.press("Escape");
    await page.locator(".paper").waitFor({ state: "hidden" });
  }
  assert.equal(zooms.size, 3);
  const at = await point();
  await page.keyboard.down("Space");
  await native(at);
  await page.mouse.down();
  await page.mouse.move(at.x + 20, at.y + 15);
  await native({ x: at.x + 20, y: at.y + 15 });
  await page.mouse.up();
  await page.keyboard.up("Space");
  await aligned("arrow", await point());
  await page.locator(".clip-toggle").first().hover();
  await cursor.waitFor({ state: "hidden" });
  const over = await point();
  await page.mouse.down();
  await page.mouse.move(over.x + 30, over.y + 15, { steps: 3 });
  await page.locator(".surface[data-gesture=move]").waitFor();
  await native({ x: over.x + 30, y: over.y + 15 });
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await aligned("arrow", await point());
  await page.keyboard.press("Tab");
  await native(over);
  assert.ok(
    await page.evaluate(
      () =>
        document.activeElement.matches(":focus-visible") &&
        getComputedStyle(document.activeElement).outlineStyle !== "none",
    ),
  );
  await point();
  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  await native(over);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await point();
  await page.keyboard.press("s");
  await aligned("ring", over);
  await page.keyboard.press("Escape");
  if (!safari) {
    await page.emulateMedia({ forcedColors: "active" });
    await native(await point());
    await page.emulateMedia({ forcedColors: "none" });
  }
  await button("Tune").click();
  await button("Surface").click();
  await page
    .getByRole("radiogroup", { name: "System Cursor" })
    .getByRole("radio", { name: "On" })
    .click();
  await native(await point());
  await page.reload();
  await boardReady(page);
  await native(await point());
  const touch = await browser.newPage({ hasTouch: true, isMobile: true });
  await touch.route("**/api/studio", status);
  await touch.goto(page.url());
  await touch.locator(".surface").waitFor();
  assert.ok(
    await touch.evaluate(() => matchMedia("(pointer: coarse)").matches),
  );
  await touch.mouse.move(150, 180);
  await native({ x: 150, y: 180 }, touch);
  await touch.close();
  assert.deepEqual(errors, []);
  console.log(
    "Pointer tip, ring, held selection, zoom and native cursor fallbacks passed.",
  );
} finally {
  await browser.close();
}
