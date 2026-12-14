import assert from "node:assert/strict";
import { chromium } from "playwright";
import { boardReady, solaURL } from "./board-ready.mjs";

const browser = await chromium.launch({ channel: "chromium" });
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));
  const calls = [];
  const chat = "wss://example.invalid/voice";
  await page.routeWebSocket(chat, (socket) =>
    socket.send(JSON.stringify({ type: "session.created" })),
  );
  await page.route("**/api/studio", (route) => {
    const { action, board } = route.request().postDataJSON();
    calls.push(action);
    if (action === "captionSession") return route.fulfill({ json: {} });
    if (action === "voiceSession")
      return route.fulfill({ json: { url: chat, secret: "test" } });
    if (action === "listen")
      return route.fulfill({
        json: { text: "Use Line 3 here and mute the first read.", words: [] },
      });
    if (action === "status") return route.fulfill({ json: { access: "open" } });
    if (action === "speak")
      return route.fulfill({
        path: "public/take-0-0.mp3",
        contentType: "audio/mpeg",
      });
    if (action !== "direct") {
      errors.push("Unexpected action " + action);
      return route.abort();
    }
    if (calls.filter((c) => c === "direct").length > 1)
      return route.fulfill({
        json: { board, answer: true, report: "Already done.", changed: [] },
      });
    board.shots[0].line = "line3";
    board.lines[0].sound = { volume: 0 };
    board.lines[2].sound = { rate: 0.85, volume: 0.25, start: 0.45 };
    return route.fulfill({
      json: { board, report: "Ready.", changed: ["shot1", "line1", "line3"] },
    });
  });
  // Observe real playback after source loading, when the browser can reset the rate.
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const audio = (window.input ??= new AudioContext());
      await audio.resume();
      const osc = audio.createOscillator();
      const output = audio.createMediaStreamDestination();
      osc.connect(output);
      osc.start();
      osc.stop(audio.currentTime + 2);
      return output.stream;
    };
    window.takes = [];
    // The muted picture decoder starts at its own 1.5s handle. Listen
    // to the actual voice player so that it cannot count as a second cue.
    const play = HTMLAudioElement.prototype.play;
    HTMLAudioElement.prototype.play = function () {
      this.addEventListener(
        "playing",
        () => {
          window.takes.push([
            this.playbackRate,
            this.volume,
            this.currentTime,
            this.src,
          ]);
        },
        { once: true },
      );
      return play.call(this);
    };
  });

  await page.goto(solaURL);
  await boardReady(page);
  let index = 0;
  async function check(rate = 1, volume = 1, start = 0, file) {
    await page.waitForFunction((i) => window.takes.length > i, index, {
      timeout: 12000,
    });
    const [speed, level, at, source] = await page.evaluate(
      (i) => window.takes[i],
      index++,
    );
    if (file) assert.ok(source.endsWith(file), source);
    assert.equal(speed, rate);
    assert.equal(level, volume);
    assert.ok(Math.abs(at - start) < 0.15, `Expected ${start}s, got ${at}s`);
  }
  const card = (id) => page.locator('[data-id="' + id + '"]').first();
  const dialog = page.locator("dialog[open]");
  const tool = (name) =>
    page.locator(".dock").getByRole("button", { name, exact: true });
  async function plan() {
    await card("shot1").click();
    await tool("Start call").click();
    await tool("Mute microphone").waitFor();
    await page.waitForTimeout(420);
    await tool("Send and finish").click();
    await page.locator(".dock.done").waitFor();
    // Authored level, pace and trim must never leak into the speaker.
    await check();
    await tool("Back to tools").click();
    await page.locator(".dock.idle").waitFor();
    await page.keyboard.press("f");
  }
  async function preview(id, rate, volume, start, file) {
    await card(id).dblclick();
    await dialog.getByLabel("Play preview").click();
    await check(rate, volume, start, file);
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "detached" });
  }

  await plan();
  await preview("line1", 1, 0, 0, "/take-0-0.mp3");
  await preview("line3", 0.85, 0.25, 0.45, "/take-0-2.mp3");
  await preview("shot1", 0.85, 0.25, 0.45, "/take-0-2.mp3");
  await plan();
  await page.getByRole("slider", { name: "Scrub composition" }).press("Home");
  await page.locator(".reel[data-expanded] .reel-transport").click();
  await check(0.85, 0.25, 0.45, "/take-0-2.mp3");
  await check(1, 1, 0, "/take-0-1.mp3");
  assert.equal(calls.filter((c) => c === "speak").length, 2);
  assert.equal(calls.filter((c) => c === "voiceSession").length, 2);
  await page.evaluate(() => window.input.close());
  assert.deepEqual(errors, []);
  console.log(
    "Line, assigned shot, intentional call confirmation and composition cues passed.",
  );
} finally {
  await browser.close();
}
