import assert from "node:assert/strict";
import { joinClips } from "../server/join.mjs";
import { frameAt } from "../src/grounding.mjs";
import { neutral } from "../src/model.ts";
import { stringFlow } from "./string-flow.mjs";

const {
  browser,
  page,
  open,
  card,
  button,
  key,
  center,
  point,
  picked,
  snap,
  errors,
  actions,
  plans,
  studio,
  scenes,
} = await stringFlow({ voice: true });
const wait = (ms) => page.waitForTimeout(ms);
const recording = () => page.locator(".voice.recording").waitFor();
const targets = (ids) =>
  page.locator('.hint[data-targets="' + ids + '"]').waitFor();
const words = page.locator(".dock .user-words");
const review = studio.answer;
const responses = () =>
  actions.filter((a) => a === "voiceSession" || a === "speak");
async function sent(trigger, phase = "review") {
  const count = plans.length;
  await trigger();
  await page.locator(".paper." + phase).waitFor();
  assert.equal(plans.length, count + 1);
  return plans.at(-1);
}

try {
  await open("sola");
  // The pointer crosses a third card too briefly to claim it. Only two
  // visits get words, and editing one phrase preserves the other.
  studio.transcript = {
    text: "Use this one here.",
    words: [
      { start: 0.15, text: "Use this one " },
      { start: 1.55, text: "here." },
    ],
  };
  const picture = await center("shot2"),
    line = await center("line3");
  await page.mouse.move(...picture);
  await key("/");
  await recording();
  await targets("shot2");
  await wait(320);
  await page.mouse.move(...(await center("shot3")));
  await wait(55);
  await page.mouse.move(...line);
  await targets("line3");
  await wait(830);
  assert.equal(await page.locator(".hint").getAttribute("data-marks"), "2");
  assert.equal(await button("Freehand").getAttribute("aria-pressed"), "true");
  assert.deepEqual(responses(), []);
  await snap("listening");
  await button("Mute microphone").click();
  await words.filter({ hasText: studio.transcript.text }).waitFor();
  assert.equal(plans.length, 0);
  await page.mouse.move(...line);
  await words.locator("mark", { hasText: /^here\.$/ }).waitFor();
  await page.mouse.move(...picture);
  await words.locator("mark", { hasText: /^Use this one$/ }).waitFor();
  await words.hover();
  const field = page.getByRole("textbox", { name: "Edit transcript" });
  await field.fill("Use this shot here.");
  await page.mouse.move(...picture);
  assert.equal(await field.textContent(), "Use this shot here.");
  await field.blur();
  await words.locator("mark", { hasText: /^Use this shot$/ }).waitFor();
  await snap("speech");
  const paired = await sent(() => key("Enter"));
  assert.deepEqual(
    paired.speech[0].focus.map((f) => f.id),
    ["shot2", "line3"],
  );
  assert.deepEqual(
    paired.marks.map((m) => m.speech),
    [["Use this shot"], ["here."]],
  );
  assert.deepEqual(responses(), []);
  await button("Correct").click();
  await recording();
  await button("Undo mark").click();
  await targets("shot2");
  await key("Escape");
  assert.equal(plans.length, 1);

  // Join two clips through the same tool used by a live edit. Force a
  // one-second opening so the visible clock differs from the source clock.
  await card("shot2").click();
  await point("shot3", true);
  await picked("shot2", "shot3");
  studio.answer = (body) => {
    const cut = joinClips(
      { ...body, layout: body.world },
      { first: "shot2", second: "shot3", target: null, offset: 0 },
    );
    if (cut.created)
      Object.assign(
        cut.board.cuts.find((c) => c.id === cut.created),
        { before: 1, after: 5 },
      );
    return cut;
  };
  await key("/");
  await recording();
  await page.keyboard.type("Join these two.");
  const joined = await sent(() => key("Enter"), "done");
  assert.equal(joined.written, true);
  assert.deepEqual(responses(), []);
  await button("Back to tools").click();
  await card("cut1").waitFor();
  await key("Escape");
  await picked();
  const play = page.locator('[data-card="cut1"] .clip-toggle');
  const frame = card("cut1").locator(".cut-frames");
  const second = frame.locator("video").last();
  await play.click();
  await page.waitForFunction(() => {
    const video = document.querySelector(
      '[data-id="cut1"] video[data-clip="/clip-2.webm"]',
    );
    return video && !video.paused && video.currentTime > 2;
  });
  // Only the phone button should open a voice session. A call sees the
  // exact paused picture that the subsequent board instruction receives.
  studio.answer = review;
  studio.call = true;
  studio.transcript = { text: "What is this picture?" };
  await button("Start call").click();
  await recording();
  await button("End call").waitFor();
  const frozen = Number(await frame.getAttribute("data-seconds"));
  const decoded = await second.evaluate((video) => video.currentTime);
  assert.ok(await second.evaluate((video) => video.paused));
  assert.ok(Math.abs(decoded - 1.5 + 1 - frozen) < 0.16);
  await button("Voice settings").click();
  await page.getByRole("slider", { name: "Speaking pace" }).waitFor();
  await key("Escape");
  await recording();
  await wait(550);
  const spoken = page.waitForResponse(
    (r) =>
      r.url().endsWith("/api/studio") &&
      r.request().postDataJSON()?.action === "speak",
  );
  const clip = await sent(() => key("/"));
  await spoken;
  assert.deepEqual(responses(), ["voiceSession", "speak"]);
  assert.deepEqual(clip.playhead, { id: "cut1", seconds: frozen });
  assert.deepEqual(clip.marks[0].through, ["cut1"]);
  assert.deepEqual(scenes.at(-1).frame, frameAt(clip.board, clip.playhead));
  await snap("paused-call");

  // Reopening the receipt preserves the chosen frame. Replies are quiet
  // again after leaving the call, even when correcting a spoken instruction.
  studio.call = false;
  studio.transcript = { text: "Warm the paused picture." };
  studio.answer = (body) => {
    const board = structuredClone(body.board);
    const shot = board.shots.find((s) => s.id === "shot3");
    shot.look = { ...neutral, warmth: 25 };
    return { board, changed: [shot.id], report: "Warmed the picture." };
  };
  await button("Correct").click();
  await recording();
  await wait(400);
  const revised = await sent(() => key("Enter"), "done");
  assert.deepEqual(revised.playhead, clip.playhead);
  const tint = frame.locator(".clip-tint");
  await tint.waitFor();
  assert.equal(Number(await frame.getAttribute("data-seconds")), frozen);
  await snap("graded-frame");
  await key("Meta+z");
  await tint.waitFor({ state: "detached" });
  await key("Meta+Shift+z");
  await tint.waitFor();
  assert.equal(Number(await frame.getAttribute("data-seconds")), frozen);

  // The new cut can now be centred far above the original timeline.
  // Bring the entire sheet back before pointing at a different shot.
  await key("f");
  await page.waitForFunction(() => {
    const shot = document
      .querySelector('[data-id="shot4"]')
      .getBoundingClientRect();
    return shot.top > 0 && shot.bottom < innerHeight;
  });
  assert.equal(Number(await frame.getAttribute("data-seconds")), frozen);

  const cutBox = await page.locator('[data-card="cut1"]').boundingBox();
  const reelBox = await page
    .locator('.reel[data-expanded="true"]')
    .boundingBox();
  assert.ok(
    cutBox.y + cutBox.height < reelBox.y,
    "The film header stays clear",
  );

  // Undo the playback mark, then point elsewhere. A held slash should submit
  // exactly once, on release, and the old playhead must stay out of the plan.
  studio.answer = review;
  studio.transcript = { text: "Use the last picture instead." };
  await page.keyboard.down("/");
  await recording();
  await targets("cut1");
  await key("Backspace");
  await page.mouse.move(...(await center("shot4")));
  await targets("shot4");
  await wait(400);
  const next = await sent(() => page.keyboard.up("/"));
  assert.equal(next.playhead, undefined);
  assert.deepEqual(
    next.marks.map((m) => m.through),
    [["shot4"]],
  );
  await key("Escape");

  // Playing the whole composition carries the active cue into a normal
  // instruction without requiring a separate click on a strip.
  await page.mouse.click(45, 135);
  await picked();
  await page.locator(".reel[data-expanded] .reel-transport").click();
  await page.waitForFunction(
    () =>
      Number(
        document.querySelector(".reel[data-expanded] .reel-screen").dataset
          .seconds,
      ) > 0.15,
  );
  await key("/");
  await recording();
  // Chromium emits a short test tone once per second. Capture a full
  // cycle so that silence cancellation cannot swallow this instruction.
  await wait(1250);
  const full = await sent(() => key("Enter"));
  assert.equal(full.playhead.id, "board");
  assert.deepEqual(full.marks[0].through, [
    frameAt(full.board, full.playhead).cue,
  ]);
  assert.deepEqual(responses(), ["voiceSession", "speak"]);
  assert.deepEqual(errors, []);
  console.log(
    "Speech timing, correction, call-only audio, paused clip and composition clocks, undo and hold-to-send passed.",
  );
} finally {
  await browser.close();
}
