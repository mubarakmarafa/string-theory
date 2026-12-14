// Run with node tests/continuous-dictation.mjs. The browser captures real
// synthetic audio. Only the fallback transcript and edit responses are mocked.
import assert from "node:assert/strict";
import { validScene } from "../server/scene.mjs";
import { neutral } from "../src/model.ts";
import { stringFlow } from "./string-flow.mjs";

const { browser, page, open, key, center, errors, plans, snap } =
  await stringFlow({ voice: true });
const turns = [
  { id: "shot5", text: "Warm this one up.", warmth: 18 },
  { id: "shot6", text: "Make this one cooler.", warmth: -19 },
  { id: "shot7", text: "Just a little warmer here.", warmth: 9 },
  { id: "shot8", text: "Cool this one down a touch.", warmth: -7 },
];
const transcript = Promise.withResolvers();
const first = Promise.withResolvers();
const fourth = Promise.withResolvers();
let heard = 0;
const shot = (board, id) => board.shots.find((s) => s.id === id);
const report = (target) => "Adjusted " + target.name + ".";
const move = async (id) => page.mouse.move(...(await center(id)));
const recording = page.locator(".voice.recording");

async function listening(session) {
  await page.locator(".paper.plan").waitFor();
  await recording.waitFor();
  assert.deepEqual(
    await page.evaluate(() => window.mics.map((t) => t.readyState)),
    session === 1 ? ["live"] : ["ended", "live"],
    "Enter should keep the original microphone live",
  );
}
async function say(id, session = 1) {
  await listening(session);
  await page.locator('.hint[data-targets="' + id + '"]').waitFor();
  // Each take needs a burst of Chromium's once-a-second fake mic tone.
  await page.waitForTimeout(1250);
}
async function stop(k) {
  await key(k);
  await recording.waitFor({ state: "hidden" });
  await page.waitForFunction(() =>
    window.mics.every((t) => t.readyState === "ended"),
  );
}
async function saved({ id, warmth }) {
  await page.waitForFunction(
    ({ id, warmth }) => {
      const pages = JSON.parse(localStorage.getItem("studio.workspace.recent"));
      return (
        pages?.home.board.shots.find((s) => s.id === id)?.look?.warmth ===
        warmth
      );
    },
    { id, warmth },
  );
}
async function idle() {
  await page.locator(".dock.idle, .dock.done").waitFor();
  if (await page.locator(".dock.done").isVisible()) await key("Escape");
  await page.locator(".dock.idle").waitFor();
}
async function enterAndPoint(id, action) {
  const sent = page.waitForRequest(
    (r) =>
      r.url().endsWith("/api/studio") && r.postDataJSON().action === action,
  );
  await key("Enter");
  await move(id);
  await sent;
}
async function zoomAtPointer(delta) {
  const before = await page.locator(".zoom").textContent();
  await page.keyboard.down("Control");
  await page.mouse.wheel(0, delta);
  await page.keyboard.up("Control");
  await page.waitForFunction(
    (old) => document.querySelector(".zoom").textContent !== old,
    before,
  );
}

