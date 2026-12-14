import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { boardReady, solaURL } from "./board-ready.mjs";

// Compare the *composited* stroke. The underlying Rive artboard is white
// in both modes, so its alpha alone can't tell us which ink was visible.
const browser =
  process.env.BROWSER === "webkit"
    ? await webkit.launch()
    : await chromium.launch({ channel: "chromium" });
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 2,
    reducedMotion: "reduce",
  });
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/api/studio", (route) =>
    route.fulfill({ json: { access: "open" } }),
  );
  await page.addInitScript(() => {
    // A browser without a microphone can omit mediaDevices entirely.
    // Keep permission pending so the fallback message cannot cover the ink.
    Object.defineProperty(navigator, "mediaDevices", {
      value: { getUserMedia: () => new Promise(() => {}) },
    });
  });
  await page.goto(solaURL);
  await boardReady(page);
  const button = (name) => page.getByRole("button", { name, exact: true });
  const slider = (name) => page.getByRole("slider", { name, exact: true });
  async function tune(changes = {}, mode) {
    await button("Tune").click();
    if ((await button("String").getAttribute("aria-expanded")) === "false")
      await button("String").click();
    for (const [name, value] of Object.entries(changes)) {
      await slider(name).press("Enter");
      const field = page.getByLabel(name + " value", { exact: true });
      await field.fill(String(value));
      await field.press("Enter");
    }
    if (mode === "reset") {
      await button("Reset tuning").click();
      await button("Ink Difference").waitFor();
    } else if (mode) {
      await page.getByRole("button", { name: /^Ink / }).click();
      await page.getByRole("option", { name: mode }).click();
    }
    assert.equal(await slider("Stroke").getAttribute("aria-valuenow"), "1.25");
    await button("Tune").click();
    await page.mouse.move(90, 446);
  }

  async function checkCoil() {
    await page.locator(".strand[data-white]").waitFor();
    const box = await page.locator(".pull").boundingBox();
    const row = await pixels(Math.round(box.y + box.height / 2));
    const ink = row.slice(
      Math.ceil(box.x + 6),
      Math.floor(box.x + box.width - 6),
    );
    assert.ok(
      ink.some((rgb) => rgb.every((channel) => channel === 255)),
      "pure white at rest",
    );
    assert.ok(
      ink.some((rgb) => rgb.every((channel) => channel < 50)),
      "dark opening",
    );
  }

  await checkCoil();
  const shot = await page.locator('[data-id="shot3"]').boundingBox();
  const row = Math.round(shot.y + shot.height * 0.45);
  // Test a band outside the preview and its rounded header.
  const y = 95;
  await page.addStyleTag({
    content: `.surface {
    background:linear-gradient(90deg,#fafafa 25%,#808080 25% 50%,#222 50% 75%,#cf6d2b 75%) !important;
  } .field {opacity:0 !important}`,
  });
  await page.mouse.move(1320, y - 6);
  assert.ok(
    (await pixels(y))[1326].every((c) => c === 0),
    "black arrow",
  );
  await page.keyboard.press("/");
  const matches = (rgb, expected) =>
    rgb.every((channel, i) => Math.abs(channel - expected[i]) < 3);
  const overOrange = [48, 146, 212];
  for (const height of [y, row]) {
    await page.mouse.move(114, height);
    await page.mouse.down();
    await page.mouse.move(1326, height, { steps: 42 });
    if (height === y) {
      // The stroke starts at the press and reaches the pointed tip. The
      // old circle could hide up to ten missing pixels at the end.
      // WebKit can paint the SVG one frame before the Rive canvas.
      await page.waitForFunction((y) => {
        const canvas = document.querySelector("canvas.strand");
        const scale = canvas.width / innerWidth;
        const ctx = canvas.getContext("2d");
        return [114, 1326].every(
          (x) => ctx.getImageData(x * scale, y * scale, 1, 1).data[3] > 200,
        );
      }, y);
      const line = await pixels(y);
      assert.ok(line.slice(114, 124).every((rgb) => matches(rgb, [5, 5, 5])));
      const end = line.slice(1316, 1331);
      assert.ok(
        end.every((rgb) => matches(rgb, overOrange)),
        JSON.stringify(end),
      );
    }
    await page.mouse.up();
    if (height === y) {
      // Lay the wider part of the arrow across the finished stroke.
      // A second inversion would punch an orange hole through it.
      await page.mouse.move(1320, y - 6);
      const across = (await pixels(y)).slice(1316, 1336);
      assert.ok(
        across.every((rgb) => matches(rgb, overOrange)),
        JSON.stringify(across),
      );
    }
    await page.mouse.move(90, 446);
  }

  async function pixels(height) {
    const png = await page.screenshot({
      clip: { x: 0, y: height - 1, width: 1440, height: 2 },
    });
    return page.evaluate(async (data) => {
      const image = new Image();
      image.src = "data:image/png;base64," + data;
      await image.decode();
      const ctx = new OffscreenCanvas(image.width, image.height).getContext(
        "2d",
      );
      ctx.drawImage(image, 0, 0);
      const samples = ctx.getImageData(
        0,
        image.height / 2,
        image.width,
        1,
      ).data;
      return Array.from({ length: 1440 }, (_, i) =>
        Array.from(samples.slice(i * 8, i * 8 + 3)),
      );
    }, png.toString("base64"));
  }
  // An isolated reversal within four pixels is usually a specular highlight
  // or a single dark seed. Broad changes on the same picture should survive.
  function reversals(line) {
    let short = 0,
      total = 0;
    let last = shot.x;
    for (let i = Math.ceil(shot.x) + 5; i < shot.x + shot.width - 5; i++) {
      if (line[i][0] > 127 === line[i - 1][0] > 127) continue;
      if (i - last <= 4) short++;
      last = i;
      total++;
    }
    return { short, total };
  }
  async function checkDifference() {
    await page.locator(".ink-masks").waitFor({ state: "hidden" });
    const line = await pixels(y);
    assert.ok(line[500].every((c) => c >= 125 && c <= 130));
    assert.ok(matches(line[1200], overOrange));
  }
  await checkDifference();
  // Chromium can report dimensions as soon as the WebP header arrives.
  // Let the other shots appear first, even on a local connection.
  if (browser.browserType() === chromium) {
    const session = await page.context().newCDPSession(page);
    await session.send("Network.emulateNetworkConditionsByRule", {
      offline: false,
      matchedNetworkConditions: [
        {
          urlPattern: new URL("/clip-2.webp", solaURL).href,
          latency: 80,
          downloadThroughput: 188_000,
          uploadThroughput: -1,
        },
      ],
    });
  }
  await tune({}, "Black & white");
  await page.locator(".ink-sample").waitFor();
  const initial = await pixels(y);
  for (const i of [200, 500, 860, 1200]) {
    const light = i === 860;
    assert.ok(
      initial[i].every((c) => (light ? c > 245 : c < 10)),
      JSON.stringify({ i, rgb: initial[i] }),
    );
  }
  // A visible layer only confirms that *some* picture was sampled. Check
  // for coverage on this shot before measuring the composited colours.
  await page.waitForFunction(
    ({ x, y }) => {
      const sample = document.querySelector(".ink-sample");
      const box = sample.getBoundingClientRect();
      const px = ((x - box.left) * sample.width) / box.width;
      const py = ((y - box.top) * sample.height) / box.height;
      return sample.getContext("2d").getImageData(px, py, 1, 1).data[3] > 0;
    },
    { x: shot.x + shot.width / 2, y: row },
    { polling: 80 },
  );
  const smooth = reversals(await pixels(row));
  await tune({ "Sample Size": 0, Softness: 0 });
  await page.locator(".ink-sample").waitFor({ state: "hidden" });
  const raw = reversals(await pixels(row));
  assert.ok(
    raw.short > 4 && smooth.short < raw.short / 2,
    JSON.stringify({ raw, smooth }),
  );
  await tune({ Threshold: 60 });
  assert.ok((await pixels(y))[500].every((c) => c > 245));
  await tune({}, "reset");
  await checkDifference();
  await tune({}, "Black & white");
  await page.locator(".ink-sample").waitFor();
  assert.deepEqual((await pixels(y))[500], initial[500]);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await page.locator(".pull").waitFor();
  // The button is visible before the strand finishes travelling home.
  await checkCoil();
  assert.equal(await page.locator(".ink-masks canvas:visible").count(), 0);
  assert.deepEqual(errors, []);
  console.log(
    "Difference on first visit and reset. Optional black & white reversals",
    raw.short,
    "to",
    smooth.short,
  );
} finally {
  await browser.close();
}
