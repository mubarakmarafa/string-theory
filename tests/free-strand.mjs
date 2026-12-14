import assert from "node:assert/strict";
import { stringFlow } from "./string-flow.mjs";

const { browser, page, open, key, errors, plans } = await stringFlow({
  safari: process.env.BROWSER === "webkit",
});
try {
  await page.clock.install();
  await open();
  const ink = page.locator(".strand");
  const y = 430;
  let x = 460;
  await page.mouse.move(x, y);
  await page.mouse.wheel(0, 620);
  await page.waitForFunction(() =>
    [...document.querySelectorAll(".surface [data-id]")].every(
      (el) => el.getBoundingClientRect().bottom < 300,
    ),
  );
  await page.clock.pauseAt(
    new Date(await page.evaluate(() => Date.now() + 160)),
  );
  await key("/");
  await page.clock.runFor(960);

  // Follow around the body of the arrow. Drawing must still start at
  // its tip, even after a pan and while the strand is catching up.
  async function bounds(offset = 8) {
    return ink.evaluate(
      (canvas, [x, y]) => {
        const ctx = canvas.getContext("2d");
        const side = 400;
        const pixels = ctx.getImageData(
          x - side / 2,
          y - side / 2,
          side,
          side,
        ).data;
        const box = {
          count: 0,
          min: Infinity,
          far: 0,
          right: -Infinity,
          bottom: -Infinity,
          left: Infinity,
        };
        for (let i = 3; i < pixels.length; i += 4) {
          if (pixels[i] < 128) continue;
          const index = (i - 3) / 4;
          const dx = (index % side) + 0.5 - side / 2,
            dy = Math.floor(index / side) + 0.5 - side / 2;
          const distance = Math.hypot(dx, dy);
          box.count++;
          box.min = Math.min(box.min, distance);
          box.far = Math.max(box.far, distance);
          box.right = Math.max(box.right, dx);
          box.left = Math.min(box.left, dx);
          box.bottom = Math.max(box.bottom, dy);
        }
        return box;
      },
      [x + offset, y + offset],
    );
  }

  const rest = await bounds();
  assert.ok(
    rest.count > 100 && rest.min > 17 && rest.far < 27,
    JSON.stringify(rest),
  );
  x++;
  await page.mouse.move(x, y);
  await page.clock.runFor(96);
  const nudge = await bounds();
  assert.ok(nudge.count > 100 && nudge.far < 34, JSON.stringify(nudge));

  for (let i = 0; i < 30; i++) {
    x += 10;
    await page.mouse.move(x, y);
    await page.clock.runFor(16);
  }
  const chase = await bounds();
  assert.ok(
    chase.count > 100 && chase.right < -16 && chase.left < -72,
    JSON.stringify(chase),
  );

  // Press while the string is still catching up. Ink begins at the
  // actual press and changes direction with the pen immediately.
  await page.mouse.down();
  await page.mouse.move(x, y + 84, { steps: 8 });
  await page.clock.runFor(32);
  const line = await bounds(0);
  assert.ok(
    Math.abs(line.left) < 4 && Math.abs(line.right) < 4,
    JSON.stringify(line),
  );
  assert.ok(
    line.min < 3 && Math.abs(line.bottom - 84) < 4,
    JSON.stringify(line),
  );
  await page.mouse.up();
  await key("Escape");
  await page.clock.resume();
  assert.deepEqual(plans, []);
  assert.deepEqual(errors, []);
  console.log(
    "Ink reach after a 1 px nudge",
    Math.round(nudge.far),
    "px. Pen starts at the press.",
  );
} finally {
  await browser.close();
}
