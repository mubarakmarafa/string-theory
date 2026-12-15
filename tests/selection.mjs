import assert from "node:assert/strict";
import { stringFlow } from "./string-flow.mjs";

const {
  browser,
  page,
  open,
  card,
  key,
  center,
  point,
  picked,
  snap,
  actions,
  errors,
} = await stringFlow();
const inspector = page.locator("dialog.inline-inspector[open]");
const quiet = async () =>
  assert.equal(
    await page
      .locator(".paper,.strand[data-preview],.strand[data-orbit],dialog[open]")
      .count(),
    0,
  );
const settle = () => page.waitForTimeout(360);
const moveTo = async (id, dx, dy) => {
  const [x, y] = await center(id);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 8 });
  await page.locator(".surface[data-gesture=move]").waitFor();
};
try {
  await open();
  // Sample the real dots above the card, plus a control band far from it.
  const surface = () =>
    card("shot6").evaluate((el) => {
      const face = el.getBoundingClientRect();
      const tile = el.parentElement.getBoundingClientRect();
      const dots = document.querySelector(".field-dots");
      const base = dots.getBoundingClientRect();
      const ink = (y) => {
        const data = dots
          .getContext("2d")
          .getImageData(
            tile.x - base.x + 20,
            y - base.y,
            tile.width - 40,
            36,
          ).data;
        let sum = 0;
        for (let i = 3; i < data.length; i += 4) sum += data[i];
        return sum;
      };
      return {
        ratio: face.width / tile.width,
        near: ink(tile.y - 38),
        far: ink(tile.y - 130),
        shadow: getComputedStyle(el).boxShadow,
      };
    });
  await page.waitForFunction(
    () => document.querySelector(".field-dots").width > 900,
  );
  await page.mouse.move(50, 150);
  const beforeLift = await surface();
  await card("shot6").click();
  await page.mouse.move(50, 150);
  await page.waitForTimeout(400);
  const lifted = await surface();
  assert.ok(lifted.ratio > 1.01 && lifted.ratio < 1.03);
  assert.notEqual(lifted.shadow, beforeLift.shadow);
  assert.ok(lifted.near > beforeLift.near * 1.1);
  assert.ok(Math.abs(lifted.far - beforeLift.far) < beforeLift.far * 0.05);
  await page.mouse.click(50, 150);
  await page.waitForTimeout(440);
  const settled = await surface();
  assert.equal(settled.ratio, beforeLift.ratio);
  assert.equal(settled.shadow, beforeLift.shadow);
  // Repeated readback can switch Chromium to software antialiasing.
  assert.ok(settled.near <= beforeLift.near * 1.05);
  assert.ok(settled.near > beforeLift.near * 0.75);

  // A loose card and a strip clip can be selected together without opening
  // a tool. A second Shift-click removes exactly the chosen member.
  await card("shot6").click();
  await picked("shot6");
  await page.keyboard.down("Shift");
  await page.mouse.move(...(await center("line2")));
  await quiet();
  await page.mouse.click(...(await center("line2")));
  await page.keyboard.up("Shift");
  await picked("shot6", "line2");
  await key("Meta+i");
  await quiet();
  await point("line2", true);
  await picked("shot6");
  await key("Escape");
  await picked();
  await quiet();
  // A modifier over the play control addresses its card without auditioning it.
  await card("shot8").click();
  await card("line3")
    .locator(".mini-play")
    .click({ modifiers: ["Shift"] });
  await picked("shot8", "line3");
  assert.equal(await page.locator(".wave.playing").count(), 0);
  await key("Escape");

  await card("shot6").click();
  await point("shot7", true);
  await picked("shot6", "shot7");
  await settle();
  const pair = async () => Promise.all(["shot6", "shot7"].map(center));
  const before = await pair();
  await moveTo("shot6", 36, -27);
  await page.mouse.up();
  await settle();
  const after = await pair();
  const delta = after.map((p, i) => p.map((n, j) => n - before[i][j]));
  assert.ok(Math.hypot(...delta[0]) > 20);
  assert.ok(delta[0].every((n, i) => Math.abs(n - delta[1][i]) < 0.1));
  await picked("shot6", "shot7");
  await snap("selection-move");
  await moveTo("shot6", -20, 19);
  await key("Escape");
  await page.mouse.up();
  await settle();
  await picked("shot6", "shot7");
  const samePlace = (a, b) =>
    a.every((p, i) => p.every((n, j) => Math.abs(n - b[i][j]) < 0.1));
  assert.ok(samePlace(await pair(), after));
  await key("Meta+z");
  await settle();
  assert.ok(samePlace(await pair(), before));
  await key("Escape");

  // Command I expands an ordinary card in place. In a field, spaces, slash
  // and uppercase letters all belong to the text, even in a folded project.
  await card("line3").click();
  const original = await card("line3").locator("p").innerText();
  await key("Meta+i");
  await inspector.waitFor();
  const editor = page.getByLabel("Script wording");
  await editor.fill("");
  await editor.press("Shift+KeyA");
  await editor.press("Space");
  await editor.press("/");
  assert.equal(await editor.inputValue(), "A /");
  await editor.press("Shift+Tab");
  assert.ok(await inspector.isVisible());
  await key("Escape");
  await inspector.waitFor({ state: "detached" });
  await picked("line3");
  assert.equal(await card("line3").locator("p").innerText(), original);
  await key("Escape");

  // The same shortcut folds a composition without leaving the sheet.
  const reel = card("asset1");
  await reel.locator(".reel-header strong").click();
  await picked("asset1");
  await key("Meta+i");
  await page.locator(".composition-tracks").waitFor({ state: "detached" });
  assert.equal(await reel.getAttribute("aria-expanded"), "false");
  assert.ok(await card("shot6").isVisible());
  await key("Meta+i");
  await page.locator(".composition-tracks").waitFor();
  assert.equal(await reel.getAttribute("aria-expanded"), "true");
  await quiet();
  assert.deepEqual(errors, []);
  assert.deepEqual(actions, ["status"]);
  console.log(
    "Quiet selection, group drag, cancellation, undo, text input and in-place expansion passed.",
  );
} finally {
  await browser.close();
}
