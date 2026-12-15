import assert from "node:assert/strict";
import { chromium } from "playwright";
import { boardReady, solaURL } from "./board-ready.mjs";

const browser = await chromium.launch({ channel: "chromium" });
const page = await browser.newPage({
  viewport: { width: 1440, height: 900 },
  reducedMotion: "reduce",
});
page.setDefaultTimeout(8000);
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));
const button = (name, scope = page) =>
  scope.getByRole("button", { name, exact: true });
const surface = page.locator(".surface");
const tile = (id) => surface.locator(`[data-card="${id}"]`);
const card = (id) => surface.locator(`[data-id="${id}"]`);
const handle = (id) => card(id).locator(".reel-header strong");
const transport = (id) => card(id).locator(".reel-transport");
const tracks = surface.locator(".reel[data-current] .composition-tracks");
const row = (kind) => tracks.locator(`[data-track-kind="${kind}"]`);
const clips = (kind) => row(kind).locator(".ct-clip");
const library = page.getByRole("complementary", { name: "Asset library" });
const ingredient = (key) => library.locator(`[data-library-key="${key}"]`);
const dialog = page.getByRole("dialog");
const duration = (seconds) =>
  tracks.locator(`.ct-ruler[aria-valuemax="${seconds}"]`).waitFor();
const order = () =>
  clips("shots").evaluateAll((els) => els.map((el) => el.dataset.id));
const press = (key) => page.keyboard.press(key);

async function create(name, id) {
  await button("Add to board").click();
  await button("Composition").click();
  await dialog.getByLabel("Name").fill(name);
  await button("Create empty", dialog).click();
  await surface
    .locator(`.reel-face[data-id="${id}"][aria-pressed="true"]`)
    .waitFor();
}

async function point(locator, x = 0.5, y = 0.5) {
  const box = await locator.boundingBox();
  assert.ok(box, String(locator));
  return [box.x + box.width * x, box.y + box.height * y];
}

async function drag(from, to, beforeDrop) {
  await from.hover();
  const [x, y] = await point(from);
  const [endX, endY] = await to(x, y);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(endX, endY, { steps: 12 });
  await beforeDrop?.();
  await page.mouse.up();
}

async function play(id, clip) {
  await transport(id).click();
  await page.waitForFunction(
    (id) => {
      const video = document.querySelector(
        `[data-card="${id}"] .composition-picture video`,
      );
      return (
        video &&
        !video.paused &&
        !video.seeking &&
        video.readyState >= 2 &&
        video.currentTime > 1.8
      );
    },
    id,
    { timeout: 20000 },
  );
  assert.equal(
    await tile(id).locator("video").first().getAttribute("data-clip"),
    `/clip-${clip}.webm`,
  );
  assert.match(await transport(id).getAttribute("aria-label"), /^Pause /);
  await transport(id).click();
  assert.match(await transport(id).getAttribute("aria-label"), /^Play /);
}

