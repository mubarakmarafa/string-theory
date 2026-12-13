import { boardReady, solaURL } from "./board-ready.mjs";
import { mkdirSync } from "node:fs";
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
const page = await browser.newPage({
  permissions: ["microphone"],
  viewport: { width: 1440, height: 900 },
});
const shoot = async (name) => {
  if (!process.env.SCREENSHOTS) return;
  mkdirSync(process.env.SCREENSHOTS, { recursive: true });
  await page.screenshot({
    path: process.env.SCREENSHOTS + "/" + name + ".png",
  });
};
let uploads = 0,
  audioFrames = 0;
page.on("websocket", (socket) => {
  socket.on("framereceived", ({ payload }) => {
    try {
      const event = JSON.parse(payload);
      if (event.type === "response.output_audio.delta") audioFrames++;
      if (event.message_type && !event.message_type.includes("partial"))
        console.log(event.message_type);
      if (event.type === "error")
        console.log("Voice session error", event.error?.code);
    } catch {}
  });
});
let directs = 0;
page.on("pageerror", (e) => console.error(e.message));
page.on("request", (req) => {
  if (
    req.url().endsWith("/api/studio") &&
    req.postDataJSON()?.action === "listen"
  )
    uploads++;
  if (
    req.url().endsWith("/api/studio") &&
    req.postDataJSON()?.action === "direct"
  ) {
    directs++;
    console.log(JSON.stringify(req.postDataJSON().speech));
  }
});
try {
  await page.goto(solaURL);
  await boardReady(page);
  if (process.env.DEMO_CODE) {
    await page.locator(".unlock").click();
    await page.locator(".access input").fill(process.env.DEMO_CODE);
    await page.locator(".access input").press("Enter");
    await page.waitForSelector(".unlock", { state: "hidden" });
  }
  await page.locator('[data-id="line2"]').click();
  await page.keyboard.press("v");
  await page.waitForSelector(".recording");
  await page
    .locator(".tools .user-words")
    .filter({ hasText: /deeper/i })
    .waitFor({ timeout: 10000 });
  await shoot("listening");
  await page.locator(".tools .live-reply").waitFor({ timeout: 12000 });
  await page.waitForTimeout(1600);
  console.log("Live reply", await page.locator(".live-reply").innerText());
  assert.ok(audioFrames > 0);
  await shoot("reply");
  assert.equal(directs, 0);
  await page.keyboard.press("v");
  await page.locator(".tools .voice:enabled:not(.recording)").waitFor();
  console.log("Plan", await page.locator(".hint").innerText());
  await shoot("ready");
  assert.equal(uploads, 0);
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
  await page.getByRole("button", { name: "History", exact: true }).click();
  const turn = page.locator(".history-entry");
  await turn.waitFor();
  assert.match(await turn.innerText(), /deeper/i);
  await turn.locator('[data-history-part="target"]').first().waitFor();
  await turn.locator('[data-history-part="reply"]').first().waitFor();
  await page.waitForTimeout(480);
  await shoot("speech-history");
  await page.getByRole("button", { name: "Close history" }).click();
  await page.waitForTimeout(480);
  await page.locator('[data-id="line2"]').click();
  await page.keyboard.press("Meta+i");
  const inspector = page.locator("dialog");
  assert.equal(
    await inspector.getByLabel("Voice", { exact: true }).inputValue(),
    "1",
  );
} finally {
  await browser.close();
}
