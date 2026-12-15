import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { direct } from "../server/agent.mjs";
import { boardReady, solaURL } from "./board-ready.mjs";

const host = solaURL;
const live = process.env.LIVE === "1";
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
const key = (name) => page.keyboard.press(name);
const button = (name) => page.getByRole("button", { name, exact: true });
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
  await key("Meta+i");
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
  page.setDefaultTimeout(8500);
  // Gesture-only plans never need mic permission or hosted speech. Exercise
  // the same local pairing rule as the server, including its near-miss path.
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () => new Promise(() => {});
  });
  if (!live)
    await page.route("**/api/**", async (route) => {
      const body = route.request().postDataJSON();
      if (body.action === "status")
        return route.fulfill({ json: { access: "open" } });
      if (
        body.action !== "direct" ||
        body.speech.length ||
        body.marks.length !== 1 ||
        body.marks[0].kind !== "link"
      ) {
        errors.push("Unexpected API request " + body.action);
        return route.abort();
      }
      return route.fulfill({ json: await direct(body) });
    });
  await page.goto(host, { timeout: 60000 });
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
  if (live && process.env.DEMO_CODE) {
    await key("/");
    await page.locator(".unlock").click();
    await page.locator(".access input").fill(process.env.DEMO_CODE);
    await page.locator(".access input").press("Enter");
    await page.waitForSelector(".unlock", { state: "hidden" });
    await key("Escape");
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
  await button("Pull string").click();
  await page.mouse.move(210, 360, { steps: 12 });
  await wait(850);
  assert.equal(
    await strandFilter(),
    restingInk,
    "Pickup changed the color of the strand",
  );
  await show("pulled");
  // The curl surrounds the visible arrow. Its click point is at the tip.
  const bounds = await page.locator(".strand").evaluate((canvas) => {
    const { width, height } = canvas;
    const arrow = document
      .querySelector(".canvas-pointer path")
      .getBoundingClientRect();
    const x = arrow.x + arrow.width / 2;
    const y = arrow.y + arrow.height / 2;
    const rgba = canvas.getContext("2d").getImageData(0, 0, width, height).data;
    let ink = 0,
      near = Infinity,
      far = 0;
    for (let i = 3; i < rgba.length; i += 4) {
      if (rgba[i] < 32) continue;
      ink++;
      const px = (i - 3) / 4;
      const radius = Math.hypot(
        (px % width) + 0.5 - x,
        Math.floor(px / width) + 0.5 - y,
      );
      near = Math.min(near, radius);
      far = Math.max(far, radius);
    }
    return { ink, near, far };
  });
  // At rest the 22 px curl breathes by a pixel. Include the outside
  // edge of the stroke and its antialiasing in the sampled ink.
  assert.ok(
    bounds.ink > 55 && bounds.near > 16 && bounds.far >= 20 && bounds.far <= 26,
    JSON.stringify(bounds),
  );
  await page.mouse.click(first.x, first.y);
  await page.waitForSelector(".strand[data-orbit=shot1]");
  assert.equal(await page.locator(".tag").count(), 0);
  await key("Meta+z");
  await drag(second, third);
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
  await key("Meta+z");
  assert.equal(await links.count(), 1);
  await showLinks("Off");
  assert.equal(await links.count(), 0);
  assert.equal(await targets(), "shot2 line3");
  assert.equal(submitted.length, 0);
  await key("Enter");
  await page.waitForSelector(".paper.working, .paper.done");
  if (await page.locator(".paper.working").isVisible()) await show("working");
  await page.waitForSelector(".paper.done", { timeout: 27000 });
  assert.equal(await page.locator(".tag").count(), 0);
  await wait(180);
  await show("readback");
  await button("Back to tools").click();
  await page.locator(".dock.idle").waitFor();
  await page.locator(".strand[data-returning]").waitFor({ state: "attached" });
  await wait(160);
  await show("return");
  await page.locator(".strand[data-returning]").waitFor({ state: "detached" });
  await show("result");
  assert.equal(submitted.length, 1);
  assert.equal(submitted[0].marks[0].from, "shot2");
  assert.equal(submitted[0].marks[0].to, "line3");
  await checkAssignment("shot2", "line3", true);
  // Restore the original voice lane before trying a deliberately uncertain link.
  await button("Undo").click();
  await checkAssignment("shot2", "line2");
  await page.mouse.click(210, 360);
  await key("/");
  const two = await page.locator('[data-id="line2"]').boundingBox();
  await drag(await at("shot1"), {
    x: two.x + two.width + 8,
    y: two.y + two.height / 2,
  });
  await key("/");
  await page.waitForSelector(".paper.review", { timeout: 27000 });
  await page.locator(".repair").filter({ hasText: "Line 2" }).waitFor();
  await wait(360);
  await show("wrong-result");
  assert.equal(submitted.at(-1).marks[0].to, "line2");
  assert.equal(submitted.at(-1).marks[0].uncertain, true);
  await drag(await at("line2"), await at("line3"));
  await page.locator('.hint[data-targets="shot1 line3"]').waitFor();
  await wait(250);
  await show("recovery");
  await key("Enter");
  await page.waitForSelector(".paper.done", { timeout: 27000 });
  await wait(300);
  await show("corrected");
  await button("Back to tools").click();
  await checkAssignment("shot1", "line3");
  await button("Undo").click();
  await checkAssignment("shot1", "line1");
  await button("Redo").click();
  await checkAssignment("shot1", "line3");
  await button("Undo").click();
  await page.mouse.click(210, 360);
  // A handwritten instruction is still just a draft until it is sent.
  await key("/");
  await page.keyboard.type("Hold this beat.");
  const input = page.getByLabel("Write on the board");
  assert.equal(await input.inputValue(), "Hold this beat.");
  await page.locator('[data-writer="user"] .handwriting-ink').waitFor();
  await wait(540);
  await show("writing");
  await key("Escape");
  await page.locator(".dock.idle").waitFor();
  await page.locator('[data-writer="user"]').waitFor({ state: "hidden" });
  assert.equal(submitted.length, 3);
  assert.equal(await button("Redo").isEnabled(), true);
  assert.deepEqual(errors, []);
  console.log(
    "Pickup, pointing, links, recovery, undo and redo, and a written draft passed",
    live ? "on the server" : "offline",
  );
} catch (e) {
  await show("failure");
  console.log(errors);
  throw e;
} finally {
  await browser.close();
}
