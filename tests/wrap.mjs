import assert from "node:assert/strict";
import { stringFlow } from "./string-flow.mjs";

const {
  browser,
  page,
  open,
  button,
  key,
  card,
  point,
  picked,
  snap,
  plans,
  errors,
} = await stringFlow();
const check = async (ids, name) => {
  await page.waitForSelector('.strand[data-orbit="' + ids.join(" ") + '"]', {
    timeout: 4000,
  });
  await page.waitForTimeout(1000);
  await snap(name);
  // Check the ink itself reaches all four limits, even for separated cards.
  const rectangles = await Promise.all(ids.map((id) => card(id).boundingBox()));
  const ink = await page.locator(".strand").evaluate((c) => {
    const { width, height, data } = c
      .getContext("2d")
      .getImageData(0, 0, c.width, c.height);
    let l = width,
      r = 0,
      t = height,
      b = 0;
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] < 100) continue;
      const x = (i >> 2) % width,
        y = Math.floor((i >> 2) / width);
      l = Math.min(x, l);
      r = Math.max(x, r);
      t = Math.min(y, t);
      b = Math.max(y, b);
    }
    return { l, r, t, b };
  });
  for (const box of rectangles) {
    assert.ok(
      ink.l < box.x &&
        ink.r > box.x + box.width &&
        ink.t < box.y &&
        ink.b > box.y + box.height,
      JSON.stringify({ ink, box }),
    );
  }
  assert.equal(await page.locator(".tag,.field-link").count(), 0);
};
try {
  await open();
  await card("shot5").click();
  await point("shot6", true);
  await picked("shot5", "shot6");
  assert.equal(await page.locator(".strand[data-orbit]").count(), 0);
  await key("/");
  await check(["shot5", "shot6"], "pair");
  await point("shot7", true);
  await check(["shot5", "shot6", "shot7"], "column");
  await point("shot6", true);
  await check(["shot5", "shot7"], "around");
  // A card physically inside the wrap is still excluded from the plan.
  await point("line4", true);
  await page.locator('.strand[data-orbit="shot5 shot7 line4"]').waitFor();
  await button("Undo mark").click();
  await page.locator('.strand[data-orbit="shot5 shot7"]').waitFor();
  assert.equal(plans.length, 0);
  await key("Enter");
  await page.locator(".paper.review").waitFor();
  assert.equal(plans.length, 1);
  assert.deepEqual(
    plans[0].marks.map((m) => [m.kind, m.through]),
    [["group", ["shot5", "shot7"]]],
  );
  assert.deepEqual(errors, []);
  console.log(
    "The strand wraps the selected edges and submits only intentional members.",
  );
} finally {
  await browser.close();
}
