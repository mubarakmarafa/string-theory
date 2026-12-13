import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { boardReady } from "./board-ready.mjs";

const browser = await chromium.launch({ channel: "chromium" });
const host = process.env.STUDIO_URL || "http://127.0.0.1:5187";
const shots = process.env.SCREENSHOTS || "/tmp/string-checks";
mkdirSync(shots, { recursive: true });
const errors = [],
  plans = [];
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on("pageerror", (error) => errors.push(error.message));
const card = (id) => page.locator('[data-id="' + id + '"]');
// The face lifts on selection. Its tile owns the fixed board coordinates.
const rect = (id) => page.locator('[data-card="' + id + '"]').boundingBox();
const center = async (id) => {
  const r = await card(id).boundingBox();
  return [r.x + r.width / 2, r.y + r.height / 2];
};
const wait = (ms) => page.waitForTimeout(ms);
const show = (name) => page.screenshot({ path: shots + "/" + name + ".png" });
const key = (k) => page.keyboard.press(k);
const close = (x, y) =>
  assert.ok(Math.abs(x - y) < 1.2, x + " should be close to " + y);
const drag = async (start, end, hold = false) => {
  await page.mouse.move(...start);
  await page.mouse.down();
  await page.mouse.move(...end, { steps: 12 });
  if (!hold) await page.mouse.up();
};
const move = async (id, dx, dy, hold) => {
  const [x, y] = await center(id);
  await drag([x, y], [x + dx, y + dy], hold);
};
const moveSection = async (kind, dx, dy) => {
  const r = await page.locator(`[data-handle="${kind}"]`).boundingBox();
  const x = r.x + r.width / 2,
    y = r.y + r.height / 2;
  await drag([x, y], [x + dx, y + dy]);
};
async function scratchPair() {
  // Make room to drag both shots fully above the section and its handle.
  await page.getByLabel("Zoom out").dblclick();
  await card("shot2").click();
  await card("shot3").click({ modifiers: ["Shift"] });
  const row = await page.locator("[data-section=shots]").boundingBox();
  const [x, y] = await center("shot2");
  await drag([x, y], [x, row.y - (await rect("shot2")).height]);
  await card("shot2").click();
  assert.deepEqual(
    await page
      .locator(".loose")
      .evaluateAll((els) => els.map((e) => e.dataset.card).sort()),
    ["line2", "line3", "shot2", "shot3"],
  );
  close((await rect("shot2")).y, (await rect("shot3")).y);
}
const link = page.locator(".field-link");
const dotCount = () =>
  link.evaluate((canvas) => {
    const data = canvas
      .getContext("2d")
      .getImageData(0, 0, canvas.width, canvas.height).data;
    let count = 0;
    // The gathered beads are denser than the surrounding grid. Composite
    // against white so transparent pixels don't count as dark ones.
    for (let i = 0; i < data.length; i += 4) {
      const brightest = Math.max(data[i], data[i + 1], data[i + 2]);
      const contrast = ((255 - brightest) * data[i + 3]) / 255;
      if (contrast > 110) count++;
    }
    return count;
  });
