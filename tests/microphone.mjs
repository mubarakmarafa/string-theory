import { boardReady, solaURL } from "./board-ready.mjs";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import assert from "node:assert/strict";

// Supplying a recording keeps the end-to-end speech check available.
// The ordinary run uses a synthetic mic and never connects to a provider.
const wav = process.env.TEST_WAV;
const browser = await chromium.launch({
  channel: "chromium",
  args: [
    "--use-fake-device-for-media-stream",
    "--use-fake-ui-for-media-stream",
    ...(wav ? ["--use-file-for-fake-audio-capture=" + wav] : []),
  ],
});
const page = await browser.newPage({
  permissions: ["microphone"],
  viewport: { width: 1440, height: 900 },
  serviceWorkers: "block",
});
const shoot = async (name) => {
  if (!process.env.SCREENSHOTS) return;
  mkdirSync(process.env.SCREENSHOTS, { recursive: true });
  await page.screenshot({
    path: process.env.SCREENSHOTS + "/" + name + ".png",
  });
};
const direction = "Use a deeper voice on this line.";
const actions = [],
  plans = [],
  errors = [];
const count = (name) => actions.filter((action) => action === name).length;
page.on("pageerror", (e) => errors.push(e.message));
page.on("request", (req) => {
  if (!req.url().endsWith("/api/studio")) return;
  const body = req.postDataJSON();
  actions.push(body.action);
  if (body.action === "direct") plans.push(body);
});
const press = (key) => page.keyboard.press(key);
const button = (name) =>
  page.locator(".dock").getByRole("button", { name, exact: true });
const idle = page.locator(".dock.idle");
const recording = page.locator(".dock.plan .recording");
const line = page.locator('.composition-tracks [data-id="line2"]');
const allStopped = () =>
  page.waitForFunction(() =>
    window.captureTest.tracks.every((track) => track.readyState === "ended"),
  );
async function selectLine() {
  if ((await line.getAttribute("aria-pressed")) !== "true") await line.click();
  await page.mouse.move(45, 130);
  await page
    .locator('.composition-tracks [data-id="line2"][aria-pressed="true"]')
    .waitFor();
}

async function mockSpeech() {
  await page.addInitScript(() => {
    const probe = (window.captureTest = { tracks: [] });
    const media = navigator.mediaDevices;
    const acquire = media.getUserMedia.bind(media);
    media.getUserMedia = async (options) => {
      if (probe.denied) throw new DOMException("Denied", "NotAllowedError");
      const stream = await acquire(options);
      probe.tracks.push(...stream.getAudioTracks());
      if (probe.delay)
        await new Promise((resolve) => {
          probe.grant = resolve;
        });
      return stream;
    };
  });
  const url = "wss://example.invalid/captions";
  await page.routeWebSocket(url, (socket) => {
    let heard = false;
    const send = (message_type, fields) =>
      socket.send(JSON.stringify({ message_type, ...fields }));
    socket.onMessage((raw) => {
      const frame = JSON.parse(raw);
      if (!heard && frame.audio_base_64) {
        heard = true;
        send("partial_transcript", { text: direction });
      }
      if (frame.commit) {
        send("committed_transcript", { text: direction });
        send("committed_transcript_with_timestamps", {
          words: [{ text: direction, start: 0 }],
        });
      }
    });
    send("session_started");
  });
  await page.route("**/api/**", (route) => {
    const body = route.request().postDataJSON();
    if (body.action === "status")
      return route.fulfill({ json: { access: "open" } });
    if (body.action === "captionSession")
      return route.fulfill({ json: { url } });
    if (body.action === "direct") {
      const board = body.board;
      const line = board.lines.find((l) => l.id === "line2");
      const changed = line.voice === 1 ? [] : [line.id];
      line.voice = 1;
      return route.fulfill({
        json: {
          board,
          changed,
          report: "Leo reads the second line.",
          review: false,
        },
      });
    }
    errors.push("Unexpected action " + body.action);
    return route.abort();
  });
}

