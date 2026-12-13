import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { boardReady, workspaceReady, solaURL } from "./board-ready.mjs";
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
const snap = async (name) => {
  if (!process.env.EVIDENCE) return;
  await page.waitForTimeout(400);
  await page.screenshot({ path: process.env.EVIDENCE + "/" + name + ".png" });
};
const state = () =>
  page.evaluate(
    () => JSON.parse(localStorage.getItem("studio.workspace.1")).a1.board,
  );
const slider = (name) => dialog.getByRole("slider", { name, exact: true });
const artwork = dialog.locator(".artwork.placeable");
const add = async () => {
  await button("Add to board").click();
  await button("Graphic").click();
  await dialog.waitFor();
};
const close = async (name = "Done") => {
  if (name === "Cancel") await page.keyboard.press("Escape");
  else await button(name, dialog).click();
  await dialog.waitFor({ state: "detached" });
};
const location = async (el) =>
  el.evaluate((node) => {
    const box = node.getBoundingClientRect(),
      container = node.parentElement.getBoundingClientRect();
    return [
      (box.x - container.x) / container.width,
      (box.y - container.y) / container.height,
      box.width / container.width,
      box.height / container.height,
    ];
  });
try {
  page.setDefaultTimeout(11000);
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/api/studio", (r) => {
    const { action } = r.request().postDataJSON();
    if (action === "status") return r.fulfill({ json: { access: "locked" } });
    errors.push(action);
    return r.abort();
  });
  await page.goto(solaURL, {
    timeout: 60000,
  });
  await boardReady(page);
  await card("shot1").click();
  await add();
  await close("Cancel");
  assert.equal(await card("graphic1").count(), 0);
  await add();
  assert.equal(
    await button("Over The grove", dialog).getAttribute("aria-pressed"),
    "true",
  );
  await dialog.getByLabel("On-screen text").fill("A sip of summer");
  await button("Badge", dialog).click();
  await button("Color #ffdc56", dialog).click();
  await slider("Size").fill("113");
  await slider("Length").fill("2.5");
  await slider("Fade").fill("0.25");
  const box = await artwork.boundingBox();
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 55, y - 128, { steps: 9 });
  await page.mouse.up();
  const pose = await location(artwork);
  assert.ok(
    pose[0] > 0.07 && pose[1] > 0.08 && pose[1] < 0.6,
    JSON.stringify(pose),
  );
  await snap("graphic-edit");
  await slider("Graphic preview position").fill("2.55");
  assert.equal(await dialog.locator("[data-graphic]").count(), 0);
  await button("Show graphic", dialog).click();
  await close("Add graphic");
  await card("graphic1").waitFor();
  const first = (await state()).graphics[0];
  assert.deepEqual(first.over, ["shot1"]);
  assert.equal(first.duration, 2.5);
  await snap("graphic-section");
  await card("graphic1").dblclick();
  await button("Over The coast", dialog).click();
  await close("Cancel");
  assert.deepEqual((await state()).graphics[0], first);
  await button("Move to canvas").click();
  assert.ok(
    !(await state()).sections.find((s) => s.kind === "graphics")?.items.length,
  );
  await button("Undo").click();
  assert.deepEqual(
    (await state()).sections.find((s) => s.kind === "graphics").items,
    ["graphic1"],
  );
  const reel = page.locator(".reel").filter({ has: card("asset1") });
  const transport = reel.locator(".reel-transport");
  const shown = reel.locator('.reel-screen [data-graphic="graphic1"]');
  await reel.getByRole("slider", { name: "Scrub composition" }).press("Home");
  await transport.click();
  await shown.waitFor();
  assert.equal(await shown.innerText(), first.text);
  await transport.click();
  await reel.locator('.reel-header button[aria-label^="Collapse"]').click();
  await page.locator('.reel-face[aria-expanded="false"]').waitFor();
  await page.waitForFunction(
    () =>
      !JSON.parse(localStorage.getItem("studio.workspace.1")).home.surface.open,
  );
  await page.reload();
  await workspaceReady(page);
  await page.locator('.reel-face[aria-expanded="false"]').waitFor();
  await transport.click();
  await shown.waitFor();
  assert.equal(await shown.innerText(), first.text);
  await snap("graphic-playing");
  const onCover = await location(shown);
  pose.forEach((v, i) =>
    assert.ok(
      Math.abs(onCover[i] - v) < 0.014,
      JSON.stringify({ pose, onCover }),
    ),
  );
  await shown.waitFor({ state: "hidden" });
  assert.equal(await page.locator(".composition-picture video").count(), 1);
  assert.deepEqual(errors, []);
  console.log(
    "Created and positioned a timed graphic. Cancel, removal, undo, expanded playback, collapse, reload, compact positioning and end time passed.",
  );
} catch (e) {
  await snap("failed-art");
  console.error(errors);
  throw e;
} finally {
  await browser.close();
}
