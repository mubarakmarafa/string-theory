// Observe the pixels of the actual line. The cursor, drawer and input
// targets are independent DOM elements and don't count towards its bounds.
import assert from "node:assert/strict";
import { stringFlow } from "./string-flow.mjs";
const { browser, page, open, key, plans, errors } = await stringFlow({
  safari: process.env.BROWSER === "webkit",
});
const canvas = page.locator(".strand");
const rest = (ms) => page.clock.runFor(ms);
async function pose(x, y, ms = 760) {
  await page.mouse.move(x, y);
  await rest(ms);
  return canvas.evaluate((el) => {
    const w = el.width,
      h = el.height,
      rgba = el.getContext("2d").getImageData(0, 0, w, h).data;
    let x0 = w,
      y0 = h,
      x1 = 0,
      y1 = 0,
      total = 0,
      hash = 0;
    for (let i = 3; i < rgba.length; i += 4) {
      if (rgba[i] < 128) continue;
      const x = (i >> 2) % w,
        y = Math.floor((i >> 2) / w);
      x0 = Math.min(x, x0);
      x1 = Math.max(x, x1);
      y0 = Math.min(y, y0);
      y1 = Math.max(y, y1);
      hash = (hash * 33 + i) | 0;
      total++;
    }
    return {
      x0,
      x1,
      y0,
      y1,
      total,
      hash,
      waiting: el.hasAttribute("data-waiting"),
    };
  });
}
try {
  await page.clock.install();
  await open();
  await page.mouse.move(653, 412);
  await page.mouse.wheel(0, 640);
  await page.waitForFunction(() =>
    [...document.querySelectorAll(".surface [data-id]")].every(
      (el) => el.getBoundingClientRect().bottom < 320,
    ),
  );
  await page.clock.pauseAt(
    new Date(await page.evaluate(() => Date.now() + 200)),
  );
  await key("/");
  await rest(990);
  const dock = await page.locator(".dock").boundingBox();
  const x = dock.x + dock.width * 0.35,
    y = dock.y - 34;
  assert.equal((await pose(x, y)).waiting, false);
  const first = await pose(x, dock.y + 32, 900);
  const second = await pose(dock.x + dock.width * 0.85, dock.y + 37);
  for (const reading of [first, second]) {
    assert.ok(reading.waiting && reading.total > 53, JSON.stringify(reading));
    assert.ok(
      reading.x0 > x - 32 && reading.x1 < x + 32 && reading.y1 < dock.y,
      JSON.stringify(reading),
    );
  }
  assert.notEqual(first.hash, second.hash);
  const back = await pose(950, 432);
  assert.ok(
    !back.waiting && back.x0 > 914 && back.x1 < 986 && back.total > 115,
    JSON.stringify(back),
  );
  const away = await pose(950, 20);
  assert.equal(away.waiting, true);
  assert.ok(away.x0 > 915 && away.y0 > 389);
  assert.equal((await pose(650, 421)).waiting, false);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await rest(350);
  const still = await pose(650, 15);
  const again = await pose(900, 15);
  assert.ok(still.total > 100 && still.waiting);
  assert.equal(again.hash, still.hash);
  await key("Escape");
  await page.clock.resume();
  assert.deepEqual(plans, []);
  assert.deepEqual(errors, []);
  console.log(
    "The stroke waits clear of the toolbar, returns to the hand and sits still with reduced motion.",
  );
} finally {
  await browser.close();
}
