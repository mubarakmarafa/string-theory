import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { workspaceReady } from "./board-ready.mjs";

const browser =
  process.env.BROWSER === "webkit"
    ? await webkit.launch()
    : await chromium.launch({ channel: "chromium" });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.setDefaultTimeout(7000);
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const key = (k) => page.keyboard.press(k);
const card = (id) => page.locator(`.surface [data-id="${id}"]`).first();
const item = (id) => page.locator(`.surface [data-card="${id}"]`);
const open = page.locator(".workspace-board .inline-card");
const panel = page.locator(".inline-content");
const button = (name) => page.getByRole("button", { name, exact: true });
const snapshot = () =>
  page.evaluate(() => localStorage.getItem("studio.workspace.recent"));
const saved = async () => JSON.parse(await snapshot()).home;
const idle = () =>
  page.evaluate(async () => {
    await new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve)),
    );
    await Promise.allSettled(
      document
        .querySelector(".workspace-board")
        .getAnimations({ subtree: true })
        .filter(
          (a) =>
            a.effect.getTiming().duration <= 500 && a.playState === "running",
        )
        .map((a) => a.finished),
    );
  });
const gone = async () => {
  await open.waitFor({ state: "detached" });
  await idle();
};
const near = (a, b, t = 1) =>
  assert.ok(Math.abs(a - b) < t, `${a} should be near ${b}`);
const same = (a, b) => {
  for (const k of ["x", "y", "width", "height"]) near(a[k], b[k]);
};
async function drag(x, y, dx, dy) {
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 10 });
  await page.mouse.up();
  await idle();
}
async function begin(id) {
  await card(id).click();
  await key("Meta+i");
  await open.waitFor();
  await idle();
  assert.equal(
    await page.locator("dialog:modal,.veil,.surface[inert]").count(),
    0,
  );
}
const boxes = () =>
  page
    .locator(".workspace-board [data-card]")
    .evaluateAll((els) =>
      Object.fromEntries(
        els.map((el) => [el.dataset.card, el.getBoundingClientRect().toJSON()]),
      ),
    );
