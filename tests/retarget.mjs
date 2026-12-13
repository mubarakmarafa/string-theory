import { chromium, webkit } from "playwright";
import assert from "node:assert/strict";
import { direct } from "../server/agent.mjs";
import { storageKey } from "../src/workspace.ts";
import { boardReady, solaURL } from "./board-ready.mjs";

// Exercise the complete gesture and pairing logic, without paying for a
// spoken confirmation. A near miss must not shift the row before I fix it.
const browser =
  process.env.BROWSER === "webkit"
    ? await webkit.launch()
    : await chromium.launch({ channel: "chromium" });
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  const errors = [],
    requests = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/api/studio", async (route) => {
    const body = route.request().postDataJSON();
    if (body.action === "status")
      return route.fulfill({ json: { access: "open" } });
    if (body.action === "speak")
      return route.fulfill({
        path: "public/take-0-0.mp3",
        contentType: "audio/mpeg",
      });
    assert.equal(body.action, "direct");
    assert.equal(body.speech.length, 0);
    assert.equal(body.marks.length, 1);
    assert.equal(body.marks[0].kind, "link");
    requests.push(body);
    return route.fulfill({ json: await direct(body) });
  });
  page.setDefaultTimeout(8000);
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () => new Promise(() => {});
  });
  await page.goto(solaURL);
  await boardReady(page);
  const key = (k) => page.keyboard.press(k);
  const card = (id) => page.locator('[data-id="' + id + '"]');
  const storage = () =>
    page.evaluate((k) => localStorage.getItem(k), storageKey);
  const row = async () =>
    Promise.all(
      ["line1", "line2", "line3", "line4"].map((id) => card(id).boundingBox()),
    );
  const center = (b) => [b.x + b.width / 2, b.y + b.height / 2];
  const button = (name) => page.getByRole("button", { name, exact: true });
  const drag = async (a, b) => {
    await page.mouse.move(...a);
    await page.mouse.down();
    await page.mouse.move(...b, { steps: 16 });
    await page.mouse.up();
  };
  async function miss() {
    await key("/");
    await page.locator(".paper.plan").waitFor();
    const before = await storage(),
      original = await row();
    const [, two] = original;
    const end = [two.x + two.width + 8, two.y + two.height / 2];
    await drag(center(await card("shot1").boundingBox()), end);
    await key("Enter");
    await page.locator(".paper.review").waitFor();
    await page.locator(".repair").filter({ hasText: "Line 2" }).waitFor();
    assert.equal(requests.at(-1).marks[0].uncertain, true);
    assert.equal(requests.at(-1).marks[0].to, "line2");
    assert.equal(await storage(), before);
    const after = await row();
    for (const [i, box] of after.entries())
      for (const axis of ["x", "y"])
        assert.ok(
          Math.abs(box[axis] - original[i][axis]) < 1,
          "Tentative match moved a voice card",
        );
    return original;
  }
  const persisted = async (line) => {
    await page.waitForFunction(
      ({ key, line }) =>
        JSON.parse(localStorage.getItem(key))?.a1.board.shots[0].line === line,
      { key: storageKey, line },
    );
  };
  const [, two, three] = await miss();
  await drag(center(two), center(three));
  await page.locator('.hint[data-targets="shot1 line3"]').waitFor();
  await key("Enter");
  await page.locator(".paper.done").waitFor();
  assert.equal(requests.at(-1).board.shots[0].line, "line1");
  assert.equal(requests.at(-1).marks[0].from, "shot1");
  assert.equal(requests.at(-1).marks[0].to, "line3");
  await persisted("line3");
  // A confirmed correction is saved before the receipt is dismissed.
  // The tentative pairing below must still wait for an explicit Keep.
  await button("Back to tools").click();
  await page.locator(".paper.done").waitFor({ state: "hidden" });
  await button("Undo").click();
  await persisted("line1");
  assert.ok(await button("Undo").isDisabled());
  await miss();
  await key("Escape");
  await key("Escape");
  assert.ok(
    await button("Redo").isEnabled(),
    "A dismissed preview erased redo",
  );
  await button("Redo").click();
  await persisted("line3");
  await button("Undo").click();
  await persisted("line1");
  await miss();
  await button("Keep").click();
  await persisted("line2");
  assert.ok(await button("Redo").isDisabled());
  await button("Undo").click();
  await persisted("line1");
  assert.ok(await button("Undo").isDisabled());
  assert.deepEqual(errors, []);
  assert.equal(requests.length, 4);
  console.log(
    "Stable positions, correction, cancel with redo, accept and single-step undo passed.",
  );
} finally {
  await browser.close();
}
