import assert from "node:assert/strict";
import { chromium } from "playwright";
import { workspaceReady } from "./board-ready.mjs";

const host = process.env.STUDIO_URL || "http://127.0.0.1:5187";
const browser = await chromium.launch({ channel: "chromium" });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.setDefaultTimeout(8000);
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));
const button = (name, scope = page) =>
  scope.getByRole("button", { name, exact: true });
const tile = (id) => page.locator(`[data-card="${id}"]`);
const card = (id) => page.locator(`[data-id="${id}"]`);
const section = (kind) => page.locator(`[data-section="${kind}"]`);
const library = page.getByRole("complementary", { name: "Asset library" });
const dialog = page.getByRole("dialog");
const duration = async (seconds) =>
  assert.equal(
    await section("shots").locator(".duration").innerText(),
    seconds + " sec",
  );
const member = async (id, kind) =>
  assert.equal(await tile(id).getAttribute("data-member"), kind, id);
const press = (key) => page.keyboard.press(key);

async function location(name) {
  await page.waitForFunction(
    (name) =>
      !document.documentElement.hasAttribute("data-travel") &&
      document.querySelector(".trail .title")?.textContent === name,
    name,
  );
}

async function home() {
  await button("Workspace").click();
  await location("Workspace");
}

async function open(id, title) {
  await card(id).dblclick();
  await location(title);
}

async function create(name, id) {
  await button("New asset").click();
  await dialog.getByLabel("Name").fill(name);
  await button("Create empty").click();
  await page.locator(`[data-id="${id}"][aria-pressed="true"]`).waitFor();
}

async function drag(from, to, beforeDrop) {
  // Fit-to-board runs on the frame after a card changes sections.
  await from.hover();
  const a = await from.boundingBox();
  const x = a.x + a.width / 2,
    y = a.y + a.height / 2;
  const [endX, endY] = await to(x, y);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(endX, endY, { steps: 12 });
  await beforeDrop?.(endX, endY);
  await page.mouse.up();
}

async function play(id, clip) {
  await tile(id).locator(".asset-play").click();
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
  assert.match(
    await tile(id).locator(".asset-play").getAttribute("aria-label"),
    /^Stop /,
  );
}

