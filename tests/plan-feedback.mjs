// Exercise the network boundaries of a plan without changing a real studio.
// The last reply deliberately arrives while a different card is in the hand.
import assert from "node:assert/strict";
import { stringFlow } from "./string-flow.mjs";
import { validScene } from "../server/scene.mjs";
import { neutral } from "../src/model.ts";
const { browser, page, open, button, card, center, point, key, errors, snap } =
  await stringFlow({ safari: process.env.BROWSER === "webkit" });
const wait = (ms) => page.waitForTimeout(ms);
const goal = "Balance the two evening shots";
const plan = {
  interpretation: goal,
  steps: [
    { label: "Warm The hug", instruction: "Warm The hug up by 20." },
    {
      label: "Cool After dark",
      instruction: "Make After dark 10 points cooler.",
    },
  ],
};
const requests = [],
  steps = [Promise.withResolvers(), Promise.withResolvers()];
const shot = (board, id) => board.shots.find((item) => item.id === id);
const boardLook = (request, id) => shot(request.board, id).look?.warmth ?? 0;
const receipt = page.locator(".receipt");
const reference = (part) =>
  page.locator('.dock button[data-history-part="' + part + '"]');
async function write(text) {
  await page.locator(".paper.plan").waitFor();
  await page.keyboard.type(text[0]);
  await page.keyboard.insertText(text.slice(1));
  await key("Enter");
}
try {
  await page.route("**/api/studio", async (route) => {
    const body = route.request().postDataJSON();
    if (body.action !== "direct") return route.fallback();
    const i = requests.push(body) - 1;
    if (!i) return route.fulfill({ json: { plan } });
    const board = structuredClone(body.board);
    if (i <= 2) {
      await steps[i - 1].promise;
      const id = i === 1 ? "shot5" : "shot6";
      const item = shot(board, id);
      item.look = { ...neutral, ...item.look, warmth: i === 1 ? 20 : -10 };
      return route.fulfill({
        json: {
          board,
          changed: [id],
          report: i === 1 ? "Warmed The hug." : "Cooled After dark.",
        },
      });
    }
    if (i === 3)
      return route.fulfill({
        json: { board, undo: true, changed: [], report: "Undone." },
      });
    return route.fulfill({
      json: {
        board,
        changed: [],
        answer: true,
        report: "Both originals are back.",
      },
    });
  });
  await open();
  await point("shot5");
  await point("shot6", true);
  await key("/");
  await write("Warm The hug and cool After dark");
  const task = page.locator('.dock .turn-checklist [aria-current="step"]');
  await task.filter({ hasText: "Warm The hug" }).waitFor();
  assert.equal(await page.locator(".dock .turn-card").count(), 3);
  assert.equal(await page.locator(".surface").getAttribute("inert"), null);
  await button("Open Convo log").click();
  await page
    .locator('.history .turn-checklist [aria-current="step"]')
    .waitFor();
  await wait(380);
  await snap("first-step");
  steps[0].resolve();
  await task.filter({ hasText: "Cool After dark" }).waitFor();
  assert.equal(
    await page.locator(".history .turn-checklist [data-finished]").count(),
    1,
  );
  assert.equal(boardLook(requests[2], "shot5"), 20);
  assert.deepEqual(requests[2].step.finished[0].targets, ["shot5"]);
  assert.equal(
    await card("shot5").evaluate((b) =>
      b.closest(".tile").classList.contains("changed"),
    ),
    false,
  );
  await button("Close Convo log").click();
  await wait(420);
  // Pan first. The result must respect our new view.
  await page.mouse.move(...(await center("note1")));
  const before = await center("shot5");
  await page.mouse.wheel(0, -52);
  await wait(240);
  const parked = await center("shot5");
  assert.ok(Math.abs(parked[1] - before[1]) > 8);
  const [x, y] = await center("note2");
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 36, y + 72, { steps: 7 });
  await page.locator('.surface[data-gesture="move"]').waitFor();
  steps[1].resolve();
  await wait(180);
  assert.equal(await receipt.count(), 0, "Do not move the board under a drag");
  await page.mouse.up();
  await receipt.waitFor();
  await page.locator(".strand[data-result]").waitFor();
  await wait(550);
  assert.ok(
    Math.abs((await center("shot5"))[1] - parked[1]) < 3,
    "Respect the hand's view",
  );
  const dragged = await center("note2");
  assert.ok(Math.hypot(dragged[0] - x, dragged[1] - y) > 28);
  assert.equal(await receipt.locator(".turn-request").textContent(), goal);
  await snap("plan-landed");
  const show = button("Show result on canvas");
  await show.click();
  await show.waitFor({ state: "detached" });
  await wait(547);
  const moved = await center("note2");
  assert.ok(
    Math.hypot(moved[0] - dragged[0], moved[1] - dragged[1]) > 20,
    "The camera moves only on request",
  );
  const limit = (await receipt.boundingBox()).y;
  for (const id of ["shot5", "shot6"]) {
    const [x, y] = await center(id);
    assert.ok(x > 16 && x < 1424 && y > 70 && y < limit);
  }
  await snap("show-results");
  await key("/");
  await reference("request").hover();
  await page
    .locator(
      '.turn-pick[data-history-part="request"][aria-pressed="true"][data-wrapped]',
    )
    .waitFor();
  await reference("reply").hover();
  await page
    .locator(
      '.turn-pick[data-history-part="reply"][aria-pressed="true"][data-wrapped]',
    )
    .waitFor();
  const retained = page.locator(".turn-trace path[d]");
  await retained.waitFor();
  // Moving onto the cards must leave the same board result visible.
  const box = await retained.boundingBox();
  for (const id of ["shot5", "shot6"]) {
    const [cx, cy] = await center(id);
    assert.ok(
      cx > box.x &&
        cx < box.x + box.width &&
        cy > box.y &&
        cy < box.y + box.height,
      id + " lost its outline",
    );
  }
  await snap("point-at-reply");
  await write("Undo that whole edit");
  await receipt.locator('[data-stage="undone"]').waitFor();
  await retained.waitFor({ state: "detached" });
  assert.equal(requests[3].history.part, "reply");
  assert.equal(requests[3].history.quote, requests[3].history.reply);
  assert.match(requests[3].history.reply, /Cooled After dark/);
  assert.equal(boardLook(requests[3], "shot5"), 20);
  assert.equal(boardLook(requests[3], "shot6"), -10);
  await button("Back to tools").click();
  await key("/");
  await write("Which settings are left?");
  await receipt.waitFor();
  assert.equal(boardLook(requests[4], "shot5"), 0);
  assert.equal(boardLook(requests[4], "shot6"), 0);
  const [nx, ny] = await center("note2");
  assert.ok(
    Math.hypot(nx - moved[0], ny - moved[1]) < 0.5,
    "Undo the plan, keep the separate drag",
  );
  await button("Convo log").click();
  await page.locator('.history-entry[data-status="undone"]').first().waitFor();
  assert.equal(await page.locator(".history-entry").count(), 3);
  assert.equal(
    await page.locator(".history-entry").first().locator(".turn-card").count(),
    3,
  );
  await snap("after-correction");
  for (const body of requests) assert.ok(validScene(body));
  assert.deepEqual(errors, []);
  console.log(
    "Plan, progress, concurrent pan & drag, result, both shelf references and a single undo passed.",
  );
} finally {
  steps.forEach((g) => g.resolve());
  await browser.close();
}
