import { boardReady } from "./board-ready.mjs";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";

const browser = await chromium.launch({
  channel: "chromium",
  args: [
    "--use-fake-device-for-media-stream",
    "--use-fake-ui-for-media-stream",
  ],
});
const page = await browser.newPage({
  viewport: { width: 1440, height: 900 },
  deviceScaleFactor: 1,
  permissions: ["microphone"],
});
page.setDefaultTimeout(5000);
page.setDefaultNavigationTimeout(60000);
const errors = [],
  plans = [];
page.on("pageerror", (error) => errors.push(error.message));
const key = (k) => page.keyboard.press(k);
const box = (id) => page.locator('[data-id="' + id + '"]').boundingBox();
const save = async (name) => {
  if (!process.env.SCREENSHOTS) return;
  mkdirSync(process.env.SCREENSHOTS, { recursive: true });
  await page.screenshot({
    path: process.env.SCREENSHOTS + "/" + name + ".png",
  });
};
const marquee = page.locator(".strand[data-marquee]");
const annotating = page.locator(".paper.annotating");

// Cut across both pictures. The four sides of the drag are well away from
// the card edges, so a pair of card orbits cannot pass this pixel check.
async function sweep(a, b, reverse, name, ids = ["shot2", "shot3"]) {
  // Start and end in the gutters, clear of the section's drag handle.
  const row = await page.locator("[data-section=shots]").boundingBox();
  const left = Math.round(a.x + 52),
    top = Math.round(row.y - 10);
  const right = Math.round(b.x + b.width - 52),
    bottom = Math.round(row.y + row.height + 10);
  const corners = [
    [left, top],
    [right, bottom],
  ];
  if (reverse) corners.reverse();
  await page.mouse.move(...corners[0]);
  await page.mouse.down();
  await page.mouse.move(...corners[1], { steps: 16 });
  if (!(await page.locator(".paper.plan").count())) {
    await page.locator(".canvas-overlay .selection-box").waitFor();
    assert.equal(await marquee.count(), 0);
    await page.mouse.up();
    await page
      .locator(".canvas-overlay .selection-box")
      .waitFor({ state: "detached" });
    assert.deepEqual(
      await page
        .locator(".picked")
        .evaluateAll((tiles) => tiles.map((el) => el.dataset.card)),
      ids,
    );
    assert.equal(await page.locator(".strand[data-orbit]").count(), 0);
    return;
  }
  await marquee.waitFor();
  assert.equal(await page.locator(".canvas-overlay rect").count(), 0);
  await page.waitForFunction(
    ({ left, top, right, bottom }) => {
      const ctx = document.querySelector(".strand").getContext("2d");
      const ink = (x, y, w, h) => {
        const { data } = ctx.getImageData(x, y, w, h);
        let n = 0;
        for (let i = 3; i < data.length; i += 4) if (data[i] > 64) n++;
        return n > Math.max(w, h) * 0.4;
      };
      return (
        [top, bottom].every((y) =>
          ink(left + 30, y - 15, right - left - 60, 30),
        ) &&
        [left, right].every((x) => ink(x - 15, top + 30, 30, bottom - top - 60))
      );
    },
    { left, top, right, bottom },
  );
  await save(name);
  await page.mouse.up();
  await marquee.waitFor({ state: "detached" });
  await page.locator('.strand[data-orbit="' + ids.join(" ") + '"]').waitFor();
  assert.equal(await page.locator(".field-link").count(), 0);
}

