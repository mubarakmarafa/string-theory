import assert from "node:assert/strict";
import { chromium } from "playwright";
import { boardReady, solaURL } from "./board-ready.mjs";

const browser = await chromium.launch({ channel: "chromium" });
const page = await browser.newPage({
  viewport: { width: 1440, height: 900 },
  serviceWorkers: "block",
});
page.setDefaultTimeout(10000);
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const section = page.locator('.reel[data-expanded="true"]');
const ad = section.locator(".reel-transport");
const ruler = section.getByRole("slider", { name: "Scrub composition" });
const dialog = page.locator("dialog[open]");
const wording = dialog.getByLabel("Script wording");
const line = (id) => section.locator('[data-id="' + id + '"]');
const plans = [];
const direction =
  "Dub both lines in Spanish and give me pace and level on the first.";
async function playFromStart() {
  await ruler.press("Home");
  assert.equal(await ruler.getAttribute("aria-valuenow"), "0");
  await ad.click();
}
const pace = dialog.getByRole("slider", { name: "Pace" });
const third = "Naranja de verdad.";
const fourth = "Un sorbo de verano.";
const correction = "Saborea el verano.";
const calls = [];
const pending = new Map();
function hold(text) {
  const started = page.waitForRequest((request) => {
    if (!request.url().endsWith("/api/studio")) return false;
    const data = request.postDataJSON();
    return data.action === "speak" && data.text === text;
  });
  const response = Promise.withResolvers();
  pending.set(text, response.promise);
  return { started, release: response.resolve };
}
async function inspect(id) {
  await line(id).dblclick();
  await dialog.waitFor();
}
async function save() {
  await dialog.getByRole("button", { name: "Done", exact: true }).click();
  await dialog.waitFor({ state: "detached" });
}

