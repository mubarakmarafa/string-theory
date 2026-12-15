// Compare, scrub, rearrange and drop without closing either edit.
// Run with node tests/parallel-films.mjs or BROWSER=webkit.
import assert from "node:assert/strict";
import { stringFlow } from "./string-flow.mjs";
const { browser, page, card, open, button, key, snap, errors, plans } =
  await stringFlow({ safari: process.env.BROWSER === "webkit" });
const tile = (id) => page.locator(`.workspace-board [data-card="${id}"]`);
const reel = (id) => tile(id).locator(".reel");
const header = (id) => tile(id).locator(".reel-header strong");
const shots = (id) => tile(id).locator('[data-track-kind="shots"] .ct-clip');
const names = (id) =>
  shots(id).evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
const screen = (id) => tile(id).locator(".reel-screen");
const transport = (id) => tile(id).locator(".reel-transport");
const seconds = async (id) =>
  Number(await screen(id).getAttribute("data-seconds"));
const current = async () =>
  page.locator(".reel[data-current] .reel-face").getAttribute("data-id");
const folded = async (id) =>
  (await card(id).getAttribute("aria-expanded")) === "false";
const wait = () => page.waitForTimeout(495);
const main = "asset1",
  portrait = "asset2";
const spot = async (el, left = 0.5, top = 0.5) => {
  const b = await el.boundingBox();
  return [b.x + b.width * left, b.y + b.height * top];
};
const near = (a, b, tolerance = 1.2) =>
  assert.ok(
    Math.abs(a - b) < tolerance,
    "Expected " + a + " to be close to " + b,
  );