try {
  await page.route("**/api/studio", (route) => {
    const { action } = route.request().postDataJSON();
    if (action === "status")
      return route.fulfill({ json: { access: "locked" } });
    errors.push("Unexpected studio request: " + action);
    return route.abort();
  });
  await page.goto(host);
  await workspaceReady(page);
  const demo = await card("asset1").getAttribute("aria-label");
  const edit = "First cut";
  await location("Workspace");
  assert.equal(await page.locator("[data-section]").count(), 0);
  const origin = await card("asset1").boundingBox();
  await drag(card("asset1"), (x, y) => [x + 88, y - 40]);
  const moved = await card("asset1").boundingBox();
  assert.ok(Math.abs(moved.x - origin.x - 88) < 1);
  assert.ok(Math.abs(moved.y - origin.y + 40) < 1);
  await play("asset1", 0);
  await open("asset1", demo);
  await duration(30);
  assert.equal(await page.locator(".composition-picture").count(), 0);
  await press("Escape");
  await location("Workspace");

  await create(edit, "asset2");
  assert.equal(await tile("asset2").locator(".asset-play").count(), 0);
  await press("Enter");
  await location(edit);
  assert.equal(await button("Play entire edit").count(), 0);
  assert.ok(await button("Undo").isDisabled());
  assert.deepEqual(await page.locator(".section-name").allTextContents(), [
    "Shots",
    "Voiceover",
  ]);

  // A drop on bare canvas stays out of the program until moved into Shots.
  await button("Assets").click();
  const source = library.getByRole("group", { name: demo, exact: true });
  await button("Add a copy of The grove", source).dragTo(
    page.locator(".surface"),
    {
      targetPosition: { x: 150, y: 260 },
    },
  );
  await member("shot1", null);
  await duration(0);
  assert.equal(await button("Play entire edit").count(), 0);
  await drag(card("shot1"), async () => {
    const box = await section("shots").boundingBox();
    return [box.x + 80, box.y + 90];
  });
  await member("shot1", "shots");
  await duration(8);
  await button("Add a copy of Citrus burst", source).click();
  await button("Add a copy of Line 1", source).dragTo(section("voice"));
  await member("line1", "voice");
  assert.equal(await card("line1").locator(".assignment").innerText(), "0:00");
  await duration(15);
  await button("Add to board").click();
  await button("Music section").click();
  await button("Add a copy of Orange blossom", library).click();
  await member("music1", "music");
  await duration(15);

  const afterSecond = async () => {
    const box = await card("shot2").boundingBox();
    return [box.x + box.width * 0.8, box.y + box.height / 2];
  };
  // A preview reserves the new slot. Cancelling leaves both rows intact.
  await drag(card("shot1"), afterSecond, async (x, y) => {
    assert.equal(
      await section("shots").locator(".insert-slot").innerText(),
      "02",
    );
    const face = await card("shot1").boundingBox();
    assert.ok(Math.abs(face.x + face.width / 2 - x) < 2);
    assert.ok(Math.abs(face.y + face.height / 2 - y) < 2);
    await press("Escape");
  });
  assert.equal(await page.locator(".insert-slot").count(), 0);
  assert.equal(
    await card("shot1").getAttribute("aria-label"),
    "Shot 1 · The grove",
  );
  assert.equal(await card("line1").locator(".assignment").innerText(), "0:00");

  // Picture order drives both the visual sequence and its voice assignment.
  await drag(card("shot1"), afterSecond);
  assert.equal(
    await card("shot2").getAttribute("aria-label"),
    "Shot 1 · Citrus burst",
  );
  assert.equal(
    await card("line1").locator(".assignment").innerText(),
    "Shot 2",
  );
  await drag(card("shot1"), async (_, y) => [
    (await section("shots").boundingBox()).x - 150,
    y,
  ]);
  await member("shot1", null);
  await duration(7);
  await press("Control+z");
  await member("shot1", "shots");
  await duration(15);

  const handle = section("shots").locator(".row-label");
  await handle.hover();
  const group = [section("shots"), card("shot2"), card("shot1"), card("line1")];
  const positions = () => Promise.all(group.map((el) => el.boundingBox()));
  const before = await positions();
  await drag(handle, (x, y) => [x + 60, y]);
  const after = await positions();
  for (let i = 0; i < group.length; i++)
    assert.ok(
      Math.abs(after[i].x - before[i].x - (i < 3 ? 60 : 0)) < 1,
      "Only the Shots section should move",
    );

  await button("Add to board").click();
  await button("Document").click();
  await dialog.getByLabel("Name").fill("Brief");
  await dialog
    .getByLabel("Document", { exact: true })
    .fill("Keep the ending quiet.");
  await button("Add document").click();
  await member("note1", null);
  await duration(15);

  // Link a whole asset ahead of the copies and edit it through the link.
  await button("Link " + demo, source).dragTo(card("shot2"), {
    targetPosition: { x: 24, y: 60 },
  });
  await member("asset1", "shots");
  await duration(45);
  assert.ok(await button(demo + " · Already on board", source).isDisabled());
  await open("asset1", demo);
  const ancestor = button(edit + " · Contains this board", library);
  assert.ok(await ancestor.isDisabled());
  assert.equal(await ancestor.getAttribute("draggable"), "false");
  await card("shot1").click();
  await button("Set aside").hover();
  assert.match(
    await button("Set aside").getAttribute("aria-description"),
    /Line 1/,
  );
  assert.equal(
    await page.locator(".companion").getAttribute("data-card"),
    "line1",
  );
  await button("Set aside").click();
  await duration(22);
  await member("shot1", null);
  await member("line1", null);
  await button("Back to parent board").click();
  await location(edit);
  await duration(37);
  await member("shot1", "shots");
  assert.equal(await tile("asset1").locator(".asset-play").innerText(), "0:22");
  // This board owns the link. Undo and redo must keep the child's newer edit.
  await button("Undo").click();
  assert.equal(await card("asset1").count(), 0);
  await duration(15);
  await button("Redo").click();
  await duration(37);
  await home();
  assert.equal(await tile("asset2").locator(".asset-play").innerText(), "0:37");
  await play("asset2", 1);
  await tile("asset2").locator(".asset-play").click();

  // A scratch document copies independently. Verify both versions after reload.
  await button("Add a copy of Brief", library).click();
  await card("note1").dblclick();
  await dialog
    .getByLabel("Document", { exact: true })
    .fill("Try another ending.");
  await button("Save changes").click();
  await page.reload();
  await workspaceReady(page);
  assert.equal(
    await card("note1").locator("p").innerText(),
    "Try another ending.",
  );
  assert.equal(await tile("asset1").locator(".asset-play").innerText(), "0:22");
  await open("asset2", edit);
  await duration(37);
  await member("music1", "music");
  await member("line1", "voice");
  assert.equal(
    await card("note1").locator("p").innerText(),
    "Keep the ending quiet.",
  );

  // Redo a link after the workspace has undone creation of the linked asset.
  // Each history restores only its own card, both pointing to the same board.
  await home();
  await create("Alt ending", "asset3");
  const ref = await card("asset3").getAttribute("data-ref");
  assert.ok(ref);
  await open("asset1", demo);
  await button("Assets").click();
  await button("Link Alt ending", library).click();
  await member("asset1", "shots");
  await button("Undo").click();
  assert.equal(await card("asset1").count(), 0);
  await home();
  await button("Undo").click();
  assert.equal(await card("asset3").count(), 0);
  await open("asset1", demo);
  await button("Redo").click();
  assert.equal(await card("asset1").count(), 1, "Redo must restore the link");
  assert.equal(await card("asset1").getAttribute("data-ref"), ref);
  await member("asset1", "shots");
  await open("asset1", "Alt ending");
  await button("Add a copy of The coast", source).click();
  await duration(8);
  await home();
  assert.equal(await card("asset3").count(), 0);
  await button("Redo").click();
  assert.equal(await card("asset3").getAttribute("data-ref"), ref);
  assert.equal(await tile("asset3").locator(".asset-play").innerText(), "0:08");
  assert.deepEqual(errors, []);
  console.log(
    "Workspace playback, navigation, library copies and links, sections, undo and persistence passed.",
  );
} catch (error) {
  console.error(errors, await page.locator(".toast").allTextContents());
  throw error;
} finally {
  await browser.close();
}