try {
  await page.route("**/api/studio", (r) => {
    if (r.request().postDataJSON().action !== "status")
      errors.push("unexpected request");
    return r.fulfill({ json: { access: "locked" } });
  });
  await page.goto(process.env.STUDIO_URL || "http://127.0.0.1:5187");
  await workspaceReady(page);
  await idle();
  const before = await boxes();
  const storage = await snapshot();
  await page.evaluate(() => {
    const moves = new Map();
    window.openingMoves = moves;
    document.addEventListener(
      "transitionrun",
      (e) => {
        const id = e.target.dataset.card;
        if ((id === "asset1" || id === "shot6") && !moves.has(id)) {
          const effect = e.target
            .getAnimations()
            .find((a) => a.transitionProperty === e.propertyName)?.effect;
          if (effect) {
            const { duration, easing } = effect.getTiming();
            moves.set(id, [duration, easing]);
          }
        }
      },
      { signal: AbortSignal.timeout(3000) },
    );
  });
  await begin("shot5");
  const moves = await page.evaluate(() =>
    Object.fromEntries(window.openingMoves),
  );
  assert.ok(moves.asset1 && moves.shot6);
  assert.deepEqual(moves.asset1, moves.shot6);
  assert.equal(
    await item("asset1").evaluate((el) => getComputedStyle(el).opacity),
    "1",
  );
  const during = await boxes();
  assert.ok(during.shot5.width > 2 * before.shot5.width);
  assert.ok(during.shot6.y > before.shot6.y + 50);
  assert.ok(during.asset1.x > before.asset1.x + 50);
  const camera = () =>
    page.locator(".workspace-board").evaluate((el) => el.style.transform);
  const initialView = await camera();
  const header = () => page.locator(".inspector-head").boundingBox();
  const h = await header();
  await page.mouse.move(h.x + h.width / 2, h.y + 15);
  await page.mouse.wheel(35, 44);
  await page.waitForFunction(
    (x) =>
      document.querySelector(".inline-card").getBoundingClientRect().x < x - 30,
    during.shot5.x,
  );
  const panned = await boxes();
  for (const id of ["shot5", "shot6", "asset1"]) {
    near(panned[id].x, during[id].x - 35);
    near(panned[id].y, during[id].y - 44);
  }
  await page.keyboard.down("Space");
  await drag(230, 75, 65, 83);
  await page.keyboard.up("Space");
  await open.waitFor();
  const carried = await boxes();
  for (const id of ["shot5", "shot6", "asset1"]) {
    near(carried[id].x, panned[id].x + 65);
    near(carried[id].y, panned[id].y + 83);
  }
  await button("Zoom in").click();
  const larger = await boxes();
  for (const id of ["shot5", "shot6", "asset1"])
    near(larger[id].width / carried[id].width, 1.15, 0.003);
  await key("Meta+i");
  await gone();
  assert.notEqual(await camera(), initialView);
  assert.equal(await snapshot(), storage);
  await key("f");
  await idle();
  const returned = await boxes();
  for (const [id, box] of Object.entries(before)) same(box, returned[id]);
  console.log(
    "Zoom, wheel and Space-drag carry the whole layout. Closing keeps the view and leaves no saved movement.",
  );

  await begin("note1");
  const paper = await open
    .locator(".note-detail")
    .evaluate((el) => getComputedStyle(el).backgroundColor);
  assert.equal(paper, "rgb(255, 246, 205)");
  const text = open.getByLabel("Text", { exact: true });
  await text.fill("Try");
  await text.press("Space");
  await page.keyboard.type("the long take.");
  assert.equal(await text.inputValue(), "Try the long take.");
  await page.mouse.click(802, 763);
  await open.waitFor();
  await key("Meta+i");
  await gone();
  assert.equal(
    (await saved()).board.notes.find((n) => n.id === "note1").text,
    "Try the long take.",
  );
  await button("Undo").click();
  await idle();
  assert.match(await card("note1").innerText(), /linger on Jo/);
  console.log(
    "A note keeps its paper. Spaces type, a click on paper leaves it open, and the edit undoes once.",
  );

  await begin("shot5");
  const slider = open.getByRole("slider", { name: "Warmth" });
  await slider.press("ArrowRight");
  const amount = await slider.inputValue();
  const start = await item("shot6").boundingBox();
  await page.keyboard.down("Meta");
  await drag(start.x + 40, start.y + 30, 82, 18);
  await page.keyboard.up("Meta");
  const placed = await item("shot6").boundingBox();
  near(placed.x, start.x + 82);
  near(placed.y, start.y + 18);
  assert.equal(await slider.inputValue(), amount);
  await open.getByRole("button", { name: "Done" }).click();
  await gone();
  same(placed, await item("shot6").boundingBox());
  assert.equal(
    (await saved()).board.shots.find((s) => s.id === "shot5").look.warmth,
    +amount,
  );
  const viewBeforeUndo = await camera();
  await button("Undo").click();
  await idle();
  await page.waitForTimeout(275);
  assert.equal(await camera(), viewBeforeUndo);
  same(placed, await item("shot6").boundingBox());
  await button("Undo").click();
  await idle();
  same(before.shot6, await item("shot6").boundingBox());
  console.log(
    "A deliberate neighbour move survives the draft, then undoes independently.",
  );
  await begin("shot5");
  const handle = await header();
  const from = await open.boundingBox();
  await page.keyboard.down("Meta");
  await drag(handle.x + 90, handle.y + 20, 50, 60);
  await page.keyboard.up("Meta");
  const to = await open.boundingBox();
  near(to.x - from.x, 50);
  near(to.y - from.y, 60);
  await key("Meta+i");
  await gone();
  const moved = await item("shot5").boundingBox();
  near(moved.x - before.shot5.x, 50);
  near(moved.y - before.shot5.y, 60);
  await button("Undo").click();
  await idle();
  same(before.shot5, await item("shot5").boundingBox());
  console.log(
    "Dragging the expanded card by the header moves its saved position by exactly the drag distance.",
  );

  await begin("shot2");
  const preview = await item("asset1").boundingBox(),
    editor = await open.boundingBox();
  assert.ok(
    editor.x + editor.width < preview.x || preview.x + preview.width < editor.x,
  );
  assert.equal(
    await page.locator(".composition-tracks [data-id=shot2]").count(),
    1,
  );
  await card("shot3").click();
  await key("Meta+i");
  await open.getByText("Jo laughs", { exact: true }).waitFor();
  await key("Escape");
  await gone();
  await card("shot5").click();
  await key("Meta+i");
  await open.waitFor();
  await key("Meta+i");
  await gone();
  await begin("shot5");
  const beforeTurn = await panel.boundingBox();
  await key("Meta+i");
  await page.waitForFunction(
    (width) =>
      document.querySelector(".inline-content")?.getBoundingClientRect().width <
      width - 8,
    beforeTurn.width,
  );
  await key("Meta+i");
  await idle();
  same(beforeTurn, await panel.boundingBox());
  assert.equal(await open.count(), 1);
  await key("Meta+i");
  await gone();
  same(before.shot5, await item("shot5").boundingBox());
  console.log(
    "Rapid inspection shortcuts reverse an opening or a return without trapping the card.",
  );

  await begin("note1");
  await text.fill("Stay with her until she smiles.");
  await card("asset1").click();
  await key("Meta+i");
  await gone();
  await page.locator(".reel[data-expanded]").waitFor({ state: "detached" });
  assert.match(await card("note1").innerText(), /until she smiles/);
  await button("Undo").click();
  await idle();
  assert.match(await card("note1").innerText(), /linger on Jo/);
  await key("f");
  await idle();
  console.log("Toggling the composition keeps the last edit and its undo.");

  await page.emulateMedia({ reducedMotion: "reduce" });
  await begin("line3");
  assert.equal(await panel.evaluate((el) => el.getAnimations().length), 0);
  await key("Meta+i");
  await gone();
  assert.deepEqual(errors, []);
  console.log(
    "Track inspection preserves its host. Switching cards, Escape and reduced motion passed.",
  );
} finally {
  await browser.close();
}
