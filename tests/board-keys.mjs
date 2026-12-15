import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { boardReady, solaURL } from "./board-ready.mjs";

const safari = process.env.BROWSER === "webkit";
const browser = safari
  ? await webkit.launch()
  : await chromium.launch({ channel: "chromium" });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.setDefaultTimeout(12000);
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const key = (k) => page.keyboard.press(k);
const card = (id) => page.locator(`[data-id="${id}"]`);
const focused = (selector) =>
  page.waitForFunction((s) => document.activeElement?.matches(s), selector);
const dialog = page.getByRole("dialog");
const button = (name) => page.getByRole("button", { name, exact: true });
const project = page.locator(".project-title");
const tracks = page.locator(".composition-tracks");
const asset = card("asset1");
const settings = asset.locator('[title="Composition details"]');
const transport = asset.locator(".reel-transport");
const title = (name) =>
  page.waitForFunction(
    (value) =>
      document
        .querySelector('.reel-face[data-id="asset1"]')
        ?.getAttribute("aria-label") === value,
    name,
  );
const second = () =>
  asset.locator(".reel-screen").evaluate((el) => Number(el.dataset.seconds));
const advanced = (from = 0) =>
  page.waitForFunction(
    (start) =>
      Number(document.querySelector(".reel-screen")?.dataset.seconds) >
      start + 0.16,
    from,
  );
const selected = () =>
  page.locator(".surface [data-id][aria-pressed=true]").count();
async function enterComposition() {
  await asset.locator(".reel-header strong").click();
  await key("Enter");
}
async function quiet() {
  await dialog.waitFor({ state: "detached" });
  assert.equal(await page.locator(".progress, .paper").count(), 0);
}
try {
  await page.route("**/api/studio", (r) => {
    const { action } = r.request().postDataJSON();
    if (action !== "status") errors.push(action);
    return r.fulfill({ json: { access: "locked" } });
  });
  await page.goto(solaURL);
  await boardReady(page);
  const original = await asset.getAttribute("aria-label");
  assert.equal(await project.innerText(), "Workspace");
  await asset.locator(".reel-header strong").click();
  await key("Meta+i");
  await tracks.waitFor({ state: "hidden" });
  assert.equal(await asset.getAttribute("aria-expanded"), "false");
  await quiet();

  // A collapsed composition still has a transport and resumes in place.
  await transport.click();
  await advanced();
  await transport.click();
  await button("Play " + original).waitFor();
  const at = await second();
  await transport.click();
  await advanced(at);
  await transport.click();
  await asset.press("Meta+i");
  await tracks.waitFor();
  await quiet();
  // Fit must use the open section's final footprint on the first frame.
  // A stale folded rectangle can leave the last row under the toolbar.
  await page.waitForFunction(() => {
    const section = document
      .querySelector(".composition-tracks")
      ?.getBoundingClientRect();
    const shelf = document.querySelector(".dock")?.getBoundingClientRect();
    return section && shelf && section.bottom < shelf.top;
  });
  await settings.click();
  await dialog.getByLabel("Composition position").press("End");
  assert.ok(
    Number(await dialog.locator(".art-stage").getAttribute("data-seconds")) >
      29,
  );
  const brief = dialog.getByLabel("Brief");
  await brief.fill("A");
  await brief.press("End");
  await brief.press("Space");
  await page.keyboard.type("soft / voice");
  assert.equal(await brief.inputValue(), "A soft / voice");
  await dialog.getByLabel("Name", { exact: true }).fill("Evening light");
  await button("Done").click();
  await title("Evening light");
  await key("Meta+z");
  await title(original);
  await key("Meta+Shift+z");
  await title("Evening light");
  assert.equal(await project.innerText(), "Workspace");
  await settings.click();
  assert.equal(await brief.inputValue(), "A soft / voice");
  await key("Escape");
  await quiet();

  // The same shortcut reveals a single asset's controls without covering
  // the rest of the sheet. A second press saves and returns to the track.
  await card("shot2").click();
  assert.equal(await card("shot2").getAttribute("aria-pressed"), "true");
  await key("Meta+i");
  await dialog.waitFor();
  assert.match(await dialog.getAttribute("aria-label"), /First look/);
  await button("Play First look").waitFor();
  assert.equal(await dialog.evaluate((el) => el.matches(":modal")), false);
  assert.equal(await tracks.isVisible(), true);
  await key("Meta+i");
  await quiet();
  assert.equal(await selected(), 1);
  await key("Control+i");
  await dialog.waitFor();
  await key("Escape");
  await quiet();
  assert.equal(await selected(), 1);
  await card("shot4").click({ modifiers: ["Shift"] });
  await page.locator(".surface").focus();
  await key("Space");
  await quiet();
  assert.equal(await selected(), 2);
  await key("Escape");
  assert.equal(await selected(), 0);
  await card("line2").focus();
  await key("Shift+Enter");
  assert.equal(await selected(), 1);
  await card("line3").focus();
  await key("Shift+Enter");
  assert.equal(await selected(), 2);
  await key("Meta+a");
  assert.equal(await selected(), 9);
  await key("Escape");
  await key("Space");
  await quiet();

  await card("shot2").click();
  await page.keyboard.down("Space");
  await page.mouse.move(460, 300);
  await page.mouse.down();
  await page.mouse.move(506, 332, { steps: 3 });
  await page.mouse.up();
  await page.keyboard.up("Space");
  await quiet();
  assert.equal(await selected(), 1);
  await page.keyboard.down("Space");
  await key("Escape");
  await page.keyboard.up("Space");
  await quiet();
  assert.equal(await selected(), 1);
  await page.keyboard.down("Space");
  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  await page.keyboard.up("Space");
  await quiet();
  await key("/");
  await focused(".paper");
  await key("/");
  await focused(".surface");
  await quiet();

  await key("/");
  await focused(".paper");
  await key("Escape");
  await quiet();
  await key("?");
  await focused(".guide button");
  assert.match(await dialog.innerText(), /Listen and draw/);
  assert.match(await dialog.innerText(), /Convo log/);
  await key(safari ? "Alt+Tab" : "Tab");
  await focused(".guide-columns");
  await page.setViewportSize({ width: 1024, height: 430 });
  await key("PageDown");
  await page.waitForFunction(
    () => document.querySelector(".guide-columns").scrollTop > 0,
  );
  await key("?");
  await quiet();
  await key("Escape");
  assert.equal(await project.innerText(), "Workspace");
  await page.setViewportSize({ width: 1280, height: 800 });
  await enterComposition();
  await tracks.waitFor({ state: "hidden" });
  await enterComposition();
  await tracks.waitFor();
  await title("Evening light");
  assert.deepEqual(errors, []);
  console.log(
    "Board shortcuts, preview scope, text, history, focus and keyboard help passed.",
  );
} finally {
  await browser.close();
}
