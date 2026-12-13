import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { boardReady } from "./board-ready.mjs";

const host = process.env.STUDIO_URL || "http://127.0.0.1:5187";
const save = process.env.SCREENSHOTS;
const shots = save || "/tmp/string-checks";
mkdirSync(shots, { recursive: true });
const browser = await chromium.launch({ channel: "chromium" });
const page = await browser.newPage({
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 1,
});
const errors = [];
const submitted = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("console", (m) => {
  if (m.type() === "warning" || m.type() === "error")
    console.log(m.text().slice(0, 120));
});
page.on("request", (req) => {
  if (
    req.url().endsWith("/api/studio") &&
    req.postDataJSON()?.action === "direct"
  )
    submitted.push(req.postDataJSON());
});
const wait = (ms) => page.waitForTimeout(ms);
const show = async (name) => {
  await page.screenshot({ path: shots + "/" + name + ".png" });
  console.log(name, await page.locator(".hint,.toast").allTextContents());
};
const center = async (sel) => {
  const r = await page.locator(sel).first().boundingBox();
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
};
const at = (id) => center('[data-id="' + id + '"]');
const checkAssignment = async (shot, line, capture = false) => {
  await page.locator('[data-id="' + shot + '"]').click();
  const inspector = page.locator("dialog");
  assert.equal(await inspector.count(), 0);
  await page.keyboard.press("Meta+i");
  const assignment = inspector.getByLabel("Voiceover", { exact: true });
  assert.equal(await assignment.inputValue(), line);
  if (capture) {
    await inspector.evaluate(async (dialog) => {
      const motion = dialog.getAnimations({ subtree: true });
      await Promise.allSettled(
        motion
          .filter((a) => a.effect.getTiming().iterations !== Infinity)
          .map((a) => a.finished),
      );
    });
    await show("shot-inspector");
  }
  await page.keyboard.press("Escape");
  await inspector.waitFor({ state: "detached" });
};
const drag = async (a, b, bend = 0) => {
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  for (let i = 1; i <= 24; i++) {
    const t = i / 24;
    await page.mouse.move(
      a.x + (b.x - a.x) * t,
      a.y + (b.y - a.y) * t + bend * Math.sin(t * 2 * Math.PI),
    );
  }
  await page.mouse.up();
};
try {
  await page.goto(host);
  await page.waitForSelector(".strand[data-engine=rive]");
  // The idle drawing layer must leave the board visible from the first frame.
  const alpha = await page.locator(".strand").evaluate(async (canvas) => {
    const context = canvas.getContext("2d");
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
    return context.getImageData(1, 1, 1, 1).data[3];
  });
  assert.equal(alpha, 0, "An opaque startup layer covered the board");
  console.log(
    "GPU adapter available:",
    await page.evaluate(async () => !!(await navigator.gpu?.requestAdapter())),
  );
  if (process.env.DEMO_CODE) {
    await page.locator(".unlock").click();
    await page.locator(".access input").fill(process.env.DEMO_CODE);
    await page.locator(".access input").press("Enter");
    await page.waitForSelector(".unlock", { state: "hidden" });
  }
  await boardReady(page);
  const strandFilter = () =>
    page.locator(".strand").evaluate((el) => getComputedStyle(el).filter);
  const restingInk = await strandFilter();
  await show("shell");
  const first = await at("shot1"),
    second = await at("shot2"),
    third = await at("line3"),
    line2 = await at("line2");
  await drag(await center(".ball"), second);
  await page.waitForSelector(".strand[data-orbit=shot2]");
  await wait(650);
  await show("orbit");
  await page.keyboard.press("Escape");
  await page.locator(".pull").click();
  await page.mouse.move(760, 465, { steps: 12 });
  await wait(850);
  assert.equal(
    await strandFilter(),
    restingInk,
    "Pickup changed the color of the strand",
  );
  await show("pulled");
  // The whole visible strand should be at the pointer after pickup.
  const bounds = await page.locator(".strand").evaluate((canvas) => {
    const { width, height } = canvas;
    const rgba = canvas.getContext("2d").getImageData(0, 0, width, height).data;
    let ink = 0,
      far = 0;
    for (let i = 3; i < rgba.length; i += 4) {
      if (rgba[i] < 32) continue;
      ink++;
      const px = (i - 3) / 4;
      far = Math.max(
        far,
        Math.hypot((px % width) - 760, Math.floor(px / width) - 465),
      );
    }
    return { ink, far };
  });
  // At rest the 22 px curl breathes by a pixel. Include the outside
  // edge of the stroke and its antialiasing in the sampled ink.
  assert.ok(
    bounds.ink > 55 && bounds.far >= 20 && bounds.far <= 26,
    JSON.stringify(bounds),
  );
  await page.mouse.click(first.x, first.y);
  await page.waitForSelector(".strand[data-orbit=shot1]");
  assert.equal(await page.locator(".tag").count(), 0);
  await page.keyboard.press("Backspace");
  await drag(second, third, 32);
  await wait(860);
  const links = page.locator(".field-link");
  const targets = () => page.locator(".hint").getAttribute("data-targets");
  assert.equal(await targets(), "shot2 line3");
  assert.equal(await links.count(), 0);
  assert.ok(await page.locator(".field-dots").isVisible());
  await show("connection");
  assert.equal(submitted.length, 0);
  const showLinks = async (name) => {
    const tune = page.getByRole("button", { name: "Tune", exact: true });
    await tune.click();
    await page.getByRole("button", { name: "Surface", exact: true }).click();
    await page
      .getByRole("radiogroup", { name: "Dot Links" })
      .getByRole("radio", { name })
      .click();
    await tune.click();
  };
  await showLinks("On");
  await links.waitFor();
  await drag(first, line2);
  assert.equal(await links.count(), 2);
  await page.keyboard.press("Backspace");
  assert.equal(await links.count(), 1);
  await showLinks("Off");
  assert.equal(await links.count(), 0);
  assert.equal(await targets(), "shot2 line3");
  assert.equal(submitted.length, 0);
  if (!process.env.LIVE) {
    console.log("Pass LIVE=1 with configured keys to exercise paid calls.");
    process.exitCode = 0;
  } else {
    await page.keyboard.press("Enter");
    // A literal link can finish between two animation frames.
    await page.waitForSelector(".paper.working, .paper.done");
    if (await page.locator(".paper.working").isVisible()) await show("working");
    await page.waitForSelector(".paper.done", { timeout: 27000 });
    assert.equal(await page.locator(".tag").count(), 0);
    await wait(180);
    await show("readback");
    await page.waitForSelector(".pull");
    await page.waitForSelector(".strand[data-returning]");
    await wait(240);
    await show("return");
    await page.waitForSelector(".strand[data-returning]", {
      state: "detached",
    });
    await show("result");
    assert.equal(submitted.length, 1);
    await checkAssignment("shot2", "line3", true);
    await page.keyboard.press("Escape");
    await page.locator(".recall").click();
    await page.keyboard.press("Backspace");
    await drag(first, { x: (line2.x + third.x) / 2 - 3, y: line2.y }, -31);
    await page.keyboard.press("Enter");
    await page.waitForSelector(".paper.review", { timeout: 27000 });
    await wait(530);
    await show("wrong-result");
    assert.equal(submitted.at(-1).marks[0].to, "line2");
    await drag(line2, third);
    await wait(250);
    await show("recovery");
    assert.equal(
      await page.locator(".hint").getAttribute("data-targets"),
      "shot1 line3",
    );
    await page.keyboard.press("Enter");
    await page.waitForSelector(".paper.done", { timeout: 27000 });
    await wait(300);
    await show("corrected");
    await page.waitForSelector(".pull");
    await checkAssignment("shot1", "line3");
    await page.locator('[aria-label="Undo"]').click();
    await checkAssignment("shot1", "line1");
  }
  assert.deepEqual(errors, []);
} catch (e) {
  await show("failure");
  console.log(errors);
  throw e;
} finally {
  await browser.close();
}
