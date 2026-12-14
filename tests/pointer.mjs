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

// Compare the arrow to the original artwork at the physical click point.
// Only its contrast can change when the strand starts to follow it.
const arrow = {
  anchor: 3.37195,
  d: "M5.9772 2.76754C3.98919 2.08778 2.08777 3.98917 2.76754 5.97719L7.68519 20.3592C8.43653 22.5565 11.5045 22.663 12.4064 20.523L14.7382 14.9899C14.786 14.8764 14.8764 14.786 14.9899 14.7382L20.523 12.4064C22.663 11.5045 22.5565 8.43653 20.3592 7.68519L5.9772 2.76754Z",
};
async function aligned(at, inverted = false) {
  await cursor.waitFor();
  assert.equal(await cursor.count(), 1);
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
      const ink = svg.closest(".strand-ink");
      return {
        error,
        fill: getComputedStyle(path).fill,
        blend: ink && getComputedStyle(ink).mixBlendMode,
        native: getComputedStyle(document.elementFromPoint(x, y)).cursor,
      };
    },
    { ...at, ...arrow },
  );
  assert.ok(actual.error < 0.1, "Arrow offset " + actual.error);
  assert.equal(actual.native, "none");
  assert.equal(actual.fill, inverted ? "rgb(255, 255, 255)" : "rgb(0, 0, 0)");
  assert.equal(actual.blend, inverted ? "difference" : null);
}

async function native(at, tab = page) {
  await tab
    .locator(".canvas-pointer")
    .waitFor({ state: "hidden", timeout: 2000 });
  const value = await tab.evaluate(
    ({ x, y }) => getComputedStyle(document.elementFromPoint(x, y)).cursor,
    at,
  );
  assert.notEqual(value, "none");
  return value;
}

async function control(selector, expected, fraction = 0.5) {
  const box = await page
    .locator(".reel[data-expanded] " + selector)
    .first()
    .boundingBox();
  const at = {
    x: Math.round(box.x + box.width * fraction),
    y: Math.round(box.y + box.height / 2),
  };
  await page.mouse.move(at.x, at.y);
  assert.equal(await native(at), expected, selector);
  return at;
}

try {
  await page.clock.install();
  await open();
  // The clip buttons double as string targets. Ordinary hovering should
  // show exactly one native cursor, including over nested icons and gaps.
  await aligned(await point());
  await control(".reel-screen", "grab");
  await control(".ct-add", "pointer");
  await control(".ct-ruler", "ew-resize");
  await control('[data-lane="voice"] .ct-lane', "ew-resize", 0.88);
  await control(".ct-clip", "grab");
  await button("Tune").click();
  await button("Surface").click();
  await page
    .getByRole("radiogroup", { name: "Timeline" })
    .getByRole("radio", { name: "On" })
    .click();
  await button("Surface").click();
  await button("Tune").click();
  await page.locator('.composition-tracks[data-mode="timeline"]').waitFor();
  const clip = await control(".ct-clip", "grab");
  await page.mouse.down();
  await page.mouse.move(clip.x + 9, clip.y);
  const drag = { x: clip.x + 9, y: clip.y };
  assert.equal(await native(drag), "grabbing");
  const released = await point();
  await native(released);
  // Toggling pan while the clip still owns capture must not reveal
  // a second cursor over the card underneath.
  await page.keyboard.down("Space");
  await page.mouse.move(released.x - 1, released.y);
  await page.keyboard.up("Space");
  await page.mouse.move(released.x, released.y);
  await native(released);
  await key("Escape");
  await page.mouse.up();
  await aligned(released);
  await key("Escape"); // Clear the strip focused by Space.
  const rest = await control(".ct-clip", "grab");
  // Freeze the last frame with the mic at rest. The new arrow must
  // already invert the picture before Rive advances the travelling line.
  await page.locator(".strand.idle[data-white]").waitFor();
  await page.clock.pauseAt(
    new Date(await page.evaluate(() => Date.now() + 180)),
  );
  assert.equal(
    await page
      .locator(".strand-ink")
      .evaluate((e) => getComputedStyle(e).mixBlendMode),
    "normal",
  );
  await key("/");
  await save("first-frame");
  await aligned(rest, true);
  await key("Escape");
  assert.equal(await native(rest), "grab");
  await page.clock.resume();
  // The arrow must stay under a stationary hand from the first frame
  // of pickup through the instant of release.
  const origin = await point();
  await page.clock.pauseAt(
    new Date(await page.evaluate(() => Date.now() + 180)),
  );
  await key("/");
  for (const ms of [0, 16, 48, 160, 420]) {
    if (ms) await page.clock.runFor(ms);
    await aligned(origin, true);
  }
  await key("Escape");
  await aligned(origin);
  await page.clock.resume();

  // Pick up from the toolbar, cross the canvas, stop to orbit, visit a
  // native control, then come back. There should be one arrow throughout.
  await page.locator(".pull").click();
  await page.clock.pauseAt(
    new Date(await page.evaluate(() => Date.now() + 440)),
  );
  await cursor.waitFor({ state: "hidden" });
  for (let i = 0; i < 12; i++) {
    const at = { x: origin.x + (i - 11) * 13, y: origin.y };
    await page.mouse.move(at.x, at.y);
    await page.clock.runFor(16);
    await aligned(at, true);
  }
  await page.clock.runFor(720);
  await aligned(origin, true);
  const cancel = await button("Cancel").boundingBox();
  await page.mouse.move(
    cancel.x + cancel.width / 2,
    cancel.y + cancel.height / 2,
  );
  await cursor.waitFor({ state: "hidden" });
  await page.mouse.move(origin.x, origin.y);
  await page.clock.runFor(32);
  await aligned(origin, true);
  await page.clock.resume();
  await page.keyboard.press("Escape");
  await aligned(origin);
  const zooms = new Set();
  for (const zoom of [null, "Zoom out", "Zoom in", "Zoom in"]) {
    if (zoom) await button(zoom).click();
    zooms.add(await page.locator(".zoom").innerText());
    let at = await point();
    await aligned(at);
    if (!zoom) await save("arrow");
    await key("/");
    await page.mouse.move(125, 145);
    at = await point();
    await aligned(at, true);
    if (!zoom) await save("following");
    await page.mouse.click(at.x, at.y);
    await page.locator(".strand[data-orbit=shot6]").waitFor();
    await aligned(at);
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
  await aligned(reference, true);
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
  await aligned(await point());
  await page.locator(".clip-toggle").first().hover();
  await cursor.waitFor({ state: "hidden" });
  const over = await point();
  await page.mouse.down();
  await page.mouse.move(over.x + 30, over.y + 15, { steps: 3 });
  await page.locator(".surface[data-gesture=move]").waitFor();
  await native({ x: over.x + 30, y: over.y + 15 });
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await aligned(await point());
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
  await aligned(reduced, true);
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
    "Arrow geometry, pickup, following, timeline capture, stationary handoffs, zoom and native cursor fallbacks passed.",
  );
} finally {
  await browser.close();
}