async function clear({ fit = false } = {}) {
  const canvas = await page.locator(".surface").boundingBox();
  const items = await page
    .locator(
      ".workspace-board [data-card],.workspace-board [data-track-detail]",
    )
    .evaluateAll((els) =>
      els.map((el) => [
        el.dataset.card ?? el.dataset.trackDetail,
        el.getBoundingClientRect().toJSON(),
      ]),
    );
  for (const [i, [k, b]] of items.entries()) {
    if (fit)
      assert.ok(
        b.x >= canvas.x - 1 &&
          b.right <= canvas.x + canvas.width + 1 &&
          b.top >= canvas.y - 1 &&
          b.bottom < canvas.y + canvas.height + 1,
        k + " outside the board",
      );
    for (const [l, c] of items.slice(i + 1)) {
      const gap = Math.max(
        c.left - b.right,
        b.left - c.right,
        c.top - b.bottom,
        b.top - c.bottom,
      );
      assert.ok(gap > 0, k + " overlaps " + l + " by " + (-gap).toFixed(2));
    }
  }
  return Object.fromEntries(items);
}
function same(before, after) {
  assert.deepEqual(Object.keys(after).sort(), Object.keys(before).sort());
  for (const [id, b] of Object.entries(before))
    for (const key of ["x", "y", "width", "height"])
      near(b[key], after[id][key]);
}
async function drag(el, to, over) {
  const from = await spot(el);
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move(...to, { steps: 12 });
  await over?.();
  await page.mouse.up();
}
async function clickRuler(id, fraction) {
  await page.mouse.click(
    ...(await spot(tile(id).locator(".ct-ruler"), fraction)),
  );
  assert.equal(await current(), id);
}
try {
  await open();
  await wait();
  const start = await clear({ fit: true });
  const original = await names(main);
  await header(portrait).click();
  await key("Meta+i");
  await wait();
  const other = await names(portrait);
  assert.equal(original.length, 4);
  assert.equal(other.length, 2);
  assert.equal(await current(), portrait);
  assert.equal(await folded(main), false);
  const together = await clear({ fit: true });
  await snap("together");
  await clickRuler(main, 0.35);
  const at = await seconds(main);
  assert.ok(at > 3 && at < 7);
  assert.equal(await seconds(portrait), 0);
  await clickRuler(portrait, 0.4);
  near(await seconds(main), at, 0.01);
  assert.ok((await seconds(portrait)) > 1.8);
  same(together, await clear({ fit: true }));
  // Both films have shot1. The first press on the inactive one counts.
  await shots(main).first().click();
  assert.equal(await current(), main);
  assert.equal(await shots(main).first().getAttribute("aria-pressed"), "true");
  assert.equal(
    await shots(portrait).first().getAttribute("aria-pressed"),
    "false",
  );
  await key("Meta+i");
  await page.locator(".inline-card").waitFor();
  await wait();
  await clear();
  await key("Meta+i");
  await page.locator(".inline-card").waitFor({ state: "detached" });
  await wait();
  same(together, await clear());
  await drag(shots(portrait).first(), await spot(shots(portrait).last(), 0.88));
  assert.deepEqual(await names(portrait), [...other].reverse());
  assert.deepEqual(await names(main), original);
  await button("Undo").click();
  assert.deepEqual(await names(portrait), other);
  await shots(main).first().focus();
  await key("Alt+ArrowRight");
  assert.deepEqual(await names(main), [
    original[1],
    original[0],
    ...original.slice(2),
  ]);
  assert.deepEqual(await names(portrait), other);
  await button("Undo").click();
  assert.deepEqual(await names(main), original);
  console.log(
    "Both timelines stay visible with independent scrubbing, inspection, reordering and Undo.",
  );
  // Crossing the gap into a different film must never remove the strip.
  const firstSlot = await spot(shots(portrait).first(), 0.12);
  await drag(shots(main).nth(1), firstSlot);
  assert.deepEqual(await names(main), original);
  assert.deepEqual(await names(portrait), [original[1], ...other]);
  await button("Undo").click();
  assert.deepEqual(await names(portrait), other);
  await drag(shots(main).first(), firstSlot, async () => {
    await tile(portrait).locator(".ct-insert").waitFor();
    await tile(main).locator(".ct-away", { hasText: "Copy" }).waitFor();
    await key("Escape");
  });
  assert.equal(await page.locator("[data-drop]").count(), 0);
  assert.deepEqual(await names(main), original);
  assert.deepEqual(await names(portrait), other);
  console.log(
    "Copied one strip at the chosen time. Escape cancelled the second copy.",
  );
  // A shot can go straight into the unfocused edit. It stays available at the source.
  const before = await tile(portrait).boundingBox();
  const name = await card("shot6").getAttribute("aria-label");
  await drag(
    card("shot6"),
    await spot(tile(portrait).locator(".reel-picture")),
    async () => {
      await page.locator('[data-card="asset2"] .reel[data-drop]').waitFor();
      assert.equal(await reel(main).getAttribute("data-drop"), null);
      near(before.x, (await tile(portrait).boundingBox()).x);
    },
  );
  await wait();
  assert.equal(await current(), portrait);
  assert.deepEqual(await names(portrait), [...other, name]);
  assert.equal(await tile("shot6").count(), 1);
  assert.deepEqual(await names(main), original);
  await clear({ fit: true });
  await snap("insert");
  await header(main).click();
  await button("Undo").click();
  assert.equal(await current(), main);
  assert.deepEqual(await names(portrait), other);
  await button("Redo").click();
  assert.deepEqual(await names(portrait), [...other, name]);
  assert.equal(await folded(portrait), false);
  await button("Undo").click();
  console.log(
    "Dropped onto the other preview, kept its source and reversed the right edit after switching focus.",
  );
  // Fold or reopen a neighbour while this transport is running.
  await clickRuler(main, 0.03);
  await transport(main).click();
  await page.waitForFunction(
    () =>
      Number(
        document.querySelector('[data-card="asset1"] .reel-screen').dataset
          .seconds,
      ) > 1,
  );
  const elapsed = await seconds(main);
  await tile(portrait).locator(".reel-fold").click();
  await wait();
  assert.equal(await folded(portrait), true);
  assert.equal(await folded(main), false);
  assert.ok((await seconds(main)) > elapsed);
  assert.match(await transport(main).getAttribute("aria-label"), /^Pause /);
  same(start, await clear({ fit: true }));
  await transport(main).click();
  await header(portrait).dblclick();
  await wait();
  same(together, await clear({ fit: true }));
  await tile(main).locator(".reel-fold").click();
  await wait();
  assert.equal(await folded(main), true);
  assert.equal(await folded(portrait), false);
  await clear({ fit: true });
  console.log(
    "Command I, double click and the fold control agree. Folding a neighbour keeps playback running.",
  );
  await tile(main).locator(".reel-fold").click();
  await wait();
  await page.setViewportSize({ width: 1180, height: 765 });
  await wait();
  await clear({ fit: true });
  await button("Assets").click();
  await wait();
  await clear({ fit: true });
  await button("Assets").click();
  await wait();
  await clickRuler(portrait, 0.67);
  await page.mouse.move(510, 130);
  await key("/");
  await page.locator(".paper.plan").waitFor();
  await page.keyboard.type("Which moment is this?");
  await key("Enter");
  await page.locator(".paper.review").waitFor();
  const request = plans.at(-1);
  assert.equal(request.playhead.id, "board");
  assert.equal(request.board.title, "The second laugh");
  assert.ok(request.playhead.seconds > 3.5);
  await key("Escape");
  if (await page.locator(".paper.plan").count()) await key("Escape");
  assert.deepEqual(errors, []);
  console.log(
    "Both compositions fit with the drawer open and the selected film supplies the playhead.",
  );
} catch (error) {
  await snap("failure");
  console.error(errors, await page.locator(".toast").allTextContents());
  throw error;
} finally {
  await browser.close();
}
