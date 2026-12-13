import assert from "node:assert/strict";
import { stringFlow } from "./string-flow.mjs";

const { browser, page, open, card, key, center, snap, actions, errors } =
  await stringFlow();
const strand = page.locator(".strand");
const orbit = (ids) =>
  page.locator('.strand[data-orbit="' + ids + '"]').waitFor();
const move = async (id) => page.mouse.move(...(await center(id)));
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
  await open();
  const ball = await page.locator(".pull .ball").boundingBox();
  const line = await card("line3").boundingBox();
  const edge = () =>
    card("line3").evaluate((el) => {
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
  assert.deepEqual(await card("line3").boundingBox(), line);
  const home = await ink();
  assert.ok(
    home.top < home.bottom &&
      home.top >= ball.y &&
      home.bottom <= ball.y + ball.height,
  );
  await snap("resting-hover");

  await key("/");
  for (const id of ["shot6", "line3", "shot9"]) {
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
    if (id === "shot9") await snap("free-hover");
    await page.mouse.move(64, 135);
    await page.locator(".strand[data-hover]").waitFor({ state: "detached" });
  }
  await move("line3");
  await page.mouse.down();
  await page.mouse.up();
  await orbit("line3");
  await move("shot6");
  await page.waitForTimeout(650);
  assert.equal(await strand.getAttribute("data-orbit"), "line3");
  assert.equal(await page.locator(".hint").getAttribute("data-marks"), "1");
  await page.keyboard.press("Escape");
  await page.locator(".pull").waitFor();

  await card("shot6").click();
  await page.waitForTimeout(220);
  await key("/");
  await orbit("shot6");
  assert.equal(await page.locator(".board .popover, dialog[open]").count(), 0);
  await page.mouse.move(64, 135);
  await page.waitForTimeout(950);
  const base = await ink();
  const shot = await card("shot5").boundingBox();
  const x = shot.x + shot.width / 2,
    y = shot.y + shot.height - 25;
  await page.mouse.move(x, y);
  await page.waitForTimeout(580);
  const hover = await ink();
  assert.equal(await strand.getAttribute("data-orbit"), "shot6");
  assert.ok(
    hover.top < base.top && hover.top > base.top - 12,
    JSON.stringify({ base, hover }),
  );
  await snap("attracted");

  // The stationary pointer must respond to Shift alone in both directions.
  await page.keyboard.down("Shift");
  await page.locator('.strand[data-preview="shot5"]').waitFor();
  await page.waitForTimeout(580);
  const stretch = await ink();
  assert.equal(await strand.getAttribute("data-orbit"), "shot6");
  assert.equal(await card("shot5").getAttribute("aria-pressed"), "false");
  assert.ok(
    stretch.top < hover.top - 8 && stretch.top > shot.y + shot.height / 2,
    JSON.stringify({ base, hover, stretch }),
  );
  assert.ok(Math.abs(stretch.bottom - base.bottom) < 3);
  // Despite a longer path, less ink is visible once the strand stretches.
  assert.ok(stretch.area < base.area * 0.97, JSON.stringify({ base, stretch }));
  await snap("stretching");
  await page.keyboard.up("Shift");
  await page.locator(".strand[data-preview]").waitFor({ state: "detached" });
  await page.waitForTimeout(650);
  const relaxed = await ink();
  assert.ok(Math.abs(relaxed.top - hover.top) < 3);
  assert.ok(Math.abs(relaxed.area - hover.area) < hover.area * 0.05);

  await page.keyboard.down("Shift");
  await page.mouse.click(x, y);
  await page.keyboard.up("Shift");
  await orbit("shot6 shot5");
  await page.waitForTimeout(950);
  const joined = await ink();
  assert.ok(joined.top < shot.y && joined.bottom >= base.bottom - 2);
  await snap("joined");

  // A longer hover elsewhere leaves the manual choice intact while muted.
  await move("line3");
  await page.waitForTimeout(550);
  assert.equal(await strand.getAttribute("data-orbit"), "shot6 shot5");
  assert.equal(await page.locator(".hint").getAttribute("data-marks"), "1");
  await page.mouse.click(50, 135);
  await page.locator(".hint[data-marks='0']").waitFor();
  await page.locator(".strand[data-orbit]").waitFor({ state: "detached" });
  await key("Escape");
  assert.deepEqual(actions, ["status"]);
  assert.deepEqual(errors, []);
  console.log(
    "Rest, free hover, attraction, Shift preview, release and occupied selection passed.",
    { base, hover, stretch, joined },
  );
} finally {
  await browser.close();
}
