import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { boardReady } from "./board-ready.mjs";

const browser =
  process.env.BROWSER === "webkit"
    ? await webkit.launch()
    : await chromium.launch({ channel: "chromium" });
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  const issues = [];
  page.on("pageerror", (e) => issues.push(e.message));
  await page.route("**/api/studio", (route) =>
    route.fulfill({ json: { access: "locked" } }),
  );
  await page.goto(process.env.STUDIO_URL || "http://127.0.0.1:5187");
  await boardReady(page);
  const surface = page.locator(".surface");
  const coil = page.locator(".pull");
  const strand = page.locator(".strand");
  const key = (key) => page.keyboard.press(key);
  const menu = page.getByRole("button", { name: "Assets", exact: true });

  // Check what Rive actually painted. A correctly positioned button can
  // hide a stale path on the other side of the old canvas centre.
  const ink = () =>
    strand.evaluate((canvas) => {
      const { width, height } = canvas;
      const { data } = canvas
        .getContext("2d")
        .getImageData(0, 0, width, height);
      const scale = canvas.clientWidth / width;
      let left = width,
        top = height,
        bottom = 0,
        right = 0,
        count = 0;
      for (let i = 3; i < data.length; i += 4) {
        if (data[i] < 80) continue;
        const x = (i >> 2) % width,
          y = Math.floor((i >> 2) / width);
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = y;
        count++;
      }
      return {
        left: left * scale,
        top: top * scale,
        right: right * scale,
        bottom: bottom * scale,
        count,
      };
    });
  async function checkRest() {
    await coil.waitFor();
    await page.waitForFunction(
      () =>
        !document.documentElement.dataset.drawer &&
        !document.querySelector(".strand[data-returning]"),
    );
    await page.waitForTimeout(150);
    const hole = await coil.boundingBox();
    const pane = await surface.boundingBox();
    const curve = await ink();
    assert.ok(
      Math.abs(hole.x + hole.width / 2 - (pane.x + pane.width / 2)) < 1,
    );
    assert.ok(
      curve.count > 100 &&
        curve.left > hole.x &&
        curve.top > hole.y &&
        curve.right < hole.x + hole.width &&
        curve.bottom < hole.y + hole.height,
      JSON.stringify({ curve, hole }),
    );
    const edges = await page.evaluate(() =>
      [".strand", ".shimmer-frame"].map(
        (s) => getComputedStyle(document.querySelector(s)).clipPath,
      ),
    );
    assert.notEqual(edges[0], "none");
    assert.equal(edges[0], edges[1]);
    assert.equal(await page.locator("canvas.strand").count(), 1);
  }
  await checkRest();
  await menu.click();
  await page.locator(".library").waitFor();
  await checkRest();
  await page.setViewportSize({ width: 1024, height: 710 });
  await checkRest();
  // The loose end must clear the buttons even when the mouse stays down
  // by the opening. Its next target is still addressed in screen pixels.
  await coil.click();
  await page.locator('.dock[data-state="pickup"]').waitFor();
  await page.waitForTimeout(620);
  const row = await page.locator(".dock").boundingBox();
  const path = await ink();
  assert.ok(
    path.count > 30 && path.bottom < row.y,
    JSON.stringify({ path, row }),
  );
  const click = async (id) => {
    const box = await page.locator('[data-id="' + id + '"]').boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  };
  await click("shot3");
  await page.keyboard.down("Shift");
  await click("shot4");
  await page.keyboard.up("Shift");
  await page.locator('.strand[data-orbit="shot3 shot4"]').waitFor();
  await key("Escape");
  await page.locator(".strand[data-returning]").waitFor({ timeout: 3000 });
  await checkRest();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1280, height: 720 });
  await checkRest();
  const still = await ink();
  await page.waitForTimeout(260);
  assert.deepEqual(await ink(), still);
  await key("s");
  await page.mouse.move(row.x + 38, row.y - 100);
  await page.waitForTimeout(160);
  assert.equal(await page.locator(".shimmer").isVisible(), false);
  await key("Escape");
  await checkRest();
  await menu.click();
  await page.locator(".library").waitFor({ state: "hidden" });
  await checkRest();
  assert.deepEqual(issues, []);
  console.log(
    "One strand follows the visible canvas through pickup, multi-selection, return, resize and reduced motion.",
  );
} finally {
  await browser.close();
}
