import { boardReady } from "./board-ready.mjs";
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
import assert from "node:assert/strict";

const browser = await chromium.launch({ channel: "chromium" });
const shots = process.env.SCREENSHOTS || "/tmp/string-wrap";
mkdirSync(shots, { recursive: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [],
  requests = [];
page.on("pageerror", (e) => errors.push(e.message));
const key = (k) => page.keyboard.press(k);
const card = (id) => page.locator('[data-id="' + id + '"]');
const center = async (id) => {
  const r = await card(id).boundingBox();
  return [r.x + r.width / 2, r.y + r.height / 2];
};
const extend = async (id) => {
  await page.keyboard.down("Shift");
  await page.mouse.click(...(await center(id)));
  await page.keyboard.up("Shift");
};
const check = async (ids, name) => {
  await page.waitForSelector('.strand[data-orbit="' + ids.join(" ") + '"]', {
    timeout: 4000,
  });
  await page.waitForTimeout(1000);
  await page.screenshot({ path: shots + "/" + name + ".png" });
  // Check the ink itself reaches all four limits, even for separated cards.
  const rectangles = await Promise.all(ids.map((id) => card(id).boundingBox()));
  const ink = await page.locator(".strand").evaluate((c) => {
    const { width, height, data } = c
      .getContext("2d")
      .getImageData(0, 0, c.width, c.height);
    let l = width,
      r = 0,
      t = height,
      b = 0;
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] < 100) continue;
      const x = (i >> 2) % width,
        y = Math.floor((i >> 2) / width);
      l = Math.min(x, l);
      r = Math.max(x, r);
      t = Math.min(y, t);
      b = Math.max(y, b);
    }
    return { l, r, t, b };
  });
  for (const box of rectangles) {
    assert.ok(
      ink.l < box.x &&
        ink.r > box.x + box.width &&
        ink.t < box.y &&
        ink.b > box.y + box.height,
      JSON.stringify({ ink, box }),
    );
  }
  assert.equal(await page.locator(".tag,.field-link").count(), 0);
};
try {
  await page.route("**/api/studio", (route) => {
    const body = route.request().postDataJSON();
    if (body.action === "status")
      return route.fulfill({ json: { access: "open" } });
    if (body.action === "direct") {
      requests.push(body);
      return route.fulfill({
        json: {
          review: true,
          report: "What would you like to change?",
          changed: [],
        },
      });
    }
    return route.fulfill({
      path: "public/take-0-1.mp3",
      contentType: "audio/mpeg",
    });
  });
  await page.goto(process.env.STUDIO_URL || "http://127.0.0.1:5187");
  await boardReady(page);
  await page.evaluate(() => document.fonts.ready);
  await card("shot2").click();
  await extend("shot3");
  assert.equal(await page.locator(".strand[data-orbit]").count(), 0);
  await key("s");
  await check(["shot2", "shot3"], "pair");
  await extend("line3");
  await check(["shot2", "shot3", "line3"], "corner");
  assert.equal(await page.getByText("Use selection").count(), 0);
  await extend("shot3");
  await check(["shot2", "line3"], "diagonal");
  await key("Escape");
  await page.waitForSelector(".pull .ball");
  await key("s");
  await page.mouse.click(...(await center("shot1")));
  await extend("shot3");
  await check(["shot1", "shot3"], "around");
  await extend("line3");
  await key("Backspace");
  assert.equal(requests.length, 0);
  await key("Enter");
  await page.waitForSelector(".paper.review");
  assert.equal(requests.length, 1);
  assert.equal(requests[0].marks.length, 1);
  assert.equal(requests[0].marks[0].kind, "group");
  assert.deepEqual(requests[0].marks[0].through, ["shot1", "shot3"]);
  assert.deepEqual(errors, []);
  console.log(
    "Rendered outlines cover selected cards and submit only the chosen members.",
  );
} finally {
  await browser.close();
}
