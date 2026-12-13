import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { workspaceReady } from "./board-ready.mjs";
import { lines } from "../src/model.ts";

// Start from a blank board. Use a prepared reading so this also works on
// a public link without spending an agent or speech request.
const browser =
  process.env.BROWSER === "webkit"
    ? await webkit.launch()
    : await chromium.launch({ channel: "chromium" });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
const dialog = page.getByRole("dialog");
const button = (name, root = page) =>
  root.getByRole("button", { name, exact: true });
const card = (id) => page.locator('[data-id="' + id + '"]');
const capture = async (name) => {
  if (!process.env.EVIDENCE) return;
  await page.waitForTimeout(370);
  await page.screenshot({ path: process.env.EVIDENCE + "/" + name + ".png" });
};
const state = () =>
  page.evaluate(
    () =>
      Object.values(
        JSON.parse(localStorage.getItem("studio.workspace.1")),
      ).find(({ board }) => board.title === "First sip").board,
  );
const open = async (id) => {
  await card(id).dblclick();
  await dialog.waitFor();
};
const save = async () => {
  await button("Done", dialog).click();
  await dialog.waitFor({ state: "detached" });
};
page.setDefaultTimeout(7500);
try {
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/api/studio", async (r) => {
    const input = r.request().postDataJSON();
    if (input.action === "status") return r.continue();
    errors.push("Unexpected call " + input.action);
    return r.abort();
  });
  await page.addInitScript(() => {
    window.reads = [];
    const play = HTMLAudioElement.prototype.play;
    HTMLAudioElement.prototype.play = function () {
      window.reads.push(new URL(this.src).pathname);
      window.voice = this;
      return play.call(this);
    };
  });
  await page.goto(process.env.STUDIO_URL || "http://127.0.0.1:5187", {
    timeout: 60000,
  });
  await workspaceReady(page);
  await button("New asset").click();
  await dialog.getByLabel("Name").fill("First sip");
  await button("Create empty").click();
  await card("asset2").waitFor();
  await page.keyboard.press("Space");
  await button("Add a voice line").click();
  await dialog.getByLabel("Spoken words").fill(lines[0]);
  await button("Add voice line", dialog).click();
  await card("line1").waitFor();
  await button("Assets").click();
  for (const name of ["The grove", "First look", "The coast"]) {
    await button("Add a copy of " + name)
      .first()
      .click();
  }
  await page.keyboard.press("Escape");
  await page.locator(".library").waitFor({ state: "hidden" });
  for (const id of ["shot1", "shot2", "shot3"]) {
    await open(id);
    await dialog.getByLabel("Duration", { exact: true }).fill("1.5");
    await save();
  }
  assert.deepEqual(
    (await state()).shots.map((s) => s.duration),
    [1.5, 1.5, 1.5],
  );
  assert.deepEqual(await page.locator(".clip-toggle").allInnerTexts(), [
    "1.5s",
    "1.5s",
    "1.5s",
  ]);
  await open("line1");
  await dialog.getByText(/4.5s available across 3 shots/).waitFor();
  await capture("line-timing");
  await dialog.getByLabel("Finish by").selectOption("shot2");
  await save();
  await page.locator(".preview").click();
  await page.getByText(/Only 3s available/).waitFor();
  assert.deepEqual(await page.evaluate(() => window.reads), []);
  await capture("short-recovery");
  await button("Undo").click();
  await page.locator(".preview").click();
  await page.waitForFunction(
    () =>
      window.voice?.currentTime > 3.18 &&
      !!document.querySelector(".current[data-card=shot3]") &&
      !!document.querySelector(".current[data-card=line1]"),
  );
  await page.locator(".progress").waitFor({ state: "detached" });
  assert.deepEqual(
    await page.evaluate(() => [window.reads, window.voice.ended]),
    [["/take-0-0.mp3"], true],
  );
  await open("line1");
  await dialog.getByLabel("Start on").selectOption("shot2");
  await save();
  assert.deepEqual(
    (await state()).shots.map((c) => c.line),
    ["", "line1", ""],
  );
  await button("Undo").click();
  await page.reload();
  await workspaceReady(page);
  assert.equal(await button("Play First sip").innerText(), "0:04.5");
  await button("Play First sip").click();
  await page.waitForFunction(() => window.voice?.ended === true);
  assert.deepEqual(await page.evaluate(() => window.reads), ["/take-0-0.mp3"]);
  assert.deepEqual(errors, []);
  console.log(
    "Empty asset · voice first · three trims · short range and undo · one read across two cuts · retime and undo · replay after reload passed.",
  );
} catch (e) {
  await capture("failed");
  throw e;
} finally {
  await browser.close();
}