try {
  await page.route("**/api/studio", (route) => {
    const { action } = route.request().postDataJSON();
    if (action === "status")
      return route.fulfill({ json: { access: "locked" } });
    errors.push("Unexpected studio request: " + action);
    return route.abort();
  });
  await page.goto(solaURL);
  await boardReady(page);
  const demo = await card("asset1").getAttribute("aria-label");
  assert.equal(await page.locator(".project-title").innerText(), "Workspace");
  await duration(30);
  assert.equal(await clips("shots").count(), 4);
  assert.equal(await clips("voice").count(), 4);
  await handle("asset1").dblclick();
  await tracks.waitFor({ state: "hidden" });
  assert.equal(await card("asset1").getAttribute("aria-expanded"), "false");
  await handle("asset1").hover();
  const origin = await card("asset1").boundingBox();
  await drag(handle("asset1"), (x, y) => [x + 88, y - 40]);
  const moved = await card("asset1").boundingBox();
  assert.ok(Math.abs(moved.x - origin.x - 88) < 2);
  assert.ok(Math.abs(moved.y - origin.y + 40) < 2);
  await play("asset1", 0);

  await create("First cut", "asset2");
  assert.equal(await transport("asset2").count(), 0);
  await press("Meta+i");
  await duration(0);
  await tracks.locator(".ct-empty").waitFor();
  assert.equal(await card("asset1").getAttribute("aria-expanded"), "false");
  assert.equal(await card("asset2").getAttribute("aria-expanded"), "true");

  // Dragging a loose shot into the cut leaves its source on the canvas.
  await button("Assets").click();
  await ingredient("a1_shot1").dragTo(surface, {
    targetPosition: { x: 44, y: 60 },
  });
  await tile("shot1").waitFor();
  await duration(0);
  await button("Assets").click();
  await library.waitFor({ state: "hidden" });
  await drag(
    card("shot1"),
    () => point(tracks.locator(".ct-empty")),
    () => surface.locator(".reel[data-drop]").waitFor(),
  );
  await duration(8);
  const [first] = await order();
  assert.ok(first && first !== "shot1");
  assert.equal(await tile("shot1").count(), 1);
  assert.match(
    await card(first).getAttribute("aria-description"),
    /remove from composition/,
  );
  await card(first).click();
  assert.equal(await page.locator(".dock .membership").innerText(), "Remove");

  await button("Assets").click();
  await ingredient("a1_shot3").click();
  await duration(15);
  await ingredient("a1_line1").click();
  await clips("voice").waitFor();
  await ingredient("builtin_music0").click();
  await clips("music").waitFor();
  await button("Assets").click();
  await library.waitFor({ state: "hidden" });
  assert.equal(
    await clips("music").getAttribute("aria-label"),
    "Orange blossom",
  );
  assert.equal(await clips("voice").getAttribute("aria-label"), "Line 1");
  assert.match(await card("line1").getAttribute("aria-description"), /0:00 – /);
  await duration(15);

  const second = (await order())[1];
  assert.ok(second && second !== first);
  // A cancelled reorder should change neither the sequence nor the read.
  const afterSecond = () => point(card(second), 0.8);
  await drag(card(first), afterSecond, async () => {
    await tracks.locator(".ct-insert").waitFor();
    await press("Escape");
  });
  assert.equal(await tracks.locator(".ct-insert").count(), 0);
  assert.deepEqual(await order(), [first, second]);
  assert.match(await card("line1").getAttribute("aria-description"), /0:00 – /);

  // The read travels with its picture, including when that picture is lifted.
  await drag(card(first), afterSecond);
  assert.deepEqual(await order(), [second, first]);
  assert.equal(await card(second).getAttribute("aria-label"), "Citrus burst");
  assert.match(await card("line1").getAttribute("aria-description"), /0:07 – /);
  await drag(
    card(first),
    async (x) => [x, (await tracks.boundingBox()).y - 55],
    () => tracks.locator(".ct-away", { hasText: /^Remove$/ }).waitFor(),
  );
  await duration(7);
  assert.equal(await card(first).count(), 0);
  assert.equal(await tile("shot1").count(), 1);
  await tile("shot1").waitFor();
  await tile("line1").waitFor();
  await press("Control+z");
  await duration(15);
  assert.deepEqual(await order(), [second, first]);
  assert.equal(await tile("line1").count(), 0);

  // The preview, pictures, reads and music travel as one section.
  const group = [
    card("asset2"),
    card(second),
    card(first),
    card("line1"),
    card("music1"),
  ];
  const positions = () => Promise.all(group.map((el) => el.boundingBox()));
  await handle("asset2").hover();
  const before = await positions();
  await drag(handle("asset2"), (x, y) => [x + 35, y]);
  const after = await positions();
  for (let i = 0; i < group.length; i++)
    assert.ok(Math.abs(after[i].x - before[i].x - 35) < 2, String(group[i]));

  // Dropping the folded original onto the preview adds a live instance.
  // Its original stays on the same canvas for further edits.
  await drag(
    handle("asset1"),
    () => point(card("asset2").locator(".reel-picture")),
    () => surface.locator(".reel[data-drop]").waitFor(),
  );
  await duration(45);
  const instance = row("shots").locator('[data-id^="asset"]');
  assert.equal(await instance.getAttribute("aria-label"), demo);
  assert.notEqual(await instance.getAttribute("data-id"), "asset1");
  assert.equal(await clips("shots").last().getAttribute("aria-label"), demo);
  assert.equal(await card("asset1").getAttribute("aria-expanded"), "false");
  await instance.dblclick();
  await duration(30);
  assert.equal(await card("asset1").getAttribute("aria-expanded"), "true");
  assert.equal(await card("asset2").getAttribute("aria-expanded"), "true");
  assert.equal(await tile("asset2").locator(".ct-clip").count(), 6);

  const unique = (await order())[0];
  assert.notEqual(unique, "shot1");
  await card(unique).click();
  const aside = page.locator(".dock .membership");
  assert.equal(await aside.innerText(), "Move to canvas");
  assert.match(await aside.getAttribute("aria-description"), /Line 1/);
  await aside.click();
  await duration(22);
  await tile(unique).waitFor();
  await tile("shot1").waitFor();
  await tile("line1").waitFor();
  assert.match(await transport("asset2").innerText(), /0:37$/);
  await button("Undo").click();
  await duration(30);
  assert.match(await transport("asset2").innerText(), /0:45$/);
  await button("Redo").click();
  await duration(22);
  assert.match(await transport("asset2").innerText(), /0:37$/);
  await play("asset2", 2);

  // A document remains independent from a second copy after reload.
  await button("Add to board").click();
  await button("Document").click();
  await dialog.getByLabel("Name").fill("Brief");
  await dialog
    .getByLabel("Document", { exact: true })
    .fill("Keep the ending quiet.");
  await button("Add document", dialog).click();
  await tile("note1").waitFor();
  await button("Assets").click();
  await ingredient("home_note1").click();
  await tile("note2").waitFor();
  await button("Assets").click();
  await card("note1").dblclick();
  await dialog.getByLabel("Text").fill("Try another ending.");
  await button("Done", dialog).click();
  await dialog.waitFor({ state: "hidden" });
  await page.reload();
  await boardReady(page);
  // Playing the second edit gave that timeline focus before the reload.
  await duration(37);
  await tile("asset1").locator('.ct-ruler[aria-valuemax="22"]').waitFor();
  assert.equal(
    await card("note1").locator("p").innerText(),
    "Try another ending.",
  );
  assert.equal(
    await card("note2").locator("p").innerText(),
    "Keep the ending quiet.",
  );
  assert.equal(await card("asset2").getAttribute("aria-expanded"), "true");
  await duration(37);
  assert.equal(await instance.getAttribute("aria-label"), demo);
  // The 30-second bed loops once underneath the 37-second edit.
  assert.deepEqual(
    await clips("music").evaluateAll((els) => els.map((el) => el.dataset.id)),
    ["music1", "music1"],
  );
  assert.match(
    await clips("music").last().getAttribute("aria-description"),
    /0:30 – 0:37/,
  );
  assert.equal(await clips("voice").count(), 1);
  await tile("shot1").waitFor();
  await tile("line1").waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "Composition playback, source cards, linked edits, tracks, library copies, undo and persistence passed.",
  );
} catch (error) {
  console.error(errors, await page.locator(".toast").allTextContents());
  throw error;
} finally {
  await browser.close();
}
