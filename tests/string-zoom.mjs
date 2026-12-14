// Exercise the real drawing surface with the mic pending, so the incoming
// marks and board geometry can be compared without a live edit.
import assert from "node:assert/strict";
import { stringFlow } from "./string-flow.mjs";

const { browser, page, button, open, key, center, point, plans, errors, snap } =
  await stringFlow({
    safari: process.env.BROWSER === "webkit",
  });
const board = page.locator(".workspace-board");
const zoom = () =>
  board.evaluate((b) => Number(b.style.getPropertyValue("--board-zoom")));
const field = page.getByLabel("Write on the board");
const orbit = (ids) =>
  page.locator('.strand[data-orbit="' + ids + '"]').waitFor();
const fit = () => page.locator(".zoom button").nth(1).click();
function near(actual, expected, tolerance = 2) {
  for (const [i, a] of actual.entries())
    assert.ok(
      Math.abs(a - expected[i]) < tolerance,
      JSON.stringify({ actual, expected }),
    );
}
const settle = () =>
  page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
async function wheel(delta) {
  const z = await zoom();
  await page.keyboard.down("Control");
  await page.mouse.wheel(0, delta);
  await page.keyboard.up("Control");
  await page.waitForFunction(
    (before) =>
      Number(
        document
          .querySelector(".workspace-board")
          .style.getPropertyValue("--board-zoom"),
      ) !== before,
    z,
  );
  assert.ok(delta < 0 ? (await zoom()) > z : (await zoom()) < z);
}
async function pinch([x, y]) {
  const z = await zoom();
  await page.evaluate(
    ([x, y]) => {
      const el = document.elementFromPoint(x, y);
      for (const [type, scale] of [
        ["gesturestart", 1],
        ["gesturechange", 1.1],
        ["gesturechange", 1.35],
        ["gestureend", 1.35],
      ]) {
        const event = new Event(type, { bubbles: true, cancelable: true });
        Object.assign(event, { scale, clientX: x, clientY: y });
        // The end may arrive outside the drawing surface.
        const target = type === "gestureend" ? document.body : el;
        if (target.dispatchEvent(event))
          throw Error(type + " reached the browser");
      }
    },
    [x, y],
  );
  await settle();
  near([await zoom()], [z * 1.35], 0.001);
}
async function onInk(p) {
  await page.waitForFunction(([x, y]) => {
    const el = document.querySelector(".strand");
    const pixels = el
      .getContext("2d")
      .getImageData(Math.round(x) - 5, Math.round(y) - 5, 11, 11).data;
    return pixels.some((a, i) => i % 4 === 3 && a > 128);
  }, p);
}
try {
  await open();
  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = () => new Promise(() => {});
  });
  const z = await zoom();
  const a = await center("shot6");
  await page.mouse.move(...a);
  await key("/");
  await page.locator(".paper.plan").waitFor();
  await point("shot6");
  await orbit("shot6");
  await wheel(-170);
  near(await center("shot6"), a);
  await point("shot7", true);
  await orbit("shot6 shot7");
  await wheel(170);
  near([await zoom()], [z], 0.001);
  await button("Zoom in").click();
  await button("Zoom out").click();
  await fit();
  near(await center("shot6"), a);
  await orbit("shot6 shot7");
  await key("Escape");

  // An arrow and its target should still coincide after pinch and pan.
  await page.mouse.move(...a);
  await key("/");
  await button("Arrow").click();
  await page.mouse.move(...a);
  await page.mouse.down();
  await page.mouse.move(...(await center("shot7")), { steps: 12 });
  await page.mouse.wheel(0, 75);
  await settle();
  near(await center("shot6"), a);
  await page.mouse.up();
  await page.mouse.move(750, 711);
  await onInk(a);
  const b = await center("shot7");
  await pinch(b);
  near(await center("shot7"), b);
  await page.mouse.wheel(-115, 46);
  await page.waitForFunction(
    (y) =>
      document
        .querySelector('.surface [data-id="shot7"]')
        .getBoundingClientRect().bottom < y,
    b[1] + 52,
  );
  near(await center("shot7"), [b[0] + 115, b[1] - 46]);
  await onInk(await center("shot6"));
  await onInk(await center("shot7"));
  await snap("zoom-arrow");
  // A CSS resize can change the board's origin before its camera updates.
  // Keep the same two ends as both drawers take their share of the width.
  await fit();
  await page.setViewportSize({ width: 1300, height: 780 });
  await settle();
  await onInk(await center("shot6"));
  for (const selector of [
    "#library-toggle",
    "#history-toggle",
    "#history-toggle",
    "#library-toggle",
  ]) {
    await page.locator(selector).click();
    await page.waitForFunction(() => !document.documentElement.dataset.drawer);
    await settle();
    await onInk(await center("shot6"));
    await onInk(await center("shot7"));
  }
  await page.mouse.move(...(await center("shot6")));
  for (let i = 0; i < 8; i++) {
    await wheel(-75);
    await wheel(75);
  }
  await wheel(-115);
  await onInk(await center("shot6"));
  await onInk(await center("shot7"));
  await key("/");
  await page.locator(".paper.review").waitFor();
  const [link] = plans[0].marks;
  assert.deepEqual([link.from, link.to], ["shot6", "shot7"]);
  near(link.points[0], await center("shot6"), 3);
  near(link.points.at(-1), await center("shot7"), 3);
  await fit();
  await key("Escape");

  // A floating note keeps its caret. Its first word keeps its original target.
  const origin = await center("shot6");
  await page.mouse.move(...origin);
  await key("/");
  await page.keyboard.type("Focus ");
  await field.waitFor({ state: "attached" });
  await button("Zoom in").click();
  assert.ok(await field.evaluate((el) => el === document.activeElement));
  await page.keyboard.type("here.");
  assert.equal(await field.inputValue(), "Focus here.");
  assert.equal(plans.length, 1);
  const dest = await center("shot6");
  await key("Enter");
  await page.locator(".paper.review").waitFor();
  const plan = plans[1];
  assert.equal(plan.speech[0].text, "Focus here.");
  assert.equal(plan.speech[0].focus[0].id, "shot6");
  near(plan.marks[0].points[0], dest);
  assert.deepEqual(errors, []);
  console.log(
    "Wheel, pinch, fit, pan, selection, painted arrow, typed focus and sent targets passed.",
  );
} finally {
  await browser.close();
}
