// A loose read should stay under the hand, even beside an open film.
// Run with node tests/loose-voice.mjs or BROWSER=webkit.
import assert from "node:assert/strict";
import { author, readCatalog } from "../server/authoring.mjs";
import { stringFlow } from "./string-flow.mjs";

const { page, open, browser, key, button, studio, card, errors, snap } =
  await stringFlow({ safari: process.env.BROWSER === "webkit" });
const id = "line6";
const loose = page.locator(`[data-card="${id}"]`);
const film = page.locator('[data-card="asset1"] .reel[data-expanded]');
const audio = film.locator('[data-track-kind="voice"] .ct-clip');
const wait = () => page.waitForTimeout(470);
const saved = () =>
  page.evaluate(() =>
    JSON.parse(localStorage.getItem("studio.workspace.recent")),
  );
const at = async (element, x = 0.5, y = 0.5) => {
  const b = await element.boundingBox();
  return [b.x + x * b.width, b.y + y * b.height];
};
async function hold(x, y) {
  await page.mouse.move(...(await at(card(id), 0.35, 0.39)));
  await page.mouse.down();
  await page.mouse.move(x, y, { steps: 12 });
  await loose.and(page.locator(".dragged")).waitFor();
  await page.evaluate(() => new Promise(requestAnimationFrame));
}
const position = () =>
  loose.evaluate((el) => {
    const board = el.closest(".workspace-board");
    const zoom = Number(board.style.getPropertyValue("--board-zoom"));
    const origin = board.getBoundingClientRect();
    const { x, y } = el.getBoundingClientRect();
    return [(x - origin.x) / zoom, (y - origin.y) / zoom];
  });
function same(a, b) {
  assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < 1, a + " should match " + b);
}
async function release() {
  const held = await position();
  await page.mouse.up();
  await wait();
  same(await position(), held);
  const state = await saved();
  const { x, y } = state.home.layout[id];
  same([x, y], held);
  assert.equal(state.home.surface.open, "asset1");
  return held;
}
try {
  const text = "Peter Piper picked a peck of pickled peppers.";
  await page.route("**/api/studio", (route) =>
    route.request().postDataJSON().action === "speak"
      ? route.fulfill({
          path: "public/take-0-10.mp3",
          contentType: "audio/mpeg",
        })
      : route.fallback(),
  );
  studio.answer = (body) =>
    author(
      body,
      [
        {
          name: "write_card",
          args: {
            kind: "line",
            id: null,
            name: "Peter Piper",
            text,
            voice: 0,
            include: false,
          },
        },
      ],
      readCatalog(body),
    );
  await open();
  await page.mouse.move(800, 180);
  await key("/");
  await page.keyboard.type("Make a voice clip. " + text);
  await key("Enter");
  await loose.waitFor();
  await page.locator(".dock.done").waitFor();
  await key("Escape");
  await wait();
  const original = (await saved()).film;
  const count = await audio.count();
  await button("Play " + id).click();
  const [x, y] = await at(card(id), 0.35, 0.39);
  await hold(x + 13, y - 19);
  const near = await release();
  assert.ok(
    await button("Stop " + id).isVisible(),
    "Moving a read interrupted its audition",
  );
  await button("Stop " + id).click();
  await hold(...(await at(film.locator(".reel-header"), 0.68, 0.2)));
  assert.equal(
    await film.getAttribute("data-drop"),
    null,
    "A drop on the title should leave the take loose",
  );
  const edge = await release();
  assert.deepEqual((await saved()).film, original);
  await page.mouse.wheel(-42, -120);
  await wait();
  const [u, v] = await at(card(id), 0.35, 0.39);
  await hold(u - 206, v - 195);
  const away = await release();
  assert.ok(away[0] < edge[0] - 170 && away[1] < edge[1] - 170);
  assert.deepEqual((await saved()).film, original);
  await button("Undo").click();
  await wait();
  same(await position(), edge);
  await button("Undo").click();
  await wait();
  same(await position(), near);
  await button("Redo").click();
  await button("Redo").click();
  await wait();
  same(await position(), away);
  console.log(
    "A nudge, a release at the title, and a long pull after panning all kept the take on the canvas. Undo and Redo restored its exact positions.",
  );

  await hold(...(await at(film.locator(".reel-screen"))));
  await film.locator(".ct-insert").waitFor();
  await key("Escape");
  await page.mouse.up();
  await wait();
  same(await position(), away);
  assert.deepEqual((await saved()).film, original);

  await key("f");
  await wait();
  await hold(
    ...(await at(film.locator('[data-track-kind="voice"] .ct-lane'), 0.83)),
  );
  await film.locator(".ct-insert").waitFor();
  await page.mouse.up();
  await wait();
  same(await position(), away);
  assert.equal(await audio.count(), count + 1);
  assert.ok(Object.values((await saved()).film.board.instances).includes(id));
  await button("Undo").click();
  await wait();
  same(await position(), away);
  assert.deepEqual((await saved()).film, original);
  console.log(
    "Escape cancelled a preview drop. The Voiceover row took one instance and Undo left the original in place.",
  );

  // Inject one stale pointer-up after the real gestures. Pass through
  // the preview on the way out and make sure its highlight clears too.
  const start = await at(card(id), 0.35, 0.39);
  await hold(...(await at(film.locator(".reel-screen"))));
  await film.locator(".ct-insert").waitFor();
  await page.mouse.move(start[0] + 175, start[1] + 54, { steps: 14 });
  await page.locator(".reel[data-drop]").waitFor({ state: "detached" });
  await page.evaluate(([x, y]) => {
    window.addEventListener(
      "pointerup",
      (event) => {
        Object.defineProperties(event, {
          clientX: { value: x },
          clientY: { value: y },
        });
      },
      { once: true, capture: true },
    );
  }, start);
  const returned = await release();
  assert.ok(returned[0] > away[0] + 120);
  assert.deepEqual((await saved()).film, original);
  for (const action of ["Collapse", "Expand"]) {
    await button(action + " Ten more minutes").click();
    await wait();
    same(await position(), returned);
  }
  assert.deepEqual(errors, []);
  console.log(
    "The last drag position survived a stale release and a fold cycle.",
  );
} catch (e) {
  await snap("loose-take-failure");
  throw e;
} finally {
  await browser.close();
}
