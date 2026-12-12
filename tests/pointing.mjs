import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { joinClips } from "../server/join.mjs";
import { boardReady } from "./board-ready.mjs";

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
    if (["voiceSession", "captionSession"].includes(body.action))
      return route.fulfill({ status: 502, json: { error: "Offline" } });
    if (body.action === "direct") {
      plans.push(body);
      if (!body.speech.length && body.marks[0]?.kind === "group") {
        const cut = joinClips(
          { ...body, layout: body.world },
          { first: "shot2", second: "shot3", target: null, offset: 0 },
        );
        Object.assign(cut.board.cuts[0], { before: 1, after: 5 });
        return route.fulfill({ json: cut });
      }
    }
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
  await boardReady(page);
  const picture = await center("shot2"),
    line = await center("line3"),
    other = await center("shot3");
  await page.mouse.move(...picture);
  await page.keyboard.press("s");
  await page.keyboard.press("v");
  await page.waitForSelector(".recording");
  await page.waitForSelector('.hint[data-marks="1"]');
  await wait(370);
  await page.mouse.move(...other);
  await wait(65);
  await page.mouse.move(...line);
  await wait(1020);
  assert.equal(await page.locator(".hint").getAttribute("data-marks"), "2");
  assert.equal(await page.locator(".tag").count(), 0);
  await snap("listening");
  await page.keyboard.press("v");
  // Hover highlights the relevant phrase without hiding the rest of the plan.
  const words = page.locator(".tools .user-words");
  await words.locator("mark", { hasText: /^here\.$/ }).waitFor();
  assert.equal(await words.textContent(), "Use this one here.");
  assert.equal(plans.length, 0);
  await page.mouse.move(...picture);
  await words.locator("mark", { hasText: /^Use this one$/ }).waitFor();
  assert.equal(await words.textContent(), "Use this one here.");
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
  await page.keyboard.press("a");
  const [x, y] = picture;
  await page.mouse.move(x, y - 114);
  await page.mouse.down();
  for (let i = 1; i <= 70; i++) {
    const angle = (2 * Math.PI * i) / 70;
    await page.mouse.move(x + 155 * Math.sin(angle), y - 114 * Math.cos(angle));
  }
  await page.mouse.up();
  await page.waitForSelector('.hint[data-targets="shot2"]');
  await wait(600);
  assert.equal(await page.locator(".tag").count(), 0);
  await snap("freehand");

  // Use the actual clip clock. The second shot begins one second into the
  // trimmed cut, so the card, source and decoder each have different times.
  await page.reload();
  await boardReady(page);
  const key = (k) => page.keyboard.press(k);
  const card = (id) => page.locator(`[data-id="${id}"]`);
  const play = (id) => page.locator(`[data-card="${id}"] .clip-toggle`).click();
  async function finishVoice() {
    const count = plans.length;
    await wait(300);
    await key("v");
    await words.filter({ hasText: "Use this one here." }).waitFor();
    assert.equal(plans.length, count);
    await key("Enter");
    await page.locator(".paper.review").waitFor();
    assert.equal(plans.length, count + 1);
    return plans.at(-1);
  }
  await card("shot2").click();
  await card("shot3").click({ modifiers: ["Shift"] });
  await key("s");
  await key("Enter");
  await card("cut1").waitFor();
  await page.locator(".paper").waitFor({ state: "hidden" });
  await key("Escape");
  await play("cut1");
  await page.waitForFunction(() => {
    const video = document.querySelector(
      '[data-id="cut1"] video[data-clip="/clip-2.webm"]',
    );
    return video && !video.paused && video.currentTime > 2;
  });
  assert.equal(await page.locator('[data-id][aria-pressed="true"]').count(), 0);
  await key("v");
  await page.locator(".recording").waitFor({ timeout: 5000 });
  const frame = card("cut1").locator(".cut-frames");
  const frozen = Number(await frame.getAttribute("data-seconds"));
  const second = frame.locator("video").last();
  assert.ok(await second.evaluate((v) => v.paused));
  // The second recording has a 1.5 second handle, the visible edit is at 1.
  const decoded = await second.evaluate((v) => v.currentTime);
  assert.ok(Math.abs(decoded - 1.5 + 1 - frozen) < 0.16);
  const clip = await finishVoice();
  assert.deepEqual(clip.playhead, { id: "cut1", seconds: frozen });
  assert.deepEqual(clip.marks[0].through, ["cut1"]);

  await key("Escape");
  await key("Escape");
  await play("shot2");
  await page.waitForFunction(
    () => document.querySelector('[data-id="shot2"] video')?.currentTime > 1.9,
  );
  await card("shot4").click();
  await key("v");
  await page.locator(".recording").waitFor({ timeout: 5000 });
  const explicit = await finishVoice();
  assert.deepEqual(explicit.marks[0].through, ["shot4"]);
  assert.equal(explicit.playhead, undefined);
  assert.deepEqual(errors, []);
  console.log("Dwell, captions, Enter, undo, freehand and clip focus passed.");
} finally {
  await browser.close();
}
