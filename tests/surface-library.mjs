// Exercise the shared edge with real local media and a user-positioned camera.
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { boardReady } from "./board-ready.mjs";

const browser =
  process.env.BROWSER === "webkit"
    ? await webkit.launch()
    : await chromium.launch({ channel: "chromium" });
const page = await browser.newPage({ viewport: { width: 1366, height: 824 } });
page.setDefaultTimeout(7000);
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));
const button = (name) => page.getByRole("button", { name, exact: true });
const panel = page.locator(".library");
const sheet = page.locator(".surface");
const last = page.locator('[data-id="shot4"]');
const search = page.getByRole("searchbox", { name: "Search assets" });
const near = (a, b) =>
  assert.ok(Math.abs(a - b) < 1.5, `${a} should equal ${b}`);
async function toggle() {
  const open = await panel.count();
  await button("Assets").click();
  await panel.waitFor({ state: open ? "hidden" : "visible" });
  await page.waitForFunction(() => !document.documentElement.dataset.drawer);
}
try {
  await page.route("**/api/studio", (route) => {
    const action = route.request().postDataJSON().action;
    if (action !== "status") errors.push("Unexpected request: " + action);
    return route.fulfill({ json: { access: "open" } });
  });
  await page.addInitScript(() => {
    const play = HTMLAudioElement.prototype.play;
    HTMLAudioElement.prototype.play = function () {
      window.audition = this;
      return play.call(this);
    };
  });
  await page.goto(process.env.STUDIO_URL || "http://127.0.0.1:5187");
  await boardReady(page);

  // Zoom around the last shot. The library can nudge the selection into view
  // but should not recenter the board or throw away the chosen magnification.
  const full = await sheet.boundingBox();
  assert.ok(full.x > 0 && full.y > full.x);
  const title = await page.locator(".trail .title").boundingBox();
  await last.click();
  await page.keyboard.down("Control");
  await page.mouse.wheel(0, -170);
  await page.keyboard.up("Control");
  await page.waitForFunction(
    () => Number.parseInt(document.querySelector(".zoom").textContent) > 110,
  );
  await last.evaluate((face) =>
    Promise.all(face.getAnimations().map((a) => a.finished.catch(() => {}))),
  );
  const before = await last.boundingBox();
  await toggle();
  const narrow = await sheet.boundingBox();
  const held = await last.boundingBox();
  near(title.x, (await page.locator(".trail .title").boundingBox()).x);
  near(narrow.x + narrow.width, full.x + full.width);
  near(
    narrow.x,
    (await panel.boundingBox()).x + (await panel.boundingBox()).width,
  );
  near(held.width, before.width);
  assert.ok(
    held.x >= narrow.x && held.x + held.width <= narrow.x + narrow.width,
  );
  assert.equal(await last.getAttribute("aria-pressed"), "true");

  // Changing layout retains the result and its focus. Preview is separate
  // from copying, and a second audition releases the first transport.
  assert.equal(await panel.getAttribute("data-view"), "grid");
  await search.fill("Line");
  const take = button("Add a copy of Line 1").first();
  await take.focus();
  await button("List view").click();
  assert.equal(
    await take.evaluate((el) => el === document.activeElement),
    true,
  );
  assert.equal(await search.inputValue(), "Line");
  await button("Preview Line 1").first().click();
  await page.waitForFunction(() => window.audition?.currentTime > 0.05);
  await button("Grid view").click();
  await button("Stop preview of Line 1").first().waitFor();
  await button("Clear search").click();
  await button("Preview The grove").first().click();
  await page.waitForFunction(() => {
    const frame = document.querySelector(".library .cut-frames");
    return window.audition?.paused && Number(frame?.dataset.seconds) > 0;
  });
  await button("Stop preview of The grove").first().click();
  assert.equal(await sheet.locator("[data-card]").count(), 8);
  assert.equal(await last.getAttribute("aria-pressed"), "true");
  await toggle();
  const restored = await last.boundingBox();
  near(restored.x, before.x);
  near(restored.y, before.y);
  near(restored.width, before.width);

  await toggle();
  const region = await sheet.boundingBox();
  const start = await last.boundingBox();
  await page.mouse.move(region.x + 75, region.y + 70);
  await page.mouse.wheel(75, 26);
  await page.waitForFunction(
    (x) =>
      document.querySelector('[data-id="shot4"]').getBoundingClientRect().x <
      x - 60,
    start.x,
  );
  const moved = await last.boundingBox();
  await toggle();
  const widened = await last.boundingBox();
  near(
    moved.x - region.x - region.width / 2,
    widened.x - full.x - full.width / 2,
  );
  near(moved.y, widened.y);

  // A clipped canvas cannot scroll an offscreen tab stop into view.
  await button("Play entire edit").focus();
  await page.keyboard.press("Tab");
  await page.waitForFunction(() => {
    const pane = document.querySelector(".surface").getBoundingClientRect();
    const focus = document.activeElement.getBoundingClientRect();
    return (
      !!document.activeElement.closest(".surface") &&
      focus.left >= pane.left &&
      focus.right <= pane.right &&
      focus.top >= pane.top &&
      focus.bottom < document.querySelector(".zoom").getBoundingClientRect().top
    );
  });

  // Reduced motion still takes the same route across the seam.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 900, height: 650 });
  await page.keyboard.press("f");
  await button("Assets").focus();
  await page.keyboard.press("Enter");
  await panel.waitFor();
  assert.equal(
    await page.evaluate(() => document.activeElement.id),
    "asset-query",
  );
  assert.equal(await page.locator("html[data-drawer]").count(), 0);
  await button("List view").click();
  const shot = button("Add a copy of The grove").first();
  await shot.dragTo(page.locator('[data-section="shots"]'));
  await sheet.locator('[data-id="shot5"]').waitFor();
  assert.equal(
    await sheet.locator('[data-card="shot5"]').getAttribute("data-member"),
    "shots",
  );
  await button("Undo").click();
  assert.equal(await sheet.locator("[data-card]").count(), 8);
  assert.deepEqual(errors, []);
  console.log(
    "Library reveal, camera restoration, grid/list focus, local auditions, reduced motion and insertion passed.",
  );
} finally {
  await browser.close();
}
