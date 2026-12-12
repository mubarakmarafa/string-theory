import { chromium } from "playwright";
import assert from "node:assert/strict";
if (!process.env.TEST_WAV)
  throw Error("Set TEST_WAV to a spoken direction for a deeper voice.");
const browser = await chromium.launch({
  channel: "chromium",
  args: [
    "--use-fake-device-for-media-stream",
    "--use-fake-ui-for-media-stream",
    "--use-file-for-fake-audio-capture=" + process.env.TEST_WAV,
  ],
});
const page = await browser.newPage({ permissions: ["microphone"] });
let directs = 0;
page.on("pageerror", (e) => console.error(e.message));
page.on("request", (req) => {
  if (
    req.url().endsWith("/api/studio") &&
    req.postDataJSON()?.action === "direct"
  ) {
    directs++;
    console.log(JSON.stringify(req.postDataJSON().speech));
  }
});
try {
  await page.goto(process.env.STUDIO_URL || "http://127.0.0.1:5187");
  await page.waitForSelector(".strand[data-engine=rive]");
  await page.waitForTimeout(3300);
  await page.keyboard.press("s");
  const target = await page.locator('[data-id="line2"]').boundingBox();
  await page.mouse.move(target.x + 40, target.y + 35);
  await page.keyboard.press("v");
  await page.waitForSelector(".recording");
  await page.waitForTimeout(3720);
  const transcript = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/studio") &&
      r.request().postDataJSON()?.action === "listen",
  );
  await page.keyboard.press("v");
  console.log("Speech:", await (await transcript).text());
  await page.waitForTimeout(300);
  console.log("Plan:", await page.locator(".hint").innerText());
  assert.equal(directs, 0);
  const reply = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/studio") &&
      r.request().postDataJSON()?.action === "speak",
  );
  await page.keyboard.press("Enter");
  const r = await reply;
  console.log("Agent:", r.request().postDataJSON().text, r.status());
  assert.equal(directs, 1);
  assert.equal(r.status(), 200);
  await page.waitForSelector(".pull", { timeout: 6000 });
  await page.locator('[data-id="line2"]').click();
  assert.equal(await page.locator(".line-edit select").inputValue(), "1");
} finally {
  await browser.close();
}
