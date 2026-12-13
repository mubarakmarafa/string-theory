// A reference from either side should borrow the same piece of string.
// Keep a board selection throughout so a second outline can't pass unnoticed.
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { workspaceReady } from "./board-ready.mjs";

const browser =
  process.env.BROWSER === "webkit"
    ? await webkit.launch()
    : await chromium.launch({ channel: "chromium" });
const page = await browser.newPage({
  viewport: { width: 1440, height: 900 },
  reducedMotion: process.env.MOTION === "reduce" ? "reduce" : "no-preference",
});
const get = (s) => page.locator(s);
const button = (name) => page.getByRole("button", { name, exact: true });
const press = (k) => page.keyboard.press(k);
const card = (id) => get(`.surface [data-id="${id}"]`);
const plans = [],
  errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.setDefaultTimeout(8000);
await page.route("**/api/studio", (route) => {
  const body = route.request().postDataJSON();
  if (body.action === "status")
    return route.fulfill({ json: { access: "open" } });
  if (body.action !== "direct" || !body.written) {
    errors.push(body.action);
    return route.abort();
  }
  plans.push(body);
  if (plans.length > 1)
    return route.fulfill({
      json: { answer: true, report: "The same amount of warmth." },
    });
  const board = structuredClone(body.board);
  const shot = board.shots.find((s) => s.id === "shot5");
  shot.look = { ...shot.look, warmth: 14 };
  return route.fulfill({
    json: {
      board,
      changed: [shot.id],
      report: "Warmed The hug. The timing is unchanged.",
    },
  });
});
await page.addInitScript(() => {
  Object.defineProperty(navigator, "mediaDevices", {
    value: { getUserMedia: () => new Promise(() => {}) },
  });
});

async function wrapped(item) {
  await page.waitForFunction(
    (el) => el.matches('[data-wrapped][aria-pressed="true"]'),
    await item.elementHandle(),
  );
  // Measure the actual Rive ink on all four sides. The strand must have
  // left the board, and a scroll must move the ink with the same row.
  await page.waitForFunction(
    (el) => {
      const canvas = document.querySelector("canvas.strand");
      if (!canvas.dataset.orbit?.startsWith("drawer-")) return false;
      const r = el.getBoundingClientRect();
      const sample = document.createElement("canvas");
      sample.width = innerWidth / 2;
      sample.height = innerHeight / 2;
      const ctx = sample.getContext("2d");
      ctx.drawImage(canvas, 0, 0, sample.width, sample.height);
      const pixels = ctx.getImageData(0, 0, sample.width, sample.height).data;
      let left = innerWidth,
        top = innerHeight,
        right = 0,
        bottom = 0;
      for (let i = 3; i < pixels.length; i += 4) {
        if (pixels[i] < 64) continue;
        const px = (i - 3) / 4;
        const x = 2 * (px % sample.width),
          y = 2 * Math.floor(px / sample.width);
        left = Math.min(left, x);
        top = Math.min(top, y);
        right = Math.max(right, x);
        bottom = Math.max(bottom, y);
      }
      return [
        left - r.left,
        top - r.top,
        right - r.right,
        bottom - r.bottom,
      ].every((d) => Math.abs(d) <= 10);
    },
    await item.elementHandle(),
    { polling: 80 },
  );
  assert.equal(await get("[data-wrapped]").count(), 1);
}
async function visit(item) {
  await item.hover();
  await wrapped(item);
  await get('.canvas-pointer[data-present][data-shape="circle"]').waitFor({
    state: "attached",
  });
}
async function drawer(label) {
  await button(label).click();
  await page.waitForFunction(() => !document.documentElement.dataset.drawer);
}
try {
  await page.goto(process.env.STUDIO_URL || "http://127.0.0.1:5187");
  await workspaceReady(page);
  await card("shot5").click();
  await press("/");
  await get(".paper.plan").waitFor();
  await page.keyboard.type("Make this a little warmer.");
  await press("Enter");
  await button("Back to tools").click();
  await get(".dock.idle").waitFor();

  await drawer("Assets");
  await drawer("Convo log");
  await card("shot6").click();
  await press("/");
  const onBoard = get('.strand[data-orbit="shot6"]');
  await onBoard.waitFor();
  // The alternate edit has a card with the same title.
  const key = "home_shot7";
  const grid = get(`[data-library-key="${key}"]`);
  await visit(grid);
  const list = get(".library-list");
  const before = await grid.boundingBox();
  await list.evaluate((el) => el.scrollBy(0, 80));
  await wrapped(grid);
  assert.ok((await grid.boundingBox()).y < before.y - 65);
  await list.evaluate((el) => (el.scrollTop = el.scrollHeight));
  await get("[data-wrapped]").waitFor({ state: "detached" });
  assert.equal(await grid.getAttribute("aria-pressed"), "true");
  await button("List view").click();
  await list.evaluate((el) => (el.scrollTop = 0));
  const asset = get('[data-library-key="home_shot8"]');
  await visit(asset);
  await get(".library-search input").hover();
  await get("[data-wrapped]").waitFor({ state: "detached" });
  assert.equal(await asset.getAttribute("aria-pressed"), "true");
  await grid.click();
  await wrapped(grid);
  assert.equal(await asset.getAttribute("aria-pressed"), "false");
  console.log(
    "Grid and list wrap one asset. Scrolling tracks its pixels and search never becomes a target.",
  );

  for (const selector of [
    '[data-history-part="request"]',
    '.history-line[data-history-part="reply"]',
    ".history-action",
    ".history-target",
  ])
    await visit(get(selector).first());
  await page.mouse.move(740, 726);
  await onBoard.waitFor();
  await get("[data-wrapped]").waitFor({ state: "detached" });
  await page.keyboard.type("Try that here with this asset.");
  await press("Enter");
  await get(".paper.done").waitFor();
  assert.equal(plans.length, 2);
  const request = plans[1];
  assert.equal(request.library, key);
  assert.ok(request.catalog.some((item) => item.id === key));
  assert.equal(request.history.part, "target");
  assert.equal(request.history.targets[request.history.pointed].id, "shot5");
  assert.deepEqual(
    request.marks.flatMap((m) => m.through),
    ["shot6"],
  );
  assert.deepEqual(errors, []);
  console.log(
    "Words, replies, edits and objects each get the strand. Both references and the original selection reached one request.",
  );
  await button("Back to tools").click();
  await get(".dock.idle").waitFor();
  // Pull straight from the resting microphone to an item in the list.
  const pull = get(".pull");
  await pull.hover();
  const spot = await pull.boundingBox();
  const choice = await grid.boundingBox();
  await page.mouse.down();
  await page.mouse.move(spot.x - 14, spot.y - 14, { steps: 3 });
  await get(".paper.plan").waitFor();
  await page.mouse.move(choice.x + 16, choice.y + 10, { steps: 14 });
  await page.mouse.up();
  await wrapped(grid);
  await press("Escape");
  await get(".dock.idle").waitFor();
  await get("[data-wrapped]").waitFor({ state: "detached" });
  await page.mouse.move(726, 718);
  await press("/");
  await get(".paper.plan").waitFor();
  const quote = get('[data-history-part="request"]').first();
  await quote.click();
  await wrapped(quote);
  await press("Escape");
  await get(".dock.idle").waitFor();
  await get("[data-wrapped]").waitFor({ state: "detached" });
  assert.equal(plans.length, 2);
  assert.deepEqual(errors, []);
  console.log(
    "Direct pickup, clicking a quote and cancelling leave no ink or extra submissions.",
  );
} finally {
  await browser.close();
}