try {
  await page.route("**/api/studio", (route) => {
    const data = route.request().postDataJSON();
    if (data.action === "status")
      return route.fulfill({ json: { access: "open" } });
    if (data.action === "listen")
      return route.fulfill({ json: { text: "Use these two." } });
    if (data.action === "direct") {
      plans.push(data);
      return route.fulfill({
        json: { review: true, report: "Which take?", changed: [] },
      });
    }
    return route.fulfill({
      path: "public/take-0-1.mp3",
      contentType: "audio/mpeg",
    });
  });
  await page.goto(process.env.STUDIO_URL || "http://127.0.0.1:5187");
  await boardReady(page);
  const first = await box("shot2"),
    second = await box("shot3");
  await sweep(first, second, false, "marquee");
  if (process.env.SCREENSHOTS) {
    await page.waitForTimeout(900);
    await save("marquee-selection");
  }
  await page.mouse.click(55, 140);
  assert.equal(await page.locator(".picked").count(), 0);
  await page.locator('.dock[data-state="rest"]').waitFor();

  await key("s");
  await page.locator(".paper.plan").waitFor();
  await page.mouse.click(55, 140);
  await page.locator('.hint[data-marks="0"]').waitFor();
  await sweep(first, second, true, "marquee-reverse");
  const third = await box("shot4");
  await page.keyboard.down("Shift");
  await sweep(third, third, false, "marquee-add", ["shot2", "shot3", "shot4"]);
  await page.keyboard.up("Shift");
  await sweep(first, second, false, "marquee-replace");
  assert.equal(await page.locator(".hint").getAttribute("data-marks"), "1");
  await key("Escape");

  await key("a");
  await annotating.waitFor();
  const x = first.x + first.width / 2,
    y = first.y + first.height / 2;
  await page.mouse.move(x, y - first.height / 2 - 12);
  await page.mouse.down();
  for (let i = 1; i <= 64; i++) {
    const rad = (i * Math.PI) / 32;
    await page.mouse.move(
      x + (first.width / 2 + 11) * Math.sin(rad),
      y - (first.height / 2 + 12) * Math.cos(rad),
    );
  }
  assert.equal(await marquee.count(), 0);
  await page.mouse.up();
  await annotating.waitFor();
  await page.locator('.hint[data-marks="1"]').waitFor();
  await save("annotation");
  await key("a");
  await annotating.waitFor({ state: "detached" });
  // Replacing a selection must leave the freehand instruction intact.
  await sweep(second, third, false, "marquee-after-ink", ["shot3", "shot4"]);
  await sweep(third, third, true, "marquee-replace-after-ink", ["shot4"]);
  await page.locator('.hint[data-marks="2"]').waitFor();
  await key("a");
  await annotating.waitFor();
  await key("Escape");
  await annotating.waitFor({ state: "detached" });

  // Start a clean voice plan. The marquee must submit only its selected
  // members. Nothing along the path should turn into a separate mark.
  await page.reload();
  await boardReady(page);
  await key("s");
  await key("v");
  await page.locator(".recording").waitFor();
  await sweep(first, second, false, "marquee-speaking");
  await key("v");
  await page.getByText("Use these two.", { exact: true }).waitFor();
  assert.equal(plans.length, 0);
  await key("Enter");
  await page.locator(".paper.review").waitFor();
  assert.equal(plans.length, 1);
  const { marks, speech } = plans[0];
  assert.equal(marks.length, 1);
  assert.equal(marks[0].kind, "group");
  assert.deepEqual([...marks[0].through].sort(), ["shot2", "shot3"]);
  assert.equal(speech[0].text, "Use these two.");

  // A new selection after speaking starts another instruction.
  await page.reload();
  await boardReady(page);
  await sweep(first, second, false, "marquee-before-speech");
  await key("v");
  await page.locator(".recording").waitFor();
  await page.waitForTimeout(450);
  await key("v");
  await page.getByText("Use these two.", { exact: true }).waitFor();
  await sweep(third, third, false, "marquee-after-speech", ["shot4"]);
  await page.locator('.hint[data-marks="2"]').waitFor();
  await key("Enter");
  await page.locator(".paper.review").waitFor();
  assert.deepEqual(
    plans[1].marks.map((m) => m.through),
    [["shot2", "shot3"], ["shot4"]],
  );
  assert.deepEqual(plans[1].marks[0].speech, ["Use these two."]);
  assert.deepEqual(plans[1].marks[1].speech, []);
  assert.deepEqual(errors, []);
  console.log(
    "Four-sided strand, release, reverse drag, freehand and spoken selection passed.",
  );
} finally {
  await browser.close();
}