async function pendingPermission() {
  for (const action of ["cancel", "release", "type"]) {
    await page.evaluate(() => {
      window.captureTest.delay = true;
      window.captureTest.grant = undefined;
    });
    if (action === "release") await page.keyboard.down("/");
    else await press("/");
    await page.waitForFunction(
      () => typeof window.captureTest.grant === "function",
    );
    if (action === "release") {
      await page.waitForTimeout(360);
      await page.keyboard.up("/");
    } else if (action === "type") {
      await press("t");
      assert.equal(
        await page.getByLabel("Write on the board").inputValue(),
        "t",
      );
    } else await press("Escape");
    if (action !== "type") await idle.waitFor();
    await page.evaluate(() => {
      window.captureTest.delay = false;
      window.captureTest.grant();
    });
    await allStopped();
    if (action === "type") await press("Escape");
    await idle.waitFor();
    assert.equal(count("captionSession"), 0);
    assert.equal(plans.length, 0);
  }
  await page.evaluate(() => {
    window.captureTest.denied = true;
  });
  await press("/");
  await page.getByText(/Microphone unavailable/).waitFor();
  await page.locator(".dock.plan").waitFor();
  await press("t");
  assert.equal(await page.getByLabel("Write on the board").inputValue(), "t");
  await page
    .getByText(/Microphone unavailable/)
    .waitFor({ state: "hidden", timeout: 1000 });
  await press("Escape");
  await idle.waitFor();
  await page.evaluate(() => {
    window.captureTest.denied = false;
  });
}

try {
  if (!wav) await mockSpeech();
  await page.goto(solaURL);
  await boardReady(page);
  if (!wav) await pendingPermission();
  await selectLine();
  await press("/");
  if (
    wav &&
    process.env.DEMO_CODE &&
    (await page.locator(".unlock").isVisible())
  ) {
    await page.locator(".unlock").click();
    await page.locator(".access input").fill(process.env.DEMO_CODE);
    await page.locator(".access input").press("Enter");
    await page.locator(".unlock").waitFor({ state: "hidden" });
  }
  await recording.waitFor();
  const words = page
    .locator(".dock .user-words")
    .filter({ hasText: /deeper/i });
  await words.waitFor({ timeout: 10000 });
  await shoot("listening");
  assert.equal(plans.length, 0);
  assert.equal(count("voiceSession"), 0);
  assert.equal(count("speak"), 0);
  await press("/");
  await page.locator(".dock.done").waitFor();
  assert.equal(plans.length, 1);
  assert.match(plans[0].speech[0].text, /deeper/i);
  assert.ok(plans[0].marks.some((m) => m.through.includes("line2")));
  assert.equal(count("listen"), 0);
  await shoot("ready");
  await button("Open Convo log").click();
  const turn = page.locator(".history-entry").first();
  await turn.waitFor();
  assert.match(await turn.innerText(), /deeper/i);
  await turn.locator('[data-history-part="target"]').first().waitFor();
  await turn.locator('[data-history-part="reply"]').first().waitFor();
  await shoot("speech-log");
  await page.getByRole("button", { name: "Close Convo log" }).click();
  await selectLine();
  await line.press("Meta+i");
  const inspector = page.locator("dialog[open]");
  assert.equal(
    await inspector.getByLabel("Voice", { exact: true }).inputValue(),
    "1",
  );
  await press("Escape");
  await inspector.waitFor({ state: "hidden" });

  if (!wav) {
    // A held key commits exactly once, on release. Escape while held
    // must prevent a stray keyup from submitting the next plan.
    await selectLine();
    await page.keyboard.down("/");
    await words.waitFor();
    await page.waitForTimeout(360);
    assert.equal(plans.length, 1);
    await page.keyboard.up("/");
    await page.locator(".dock.done").waitFor();
    assert.equal(plans.length, 2);
    assert.equal(plans[1].speech[0].text, direction);
    await button("Back to tools").click();
    await page.keyboard.down("/");
    await words.waitFor();
    await page.waitForTimeout(360);
    await press("Escape");
    await page.keyboard.up("/");
    await idle.waitFor();
    await allStopped();
    assert.equal(plans.length, 2);
    assert.equal(count("captionSession"), 3);
  }
  assert.equal(count("voiceSession"), 0);
  assert.equal(count("speak"), 0);
  assert.equal(count("listen"), 0);
  assert.deepEqual(errors, []);
  console.log(
    wav
      ? "Live dictation passed"
      : "Quiet dictation, permissions, tap and hold passed",
  );
} finally {
  await browser.close();
}
