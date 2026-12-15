// The hand chooses a cut on the original ruler. The preview shows the
// new one, including the space the picture or the read will actually use.
import assert from "node:assert/strict";
import { stringFlow } from "./string-flow.mjs";

const { browser, page, open, key, point, card, button, errors, snap } =
  await stringFlow({ safari: process.env.BROWSER === "webkit" });
const film = page.locator('[data-card="asset1"] .reel');
const lane = film.locator('[data-lane="shots"] .ct-lane');
const incoming = film.locator("[data-incoming]");
const order = () =>
  lane
    .locator(".ct-clip")
    .evaluateAll((clips) => clips.map((c) => c.getAttribute("aria-label")));
const saved = () =>
  page.evaluate(() => localStorage.getItem("studio.workspace.recent"));
const settle = () => page.waitForTimeout(300);
const spot = async (element, x = 0.5, y = 0.5) => {
  const box = await element.boundingBox();
  return [box.x + box.width * x, box.y + box.height * y];
};
const near = (a, b) => assert.ok(Math.abs(a - b) < 1.1, a + " != " + b);
async function grab(id) {
  await page.mouse.move(...(await spot(card(id), 0.36)));
  await page.mouse.down();
}
async function over(element, x, steps = 8) {
  await page.mouse.move(...(await spot(element, x)), { steps });
  await incoming.first().waitFor();
  await settle();
}
async function cancel() {
  await key("Escape");
  await page.mouse.up();
  await incoming.waitFor({ state: "detached" });
  await settle();
}

try {
  await open();
  await settle();
  const original = await order();
  const before = await saved();
  const source = page.locator('[data-card="shot5"]');
  const start = await source.boundingBox();
  await grab("shot5");
  await over(film.locator(".reel-screen"), 0.3);
  assert.deepEqual(await order(), [...original, "The hug"]);
  assert.equal(await film.locator(".reel-count").innerText(), "5 shots");
  assert.equal(await film.locator(".ct-end").innerText(), "0:15.5");
  near((await source.boundingBox()).x, start.x);
  await over(lane, 0.38);
  const middle = original.toSpliced(2, 0, "The hug");
  assert.deepEqual(await order(), middle);
  // Hover near an old midpoint. Relayout must not feed the pointer a
  // different slot, even when another move event lands a pixel away.
  await over(lane, 0.385);
  assert.deepEqual(await order(), middle);
  const box = await incoming.boundingBox();
  near(box.width, (await lane.boundingBox()).width / 5);
  assert.equal(await incoming.getAttribute("data-id"), null);
  assert.equal(
    await incoming.locator(".photo").getAttribute("data-image"),
    "5",
  );
  assert.equal(await saved(), before);
  await snap("drop-between");
  await over(lane, 0.03);
  assert.deepEqual(await order(), ["The hug", ...original]);
  await page.mouse.move(start.x + 12, start.y + 10, { steps: 6 });
  await settle();
  assert.equal(await incoming.count(), 0);
  assert.deepEqual(await order(), original);
  await over(lane, 0.54);
  await cancel();
  assert.equal(await saved(), before);
  assert.deepEqual(await order(), original);

  await grab("shot5");
  await over(lane, 0.54);
  await page.mouse.up();
  await settle();
  assert.equal(await incoming.count(), 0);
  assert.deepEqual(await order(), middle);
  const placed = await lane.locator(".ct-clip").nth(2).boundingBox();
  near(placed.x, box.x);
  near(placed.width, box.width);
  near((await source.boundingBox()).x, start.x);
  await button("Undo").click();
  assert.deepEqual(await order(), original);
  console.log(
    "The insertion followed the original ruler, left no trace on cancel and matched the released strip.",
  );

  await point("shot5");
  await point("shot6", true);
  await grab("shot5");
  await over(lane, 0.98);
  assert.equal(await incoming.count(), 2);
  const group = await order();
  assert.deepEqual(group.slice(0, 4), original);
  assert.deepEqual(group.slice(4).sort(), ["After dark", "The hug"]);
  await page.mouse.up();
  await settle();
  assert.deepEqual(await order(), group);
  await button("Undo").click();
  await key("Escape");
  assert.deepEqual(await order(), original);
  await grab("line4");
  await over(film.locator('[data-lane="voice"] .ct-lane'), 0.9);
  await incoming.locator("svg.library-wave").waitFor();
  const voice = await incoming.boundingBox();
  await page.mouse.up();
  await settle();
  const read = await film
    .getByRole("button", { name: "Mina · Every day" })
    .boundingBox();
  near(voice.x, read.x);
  near(voice.width, read.width);
  await button("Undo").click();
  await grab("music4");
  await over(film.locator('[data-lane="music"] .ct-lane'), 0.64);
  const cue = await incoming.boundingBox();
  near(cue.x, (await spot(lane, 0.64))[0]);
  await cancel();
  console.log(
    "A group, voice waveform and timed sound each previewed their actual placement.",
  );

  await page.emulateMedia({ reducedMotion: "reduce" });
  await button("Tune").click();
  if ((await button("Surface").getAttribute("aria-expanded")) === "false")
    await button("Surface").click();
  await page
    .getByRole("radiogroup", { name: "Timeline" })
    .getByRole("radio", { name: "On" })
    .click();
  await button("Tune").click();
  await film.locator('[data-mode="timeline"]').waitFor();
  await grab("shot8");
  await over(lane, 0.52);
  near(
    (await incoming.boundingBox()).width,
    ((await lane.boundingBox()).width * 5.25) / 18.25,
  );
  assert.equal(await incoming.evaluate((el) => el.getAnimations().length), 0);
  await snap("drop-proportional");
  await cancel();
  assert.deepEqual(errors, []);
  console.log(
    "The proportional timeline reserved 5.25 seconds with reduced motion.",
  );
} catch (e) {
  await snap("failed");
  throw e;
} finally {
  await browser.close();
}