try {
  await page.route("**/api/studio", async (route) => {
    const body = route.request().postDataJSON();
    const { action, board, text, voice } = body;
    if (action === "status") return route.fulfill({ json: { access: "open" } });
    if (action === "direct") {
      plans.push(body);
      const samples = (key, offset) =>
        Array.from({ length: 101 }, (_, i) => ({
          [key]: Math.min(1.5, (i + offset) / 100),
        }));
      Object.assign(board.lines[2], {
        text: third,
        voice: 1,
        sound: { volume: 0.75, rate: 0.9 },
        dials: [
          { name: "Pace", amount: 25, samples: samples("rate", 65) },
          { name: "Level", amount: 75, samples: samples("volume", 0) },
        ],
      });
      Object.assign(board.lines[3], { text: fourth, voice: 1 });
      return route.fulfill({
        json: {
          board,
          changed: ["line3", "line4"],
          report: "Both lines are in Spanish. Pace and level are on Line 3.",
        },
      });
    }
    if (action !== "speak") {
      errors.push("Unexpected action " + action);
      return route.abort();
    }
    calls.push([text, voice]);
    const gate = pending.get(text);
    if (gate) {
      if ((await gate) === "error")
        return route.fulfill({
          status: 503,
          json: { error: "Try the take again." },
        });
    }
    return route.fulfill({
      path: text === third ? "public/take-1-2.mp3" : "public/take-1-3.mp3",
      contentType: "audio/mpeg",
    });
  });
  await page.addInitScript(() => {
    // Typing takes over from an unresolved permission prompt. Asset playback
    // remains available even though spoken replies have not been requested.
    navigator.mediaDevices.getUserMedia = () =>
      new Promise((_, reject) => {
        window.decline = () =>
          reject(new DOMException("Declined", "NotAllowedError"));
      });
    window.takes = [];
    const play = HTMLAudioElement.prototype.play;
    HTMLAudioElement.prototype.play = function () {
      this.addEventListener(
        "playing",
        () => {
          window.currentTake = this;
          window.takes.push({
            at: performance.now(),
            volume: this.volume,
            rate: this.playbackRate,
          });
        },
        { once: true },
      );
      return play.call(this);
    };
  });
  await page.goto(solaURL);
  await boardReady(page);
  await line("line3").click();
  await line("line4").click({ modifiers: ["Shift"] });
  await page.keyboard.press("/");
  await page.waitForFunction(() => !!window.decline);
  await page.keyboard.press("D");
  await page.getByLabel("Write on the board").fill(direction);
  await page.evaluate(() => window.decline());
  await page.keyboard.press("Enter");
  await page.locator(".dock.done").waitFor();
  assert.equal(plans.length, 1);
  assert.equal(plans[0].written, true);
  assert.equal(plans[0].speech.at(-1).text, direction);
  assert.deepEqual(
    plans[0].marks.map((m) => m.through),
    [["line3", "line4"]],
  );
  assert.deepEqual(calls, []);
  await page.getByRole("button", { name: "Back to tools" }).click();
  await page.locator(".dock.idle").waitFor();

  // Adjust once during synthesis and again during playback, without seeking.
  await inspect("line3");
  assert.equal(await wording.inputValue(), third);
  await page.evaluate(() => (window.takes = []));
  const first = hold(third);
  await dialog.getByLabel("Play preview").click();
  await first.started;
  await pace.press("ArrowLeft");
  first.release();
  await page.waitForFunction(
    () => window.takes.length === 1 && window.currentTake.currentTime > 0.2,
  );
  assert.equal(await page.evaluate(() => window.takes[0].rate), 0.89);
  await pace.press("ArrowRight");
  await dialog.getByRole("slider", { name: "Level" }).press("ArrowLeft");
  assert.deepEqual(
    await page.evaluate(() => [
      window.takes.length,
      window.currentTake.paused,
      window.currentTake.currentTime > 0.2,
      window.currentTake.playbackRate,
      window.currentTake.volume,
    ]),
    [1, false, true, 0.9, 0.74],
  );
  await save();

  // Restarting during preparation shares one request. Failure must be retryable.
  await page.evaluate(() => (window.takes = []));
  const last = hold(fourth);
  await playFromStart();
  await last.started;
  assert.match(await ad.getAttribute("aria-label"), /^Pause /);
  await ad.locator(".cut-loading").waitFor();
  assert.equal(await page.evaluate(() => window.takes.length), 0);
  await ad.click();
  await ad.click();
  last.release("error");
  await page.getByText("Try the take again.").waitFor();
  assert.equal(await page.evaluate(() => window.takes.length), 0);
  pending.delete(fourth);
  await playFromStart();
  await page.waitForFunction(() => window.takes.length === 4, null, {
    timeout: 28000,
  });
  const cues = await page.evaluate(() => window.takes);
  for (const [i, seconds] of [0, 8, 15, 22].entries())
    assert.ok(
      Math.abs(cues[i].at - cues[0].at - seconds * 1000) < 750,
      "Late cue " + i,
    );
  assert.deepEqual(
    cues.map((c) => [c.rate, c.volume]),
    [
      [1, 1],
      [1, 1],
      [0.9, 0.74],
      [1, 1],
    ],
  );
  assert.deepEqual(calls, [
    [third, 1],
    [fourth, 1],
    [fourth, 1],
  ]);
  await ad.click();

  // The prepared 4.92s fixture at 0.65× no longer fits the 7s third cue.
  await inspect("line3");
  await pace.press("Home");
  await save();
  await playFromStart();
  await page.getByText(/Line 3.*7s.*[Ss]horten/).waitFor();
  await page.keyboard.press("Meta+z");

  // A late custom take must never restart the ad after undo.
  await inspect("line4");
  assert.equal(await wording.inputValue(), fourth);
  await wording.fill(correction);
  await save();
  const late = hold(correction);
  await playFromStart();
  await late.started;
  await page.keyboard.press("Meta+z");
  await section.locator('.reel-transport[aria-label^="Play "]').waitFor();
  await inspect("line4");
  assert.equal(await wording.inputValue(), fourth);
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "detached" });
  await inspect("line3");
  await dialog.getByLabel("Play preview").click();
  late.release();
  await page.waitForFunction(
    () => window.takes.length >= 5 && window.currentTake.currentTime > 0.5,
  );
  assert.deepEqual(
    await page.evaluate(() => [window.takes.length, window.currentTake.volume]),
    [5, 0.74],
  );
  assert.deepEqual(calls.at(-1), [correction, 1]);
  assert.deepEqual(errors, []);
  console.log(
    "Live mix, delayed synthesis, retry, cue timing, overrun and undo passed.",
  );
} finally {
  await browser.close();
}
