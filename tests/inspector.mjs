import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { boardReady, solaURL } from "./board-ready.mjs";
import { runPlan } from "../server/runtime.mjs";

const browser = await chromium.launch({
  channel: "chromium",
  args: [
    "--use-fake-device-for-media-stream",
    "--use-fake-ui-for-media-stream",
  ],
});
const page = await browser.newPage({
  viewport: { width: 1440, height: 900 },
  permissions: ["microphone"],
});
const card = (id) => page.locator('[data-id="' + id + '"]');
const press = (key) => page.keyboard.press(key);
const dialog = page.locator("dialog.inline-inspector[open]");
const errors = [];
page.setDefaultTimeout(15000);
const transcript = "Join these two clips with a half-second J-cut.";
page.on("pageerror", (e) => errors.push(e.message));
async function snap(name) {
  if (!process.env.SCREENSHOTS) return;
  mkdirSync(process.env.SCREENSHOTS, { recursive: true });
  await page.waitForTimeout(700);
  await page.screenshot({
    path: process.env.SCREENSHOTS + "/" + name + ".png",
  });
}
const show = async () => {
  await press("Meta+i");
  await dialog.waitFor();
  assert.equal(await dialog.evaluate((el) => el.matches(":modal")), false);
  assert.equal(await dialog.locator(".veil").count(), 0);
  await page.waitForTimeout(260);
};
const leave = async (save = false) => {
  await press(save ? "Meta+i" : "Escape");
  await dialog.waitFor({ state: "detached" });
};
async function ask(text, label) {
  const input = dialog.getByLabel("Ask for a control");
  await input.fill(text);
  await input.press("Enter");
  const control = dialog.getByRole("slider", { name: label });
  const errors = dialog.locator(".inspect-message:not(.proposal)");
  await control.or(errors).first().waitFor();
  assert.equal(
    await errors.count(),
    0,
    await page
      .locator(".inspect-message")
      .allTextContents()
      .then((a) => a.join(" ")),
  );
  return control;
}
// A legal contrast curve can erase every detail. Measure the rendered picture
// away from the rounded corners, ignoring the brightest and darkest 5%.
async function pictureRange(photo) {
  const png = await photo.screenshot();
  return page.evaluate(async (data) => {
    const image = new Image();
    image.src = "data:image/png;base64," + data;
    await image.decode();
    const ctx = new OffscreenCanvas(100, 100).getContext("2d");
    ctx.drawImage(image, 0, 0, 100, 100);
    const pixels = ctx.getImageData(10, 10, 80, 80).data;
    const luma = [];
    for (let i = 0; i < pixels.length; i += 4)
      luma.push(
        0.2126 * pixels[i] + 0.7152 * pixels[i + 1] + 0.0722 * pixels[i + 2],
      );
    luma.sort((a, b) => a - b);
    return (
      luma[Math.floor(luma.length * 0.95)] -
      luma[Math.floor(luma.length * 0.05)]
    );
  }, png.toString("base64"));
}
let calls = 0;
try {
  await page.addInitScript(() => {
    const start = MediaRecorder.prototype.start;
    MediaRecorder.prototype.start = function (...args) {
      start.apply(this, args);
      window.testRecorder = this;
    };
  });
  if (process.env.DEMO_CODE)
    await page.addInitScript(
      (code) => sessionStorage.setItem("demo", code),
      process.env.DEMO_CODE,
    );
  await page.route("**/api/studio", async (route) => {
    const input = route.request().postDataJSON();
    if (["voiceSession", "captionSession"].includes(input.action))
      return route.fulfill({ status: 502, json: { error: "Offline" } });
    if (input.action === "listen")
      return route.fulfill({ json: { text: transcript, words: [] } });
    if (input.action === "speak")
      return route.fulfill({
        path: "public/take-0-0.mp3",
        contentType: "audio/mpeg",
      });
    if (input.action === "direct") {
      calls++;
      if (!input.inspector)
        assert.deepEqual(
          input.marks.find((m) => m.kind === "circle").through.toSorted(),
          ["shot2", "shot3"],
        );
      if (process.env.LIVE === "1") return route.continue();
      const call = !input.inspector
        ? {
            name: "join",
            args: {
              target: null,
              first: "shot2",
              second: "shot3",
              offset: -0.5,
            },
          }
        : {
            name: "control",
            args:
              input.inspector === "cut1"
                ? {
                    target: "cut1",
                    name: "Crossfade",
                    preset: "crossfade",
                    amount: 0,
                    code: "",
                  }
                : {
                    target: "shot2",
                    name: "Golden hour",
                    preset: "custom",
                    amount: 0,
                    code: "return {warmth:amount*.68,contrast:-amount}",
                  },
          };
      return route.fulfill({ json: await runPlan(input, [call]) });
    }
    if (process.env.LIVE === "1") return route.continue();
    return route.fulfill({ json: { access: "open" } });
  });
  await page.goto(solaURL);
  await boardReady(page);
  await card("shot2").click();
  await snap("selection");
  await show();
  await snap("shot");
  const warmth = await ask(
    "Give me one custom slider named Golden Hour that raises warmth and lowers contrast together.",
    /golden hour/i,
  );
  await warmth.press("End");
  const photo = dialog.locator(".asset .photo");
  assert.match(
    await photo.getAttribute("style"),
    /contrast\([0-9]{1,2}(\.\d+)?%\)/,
  );
  const range = await pictureRange(photo);
  assert.ok(
    range > 12,
    `Golden Hour at maximum lost picture detail (luma range ${range})`,
  );
  await warmth.blur();
  await snap("custom");
  await leave();
  await show();
  assert.equal(
    await dialog.getByRole("slider", { name: /golden hour/i }).count(),
    0,
  );
  await leave();
  await press("Escape");
  const a = await card("shot2").boundingBox(),
    b = await card("shot3").boundingBox();
  const x = (a.x + b.x + b.width) / 2,
    y = a.y + a.height / 2;
  await press("/");
  await page.waitForFunction(() => window.testRecorder?.state === "recording");
  await page.mouse.move(x, a.y - 4);
  await page.mouse.down();
  for (let i = 1; i <= 72; i++) {
    const t = (Math.PI * 2 * i) / 72;
    await page.mouse.move(
      x + (x - a.x + 5) * Math.sin(t),
      y - (a.height / 2 + 4) * Math.cos(t),
    );
  }
  await page.mouse.up();
  await page.waitForTimeout(620);
  await snap("circle");
  assert.equal(calls, 1);
  // Finish listening before opening the new cut's controls.
  await press("/");
  await card("cut1").or(page.locator(".paper.review")).first().waitFor();
  assert.equal(
    await card("cut1").count(),
    1,
    (await page.locator(".hint,.toast").allTextContents()).join(" "),
  );
  await page.getByRole("button", { name: "Keep", exact: true }).click();
  await page.locator(".paper").waitFor({ state: "hidden" });
  await snap("joined");
  await card("cut1").click();
  await show();
  assert.equal(await dialog.getByLabel("Sound cut").inputValue(), "-0.5");
  assert.deepEqual(await page.locator(".cut-sources > div").allTextContents(), [
    "First look",
    "Citrus burst",
  ]);
  await snap("transition");
  const slider = await ask(
    "Add a crossfade slider for smoothing out the sound at the transition.",
    /fade/i,
  );
  await slider.press("Home");
  for (let i = 0; i < 4; i++) await slider.press("PageUp");
  const value = await slider.inputValue();
  await dialog.getByRole("button", { name: "L-cut", exact: true }).click();
  assert.equal(await dialog.getByLabel("Sound cut").inputValue(), "0.5");
  await page.mouse.move(1120, 775);
  await snap("crossfade");
  await leave(true);
  await show();
  assert.equal(
    await dialog.getByRole("slider", { name: /fade/i }).inputValue(),
    value,
  );
  await leave();
  await press("Meta+z");
  await show();
  assert.equal(await dialog.getByRole("slider", { name: /fade/i }).count(), 0);
  assert.equal(await dialog.getByLabel("Sound cut").inputValue(), "-0.5");
  await leave();
  await press("Meta+z");
  await card("cut1").waitFor({ state: "detached" });
  assert.deepEqual(errors, []);
  console.log(
    "Inspector, custom look, circle, join, follow-up, save, cancel and undo passed.",
  );
} catch (err) {
  await page.screenshot({ path: "/tmp/inspector-failure.png" });
  console.error(
    errors,
    await page.locator(".hint,.inspect-message,.toast").allTextContents(),
  );
  throw err;
} finally {
  await browser.close();
}
