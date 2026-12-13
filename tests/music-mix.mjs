import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { boardReady, workspaceReady } from "./board-ready.mjs";

const browser =
  process.env.BROWSER === "webkit"
    ? await webkit.launch()
    : await chromium.launch({ channel: "chromium" });
const page = await browser.newPage({ viewport: { width: 1280, height: 760 } });
const errors = [];
const card = (id) => page.locator('[data-id="' + id + '"]');
const button = (name, root = page) =>
  root.getByRole("button", { name, exact: true });
const dialog = page.getByRole("dialog");
const slider = (name) => dialog.getByRole("slider", { name, exact: true });
const snap = async (name) => {
  if (process.env.EVIDENCE)
    await page.screenshot({ path: process.env.EVIDENCE + "/" + name + ".png" });
};
const close = (value, expected) =>
  assert.ok(
    Math.abs(value - expected) < 0.004,
    value + " differs from " + expected,
  );
const current = () => page.evaluate(() => window.gains.at(-1).gain.value);
const song = () =>
  page.evaluate(
    () =>
      JSON.parse(localStorage.getItem("studio.workspace.1")).a1.board.music[0],
  );
try {
  page.setDefaultTimeout(11000);
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => {
    window.gains = [];
    window.voices = [];
    const gain = AudioContext.prototype.createGain;
    AudioContext.prototype.createGain = function () {
      const g = gain.call(this);
      window.gains.push(g);
      return g;
    };
    const original = HTMLAudioElement.prototype.play;
    HTMLAudioElement.prototype.play = function () {
      window.voices.push(this);
      return original.call(this);
    };
  });
  await page.route("**/api/studio", (r) => {
    const input = r.request().postDataJSON();
    if (input.action === "status") return r.continue();
    errors.push("Unexpected " + input.action);
    return r.abort();
  });
  await page.goto(process.env.STUDIO_URL || "http://127.0.0.1:5187", {
    timeout: 60000,
  });
  await boardReady(page);
  await button("Assets").click();
  await button("Add a copy of Evening light").first().click();
  await page.keyboard.press("Escape");
  await page.locator(".library").waitFor({ state: "hidden" });
  await card("music1").dblclick();
  const duck = dialog.getByRole("switch", { name: "Duck under voice" });
  await duck.click();
  await slider("Music dip").waitFor();
  await slider("Reduction").fill("12");
  await slider("Release").fill("0.65");
  await button("Play mix").click();
  await page.waitForFunction(() => window.voices[0]?.currentTime > 0.7);
  const ducked = await current();
  close(ducked, 0.28 * 10 ** (-12 / 20));
  await snap("music-duck");
  await slider("Reduction").fill("6");
  await page.waitForTimeout(140);
  close(await current(), 0.28 * 10 ** (-6 / 20));
  await slider("Music dip").press("ArrowDown");
  assert.equal(+(await slider("Reduction").inputValue()), 6.5);
  await slider("Reduction").fill("12");
  await page.waitForFunction(() => window.voices[0].ended);
  await page.waitForTimeout(840);
  close(await current(), 0.28);
  assert.deepEqual(
    await page.evaluate(() => [window.gains.length, window.voices.length]),
    [1, 1],
  );
  await button("Stop", dialog).click();
  await slider("Mix position").fill("8.8");
  await button("Play mix").click();
  await page.waitForFunction(() => window.voices[1]?.currentTime > 0.83);
  assert.ok(
    await page.evaluate(() => window.voices[1].src.endsWith("/take-0-1.mp3")),
  );
  close(await current(), ducked);
  await button("Done", dialog).click();
  await dialog.waitFor({ state: "detached" });
  assert.equal((await song()).duck.depth, 12);
  await button("Undo").click();
  assert.equal((await song()).duck, undefined);
  await button("Redo").click();
  assert.equal((await song()).duck.release, 0.65);
  await page.reload();
  await boardReady(page);
  await card("music1").dblclick();
  await slider("Music dip").waitFor();
  assert.equal(await duck.getAttribute("aria-checked"), "true");
  await dialog.getByLabel("Follow voice").selectOption("line2");
  await button("Play mix").click();
  await page.waitForFunction(() => window.voices[0]?.currentTime > 0.6);
  close(await current(), 0.28);
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "detached" });
  assert.equal((await song()).duck.lines, undefined);
  // An unplaced track can still be auditioned, including authored fades.
  await button("Back to parent board").click();
  await workspaceReady(page);
  await button("Assets").click();
  await button("Add a copy of Evening light").first().click();
  await page.keyboard.press("Escape");
  await page.locator(".library").waitFor({ state: "hidden" });
  await card("music1").dblclick();
  await dialog.locator("summary").click();
  await slider("Fade in").fill("5");
  await slider("Mix position").fill("2");
  await button("Preview", dialog).click();
  await page.waitForFunction(
    () => +document.querySelector(".mix-scrub")?.value > 2.2,
  );
  const partial = await current();
  assert.ok(partial > 0.11 && partial < 0.18, String(partial));
  await slider("Music volume").fill("0.05");
  await page.waitForTimeout(120);
  assert.ok((await current()) < 0.05);
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "detached" });
  assert.deepEqual(errors, []);
  console.log(
    "Browser gain under voice",
    ducked,
    "and in the gap",
    0.28,
    "· live adjustment without restart, seeking, targeted line, cancel, undo, redo and reload passed.",
  );
} catch (e) {
  await snap("failed-mix");
  throw e;
} finally {
  await browser.close();
}