try {
  await page.addInitScript(() => {
    const media = navigator.mediaDevices;
    const acquire = media.getUserMedia.bind(media);
    window.mics = [];
    media.getUserMedia = async (options) => {
      const stream = await acquire(options);
      window.mics.push(...stream.getAudioTracks());
      return stream;
    };
  });
  await page.route("**/api/studio", async (route) => {
    const body = route.request().postDataJSON();
    if (body.action === "listen") {
      const text = turns[heard++]?.text ?? "Unexpected extra take.";
      if (heard === 1) await transcript.promise;
      return route.fulfill({ json: { text, words: [{ text, start: 0.5 }] } });
    }
    if (body.action !== "direct") return route.fallback();
    const index = plans.push(body) - 1;
    if (index === 0) await first.promise;
    if (index === 3) await fourth.promise;
    if (!turns[index]) return route.abort();
    const board = structuredClone(body.board);
    const { id, warmth } = turns[index];
    const target = shot(board, id);
    target.look = { ...neutral, ...target.look, warmth };
    return route.fulfill({
      json: { board, changed: [id], report: report(target), review: false },
    });
  });

  await open();
  await move("shot5");
  await key("/");
  await say("shot5");
  // Zoom once with the first words still in flight, then again with
  // the second turn waiting on the first edit. Keep pointing as we go.
  await enterAndPoint("shot6", "listen");
  await zoomAtPointer(-155);
  transcript.resolve();
  await say("shot6");
  // The second recording must drain even while the first edit is blocked.
  await enterAndPoint("shot7", "listen");
  await zoomAtPointer(120);
  await say("shot7");
  assert.equal(plans.length, 1, "The second edit needs the first result");
  assert.match(await page.locator(".voice-progress").innerText(), /1 queued/);
  const summary = page.locator(".turn-summary");
  assert.equal(
    await summary.locator(".turn-request").textContent(),
    turns[0].text,
  );
  assert.equal(await summary.getAttribute("data-stage"), "working");
  await stop("/");
  await page.locator(".dock.working").waitFor();
  assert.equal(
    plans.length,
    1,
    "Finish keeps the order while the queue drains",
  );
  first.resolve();
  await saved(turns[1]);
  await saved(turns[2]);
  // The later edits have landed without waiting on the shelf. Even if
  // they finished together the confirmations get separate reading time.
  for (const turn of turns.slice(0, 2)) {
    await page
      .locator('.turn-summary[data-stage="applied"] .turn-request')
      .filter({ hasText: turn.text })
      .waitFor();
  }
  await page.locator('.receipt .turn-signal[data-step="applied"]').waitFor();
  assert.equal(
    await page.locator(".request-line").textContent(),
    turns[2].text,
  );
  assert.equal(plans.length, 3);

  // A new pickup starts a new stream. Escape drops only the unsent draft,
  // even when the previous edit hasn't landed yet.
  await idle();
  await page.locator(".surface").focus();
  await key("f");
  await page.waitForTimeout(650);
  await move("shot8");
  await key("/");
  await say("shot8", 2);
  await enterAndPoint("shot5", "direct");
  await say("shot5", 2);
  await stop("Escape");
  fourth.resolve();
  await saved(turns[3]);
  await idle();

  assert.equal(heard, turns.length);
  assert.equal(plans.length, turns.length);
  const final = await page.evaluate(
    () =>
      JSON.parse(localStorage.getItem("studio.workspace.recent")).home.board,
  );
  await page.locator("#history-toggle").click();
  const entries = page.locator(".history-entry");
  await entries.last().waitFor();
  assert.equal(await entries.count(), turns.length);
  for (const [i, { id, text, warmth }] of turns.entries()) {
    const plan = plans[i];
    assert.ok(validScene(plan));
    const [x, y, w, h] = plan.layout[id];
    const [px, py] = plan.marks[0].points[0];
    assert.ok(
      Math.abs(px - x - w / 2) < 3 && Math.abs(py - y - h / 2) < 3,
      "The pointer and its named shot should use the same zoom",
    );
    // Changing the camera must not move any of the source footage.
    for (const [axis, value] of plan.world.shot5.entries())
      assert.ok(Math.abs(value - plans[0].world.shot5[axis]) < 1);
    assert.equal(plan.speech.length, 1);
    const [segment] = plan.speech;
    assert.equal(segment.text, text);
    assert.deepEqual(
      segment.focus.map((f) => [f.id, f.words]),
      [[id, text]],
    );
    assert.ok(
      segment.start <= segment.focus[0].at &&
        segment.focus[0].at <= segment.end,
    );
    if (i) {
      assert.ok(plans[i - 1].speech[0].end <= segment.start);
      assert.deepEqual(plan.previous.focus, [turns[i - 1].id]);
    }
    assert.deepEqual(
      plan.marks.map((m) => [m.kind, m.through, m.speech]),
      [["hover", [id], [text]]],
    );
    for (const prior of turns.slice(0, i))
      assert.equal(shot(plan.board, prior.id).look.warmth, prior.warmth);
    const target = shot(final, id);
    assert.equal(target.look.warmth, warmth);
    const entry = entries.nth(i);
    assert.equal(await entry.getAttribute("data-status"), "applied");
    assert.deepEqual(await entry.locator(".history-words").allTextContents(), [
      text,
      report(target),
    ]);
    assert.ok(
      (await entry.locator(".history-action").innerText()).includes(
        target.name,
      ),
    );
  }
  assert.deepEqual(errors, []);
  console.log(
    "Four ordered edits kept their own words, targets and actions. Escape discarded only the fifth take.",
  );
} catch (error) {
  await snap("continuous-dictation-failure");
  throw error;
} finally {
  transcript.resolve();
  first.resolve();
  fourth.resolve();
  await browser.close();
}
