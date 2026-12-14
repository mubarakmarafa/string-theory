import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { workspaceReady, solaURL } from "./board-ready.mjs";
import { lines } from "../src/model.ts";

// Start an empty composition beside the existing one. Use a prepared reading on
// a public link without spending an agent or speech request.
const browser =
  process.env.BROWSER === "webkit"
    ? await webkit.launch()
    : await chromium.launch({ channel: "chromium" });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
const dialog = page.getByRole("dialog");
const section = page.locator('[data-card="asset2"] .reel[data-expanded]');
const preview = section.locator(".reel-transport");
const ruler = section.getByRole("slider", { name: "Scrub composition" });
async function play() {
  await ruler.press("Home");
  await preview.click();
}
const button = (name, root = page) =>
  root.getByRole("button", { name, exact: true });
const card = (id) => page.locator('[data-id="' + id + '"]');
const capture = async (name) => {
  if (!process.env.EVIDENCE) return;
  await page.waitForTimeout(370);
  await page.screenshot({ path: process.env.EVIDENCE + "/" + name + ".png" });
};
const state = () =>
  page.evaluate(() => {
    const saved = JSON.parse(localStorage.getItem("studio.workspace.1"));
    const ref = saved.home.board.assets.find((a) => a.id === "asset2").ref;
    return saved[ref].board;
  });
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
    if (input.action === "status")
      return r.fulfill({ json: { access: "locked" } });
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
  await page.goto(solaURL, {
    timeout: 60000,
  });
  await workspaceReady(page);
  await button("Add to board").click();
  await button("Composition").click();
  await dialog.getByLabel("Name").fill("First sip");
  await button("Create empty").click();
  await card("asset2").waitFor();
  await card("asset2")
    .locator('.reel-header button[aria-label^="Expand"]')
    .click();
  await page
    .locator('.reel-face[data-id="asset2"][aria-expanded="true"]')
    .waitFor();
  assert.equal(await section.locator(".ct-clip").count(), 0);
  await button("Add to board").click();
  await button("Voice line").click();
  await dialog.getByLabel("Spoken words").fill(lines[0]);
  await button("Add voice line", dialog).click();
  await card("line1").waitFor();
  await button("Add to First sip").click();
  const voice = section.locator('[data-track-kind="voice"] .ct-clip');
  await voice.waitFor();
  assert.equal(await card("line1").count(), 1);
  assert.equal(
    (await state()).instances[await voice.getAttribute("data-id")],
    "line1",
  );
  assert.equal((await state()).shots.length, 0);
  await page.locator("#library-toggle").click();
  for (const name of ["The grove", "First look", "The coast"]) {
    await button("Add a copy of " + name)
      .first()
      .click();
  }
  await page.locator("#library-toggle").click();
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
  assert.deepEqual(await section.locator(".ct-length").allInnerTexts(), [
    "1.5s",
    "1.5s",
    "1.5s",
  ]);
  await open(await voice.getAttribute("data-id"));
  await dialog.getByText(/4.5s available across 3 shots/).waitFor();
  await capture("line-timing");
  await dialog.getByLabel("Finish by").selectOption("shot2");
  await save();
  await play();
  await page.getByText(/Only 3s available/).waitFor();
  assert.deepEqual(await page.evaluate(() => window.reads), []);
  await capture("short-recovery");
  await button("Undo").click();
  await play();
  await page.waitForFunction(
    () =>
      window.voice?.currentTime > 3.18 &&
      !!document.querySelector(".ct-clip[aria-current=time][data-id=shot3]") &&
      !!document.querySelector(
        "[data-track-kind=voice] .ct-clip[aria-current=time]",
      ),
  );
  await section.locator('.reel-transport[aria-label^="Play "]').waitFor();
  assert.deepEqual(
    await page.evaluate(() => [window.reads, window.voice.ended]),
    [["/take-0-0.mp3"], true],
  );
  await open(await voice.getAttribute("data-id"));
  await dialog.getByLabel("Start on").selectOption("shot2");
  await save();
  assert.deepEqual(
    (await state()).shots.map((c) => c.line),
    ["", await voice.getAttribute("data-id"), ""],
  );
  await button("Undo").click();
  await page.waitForFunction(() => {
    const saved = JSON.parse(localStorage.getItem("studio.workspace.1"));
    const ref = saved.home.board.assets.find((a) => a.id === "asset2").ref;
    return (
      saved[ref].board.instances[saved[ref].board.shots[0].line] === "line1"
    );
  });
  await card("asset2")
    .locator('.reel-header button[aria-label^="Collapse"]')
    .click();
  await page
    .locator('.reel-face[data-id="asset2"][aria-expanded="false"]')
    .waitFor();
  await page.reload();
  await workspaceReady(page);
  assert.equal(await button("Play First sip").innerText(), "0:04.5");
  await button("Play First sip").click();
  await page.waitForFunction(() => window.voice?.ended === true);
  assert.equal(await section.locator(".composition-tracks").count(), 0);
  assert.equal(
    await page.locator('[data-card="asset1"] .composition-tracks').count(),
    1,
  );
  assert.deepEqual(await page.evaluate(() => window.reads), ["/take-0-0.mp3"]);
  assert.deepEqual(errors, []);
  console.log(
    "Empty composition · voice first · three trims · short range and undo · one read across two cuts · retime and undo · replay after reload passed.",
  );
} catch (e) {
  await capture("failed");
  throw e;
} finally {
  await browser.close();
}
