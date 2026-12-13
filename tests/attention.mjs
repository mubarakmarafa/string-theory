import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { boardReady } from "./board-ready.mjs";

const browser = await chromium.launch({
  channel: "chromium",
  args: [
    "--use-fake-device-for-media-stream",
    "--use-fake-ui-for-media-stream",
  ],
});
const page = await browser.newPage({
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 1,
  permissions: ["microphone"],
});
page.setDefaultTimeout(5000);
page.setDefaultNavigationTimeout(60000);
const errors = [],
  plans = [];
page.on("pageerror", (error) => errors.push(error.message));
const card = (id) => page.locator(`[data-id="${id}"]`);
const strand = page.locator(".strand");
const orbit = (ids) => page.locator(`.strand[data-orbit="${ids}"]`).waitFor();
const move = async (id) => {
  const r = await card(id).boundingBox();
  await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
};
const save = async (name) => {
  if (!process.env.SCREENSHOTS) return;
  mkdirSync(process.env.SCREENSHOTS, { recursive: true });
  await page.screenshot({
    path: process.env.SCREENSHOTS + "/" + name + ".png",
  });
};

// Read the visible thread separately from the card's own hover styling.
// The pair is vertically aligned so the upper edge shows the magnetic pull.
const ink = () =>
  strand.evaluate((canvas) => {
    const { width, height } = canvas;
    const { data } = canvas.getContext("2d").getImageData(0, 0, width, height);
    let top = height,
      bottom = -1,
      area = 0;
    for (let i = 3; i < data.length; i += 4) {
      area += data[i];
      if (data[i] < 96) continue;
      const row = Math.floor((i >> 2) / width);
      top = Math.min(top, row);
      bottom = row;
    }
    return { top, bottom, area: Math.round(area / 255) };
  });

try {
  const transcript = "Use these two.";
  await page.route("**/api/studio", (route) => {
    const body = route.request().postDataJSON();
    if (body.action === "direct") plans.push(body);
    const json = {
      status: { access: "open" },
      listen: { text: transcript },
      direct: {
        board: body.board,
        review: true,
        changed: [],
        report: "Which take?",
      },
    }[body.action];
    return route.fulfill(
      json
        ? { json }
        : { path: "public/take-0-1.mp3", contentType: "audio/mpeg" },
    );
  });
  await page.goto(process.env.STUDIO_URL || "http://127.0.0.1:5187");
  await boardReady(page);
  const ball = await page.locator(".pull .ball").boundingBox();
  const line = await card("line2").boundingBox();
  const edge = () =>
    card("line2").evaluate((el) => {
      const style = getComputedStyle(el, "::after");
      return { opacity: style.opacity, light: style.backgroundImage };
    });
  await page.mouse.move(line.x + 18, line.y + line.height / 2);
  await page.waitForTimeout(360);
  const left = await edge();
  await page.mouse.move(line.x + line.width - 18, line.y + line.height / 2);
  await page.waitForTimeout(300);
  const right = await edge();
  assert.equal(right.opacity, "1");
  assert.notEqual(left.light, right.light);
  assert.deepEqual(await card("line2").boundingBox(), line);
  const home = await ink();
  assert.ok(
    home.top < home.bottom &&
      home.top >= ball.y &&
      home.bottom <= ball.y + ball.height,
  );
  await save("resting-hover");

  await page.keyboard.press("s");
  for (const id of ["line2", "shot3", "line3"]) {
    await move(id);
    await page.locator(`.strand[data-hover="${id}"]`).waitFor();
    await page.waitForTimeout(700);
    const preview = await ink();
    const face = await card(id).boundingBox();
    assert.ok(
      preview.bottom - preview.top > face.height * 0.7,
      JSON.stringify({ id, preview, face }),
    );
    assert.equal(await page.locator(".hint").getAttribute("data-marks"), "0");
    if (id === "shot3") await save("free-hover");
    await page.mouse.move(64, 135);
    await page.locator(".strand[data-hover]").waitFor({ state: "detached" });
  }
  await move("line3");
  await page.mouse.down();
  await page.mouse.up();
  await orbit("line3");
  await move("line2");
  await page.waitForTimeout(650);
  assert.equal(await strand.getAttribute("data-orbit"), "line3");
  assert.equal(await page.locator(".hint").getAttribute("data-marks"), "1");
  await page.keyboard.press("Escape");
  await page.locator(".pull").waitFor();

  await card("line2").click();
  await page.keyboard.press("s");
  await orbit("line2");
  assert.equal(await page.locator(".board .popover, dialog[open]").count(), 0);
  await page.mouse.move(64, 135);
  await page.waitForTimeout(950);
  const base = await ink();
  const shot = await card("shot2").boundingBox();
  const x = shot.x + shot.width / 2,
    y = shot.y + shot.height - 25;
  await page.mouse.move(x, y);
  await page.waitForTimeout(580);
  const hover = await ink();
  assert.equal(await strand.getAttribute("data-orbit"), "line2");
  assert.ok(
    hover.top < base.top && hover.top > base.top - 12,
    JSON.stringify({ base, hover }),
  );
  await save("attracted");

  // The stationary pointer must respond to Shift alone in both directions.
  await page.keyboard.down("Shift");
  await page.locator('.strand[data-preview="shot2"]').waitFor();
  await page.waitForTimeout(580);
  const stretch = await ink();
  assert.equal(await strand.getAttribute("data-orbit"), "line2");
  assert.equal(await card("shot2").getAttribute("aria-pressed"), "false");
  assert.ok(
    stretch.top < hover.top - 8 && stretch.top > shot.y + shot.height,
    JSON.stringify({ base, hover, stretch }),
  );
  assert.ok(Math.abs(stretch.bottom - base.bottom) < 3);
  // Despite a longer path, less ink is visible once the strand stretches.
  assert.ok(stretch.area < base.area * 0.85, JSON.stringify({ base, stretch }));
  await save("stretching");
  await page.keyboard.up("Shift");
  await page.locator(".strand[data-preview]").waitFor({ state: "detached" });
  await page.waitForTimeout(650);
  const relaxed = await ink();
  assert.ok(Math.abs(relaxed.top - hover.top) < 3);
  assert.ok(Math.abs(relaxed.area - hover.area) < hover.area * 0.05);

  await page.keyboard.down("Shift");
  await page.mouse.click(x, y);
  await page.keyboard.up("Shift");
  await orbit("line2 shot2");
  await page.waitForTimeout(950);
  const joined = await ink();
  assert.ok(joined.top < shot.y && joined.bottom >= base.bottom - 2);
  await save("joined");

  // Dwell on an unrelated card for longer than the spoken focus threshold.
  await page.keyboard.press("v");
  await page.locator(".recording").waitFor();
  await move("shot3");
  await page.waitForTimeout(700);
  assert.equal(await strand.getAttribute("data-orbit"), "line2 shot2");
  await page.keyboard.press("v");
  await page.getByText(transcript, { exact: true }).waitFor();
  assert.equal(plans.length, 0);
  await page.keyboard.press("Enter");
  await page.locator(".paper.review").waitFor();
  assert.equal(plans.length, 1);
  assert.deepEqual(
    plans[0].marks.map((m) => m.through),
    [["line2", "shot2"]],
  );
  assert.deepEqual(plans[0].speech[0].focus, []);
  assert.deepEqual(errors, []);
  console.log(
    "Rest, free hover, attraction, Shift preview, release and spoken membership passed.",
    { base, hover, stretch, joined },
  );
} finally {
  await browser.close();
}
