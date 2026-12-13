import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { boardReady } from "./board-ready.mjs";
import { chromium } from "playwright";

const browser = await chromium.launch({ channel: "chromium" });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.route("**/api/studio", (route) => {
  const { action } = route.request().postDataJSON();
  if (action !== "status") errors.push("Unexpected request " + action);
  return route.fulfill({ json: { access: "open" } });
});
const card = (id) => page.locator('[data-id="' + id + '"]');
const outline = (id) =>
  card(id).evaluate((el) => getComputedStyle(el).outlineStyle);
const inspector = page.locator("dialog");
const quiet = async () => {
  assert.equal(await page.locator(".board .popover, dialog[open]").count(), 0);
};
const save = async (name) => {
  if (!process.env.SCREENSHOTS) return;
  mkdirSync(process.env.SCREENSHOTS, { recursive: true });
  await page.screenshot({
    path: process.env.SCREENSHOTS + "/" + name + ".png",
  });
};
async function picked(...ids) {
  const current = await page
    .locator('[data-id][aria-pressed="true"]')
    .evaluateAll((els) => els.map((el) => el.dataset.id));
  assert.deepEqual(current.sort(), ids.sort());
}
async function center(id) {
  const { x, y, width, height } = await card(id).boundingBox();
  return [x + width / 2, y + height / 2];
}
const shiftClick = async (target) => {
  await page.keyboard.down("Shift");
  await target.click();
  await page.keyboard.up("Shift");
};

