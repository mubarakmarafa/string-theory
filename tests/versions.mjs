import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { boardReady, workspaceReady, solaURL } from "./board-ready.mjs";
const browser =
  process.env.BROWSER === "webkit"
    ? await webkit.launch()
    : await chromium.launch({ channel: "chromium" });
const p = await browser.newPage({
  viewport: { width: 1440, height: 900 },
  reducedMotion: "reduce",
});
const errors = [];
const btn = (name, root = p) => root.getByRole("button", { name, exact: true });
const card = (id) => p.locator('[data-id="' + id + '"]');
const play = (id) => card(id).locator(".reel-transport");
const tracks = p.locator(".reel[data-current] .composition-tracks");
const expand = async (id) => {
  await card(id).locator('[title="Expand (Space)"]').click();
  await p
    .locator(`.reel-face[data-id="${id}"][aria-expanded="true"]`)
    .waitFor();
  await tracks.waitFor();
};
const dialog = p.getByRole("dialog");
const slide = (name, n) =>
  dialog.getByRole("slider", { name, exact: true }).fill(String(n));
const workspace = () =>
  p.evaluate(() => JSON.parse(localStorage.getItem("studio.workspace.1")));
const snap = async (name) => {
  if (process.env.EVIDENCE) {
    await p.waitForTimeout(500);
    await p.screenshot({ path: process.env.EVIDENCE + "/" + name + ".png" });
  }
};
const submit = async (name = "Done") => {
  await btn(name, dialog).click();
  await dialog.waitFor({ state: "detached" });
};
const collapse = async (id) => {
  await card(id).locator('[title="Collapse (Space)"]').click();
  await p
    .locator(`[data-card="${id}"] .composition-tracks`)
    .waitFor({ state: "hidden" });
};
const start = async () => {
  await card("asset1").locator(".reel-header strong").click();
  await btn("Version").click();
  await dialog.waitFor();
};
try {
  p.setDefaultTimeout(11000);
  p.on("pageerror", (e) => errors.push(e.message));
  await p.route("**/api/studio", (r) => {
    const { action } = r.request().postDataJSON();
    if (action === "status") return r.fulfill({ json: { access: "locked" } });
    errors.push(action);
    return r.abort();
  });
  await p.goto(solaURL, {
    timeout: 60000,
  });
  await boardReady(p);
  await btn("Add to board").click();
  await btn("Graphic").click();
  await dialog.getByLabel("On-screen text").fill("A sip of summer");
  await btn("Badge", dialog).click();
  await btn("Color #ffdc56", dialog).click();
  await dialog.locator("summary").click();
  await slide("Vertical", 0);
  await submit("Add graphic");
  await card("graphic1").waitFor();
  await collapse("asset1");
  await start();
  const box = dialog.locator(".frame-box");
  await box.locator("video").waitFor();
  assert.equal(await box.getAttribute("data-ratio"), "9:16");
  await btn("Frame The coast", dialog).click();
  const b = await box.boundingBox();
  await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await p.mouse.down();
  await p.mouse.move(b.x + b.width / 2 + 32, b.y + b.height / 2 + 10, {
    steps: 6,
  });
  await p.mouse.up();
  const horizontal = Number(await dialog.getByLabel("Horizontal").inputValue());
  assert.ok(horizontal < 49 && horizontal > 32, String(horizontal));
  await slide("Zoom", 112);
  await snap("portrait-crop");
  await dialog.getByLabel("Adjust layer").selectOption("graphic1");
  assert.equal(await dialog.getByLabel("Version position").inputValue(), "26");
  await slide("Vertical", 90);
  await slide("Horizontal", 50);
  await slide("Size", 122);
  await snap("portrait-title");
  await btn("Play version", dialog).click();
  await p.waitForFunction(() => {
    const v = document.querySelector(".frame-box video");
    return v && !v.paused && v.currentTime > 1.8;
  });
  await btn("Pause version", dialog).click();
  await submit("Create version");
  await card("asset2").waitFor();
  const view = (await workspace()).home.board.assets[1].frame;
  assert.deepEqual(view.crops.shot4, { x: horizontal, y: 50, zoom: 112 });
  assert.deepEqual(view.placements.graphic1, { x: 50, y: 90, size: 122 });
  await start();
  await btn("1:1", dialog).click();
  await submit("Create version");
  await card("asset3").waitFor();
  await btn("Undo").click();
  await card("asset3").waitFor({ state: "hidden" });
  await btn("Redo").click();
  await card("asset3").waitFor();
  await p.waitForTimeout(900);
  await snap("formats");
  await expand("asset2");
  assert.equal(
    await tracks.locator('[data-track-kind="shots"] [data-id]').count(),
    4,
  );
  assert.equal(await card("asset1").getAttribute("aria-expanded"), "false");
  const settings = card("asset2").locator('[title="Framing and layout"]');
  await settings.click();
  await dialog.waitFor();
  await btn("Frame The coast", dialog).click();
  await btn("Reset", dialog).click();
  await submit("Cancel");
  assert.deepEqual((await workspace()).home.board.assets[1].frame, view);
  await settings.click();
  await btn("Open original", dialog).click();
  await dialog.waitFor({ state: "detached" });
  await p
    .locator('.reel-face[data-id="asset1"][aria-expanded="true"]')
    .waitFor();
  await tracks
    .locator('[data-track-kind="graphics"] [data-id="graphic1"]')
    .waitFor();
  // A drop between two framings of one edit can't copy into itself.
  const firstStrip = p.locator('[data-card="asset1"] [data-clip="shot1"]');
  const otherStrip = p.locator('[data-card="asset2"] [data-clip="shot1"]');
  const beforeSharedDrop = await workspace();
  await firstStrip.hover();
  await p.mouse.down();
  const end = await otherStrip.boundingBox();
  await p.mouse.move(end.x + end.width / 2, end.y + end.height / 2, {
    steps: 12,
  });
  await tracks.locator(".ct-away", { hasText: "Same timeline" }).waitFor();
  await p.mouse.up();
  assert.deepEqual(await workspace(), beforeSharedDrop);
  await card("graphic1").dblclick();
  await dialog.getByLabel("On-screen text").fill("A sip of sunshine");
  await submit();
  await card("graphic1").click();
  await p.keyboard.press("Backspace");
  await card("graphic1").waitFor({ state: "hidden" });
  assert.deepEqual(
    (await workspace()).home.board.assets[1].frame.placements,
    {},
  );
  await btn("Undo").click();
  await card("graphic1").waitFor();
  assert.deepEqual((await workspace()).home.board.assets[1].frame, view);
  await collapse("asset1");
  await p
    .locator('[data-card="asset2"] .ct-clip[data-id="graphic1"]')
    .waitFor();
  await collapse("asset2");
  await p.reload();
  await workspaceReady(p);
  const data = await workspace();
  assert.equal(data.a1.board.graphics[0].text, "A sip of sunshine");
  assert.deepEqual(data.home.board.assets[1].frame, view);
  for (const [id, ratio] of [
    ["asset1", 16 / 9],
    ["asset2", 9 / 16],
    ["asset3", 1],
  ]) {
    const item = card(id);
    const rect = await item.locator(".reel-picture").boundingBox();
    assert.ok(
      Math.abs(rect.width / rect.height - ratio) < 0.01,
      id + " " + JSON.stringify(rect),
    );
    const title = item.locator("[data-graphic]");
    assert.equal(await title.innerText(), "A sip of sunshine");
    const { anchor, offset } = await title.evaluate((e) => {
      const box = e.getBoundingClientRect();
      const stage = e.parentElement.getBoundingClientRect();
      const x = parseFloat(e.style.getPropertyValue("--art-x"));
      const y = parseFloat(e.style.getPropertyValue("--art-y"));
      return {
        anchor: [x, y],
        offset: [
          box.left - stage.left - ((stage.width - box.width) * x) / 100,
          box.top - stage.top - ((stage.height - box.height) * y) / 100,
        ],
      };
    });
    assert.deepEqual(anchor, id === "asset2" ? [50, 90] : [0, 0]);
    // The portrait has under 36 px of travel. A fraction of a pixel
    // in WebKit can round to an entire percentage point.
    assert.ok(
      offset.every((d) => Math.abs(d) <= 0.5),
      id + " offset " + offset,
    );
    await play(id).click();
    await item.locator(".composition-picture video").first().waitFor();
    await p.waitForFunction((id) => {
      const v = document.querySelector('[data-id="' + id + '"] video');
      return v && !v.paused && v.currentTime > 1.7;
    }, id);
    if (id === "asset2") await snap("portrait-playback");
    assert.equal(await title.innerText(), "A sip of sunshine");
    await play(id).click();
  }
  assert.deepEqual(errors, []);
  console.log(
    "Linked 9:16 and 1:1 · drag crop · move title · preview · undo, redo and cancel · edit original · reload and play all three ratios passed",
  );
} catch (e) {
  await snap("failed-versions");
  console.log(errors);
  throw e;
} finally {
  await browser.close();
}
