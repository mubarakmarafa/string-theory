import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { storageKey } from "../src/workspace.ts";
import { boardReady, solaURL } from "./board-ready.mjs";

const browser = await chromium.launch({ channel: "chromium" });
const host = solaURL;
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
// Undo moves the entire tile back with a transition. Measure the resting
// geometry, including when the reel has made room for newly loose cards.
const settle = () =>
  page.evaluate(async () => {
    await new Promise(requestAnimationFrame);
    await Promise.allSettled(
      Array.from(document.querySelectorAll(".tile")).flatMap((tile) =>
        tile.getAnimations().map((a) => a.finished),
      ),
    );
  });
const key = async (k) => {
  await page.keyboard.press(k);
  if (k.endsWith("+z")) await settle();
};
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
const button = (name) => page.getByRole("button", { name, exact: true });
const saved = () =>
  page.evaluate((key) => JSON.parse(localStorage.getItem(key)), storageKey);
const picked = () =>
  page
    .locator(".surface [data-id][aria-pressed=true]")
    .evaluateAll((els) => els.map((e) => e.dataset.id).sort());
const clear = () => page.mouse.click(100, 190);
const shiftReel = async (dx, dy) => {
  const r = await card("asset1").locator(".reel-header strong").boundingBox();
  const x = r.x + r.width / 2,
    y = r.y + r.height / 2;
  await drag([x, y], [x + dx, y + dy]);
};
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
  page.setDefaultTimeout(8000);
  // Keep a hot reload from replacing an in-progress pointer gesture.
  await page.routeWebSocket(/^ws:\/\/127\.0\.0\.1:\d+\/\?token=/, () => {});
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () => new Promise(() => {});
  });
  await page.route("**/api/**", async (route) => {
    const data = route.request().postDataJSON();
    if (data.action === "status")
      return route.fulfill({ json: { access: "open" } });
    if (data.action !== "direct") {
      errors.push("Unexpected API request " + data.action);
      return route.abort();
    }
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
  await page.goto(host, { timeout: 60000 });
  await boardReady(page);
  // The composition moves as a unit, including its track targets.
  const before = await rect("asset1"),
    first = await center("shot1");
  await shiftReel(-58, 36);
  close((await rect("asset1")).x, before.x - 58);
  close((await center("shot1"))[1], first[1] + 36);
  assert.deepEqual(await picked(), ["asset1"]);
  await key("Meta+z");
  close((await rect("asset1")).x, before.x);
  await key("Meta+Shift+z");
  close((await rect("asset1")).y, before.y + 36);
  await key("Meta+z");
  await key("f");
  const fitted = await rect("asset1");
  await button("Zoom in").click();
  const scaled = await rect("asset1");
  close(scaled.width, fitted.width * 1.15);
  await page.keyboard.down("Space");
  await move("shot2", 60, 30);
  await page.keyboard.up("Space");
  close((await rect("asset1")).x, scaled.x + 60);
  close((await rect("asset1")).y, scaled.y + 30);
  assert.equal(await page.locator("dialog[open]").count(), 0);
  await key("f");
  close((await rect("asset1")).x, fitted.x);
  await clear();
  // Moving a shot to the canvas carries the read with it, leaving two real loose
  // pictures and their audio to move, align and use as instruction targets.
  for (const id of ["shot2", "shot3"]) {
    await card(id).click();
    await button("Move to canvas").click();
    await page.locator('[data-card="' + id + '"]').waitFor();
    await settle();
  }
  await key("f");
  await button("Zoom out").click();
  assert.deepEqual(
    await page
      .locator(".loose:not(.reel-tile)")
      .evaluateAll((els) => els.map((e) => e.dataset.card).sort()),
    ["line2", "line3", "shot2", "shot3"],
  );
  await card("shot2").click();
  assert.deepEqual(await picked(), ["shot2"]);
  const original = await rect("shot2"),
    other = await rect("shot3");
  close(original.x, other.x);
  await move("shot2", 3, -54, true);
  await page
    .locator(".canvas-overlay line")
    .first()
    .waitFor({ state: "attached" });
  await show("align");
  await page.mouse.up();
  close((await rect("shot2")).x, other.x);
  close((await rect("shot2")).y, original.y - 54);
  assert.equal(await page.locator(".board .popover, dialog[open]").count(), 0);
  await key("Meta+z");
  close((await rect("shot2")).y, original.y);
  await key("Meta+Shift+z");
  close((await rect("shot2")).y, original.y - 54);
  await key("Meta+z");
  await clear();
  await drag(
    [other.x - 14, other.y - 10],
    [original.x + original.width / 2, original.y + original.height / 2],
    true,
  );
  await page.locator(".selection-box").waitFor();
  assert.equal(await page.locator(".paper").count(), 0);
  await page.mouse.up();
  assert.deepEqual(await picked(), ["shot2", "shot3"]);
  await move("shot2", 64, 0);
  close((await rect("shot2")).x, original.x + 64);
  close((await rect("shot3")).x, other.x + 64);
  await key("Meta+z");
  close((await rect("shot3")).x, other.x);
  await clear();
  await card("shot3").click();
  await card("shot2").click({ modifiers: ["Shift"] });
  assert.deepEqual(await picked(), ["shot2", "shot3"]);
  await clear();
  await move("shot2", 76, 0);
  await clear();
  const from = await card("shot2").boundingBox(),
    to = await card("line3").boundingBox();
  const tune = button("Tune");
  await tune.click();
  await button("Surface").click();
  await page
    .getByRole("radiogroup", { name: "Dot Links" })
    .getByRole("radio", { name: "On" })
    .click();
  await tune.click();
  await key("/");
  await drag(await center("shot2"), await center("line3"), true);
  await link.waitFor({ state: "visible" });
  await page.mouse.up();
  await wait(620);
  assert.ok((await dotCount()) > 65);
  await show("gather");
  assert.equal(plans.length, 0);
  await key("Enter");
  await page.locator(".dock.done").waitFor();
  assert.equal(plans.length, 1);
  const [mark] = plans[0].marks;
  assert.deepEqual([mark.from, mark.to], ["shot2", "line3"]);
  close(plans[0].layout.shot2[0], from.x);
  close(plans[0].layout.line3[1], to.y);
  await button("Back to tools").click();
  await link.waitFor();
  const previous = await link.boundingBox();
  await move("line3", 46, 0);
  await wait(170);
  const after = await link.boundingBox();
  // The vertical link sits halfway across the shared span of both cards.
  close(after.x, previous.x + 23);
  assert.ok((await dotCount()) > 35);
  await show("arranged");
  await key("Meta+z");
  close((await link.boundingBox()).x, previous.x);
  await key("Meta+z");
  await link.waitFor({ state: "detached" });
  await clear();
  await card("line2").click();
  await key("Meta+i");
  const inspector = page.locator("dialog[open]");
  await inspector.getByLabel("Script wording").fill("Try the other take.");
  const voice = inspector.getByLabel("Voice", { exact: true });
  await voice.selectOption("1");
  await inspector.getByRole("button", { name: "Done" }).click();
  await inspector.waitFor({ state: "detached" });
  assert.equal(await card("line2").getAttribute("aria-pressed"), "true");
  assert.match(await card("line2").innerText(), /other take/);
  await button("Undo").click();
  assert.doesNotMatch(await card("line2").innerText(), /other take/);
  await card("line2").click();
  await key("Meta+i");
  assert.equal(await voice.inputValue(), "0");
  await key("Escape");
  await inspector.waitFor({ state: "detached" });
  const snapshot = await saved();
  assert.deepEqual(
    snapshot.a1.board.shots.map((s) => s.name),
    ["The grove", "The coast"],
  );
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "gpu", { value: undefined }),
  );
  await page.reload({ timeout: 60000 });
  await boardReady(page);
  assert.deepEqual(
    (await saved()).home.layout.shot2,
    snapshot.home.layout.shot2,
  );
  assert.deepEqual(await picked(), []);
  // Drop one picture almost directly on top of the other. Both must stay
  // visible and individually addressable, including with motion disabled.
  await move("shot3", 154, 42);
  await clear();
  const [x, y] = await center("shot3");
  await drag(await center("shot2"), [x + 24, y + 20]);
  await clear();
  await settle();
  for (const id of ["shot2", "shot3"]) {
    const hits = await page.evaluate(
      ([x, y]) =>
        document
          .elementsFromPoint(x, y)
          .filter((el) => el.matches(".shot"))
          .map((el) => el.dataset.id),
      await center(id),
    );
    assert.deepEqual(hits, [id]);
  }
  await key("/");
  await page.mouse.click(...(await center("shot2")));
  await page.locator(".strand[data-orbit=shot2]").waitFor();
  await key("Meta+z");
  await drag(await center("shot2"), await center("line3"));
  await page.locator('.hint[data-targets="shot2 line3"]').waitFor();
  assert.equal(await page.locator(".shimmer").isVisible(), false);
  await key("Escape");
  await page.locator(".pull").waitFor();
  assert.equal(await page.locator(".strand[data-returning]").count(), 0);
  assert.equal(plans.length, 1);
  assert.deepEqual(errors, []);
  console.log(
    "Composition, guides, shift and marquee selection, camera, named targets, inspector undo, reload and separate hit targets passed.",
  );
} catch (error) {
  await show("canvas-failure");
  console.error(errors);
  throw error;
} finally {
  await browser.close();
}