try {
  await page.goto(process.env.STUDIO_URL || "http://127.0.0.1:5187");
  await boardReady(page);
  // Sample the real dots above the card, plus a control band far from it.
  const surface = () =>
    card("shot2").evaluate((el) => {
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
  await card("shot2").click();
  await page.mouse.move(50, 150);
  await page.waitForTimeout(400);
  const lifted = await surface();
  assert.ok(lifted.ratio > 1.01 && lifted.ratio < 1.03);
  assert.notEqual(lifted.shadow, beforeLift.shadow);
  assert.ok(lifted.near > beforeLift.near * 1.1);
  assert.equal(lifted.far, beforeLift.far);
  await page.mouse.click(50, 150);
  await page.waitForTimeout(440);
  const settled = await surface();
  assert.equal(settled.ratio, beforeLift.ratio);
  assert.equal(settled.shadow, beforeLift.shadow);
  // Repeated readback can switch Chromium to software antialiasing.
  assert.ok(settled.near <= beforeLift.near * 1.05);
  assert.ok(settled.near > beforeLift.near * 0.75);
  // Neither the initial click nor a Shift preview should open an editor.
  for (const [first, second] of [
    ["shot2", "line2"],
    ["line2", "shot2"],
  ]) {
    await card(first).click();
    await picked(first);
    const at = await center(second);
    await page.mouse.move(...at);
    await quiet();
    await page.keyboard.down("Shift");
    await quiet();
    assert.equal(
      await outline(first),
      "none",
      "Shift painted a second rim on " + first,
    );
    assert.equal(
      await page.locator(".strand[data-preview],.strand[data-orbit]").count(),
      0,
    );
    await page.locator(".dock .pull").waitFor();
    await page.keyboard.up("Shift");
    await quiet();
    assert.equal(await outline(first), "none");
    await page.keyboard.down("Shift");
    await page.mouse.down();
    await page.keyboard.up("Shift");
    await page.mouse.up();
    await picked(first, second);
    await page.keyboard.press("Meta+i");
    await quiet();
    await picked(first, second);
    await shiftClick(card(first));
    await picked(second);
    await page.keyboard.press("Escape");
    await picked();
    assert.equal(await outline(first), "none");
  }
  // Tabbing back to the card should still show where the keyboard is.
  await card("line2").click();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Shift+Tab");
  assert.ok(
    await card("line2").evaluate((el) => el === document.activeElement),
  );
  assert.equal(await outline("line2"), "solid");
  await page.keyboard.press("Escape");
  // The explicit inspector button selects its shot. Closing keeps the selection.
  await page.getByLabel("Inspect First look").click();
  await inspector.waitFor();
  assert.equal(
    await inspector.getByLabel("Voiceover", { exact: true }).inputValue(),
    "line2",
  );
  await page.keyboard.press("Meta+i");
  await inspector.waitFor({ state: "detached" });
  await picked("shot2");

  // Shift over a nested control addresses its card and never starts playback.
  await shiftClick(card("line2").locator(".mini-play"));
  await picked("shot2", "line2");
  assert.equal(await page.locator(".playing").count(), 0);
  // Move both cards clear of the ordered sections before testing free movement.
  const [startX, startY] = await center("line2");
  const voice = await page.locator("[data-section=voice]").boundingBox();
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move(voice.x + voice.width + 40, startY, { steps: 12 });
  await page.mouse.up();
  await card("line2").hover();
  await picked("shot2", "line2");
  assert.equal(await page.locator(".loose.picked").count(), 2);
  const [x, y] = await center("line2");
  const loose = await center("shot2");
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 37, y - 34, { steps: 8 });
  await page.mouse.up();
  const shot = await center("shot2"),
    line = await center("line2");
  assert.ok(shot[0] > loose[0] + 20);
  assert.ok(shot[1] < loose[1] - 20);
  // Fitting the scratch cards can leave the two rows on fractional pixels.
  assert.ok(Math.abs(shot[0] - loose[0] - (line[0] - x)) < 0.001);
  assert.ok(Math.abs(shot[1] - loose[1] - (line[1] - y)) < 0.001);
  await page.mouse.click(50, 150);
  await picked();
  await page.keyboard.press("Meta+z");
  const restored = await center("shot2");
  assert.ok(restored.every((value, i) => Math.abs(value - loose[i]) < 0.001));
  await page.keyboard.press("Meta+z");
  await page.keyboard.press("f");

  // The existing selection survives an additive box and a cancelled drag.
  await card("line1").click();
  const before = await center("shot2");
  const box = await card("shot2").boundingBox();
  const row = await page.locator("[data-section=shots]").boundingBox();
  await page.keyboard.down("Shift");
  await page.mouse.move(box.x - 6, row.y - 12);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width + 60, box.y + 35, { steps: 6 });
  await page.mouse.up();
  await page.keyboard.up("Shift");
  await picked("line1", "shot2", "shot3");
  await page.mouse.move(...before);
  await page.mouse.down();
  await page.mouse.move(before[0] + 50, before[1] + 15);
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await picked("line1", "shot2", "shot3");
  const cancelled = await center("shot2");
  assert.ok(cancelled.every((value, i) => Math.abs(value - before[i]) < 0.001));
  await page.keyboard.press("Escape");

  // Uppercase text and Shift-Tab inside the inspector belong to the editor.
  await card("line3").click();
  const previous = await card("line3").locator("p").innerText();
  await page.keyboard.press("Meta+i");
  const editor = page.getByLabel("Script wording");
  await editor.fill("");
  await editor.press("Shift+KeyA");
  assert.equal(await editor.inputValue(), "A");
  await editor.press("Shift+Tab");
  assert.ok(await inspector.isVisible());
  await page.keyboard.press("Escape");
  await inspector.waitFor({ state: "detached" });
  assert.equal(await card("line3").locator("p").innerText(), previous);
  await picked("line3");
  await page.keyboard.press("Escape");
  await picked();

  await card("shot1").click();
  await shiftClick(card("shot2"));
  await picked("shot1", "shot2");
  await page.locator('.dock[data-state="selected"] .pull').waitFor();
  assert.equal(await page.locator(".strand[data-orbit]").count(), 0);
  await page.keyboard.press("s");
  await page.waitForSelector('.strand.plan[data-orbit="shot1 shot2"]');
  // Verify ink on both outer edges of the pair, independently of React state.
  await page.waitForFunction(
    () => {
      const canvas = document.querySelector(".strand");
      const ctx = canvas.getContext("2d");
      return ["shot1", "shot2"].every((id, i) => {
        const rect = document
          .querySelector('[data-id="' + id + '"]')
          .getBoundingClientRect();
        const x = i ? rect.right : rect.left - 14;
        const pixels = ctx.getImageData(
          x,
          rect.top + 20,
          14,
          rect.height - 40,
        ).data;
        let ink = 0;
        for (let j = 3; j < pixels.length; j += 4) if (pixels[j] > 96) ink++;
        return ink > 100;
      });
    },
    null,
    { timeout: 4000 },
  );
  await save("pair");
  const third = await center("line2");
  await page.keyboard.down("Shift");
  await page.mouse.click(...third);
  await page.waitForSelector('.strand.plan[data-orbit="shot1 shot2 line2"]');
  await page.waitForTimeout(780);
  await save("group");
  await page.mouse.click(...third);
  await page.keyboard.up("Shift");
  await page.waitForSelector('.strand.plan[data-orbit="shot1 shot2"]');
  await quiet();
  assert.equal(await page.locator(".tag").count(), 0);
  assert.equal(await page.locator(".hint").getAttribute("data-marks"), "1");
  await page.mouse.click(75, 150);
  await page.locator(".paper.plan").waitFor();
  await page.locator('.hint[data-marks="0"]').waitFor();
  assert.equal(await page.locator(".strand[data-orbit]").count(), 0);
  await page.mouse.click(...third);
  await page.waitForSelector('.strand.plan[data-orbit="line2"]');
  assert.deepEqual(errors, []);
  console.log(
    "Cross-row selection, toggle, group drag, text entry and pickup passed.",
  );
} finally {
  await browser.close();
}