try {
  await page.route("**/api/studio", async (route) => {
    const data = route.request().postDataJSON();
    if (data.action === "status")
      return route.fulfill({ json: { access: "open" } });
    if (data.action === "speak")
      return route.fulfill({
        path: "public/take-0-1.mp3",
        contentType: "audio/mpeg",
      });
    assert.equal(data.action, "direct");
    plans.push(data);
    const board = structuredClone(data.board);
    board.shots[1].line = "line3";
    await route.fulfill({
      json: {
        board,
        changed: ["shot2"],
        report: "Line 3 now plays with First look.",
      },
    });
  });
  await page.goto(host);
  await boardReady(page);
  await scratchPair();
  await page.getByLabel("Zoom out").dblclick();
  const original = await rect("shot2");
  assert.equal(await card("shot2").getAttribute("aria-pressed"), "true");
  assert.equal(await page.locator(".board .popover, dialog[open]").count(), 0);
  await move("shot2", 0, -76, true);
  await page.waitForSelector(".canvas-overlay line", {
    state: "attached",
    timeout: 2000,
  });
  await show("align");
  await page.mouse.up();
  assert.equal(await page.locator(".board .popover, dialog[open]").count(), 0);
  close((await rect("shot2")).y, original.y - 76);
  await key("Meta+z");
  close((await rect("shot2")).y, original.y);
  await key("Meta+Shift+z");
  close((await rect("shot2")).y, original.y - 76);
  await key("Meta+z");
  await drag(
    [original.x - 10, original.y - 12],
    [original.x + original.width + 100, original.y + 95],
  );
  assert.equal(await page.locator(".picked").count(), 2);
  const other = await rect("shot3");
  await move("shot2", 0, -88);
  close((await rect("shot3")).y, other.y - 88);
  await key("Meta+z");
  close((await rect("shot3")).y, other.y);
  await key("Meta+z");
  await key("f");
  assert.equal(await page.locator(".loose").count(), 0);
  const fitted = await rect("shot2");
  await page.getByLabel("Zoom in").click();
  const scaled = await rect("shot2");
  close(scaled.width, fitted.width * 1.15);
  await page.keyboard.down("Space");
  await move("shot2", 60, 30);
  await page.keyboard.up("Space");
  close((await rect("shot2")).x, scaled.x + 60);
  assert.equal(await page.locator(".progress").count(), 0);
  await key("f");
  close((await rect("shot2")).x, fitted.x);
  await page.mouse.click(36, 155);
  // Separate the endpoints without changing either card's playback order.
  await page.getByLabel("Zoom out").click();
  await moveSection("shots", -42, -86);
  const from = await rect("shot2");
  await moveSection("voice", 144, 46);
  const to = await rect("line3");
  const tune = page.getByRole("button", { name: "Tune", exact: true });
  await tune.click();
  await page.getByRole("button", { name: "Surface", exact: true }).click();
  await page
    .getByRole("radiogroup", { name: "Dot Links" })
    .getByRole("radio", { name: "On" })
    .click();
  await tune.click();
  await key("s");
  await drag(await center("shot2"), await center("line3"), true);
  await link.waitFor({ state: "visible" });
  await page.mouse.up();
  await wait(720);
  assert.ok((await dotCount()) > 65);
  await show("gather");
  assert.equal(plans.length, 0);
  await key("Enter");
  await page.waitForSelector(".paper.done");
  assert.equal(plans.length, 1);
  const [mark] = plans[0].marks;
  assert.deepEqual([mark.from, mark.to], ["shot2", "line3"]);
  close(plans[0].layout.shot2[0], from.x);
  close(plans[0].layout.line3[1], to.y);
  await page.waitForSelector(".strand[data-returning]");
  await page.waitForSelector(".strand[data-returning]", { state: "detached" });
  await link.waitFor();
  const previous = await link.boundingBox();
  await moveSection("voice", -110, -35);
  await wait(160);
  // The displaced read moves aside and the assigned one now occupies
  // the same column as the shot. Its vertical link follows their overlap.
  const after = await link.boundingBox();
  close(after.x, previous.x - 55);
  close(after.height, previous.height - 35);
  assert.ok((await dotCount()) > 35);
  await show("arranged");
  await key("Meta+z");
  close((await link.boundingBox()).x, previous.x);
  close((await link.boundingBox()).height, previous.height);
  await key("Meta+z");
  await link.waitFor({ state: "detached" });
  close((await rect("line3")).x, to.x);
  await key("Meta+z");
  await key("Meta+z");
  await card("line2").click();
  await key("Meta+i");
  const inspector = page.locator("dialog");
  await page.getByLabel("Script wording").fill("Try the other take.");
  const voice = inspector.getByLabel("Voice", { exact: true });
  await voice.selectOption("1");
  await inspector.getByRole("button", { name: "Done" }).click();
  await inspector.waitFor({ state: "detached" });
  assert.equal(await card("line2").getAttribute("aria-pressed"), "true");
  assert.match(await card("line2").innerText(), /other take/);
  // A single undo restores both edits from this visit to the inspector.
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  assert.equal(await inspector.count(), 0);
  assert.doesNotMatch(await card("line2").innerText(), /other take/);
  await card("line2").click();
  await key("Meta+i");
  assert.equal(await voice.inputValue(), "0");
  await key("Escape");
  await inspector.waitFor({ state: "detached" });
  await page.locator(".title").click();
  await page.getByText("Reset board").click();
  assert.equal(await page.locator(".picked").count(), 0);
  // The frontmost face wins a hit after an overlap, with or without a GPU.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "gpu", { value: undefined }),
  );
  await page.reload();
  await boardReady(page);
  await scratchPair();
  await drag(await center("shot2"), await center("shot3"));
  close((await rect("shot2")).x, (await rect("shot3")).x);
  close((await rect("shot2")).y, (await rect("shot3")).y);
  await key("Escape");
  await key("s");
  await page.mouse.click(...(await center("shot3")));
  await page.waitForSelector(".strand[data-orbit=shot2]");
  await key("Backspace");
  await drag(await center("shot3"), await center("line3"));
  await link.waitFor();
  assert.ok((await dotCount()) > 35);
  assert.equal(await page.locator(".shimmer").isVisible(), false);
  await key("Escape");
  await page.waitForSelector(".pull");
  assert.equal(await page.locator(".strand[data-returning]").count(), 0);
  assert.deepEqual(errors, []);
  console.log(
    "Drag, guides, group, camera, undo, named moved targets, visible links and reduced motion passed.",
  );
} catch (error) {
  await show("canvas-failure");
  console.error(errors);
  throw error;
} finally {
  await browser.close();
}
