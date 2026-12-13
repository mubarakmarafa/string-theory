import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { joinClips } from "../server/join.mjs";
import { frameAt } from "../src/grounding.mjs";
import { neutral } from "../src/model.ts";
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
let edit, scene;
const original = "Use this one here.";
const explanation =
  "Use this one for the second picture. Let the afternoon stretch a bit. I still want to hear the soft sound of the waves in the distance before the voice comes in. Keep the last three words here.";
let transcript = original;
const wait = (ms) => page.waitForTimeout(ms);
const snap = (name) => page.screenshot({ path: shots + "/" + name + ".png" });
const center = async (id) => {
  const box = await page.locator('[data-id="' + id + '"]').boundingBox();
  return [box.x + box.width / 2, box.y + box.height / 2];
};
try {
  await page.addInitScript(() => {
    const play = HTMLAudioElement.prototype.play;
    HTMLAudioElement.prototype.play = function () {
      window.reply = this;
      return play.call(this);
    };
  });
  // Inspect the same live context a spoken suggestion would use. Keep
  // transcription deterministic and all audio and plans in this browser.
  const url = "wss://example.invalid/voice";
  await page.routeWebSocket(url, (socket) => {
    socket.onMessage((data) => {
      const { type, session } = JSON.parse(data);
      if (type === "session.update")
        scene = JSON.parse(
          session.instructions.slice(session.instructions.indexOf("{")),
        );
    });
    socket.send(JSON.stringify({ type: "session.created" }));
  });
  await page.route("**/api/studio", async (route) => {
    const body = route.request().postDataJSON();
    if (body.action === "voiceSession") {
      scene = undefined;
      return route.fulfill({ json: { url, secret: "test" } });
    }
    if (body.action === "captionSession")
      return route.fulfill({ status: 502, json: { error: "Offline" } });
    if (body.action === "direct") {
      plans.push(body);
      if (edit) {
        const board = structuredClone(body.board);
        const changed = [edit(board)];
        edit = undefined;
        return route.fulfill({ json: { board, changed, report: "Updated." } });
      }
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
        text: transcript,
        words:
          transcript === explanation
            ? [
                { start: 0.1, text: "Use this one " },
                { start: 1.45, text: explanation.slice(13) },
              ]
            : transcript === original
              ? [
                  { start: 0.15, text: "Use this one " },
                  { start: 1.55, text: "here." },
                ]
              : [],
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
  // Moving over another target while correcting a word must not replace
  // the draft. On blur, the revised words follow their original visit.
  await words.hover();
  const field = page.getByRole("textbox", { name: "Edit transcript" });
  await field.fill("Use this shot here.");
  await page.mouse.move(...picture);
  assert.equal(await field.textContent(), "Use this shot here.");
  await field.blur();
  await words.locator("mark", { hasText: /^Use this shot$/ }).waitFor();
  assert.equal(plans.length, 0);
  await page.keyboard.press("Enter");
  await page.waitForSelector(".paper.review");
  assert.equal(plans.length, 1);
  assert.deepEqual(
    plans[0].speech[0].focus.map((f) => f.id),
    ["shot2", "line3"],
  );
  assert.deepEqual(
    plans[0].marks.map((m) => m.speech),
    [["Use this shot"], ["here."]],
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
  async function finishVoice(text = original, change) {
    transcript = text;
    edit = change;
    const count = plans.length;
    await wait(300);
    await key("v");
    await words.filter({ hasText: text }).waitFor();
    assert.equal(plans.length, count);
    await key("Enter");
    await page.locator(change ? ".paper.done" : ".paper.review").waitFor();
    assert.equal(plans.length, count + 1);
    const plan = plans.at(-1);
    assert.deepEqual(scene.frame, frameAt(plan.board, plan.playhead));
    return plan;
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

  // Correcting the request keeps the original frame. A grade and its spoken
  // confirmation should leave it available for comparison, including undo.
  const grade = (index) => (board) => {
    const shot = board.shots[index];
    shot.look = { ...neutral, warmth: 25 };
    return shot.id;
  };
  const talk = async () => {
    await key("v");
    await page.locator(".recording").waitFor({ timeout: 5000 });
  };
  const speaking = () =>
    page.waitForFunction(() => window.reply?.paused === false);
  const keep = () =>
    page.getByRole("button", { name: "Keep", exact: true }).click();
  await speaking();
  await talk();
  assert.ok(await page.evaluate(() => window.reply.paused));
  const corrected = await finishVoice("Warm only the paused shot.", grade(2));
  assert.deepEqual(corrected.playhead, clip.playhead);
  const tint = frame.locator(".clip-tint");
  await speaking();
  await tint.waitFor();
  assert.equal(Number(await frame.getAttribute("data-seconds")), frozen);
  await page.waitForFunction(() => window.reply.ended, null, { timeout: 8000 });
  assert.equal(Number(await frame.getAttribute("data-seconds")), frozen);
  await snap("graded-frame");
  await key("Meta+z");
  await tint.waitFor({ state: "detached" });
  await key("Meta+Shift+z");
  await tint.waitFor();
  assert.equal(Number(await frame.getAttribute("data-seconds")), frozen);

  // Removing the playback mark and dwelling elsewhere is a fresh reference.
  await talk();
  await key("Backspace");
  await page.mouse.move(...(await center("shot4")));
  await page.locator('.hint[data-targets="shot4"]').waitFor();
  const retargeted = await finishVoice();
  assert.equal(retargeted.playhead, undefined);
  assert.deepEqual(
    retargeted.marks.map((m) => m.through),
    [["shot4"]],
  );
  await key("Escape");
  await key("Escape");

  // A marquee replaces the original group without a Backspace.
  await play("cut1");
  await second.waitFor();
  await talk();
  const box = await card("shot4").boundingBox();
  await page.mouse.move(box.x - 9, box.y - 9);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width + 9, box.y + box.height + 9, {
    steps: 6,
  });
  await page.mouse.up();
  const boxed = await finishVoice();
  assert.equal(boxed.playhead, undefined);
  assert.deepEqual(
    boxed.marks.map((m) => m.through),
    [["shot4"]],
  );
  await key("Escape");
  await key("Escape");

  // A trim invalidates the frame even though both source ids are unchanged.
  await play("cut1");
  await second.waitFor();
  await talk();
  await finishVoice("Shorten the first part.", (board) => {
    board.cuts[0].before = 0.5;
    return "cut1";
  });
  await second.waitFor({ state: "detached" });
  await keep();

  // The same rule holds for a single shot. Resume interrupts narration,
  // while swapping the underlying recording retires the old paused frame.
  await play("shot2");
  const pictureFrame = card("shot2").locator(".cut-frames");
  await page.waitForFunction(
    () => document.querySelector('[data-id="shot2"] video')?.currentTime > 1.9,
  );
  await talk();
  const graded = await finishVoice("Warm this one.", grade(1));
  await speaking();
  assert.equal(
    Number(await pictureFrame.getAttribute("data-seconds")),
    graded.playhead.seconds,
  );
  await keep();
  await play("shot2");
  await page.waitForFunction(
    () => window.reply.paused && !window.reply.ended,
    null,
    { timeout: 1000 },
  );
  await talk();
  await finishVoice("Swap this picture.", (board) => {
    board.shots[1].image = 0;
    return "shot2";
  });
  await pictureFrame.locator("video").waitFor({ state: "detached" });
  await keep();

  // A different explicit selection always wins over a playing preview.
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

  // A direction longer than the caption window should still reveal the
  // earliest words when the pointer returns to their card.
  await page.reload();
  await boardReady(page);
  // The saved cut changes the fitted camera when the board reopens.
  const reopenedPicture = await center("shot2"),
    reopenedLine = await center("line3");
  transcript = explanation;
  await page.mouse.move(...reopenedPicture);
  await key("s");
  await key("v");
  await page.locator(".recording").waitFor();
  await page.locator('.hint[data-marks="1"]').waitFor();
  await page.mouse.move(...reopenedLine);
  await page.locator('.hint[data-marks="2"]').waitFor();
  await wait(1200);
  await key("v");
  await words.locator("mark").waitFor();
  await words.evaluate((el) => (el.scrollTop = el.scrollHeight));
  await page.mouse.move(...reopenedPicture);
  await words.locator("mark", { hasText: /^Use this one$/ }).waitFor();
  assert.equal(await words.textContent(), explanation);
  assert.equal(
    await words.evaluate(
      (el) => el.scrollTop === 0 && el.scrollHeight > el.clientHeight,
    ),
    true,
  );
  assert.deepEqual(errors, []);
  console.log(
    "Dwell, captions, Enter, undo, freehand, paused edits and retargeting passed.",
  );
} finally {
  await browser.close();
}
