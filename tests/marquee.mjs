import assert from "node:assert/strict";
import { stringFlow } from "./string-flow.mjs";

const {
  browser,
  page,
  open,
  button,
  key,
  box,
  center,
  picked,
  snap,
  plans,
  errors,
} = await stringFlow();
const selection = page.locator(".canvas-overlay .selection-box");
const strand = page.locator(".strand[data-marquee]");
const hint = page.locator(".hint");
const settle = () => page.waitForTimeout(220);

// Both ends sit in the side gutters. A reversed drag should select the
// same faces, and an additive box should preserve the earlier members.
async function sweep(first, last, reverse = false) {
  await settle();
  const a = await box(first),
    b = await box(last);
  const corners = [
    [a.x - 6, a.y + a.height * 0.25],
    [b.x + b.width + 6, b.y + b.height * 0.75],
  ];
  if (reverse) corners.reverse();
  await page.mouse.move(...corners[0]);
  await page.mouse.down();
  await page.mouse.move(...corners[1], { steps: 12 });
  await selection.waitFor();
  assert.equal(await strand.count(), 0);
  await snap(reverse ? "marquee-reverse" : "marquee");
  await page.mouse.up();
  await selection.waitFor({ state: "detached" });
  assert.equal(await page.locator(".strand[data-orbit],.paper").count(), 0);
}

async function draw(name, from, to, count) {
  if (name !== "Freehand") await button(name).click();
  assert.equal(await button(name).getAttribute("aria-pressed"), "true");
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move(...to, { steps: 12 });
  assert.equal(await selection.count(), 0);
  assert.equal(await strand.count(), 0);
  await page.mouse.up();
  await page.locator('.hint[data-marks="' + count + '"]').waitFor();
}

try {
  await open();
  await sweep("shot5", "shot6");
  await picked("shot5", "shot6");
  await sweep("shot6", "shot7", true);
  await picked("shot6", "shot7");
  await page.keyboard.down("Shift");
  await sweep("shot5", "shot5");
  await page.keyboard.up("Shift");
  await picked("shot5", "shot6", "shot7");
  await key("/");
  await page.locator(".paper.plan[data-tool=pen]").waitFor();
  assert.deepEqual(
    (await hint.getAttribute("data-targets")).split(" ").sort(),
    ["shot5", "shot6", "shot7"],
  );
  await page.keyboard.type("Use the three takes.");
  await key("Enter");
  await page.locator(".paper.review").waitFor();
  assert.equal(plans.length, 1);
  assert.deepEqual(
    plans[0].marks.map((m) => m.kind),
    ["group"],
  );
  assert.deepEqual(plans[0].marks[0].through, ["shot6", "shot7", "shot5"]);
  await key("Escape");
  await page.mouse.click(45, 135);
  await picked();

  await key("/");
  await page.locator(".paper.plan[data-tool=pen]").waitFor();
  const a = await box("shot5"),
    b = await box("shot6");
  const edges = (r) => [
    [r.x + 8, r.y + 7],
    [r.x + r.width - 8, r.y + r.height - 7],
  ];
  // A freehand pull across blank paper is an instruction from the first
  // drag. The shape tools draw explicit, editable marks on top of it.
  const pane = await page.locator(".surface").boundingBox();
  await draw(
    "Freehand",
    [pane.x + 21, pane.y + 160],
    [pane.x + 28, pane.y + 255],
    1,
  );
  await draw("Circle", ...edges(a), 2);
  await draw("Rectangle", ...edges(b), 3);
  await button("Undo mark").click();
  assert.equal(await hint.getAttribute("data-marks"), "2");
  await draw("Rectangle", ...edges(b).reverse(), 3);
  await draw("Arrow", await center("shot5"), await center("shot7"), 4);
  await snap("annotation-tools");
  assert.equal(plans.length, 1);
  await key("/");
  await page.locator(".paper.review").waitFor();
  assert.equal(plans.length, 2);
  const marks = plans[1].marks;
  assert.deepEqual(
    marks.map((m) => m.shape),
    ["pen", "circle", "rectangle", "arrow"],
  );
  assert.deepEqual(
    marks.map((m) => m.kind),
    ["stroke", "circle", "circle", "link"],
  );
  assert.deepEqual(
    marks.slice(1).map((m) => m.through),
    [["shot5"], ["shot6"], ["shot5", "shot7"]],
  );
  assert.equal(marks[3].from, "shot5");
  assert.equal(marks[3].to, "shot7");
  assert.deepEqual(errors, []);
  console.log(
    "Forward, reverse and additive board boxes, freehand, circle, rectangle and directed arrow passed.",
  );
} finally {
  await browser.close();
}
