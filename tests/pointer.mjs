import assert from "node:assert/strict";
import { stringFlow } from "./string-flow.mjs";

const safari = process.env.BROWSER === "webkit";
const { browser, page, open, button, key, route, errors, snap } =
  await stringFlow({ safari, scale: 2 });
const card = page.locator(".surface [data-id=shot6]");
const cursor = page.locator(".canvas-pointer");
const save = (name) => snap("pointer-" + name);

async function point() {
  const box = await card.boundingBox();
  const x = Math.round(box.x + box.width * 0.76);
  const y = Math.round(box.y + box.height * 0.47);
  await page.mouse.move(x, y);
  return { x, y };
}

// Compare the rendered outlines to the original 24 px artwork at the
// physical click point. Splitting a curve must not change its silhouette.
const originals = {
  arrow: {
    anchor: 3.37195,
    d: "M5.9772 2.76754C3.98919 2.08778 2.08777 3.98917 2.76754 5.97719L7.68519 20.3592C8.43653 22.5565 11.5045 22.663 12.4064 20.523L14.7382 14.9899C14.786 14.8764 14.8764 14.786 14.9899 14.7382L20.523 12.4064C22.663 11.5045 22.5565 8.43653 20.3592 7.68519L5.9772 2.76754Z",
  },
  circle: {
    anchor: 12,
    d: "M12 2C6.47715 2 2 6.47715 2 12C2 17.5228 6.47715 22 12 22C17.5228 22 22 17.5228 22 12C22 6.47715 17.5228 2 12 2Z",
  },
};
async function aligned(shape, at) {
  await cursor.waitFor();
  const expected = originals[shape];
  await page.waitForFunction(
    (shape) => {
      const svg = document.querySelector(".canvas-pointer");
      const opacity = +getComputedStyle(svg.querySelector("g")).opacity;
      const start = svg.querySelector("path").getPointAtLength(0);
      return (
        svg.dataset.shape === shape &&
        (shape === "arrow"
          ? opacity === 1 && Math.abs(start.x - 2.60525) < 0.001
          : opacity === 0 && Math.abs(start.y + 10) < 0.001)
      );
    },
    shape,
    { timeout: 2500 },
  );
  const actual = await cursor.evaluate(
    (svg, { x, y, anchor, d }) => {
      const path = svg.querySelector("path");
      const ref = document.createElementNS(svg.namespaceURI, "path");
      ref.setAttribute("d", d);
      const length = path.getTotalLength(),
        reference = ref.getTotalLength();
      const matrix = path.getScreenCTM();
      let error = 0;
      for (let i = 0; i <= 64; i++) {
        const p = path
          .getPointAtLength((length * i) / 64)
          .matrixTransform(matrix);
        const q = ref.getPointAtLength((reference * i) / 64);
        error = Math.max(
          error,
          Math.hypot(p.x - x + anchor - q.x, p.y - y + anchor - q.y),
        );
      }
      return {
        error,
        native: getComputedStyle(document.elementFromPoint(x, y)).cursor,
      };
    },
    { ...at, ...expected },
  );
  assert.ok(actual.error < 0.1, shape + " offset " + actual.error);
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
  await page.clock.install();
  await open();
  // Reverse the pickup halfway through. The leading edge should stay on
  // the same curve instead of restarting from either finished silhouette.
  const origin = await point();
  await page.clock.pauseAt(
    new Date(await page.evaluate(() => Date.now() + 180)),
  );
  const leadingEdge = () =>
    cursor.evaluate((svg) => {
      const path = svg.querySelector("path");
      const edge = path
        .getPointAtLength(0)
        .matrixTransform(path.getScreenCTM());
      return edge.y;
    });
  await key("/");
  await page.clock.runFor(64);
  const halfway = await leadingEdge();
  assert.ok(
    halfway > origin.y - 9 && halfway < origin.y - 2,
    "intermediate outline",
  );
  await page.keyboard.press("Escape");
  await page.clock.runFor(16);
  assert.ok(
    Math.abs((await leadingEdge()) - halfway) < 3,
    "continuous reversal",
  );
  await page.clock.runFor(760);
  await page.clock.resume();
  await aligned("arrow", origin);

  // Clicking the coil and pausing on the control used to play the whole
  // morph out of sight. Reveal it only once, on the first move onto paper.
  await page.locator(".pull").click();
  await page.clock.pauseAt(
    new Date(await page.evaluate(() => Date.now() + 440)),
  );
  await cursor.waitFor({ state: "hidden" });
  await page.mouse.move(origin.x, origin.y);
  await page.clock.runFor(64);
  const revealed = await leadingEdge();
  assert.ok(
    revealed > origin.y - 9 && revealed < origin.y - 2,
    "visible pickup",
  );
  await page.clock.runFor(420);
  await aligned("circle", origin);
  const cancel = await button("Cancel").boundingBox();
  await page.mouse.move(
    cancel.x + cancel.width / 2,
    cancel.y + cancel.height / 2,
  );
  await cursor.waitFor({ state: "hidden" });
  await page.mouse.move(origin.x, origin.y);
  await page.clock.runFor(32);
  assert.ok(Math.abs((await leadingEdge()) - origin.y + 10) < 0.01);
  await page.clock.resume();
  await page.keyboard.press("Escape");
  await aligned("arrow", origin);
  const zooms = new Set();
  for (const zoom of [null, "Zoom out", "Zoom in", "Zoom in"]) {
    if (zoom) await button(zoom).click();
    zooms.add(await page.locator(".zoom").innerText());
    let at = await point();
    await aligned("arrow", at);
    if (!zoom) await save("arrow");
    await key("/");
    await page.mouse.move(125, 145);
    at = await point();
    await aligned("circle", at);
    if (!zoom) await save("circle");
    await page.mouse.click(at.x, at.y);
    await page.locator(".strand[data-orbit=shot6]").waitFor();
    await aligned("arrow", at);
    if (!zoom) await save("held");
    await page.keyboard.press("Escape");
    await page.locator(".paper").waitFor({ state: "hidden" });
  }
  assert.equal(zooms.size, 3);
  // An intentional point in the drawer keeps the same cursor and hotspot.
  await button("Assets").click();
  await page.locator(".library-item").first().waitFor();
  await page.waitForFunction(() => !document.documentElement.dataset.drawer);
  await key("/");
  const ref = page.locator(".library[data-planning] .library-item").first();
  await ref.hover();
  const rect = await ref.boundingBox();
  const reference = {
    x: Math.round(rect.x + rect.width / 2),
    y: Math.round(rect.y + rect.height / 2),
  };
  await page.mouse.move(reference.x, reference.y);
  await aligned("circle", reference);
  await key("Escape");
  await button("Assets").click();
  await page.waitForFunction(() => !document.documentElement.dataset.drawer);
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
  // Keyboard focus can pan the card. Check the current hit point.
  const reduced = await point();
  await key("/");
  await aligned("circle", reduced);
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
  await open();
  await native(await point());
  const touch = await browser.newPage({ hasTouch: true, isMobile: true });
  await touch.route("**/api/studio", route);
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
    "Pointer silhouettes, held selection, zoom and native cursor fallbacks passed.",
  );
} finally {
  await browser.close();
}
