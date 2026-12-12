import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";

const shots = process.env.SCREENSHOTS || "/tmp/string-checks";
mkdirSync(shots, { recursive: true });
const browser = await chromium.launch({
  channel: "chromium",
  args: [
    "--use-fake-device-for-media-stream",
    "--use-fake-ui-for-media-stream",
  ],
});
const page = await browser.newPage({
  viewport: { width: 1440, height: 900 },
  permissions: ["microphone"],
});
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const plans = [];
const wait = (ms) => page.waitForTimeout(ms);
const snap = (name) => page.screenshot({ path: shots + "/" + name + ".png" });
const center = async (id) => {
  const box = await page.locator('[data-id="' + id + '"]').boundingBox();
  return [box.x + box.width / 2, box.y + box.height / 2];
};
try {
  // Deterministic transcription timing. No audio or plan leaves this browser.
  await page.route("**/api/studio", async (route) => {
    const body = route.request().postDataJSON();
    if (body.action === "direct") plans.push(body);
    const json = {
      status: { access: "open" },
      listen: {
        text: "Use this one here.",
        words: [
          { start: 0.15, text: "Use this one " },
          { start: 1.55, text: "here." },
        ],
      },
      direct: {
        board: body.board,
        report: "Which line?",
        review: true,
        changed: [],
      },
    }[body.action];
    if (json) await route.fulfill({ json });
    else
      await route.fulfill({
        path: "public/take-0-0.mp3",
        contentType: "audio/mpeg",
      });
  });
  await page.goto(process.env.STUDIO_URL || "http://127.0.0.1:5187");
  await page.waitForSelector(".strand[data-engine=rive]");
  const picture = await center("shot2"),
    line = await center("line3"),
    other = await center("shot3");
  await page.mouse.move(...picture);
  await page.keyboard.press("s");
  await page.keyboard.press("v");
  await page.waitForSelector(".recording");
  await page.waitForSelector(".tag.hover");
  await wait(370);
  await page.mouse.move(...other);
  await wait(65);
  await page.mouse.move(...line);
  await wait(1020);
  assert.equal(await page.locator(".tag.hover").count(), 2);
  await snap("listening");
  await page.keyboard.press("v");
  await page.getByText("Use this one here.", { exact: true }).waitFor();
  assert.equal(plans.length, 0);
  await page.locator(".tag.hover").first().hover();
  await page.locator(".explanation").first().waitFor();
  assert.deepEqual(await page.locator(".explanation").allTextContents(), [
    "Use this one",
    "here.",
  ]);
  await wait(920);
  await snap("speech");
  await page.keyboard.press("Enter");
  await page.waitForSelector(".paper.review");
  assert.equal(plans.length, 1);
  assert.deepEqual(
    plans[0].speech[0].focus.map((f) => f.id),
    ["shot2", "line3"],
  );
  assert.deepEqual(
    plans[0].marks.map((m) => m.speech),
    [["Use this one"], ["here."]],
  );
  await page.keyboard.press("Escape");
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Enter");
  await page.waitForSelector(".paper.review");
  assert.deepEqual(
    plans[1].speech[0].focus.map((f) => f.id),
    ["shot2"],
  );
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await page.keyboard.press("s");
  const [x, y] = picture;
  await page.mouse.move(x, y - 114);
  await page.mouse.down();
  for (let i = 1; i <= 70; i++) {
    const angle = (2 * Math.PI * i) / 70;
    await page.mouse.move(x + 155 * Math.sin(angle), y - 114 * Math.cos(angle));
  }
  await page.mouse.up();
  await page.waitForSelector(".tag.circle");
  await wait(600);
  assert.equal(await page.locator(".tag.circle").innerText(), "First look");
  await snap("freehand");
  assert.deepEqual(errors, []);
  console.log("Dwell, ordered voice pins, Enter, undo and freehand passed.");
} finally {
  await browser.close();
}
