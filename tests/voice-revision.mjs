// Browser regression for correcting a loose read while a different shot is
// paused. Capture real playback starts, including replays from the cache.
import assert from "node:assert/strict";
import { perform } from "../server/agent.mjs";
import { validScene } from "../server/scene.mjs";
import { frameAt } from "../src/grounding.mjs";
import {
  correct,
  corrected,
  original,
  request,
  revisionScene,
} from "./revision-fixture.mjs";
import { stringFlow } from "./string-flow.mjs";

const { pages, line } = JSON.parse(JSON.stringify(revisionScene()));
const safari = process.env.BROWSER === "webkit";
const {
  open,
  browser,
  page,
  button,
  card,
  center,
  point,
  plans,
  studio,
  snap,
  key,
  errors,
} = await stringFlow({ safari, voice: !safari });
const reads = [];
const idle = () => page.locator(".dock.idle").waitFor();
const slider = page.getByRole("slider", { name: "Scrub composition" });
async function play(n) {
  await key("Space");
  await page.waitForFunction((index) => window.auditions.length >= index, n);
  await button("Stop " + line).waitFor();
  await key("Space");
  await button("Play " + line).waitFor();
}
async function check(text) {
  await card(line).getByText(text, { exact: true }).waitFor();
  const current = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("studio.workspace.recent")),
  );
  assert.deepEqual(
    current.home.board.lines.find((l) => l.id === line),
    { ...pages.home.board.lines.find((l) => l.id === line), text },
  );
  assert.deepEqual(current.home.layout[line], pages.home.layout[line]);
  assert.equal(current.home.surface.open, "asset1");
}
try {
  await page.addInitScript(() => {
    window.auditions = [];
    const play = HTMLAudioElement.prototype.play;
    HTMLAudioElement.prototype.play = function () {
      this.addEventListener(
        "playing",
        () => window.auditions.push(this.duration),
        {
          once: true,
        },
      );
      return play.call(this);
    };
  });
  await page.route("**/api/studio", (route) => {
    const body = route.request().postDataJSON();
    if (body.action !== "speak") return route.fallback();
    reads.push([body.text, body.voice]);
    return route.fulfill({
      path:
        body.text === original ? "public/take-0-10.mp3" : "public/take-0-9.mp3",
      contentType: "audio/mpeg",
    });
  });
  studio.transcript = {
    text: request,
    words: [{ start: 0.18, text: request }],
  };
  studio.answer = (body) => perform(body, [correct(line)]);
  await open();
  await page.evaluate(
    (pages) =>
      localStorage.setItem("studio.workspace.recent", JSON.stringify(pages)),
    pages,
  );
  await button("Tune").click();
  await page
    .locator(".dialkit-root")
    .getByRole("button", { name: "Workspace", exact: true })
    .click();
  await button("Resume last edit").click();
  await card(line).waitFor();
  await page.waitForTimeout(510);
  if (await button("Resume last edit").isVisible())
    await button("Tune").click();
  await key("f");
  await page.waitForTimeout(550);
  await snap("before");
  await point(line);
  await play(1);
  await key("Escape");
  await slider.focus();
  await key("Home");
  for (let i = 0; i < 20; i++) await key("Shift+ArrowRight");
  for (let i = 0; i < 6; i++) await key("ArrowRight");
  assert.equal(Number(await slider.getAttribute("aria-valuenow")), 20.6);
  const [x, y] = await center(line);
  await page.mouse.move(x - 4, y);
  await key("/");
  await page
    .locator(safari ? ".paper.plan" : ".dock.plan .recording")
    .waitFor();
  await page.mouse.move(x, y, { steps: 3 });
  if (safari) {
    await page.keyboard.type(request);
    await key("Enter");
  } else {
    await page.waitForTimeout(800);
    await key("/");
  }
  await page.locator(".dock.done, .dock.review").first().waitFor();
  assert.equal(plans.length, 1);
  const [plan] = plans;
  assert.ok(validScene(plan));
  assert.equal(frameAt(plan.board, plan.playhead)?.name, "Play it back");
  assert.ok(
    plan.marks.some((m) => m.playback),
    JSON.stringify(plan.marks),
  );
  assert.ok(
    plan.marks.some((m) => m.kind === "hover" && m.through.includes(line)),
    JSON.stringify(plan.marks),
  );
  await check(corrected);
  await page
    .locator(".dock.done")
    .getByText("“peck” → “pack” · Peter Piper")
    .waitFor();
  assert.deepEqual(reads, [[original, 0]]);
  await snap("after");
  await key("Escape");
  await idle();
  await page.waitForTimeout(440);
  await point(line);
  await play(2);
  await button("Undo").click();
  await check(original);
  await point(line);
  await play(3);
  await button("Redo").click();
  await check(corrected);
  await point(line);
  await play(4);
  // Two fixtures with different durations distinguish a cached replay
  // of the right clip from the player resuming the last sound it heard.
  const durations = await page.evaluate(() => window.auditions);
  const [first, second] = durations;
  assert.ok(Math.abs(first - second) > 0.5);
  assert.deepEqual(durations, [first, second, first, second]);
  assert.deepEqual(reads, [
    [original, 0],
    [corrected, 0],
  ]);
  assert.deepEqual(errors, []);
  console.log(
    (safari ? "Typed" : "Spoken") +
      " correction beside paused footage, replay, undo, cached audio and redo passed.",
  );
} catch (error) {
  console.log({
    errors,
    reads,
    marks: plans[0]?.marks,
    playhead: plans[0]?.playhead,
  });
  await snap("failure");
  throw error;
} finally {
  await browser.close();
}
