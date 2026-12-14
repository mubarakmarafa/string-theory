// Watch the same grouped edit at normal speed and with motion disabled.
import assert from "node:assert/strict";
import { arrangeCards } from "../server/arrange.mjs";
import { stringFlow } from "./string-flow.mjs";

const { browser, page, key, open, studio, button, snap, errors } =
  await stringFlow({ safari: process.env.BROWSER === "webkit" });
const group = (kind, layout = "row", side = "main") => ({
  kind,
  layout,
  side,
  ids: [],
});
const size = (id) =>
  page.locator('.tile[data-card="' + id + '"]').boundingBox();
const resting = () => page.locator('.receipt [data-stage="applied"]').waitFor();
try {
  studio.answer = (body) => ({
    board: body.board,
    ...arrangeCards(body, {
      scope: "board",
      groups: [
        group("voice"),
        group("clips"),
        group("notes"),
        group("compositions", "column", "right"),
        group("other"),
      ],
    }),
  });
  await open();
  const start = await size("asset1");
  async function arrange() {
    await page.locator(".surface").focus();
    await key("Meta+a");
    await key("/");
    await page.locator(".paper.plan").waitFor();
    await page.keyboard.type("Tidy the whole board");
    await key("Enter");
  }
  await arrange();
  await page.locator(".receipt .turn-checklist").waitFor();
  const keep = page.getByRole("button", { name: "Keep", exact: true });
  assert.equal(
    await keep.count(),
    0,
    "No Keep while the rows are still arriving",
  );
  const travel = await page.evaluate(() =>
    document
      .getAnimations()
      .filter((a) => a.id === "arrange-group")
      .map((a) => ({
        isMovement: a instanceof CSSTransition,
        delay: a.effect.getTiming().delay,
      })),
  );
  assert.ok(travel.length > 5 && travel.every((a) => a.isMovement));
  assert.ok(new Set(travel.map((a) => a.delay)).size >= 3);
  await page.waitForTimeout(252);
  await snap("arranging");
  await resting();
  await keep.waitFor();
  assert.match(
    await page.locator(".receipt .turn-request").textContent(),
    /compositions on the right/,
  );
  await page.waitForTimeout(200);
  assert.equal(await page.locator(".composition-tracks [data-id]").count(), 9);
  const { x } = await size("asset1");
  for (const ids of [
    ["line3", "line4", "line5"],
    ["shot5", "shot6", "shot7", "shot8", "shot9"],
    ["note1", "note2", "note3"],
  ]) {
    const { y } = await size(ids[0]);
    for (const id of ids) {
      const r = await size(id);
      assert.ok(Math.abs(r.y - y) < 1, id + " not aligned");
      assert.ok(r.x + r.width < x);
    }
  }
  await snap("arranged");
  await button("Open Convo log").click();
  const edits = page.locator(".history-action");
  await page.getByRole("button", { name: "Show all 5 edits" }).click();
  assert.equal(await edits.count(), 5);
  await button("Undo this edit").click();
  await button("Close Convo log").click();
  await page.waitForTimeout(550);
  await key("f");
  await page.waitForTimeout(440);
  assert.ok(Math.abs((await size("asset1")).x - start.x) < 2);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await arrange();
  await resting();
  assert.equal(await page.locator(".turn-checklist").count(), 0);
  assert.ok(
    !(await page.evaluate(() =>
      document.getAnimations().some((a) => a.id === "arrange-group"),
    )),
  );
  await button("Keep").click();
  assert.equal(await page.locator(".strand[data-result]").count(), 0);
  assert.deepEqual(errors, []);
  console.log(
    "Three aligned rows, compositions on the right, untouched timelines, reversible steps and reduced motion passed.",
  );
} finally {
  await browser.close();
}
