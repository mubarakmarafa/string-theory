import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { workspaceReady } from "./board-ready.mjs";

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
const title = async (s) =>
  page.waitForFunction(
    (value) =>
      !document.documentElement.dataset.travel &&
      document.querySelector(".trail .title")?.textContent === value,
    s,
  );
const selected = () =>
  page.locator(".surface [data-id][aria-pressed=true]").count();
const seconds = () =>
  dialog
    .locator("[data-seconds]")
    .first()
    .evaluate((el) => +el.dataset.seconds);
const advanced = (from = 0) =>
  page.waitForFunction(
    (start) =>
      Number(document.querySelector("dialog [data-seconds]")?.dataset.seconds) >
      start + 0.16,
    from,
  );
async function quiet() {
  assert.equal(await dialog.count(), 0);
  assert.equal(await page.locator(".progress, .paper").count(), 0);
}
try {
  await page.route("**/api/studio", (r) => {
    const { action } = r.request().postDataJSON();
    if (action !== "status") errors.push(action);
    return r.fulfill({ json: { access: "locked" } });
  });
  await page.goto(process.env.STUDIO_URL || "http://127.0.0.1:5187");
  await workspaceReady(page);
  const asset = card("asset1");
  const original = await asset.getAttribute("aria-label");
  await asset.click();
  await key("Space");
  await button("Play asset").waitFor();
  assert.equal(await seconds(), 0);
  assert.equal(await page.locator("[data-section]").count(), 0);
  await key("Space");
  await advanced();
  await key("Space");
  await button("Play asset").waitFor();
  const at = await seconds();
  await key("Space");
  await advanced(at);
  await key("Space");
  await button("Play asset").waitFor();
  await dialog.getByLabel("Asset position").press("End");
  assert.ok((await seconds()) > 29);
  const brief = dialog.getByLabel("Brief");
  await brief.fill("A");
  await brief.press("End");
  await brief.press("Space");
  await page.keyboard.type("soft voice");
  assert.equal(await brief.inputValue(), "A soft voice");
  await dialog.getByLabel("Name", { exact: true }).fill("Evening light");
  await button("Done").click();
  await button("Evening light").waitFor();
  await key("Meta+z");
  await button(original).waitFor();
  await key("Meta+Shift+z");
  await button("Evening light").waitFor();
  await asset.click();
  await key("Control+i");
  assert.equal(await brief.inputValue(), "A soft voice");
  await button("Open board").click();
  await title("Evening light");
  await focused(".surface");
  await key("Space");
  await quiet();

  await card("shot2").click();
  await key("Space");
  await dialog.locator(".clip-toggle").waitFor();
  assert.equal(await page.locator(".progress").count(), 0);
  await key("Space");
  await advanced();
  await key("Space");
  await dialog.locator('[aria-label^="Resume "]').waitFor();
  await key("Escape");
  assert.equal(await selected(), 1);
  await card("shot4").click({ modifiers: ["Shift"] });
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
  assert.equal(await selected(), 8);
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
  await key("s");
  await focused(".paper");
  await key("s");
  await focused(".surface");
  await quiet();

  await key("?");
  await focused(".guide button");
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
  await title("Workspace");
  await focused('[data-id="asset1"]');
  await key("Enter");
  await title("Evening light");
  assert.deepEqual(errors, []);
  console.log(
    "Board shortcuts, preview scope, text, history, focus and keyboard help passed.",
  );
} finally {
  await browser.close();
}
