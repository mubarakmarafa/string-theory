// Compare positions in board units so a camera move cannot hide a bad return.
import assert from "node:assert/strict";
import { stringFlow } from "./string-flow.mjs";

const { page, browser, open, button, errors, snap } = await stringFlow({
  safari: process.env.BROWSER === "webkit",
});
const tile = (id) => page.locator(`.workspace-board [data-card="${id}"]`);
const wait = () => page.waitForTimeout(455);
async function read(fit = true) {
  await wait();
  const board = await page.locator(".workspace-board").evaluate((el) => {
    const { x, y } = el.getBoundingClientRect();
    const zoom = Number(el.style.getPropertyValue("--board-zoom"));
    return { x, y, zoom };
  });
  const area = await page.locator(".surface").boundingBox();
  const tools = await page.locator(".dock").boundingBox();
  const cards = await tileList();
  separate(cards);
  const world = {};
  for (const [id, b] of cards) {
    if (fit)
      assert.ok(
        b.left >= area.x &&
          b.right <= area.x + area.width &&
          b.top >= area.y &&
          b.bottom <= tools.y,
        id + " outside the usable area",
      );
    world[id] = [(b.x - board.x) / board.zoom, (b.y - board.y) / board.zoom];
  }
  return { board, world };
}
function separate(cards) {
  for (const [i, [id, b]] of cards.entries())
    for (const [other, c] of cards.slice(i + 1))
      assert.ok(
        Math.max(
          c.left - b.right,
          b.left - c.right,
          c.top - b.bottom,
          b.top - c.bottom,
        ) > 0,
        id + " covered " + other,
      );
}
function tileList() {
  return page
    .locator(".workspace-board [data-card]")
    .evaluateAll((items) =>
      items.map((el) => [el.dataset.card, el.getBoundingClientRect().toJSON()]),
    );
}
async function drag(id, dx, dy, held, sample = false) {
  const b = await tile(id).boundingBox();
  const x = b.x + b.width * 0.3;
  const y = b.y + b.height * (id === "asset2" ? 0.045 : 0.45);
  await page.mouse.move(x, y);
  await page.keyboard.down("Meta");
  await page.mouse.down();
  if (sample) {
    // A clip can tuck under the raised edit to change sides. The rest of
    // the board should stay clear, even while the hand is still moving.
    for (let step = 1; step <= 65; step++) {
      const t = step / 65;
      await page.mouse.move(x + dx * t, y + dy * t);
      await page.evaluate(() => new Promise(requestAnimationFrame));
      separate((await tileList()).filter(([key]) => key !== id));
    }
  } else await page.mouse.move(x + dx, y + dy, { steps: 14 });
  await held?.();
  await page.mouse.up();
  await page.keyboard.up("Meta");
}
function returned(before, after) {
  for (const [id, [x, y]] of Object.entries(before.world)) {
    const [a, b] = after.world[id];
    assert.ok(Math.hypot(x - a, y - b) < 1.5, id + " did not return");
  }
}
try {
  await open();
  await tile("asset2").locator(".reel-fold").click();
  const both = await read();
  await drag("note1", 0, 54, async () => {
    const moving = await read();
    assert.ok(moving.world.asset2[1] > both.world.asset2[1] + 50);
    assert.deepEqual(moving.world.asset1, both.world.asset1);
    assert.deepEqual(moving.board, both.board);
  });
  await read();
  await button("Undo").click();
  returned(both, await read());
  await drag("asset2", 312, 10, undefined, true);
  const close = await read();
  await snap("neighbours");
  assert.ok(close.world.shot6[0] < close.world.asset2[0]);
  assert.ok(close.world.asset1[0] > close.world.asset2[0]);
  assert.equal(await page.locator(".reel[data-expanded]").count(), 2);
  await button("Undo").click();
  returned(both, await read());
  await button("Redo").click();
  returned(close, await read());
  console.log(
    "A note pushed just its neighbour. A whole edit displaced a row. Undo and Redo restored both arrangements.",
  );

  await button("Undo").click();
  await read();
  await button("Zoom in").click();
  const manual = await read(false);
  await drag("asset2", 300, 12);
  const moved = await read(false);
  assert.ok(moved.world.asset2[0] > manual.world.asset2[0] + 150);
  assert.deepEqual(moved.board, manual.board);
  assert.deepEqual(errors, []);
  console.log(
    "A hand-set camera stayed put during a drag that needed more room.",
  );
} catch (error) {
  await snap("pressure-failure");
  throw error;
} finally {
  await browser.close();
}
