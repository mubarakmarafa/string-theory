// Exercise the shared edge with real local media and a user-positioned camera.
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { boardReady, solaURL } from "./board-ready.mjs";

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
const tracks = sheet.locator(".composition-tracks");
const clips = tracks.locator("[data-id]");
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
  await page.goto(solaURL);
  await boardReady(page);

  // Zoom around the last shot. The library can nudge the selection into view
  // but should not recenter the board or throw away the chosen magnification.
  const full = await sheet.boundingBox();
  assert.ok(full.x > 0 && full.y > full.x);
  const title = await page.locator(".project-title").boundingBox();
  const initialZoom = Number.parseInt(
    await page.locator(".zoom").textContent(),
  );
  await last.click();
  await page.keyboard.down("Control");
  await page.mouse.wheel(0, -170);
  await page.keyboard.up("Control");
  await page.waitForFunction(
    (z) => Number.parseInt(document.querySelector(".zoom").textContent) > z,
    initialZoom,
  );
  await last.evaluate((face) =>
    Promise.all(face.getAnimations().map((a) => a.finished.catch(() => {}))),
  );
  const before = await last.boundingBox();
  await toggle();
  const narrow = await sheet.boundingBox();
  const held = await last.boundingBox();
  near(title.x, (await page.locator(".project-title").boundingBox()).x);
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
  assert.equal(await clips.count(), 8);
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
  await sheet.locator(".reel-transport").focus();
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
  const shots = tracks.locator('[data-track-kind="shots"]');
  await shot.dragTo(shots.locator(".ct-lane"));
  await shots.locator('[data-id="shot5"]').waitFor();
  assert.equal(await clips.count(), 9);
  assert.equal(
    await tracks.getByRole("slider").getAttribute("aria-valuemax"),
    "38",
  );
  await button("Undo").click();
  await shots.locator('[data-id="shot5"]').waitFor({ state: "detached" });
  assert.equal(await clips.count(), 8);
  assert.equal(
    await tracks.getByRole("slider").getAttribute("aria-valuemax"),
    "30",
  );
  // A narrow sheet can reveal either drawer, never both over the tracks.
  await button("Convo log").click();
  await page.locator(".history").waitFor();
  await panel.waitFor({ state: "hidden" });
  assert.equal(await clips.count(), 8);
  await button("Close Convo log").click();
  assert.deepEqual(errors, []);
  console.log(
    "Library reveal, camera restoration, grid/list focus, local auditions, reduced motion and insertion passed.",
  );
} finally {
  await browser.close();
}
