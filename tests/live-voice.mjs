import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "playwright";
import { boardReady, solaURL } from "./board-ready.mjs";

const host = solaURL;
const directory = process.env.SCREENSHOTS;
if (directory) await mkdir(directory, { recursive: true });
const browser = await chromium.launch({
  channel: "chromium",
  args: [
    "--use-fake-device-for-media-stream",
    "--use-fake-ui-for-media-stream",
  ],
});
const index = {
  browser: browser.version(),
  origin: new URL(host).origin,
  screenshots: {},
  sequences: {},
  mockedActions: [],
  errors: [],
};

// Capture only when requested. Keep the real animations running throughout.
function capture(page, width, height) {
  const compact = width === 1280;
  async function save(state) {
    if (!directory) return;
    await page.waitForTimeout(650);
    const name = (compact ? "voice-compact-" : "voice-") + state;
    const file = name + ".png";
    const controls = await page
      .locator(".dock, .dock *:not(svg, svg *)")
      .evaluateAll((elements) =>
        elements
          .filter((el) => el.getClientRects().length)
          .map((el) => {
            const style = getComputedStyle(el);
            const { x, y, width, height } = el.getBoundingClientRect();
            return {
              label:
                el.ariaLabel || el.title || el.textContent.trim().slice(0, 80),
              selector:
                el.localName +
                (el.className ? "." + el.className.split(" ").join(".") : ""),
              boxXYWH: [x, y, width, height].map((n) => +n.toFixed(2)),
              font: [style.fontSize, style.fontWeight, style.lineHeight],
              color: style.color,
              background: style.backgroundColor,
              radius: style.borderRadius,
              transition: style.transition,
              animation:
                style.animationName === "none" ? undefined : style.animation,
              disabled: el.disabled || undefined,
              overflow: [
                el.scrollWidth - el.clientWidth,
                el.scrollHeight - el.clientHeight,
              ],
            };
          }),
      );
    await page.screenshot({ path: join(directory, file) });
    index.screenshots[name] = { file, width, height, controls };
  }
  async function motion(state, action) {
    if (!directory || compact) return action();
    const frames = [];
    const start = performance.now();
    const elapsed = () => Math.round(performance.now() - start);
    await action();
    for (const time of [0, 100, 240, 460]) {
      if (elapsed() < time) await page.waitForTimeout(time - elapsed());
      const file = "voice-motion-" + state + "-" + time + ".jpg";
      const before = elapsed();
      await page.screenshot({ path: join(directory, file), quality: 93 });
      frames.push({ file, before, after: elapsed() });
    }
    index.sequences[state] = { frames };
  }
  return { save, motion };
}

const voiceSession = { url: "wss://example.invalid/voice", secret: "test" };
const captionSession = { url: "wss://example.invalid/captions?token=test" };
const question = "Can we change this line?";
// Long enough to verify that interruption stops a playing reply.
const tone = Int16Array.from(
  { length: 24000 * 6 },
  (_, i) => Math.sin((2 * Math.PI * i) / 60) * 2400,
);
const replyAudio = Buffer.from(tone.buffer).toString("base64");
const reply = "Would you like a deeper voice?";
const followUp =
  "Yes, use the deeper voice for this line only. Keep the other three lines exactly as they are, including the timing, the wording and the voice.";
const transcript = question + " " + followUp;

async function check(width, height) {
  const page = await browser.newPage({
    viewport: { width, height },
    permissions: ["microphone"],
    colorScheme: "light",
    serviceWorkers: "block",
  });
  page.setDefaultTimeout(8000);
  const { save, motion } = capture(page, width, height);
  page.on("pageerror", (error) => index.errors.push(error.message));
  await page.addInitScript(() => {
    const media = navigator.mediaDevices;
    const acquire = media.getUserMedia.bind(media);
    window.tracks = [];
    media.getUserMedia = async (options) => {
      const stream = await acquire(options);
      window.tracks.push(...stream.getAudioTracks());
      return stream;
    };
    // Observe playback and cancellation without replacing Web Audio.
    window.playback = [];
    for (const method of ["start", "stop"]) {
      const native = AudioBufferSourceNode.prototype[method];
      AudioBufferSourceNode.prototype[method] = function (...args) {
        window.playback.push(method);
        return native.apply(this, args);
      };
    }
  });
  const plans = [],
    actions = [];
  await page.route("**/*", (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== index.origin) return route.abort();
    if (!url.pathname.startsWith("/api/")) return route.continue();
    if (url.pathname !== "/api/studio") return route.abort();
    const body = request.postDataJSON();
    index.mockedActions.push(body.action);
    actions.push(body);
    switch (body.action) {
      case "status":
        return route.fulfill({ json: { access: "open" } });
      case "voiceSession":
        return route.fulfill({ json: voiceSession });
      case "captionSession":
        return route.fulfill({ json: captionSession });
      case "direct":
        plans.push(body);
        return route.fulfill({
          json: {
            board: body.board,
            report: "Which take?",
            review: true,
            changed: [],
          },
        });
      case "speak":
        return route.fulfill({
          path: "public/take-0-0.mp3",
          contentType: "audio/mpeg",
        });
      default:
        index.errors.push("Unexpected action " + body.action);
        return route.fulfill({
          status: 400,
          json: { error: "Unexpected request" },
        });
    }
  });

  let voice, captions, context, voiceFrame, captionFrame;
  const captured = new Set();
  let commits = 0;
  const commit = (text, start) => {
    captions("committed_transcript", { text });
    captions("committed_transcript_with_timestamps", {
      words: [{ text, start }],
    });
  };
  await page.routeWebSocket(/.*/, (socket) => {
    if (socket.url() === voiceSession.url) {
      voice = (type, fields) =>
        socket.send(JSON.stringify({ type, ...fields }));
      socket.onMessage((data) => {
        const event = JSON.parse(data);
        if (event.type === "session.update")
          context = event.session.instructions;
        if (event.type === "input_audio_buffer.append")
          voiceFrame ||= event.audio;
      });
      voice("session.created");
    } else if (socket.url() === captionSession.url) {
      captions = (message_type, fields) =>
        socket.send(JSON.stringify({ message_type, ...fields }));
      socket.onMessage((data) => {
        const event = JSON.parse(data);
        if (event.message_type !== "input_audio_chunk") return;
        if (event.audio_base_64) {
          captionFrame ||= event;
          captured.add(event.audio_base_64);
        }
        if (event.commit) {
          commits++;
          if (commits === 1) commit(question, 0);
          else commit(followUp, 0.3);
        }
      });
      captions("session_started");
    }
  });

  const press = (key) => page.keyboard.press(key);
  const dock = page.locator(".dock");
  const button = (name) => dock.getByRole("button", { name, exact: true });
  const words = dock.locator(".user-words");
  const answer = dock.locator(".live-reply");
  const recording = dock.locator(".recording");
  async function checkCallSettings() {
    await button("Voice settings").click();
    await dock.locator(".call-settings").waitFor();
    await page.waitForFunction(() => {
      const pop = document
        .querySelector(".call-settings")
        .getBoundingClientRect();
      const tools = document.querySelector(".dock").getBoundingClientRect();
      return (
        pop.bottom <= tools.top - 7.5 && Math.abs(pop.right - tools.right) < 1
      );
    });
    assert.ok(
      await button("Cancel").evaluate((el) => {
        const b = el.getBoundingClientRect();
        return el.contains(
          document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2),
        );
      }),
    );
    await save("voice-settings");
    await press("Escape");
    await dock.locator(".call-settings").waitFor({ state: "hidden" });
    await button("End call").waitFor();
  }
  const tracks = () =>
    page.evaluate(() => window.tracks.map((track) => track.readyState));
  const count = (key) => actions.filter((a) => a.action === key).length;
  const unsent = () => {
    assert.equal(plans.length, 0);
    assert.equal(count("listen"), 0);
    assert.equal(count("speak"), 0);
  };
  async function until(check, description) {
    const deadline = Date.now() + 8000;
    while (!check() && Date.now() < deadline) await page.waitForTimeout(20);
    assert.ok(check(), description);
  }
  const line = page.locator('.composition-tracks [data-id="line2"]');
  async function selectLine() {
    if ((await line.getAttribute("aria-pressed")) !== "true")
      await line.click();
    await page.mouse.move(45, 130);
    await page
      .locator('.composition-tracks [data-id="line2"][aria-pressed="true"]')
      .waitFor();
  }
  async function start(animate = false) {
    captionFrame = undefined;
    captured.clear();
    if (animate) await motion("listening", () => press("/"));
    else await press("/");
    await recording.waitFor();
    await until(() => captionFrame, "No live captions input");
    assert.equal(
      Buffer.from(captionFrame.audio_base_64, "base64").length,
      1920 * 2,
    );
    assert.equal(captionFrame.sample_rate, 24000);
    assert.equal(count("voiceSession"), 0);
    assert.equal(await answer.isVisible(), false);
    unsent();
  }
  await page.goto(host, { timeout: 60000 });
  await boardReady(page);
  await save("idle");
  await selectLine();
  assert.equal(await page.locator(".strand[data-orbit]").count(), 0);
  await save("selection");

  // Mute preserves the words for review without committing an edit.
  await start();
  captions("partial_transcript", { text: "Can we change" });
  await words.filter({ hasText: "Can we change" }).waitFor();
  await button("Mute microphone").click();
  await recording.waitFor({ state: "hidden" });
  await words.filter({ hasText: question }).waitFor();
  await button("Turn on microphone").waitFor();
  assert.deepEqual(await tracks(), ["ended"]);
  assert.equal(commits, 1);
  unsent();
  await save("ready");
  await press("Escape");
  await page.locator(".dock.idle").waitFor();
  await selectLine();
  await start(true);
  await save("listening");

  // The same mic stays open when the user explicitly asks for a conversation.
  await button("Start call").click();
  await button("End call").waitFor();
  await until(
    () => context && voiceFrame && captured.has(voiceFrame),
    "Missing shared call audio or context",
  );
  assert.equal(count("voiceSession"), 1);
  assert.equal(count("captionSession"), 2);
  assert.equal(actions.find((a) => a.action === "voiceSession").voice, 0);
  assert.equal(Buffer.from(voiceFrame, "base64").length, 1920 * 2);
  const scene = () => JSON.parse(context.slice(context.indexOf("{")));
  assert.ok(scene().lines.some((line) => line.id === "line2"));
  assert.ok(scene().shots.some((shot) => shot.id === "shot3"));
  assert.deepEqual(
    scene().focus.map((f) => f.id),
    ["line2"],
  );
  assert.deepEqual(scene().gestures, [{ kind: "group", through: ["line2"] }]);
  await save("call");
  await checkCallSettings();
  voice("input_audio_buffer.speech_started");
  captions("partial_transcript", { text: "Can we change" });
  await words.filter({ hasText: "Can we change" }).waitFor();
  assert.ok(await recording.isVisible());
  await save("partial");
  commit(question, 0);
  await words.filter({ hasText: question }).waitFor();

  const response_id = "first";
  await motion("reply", () => {
    voice("input_audio_buffer.speech_stopped");
    voice("response.created", { response: { id: response_id } });
    voice("response.output_audio_transcript.delta", {
      response_id,
      delta: reply,
    });
    voice("response.output_audio.delta", { response_id, delta: replyAudio });
  });
  await answer.filter({ hasText: reply }).waitFor();
  await page.waitForFunction(() => window.playback.includes("start"));
  assert.ok((await words.innerText()).includes(question));
  await save("reply");
  await checkCallSettings();
  unsent();

  await motion("interrupt", () => {
    voice("input_audio_buffer.speech_started");
    voice("response.output_audio_transcript.delta", {
      response_id,
      delta: "Late words",
    });
    voice("response.output_audio.delta", { response_id, delta: voiceFrame });
  });
  await answer.filter({ hasText: /\S/ }).waitFor({ state: "hidden" });
  await page.waitForFunction(() => window.playback.includes("stop"));
  await save("interrupt");
  assert.deepEqual(await page.evaluate(() => window.playback), [
    "start",
    "stop",
  ]);
  // Reconsider the target while talking. A gesture updates the current call
  // without a new microphone or a new voice session.
  const shot = await page
    .locator('.composition-tracks [data-id="shot3"]')
    .boundingBox();
  const toggle = async () => {
    await page.keyboard.down("Shift");
    await page.mouse.click(shot.x + shot.width / 2, shot.y + shot.height / 2);
    await page.keyboard.up("Shift");
    await page.mouse.move(45, 130);
  };
  await toggle();
  await until(
    () => scene().focus.some((f) => f.id === "shot3"),
    "The speaker never saw the added picture",
  );
  await toggle();
  await until(
    () => scene().focus?.length === 1 && scene().focus[0].id === "line2",
    "The speaker kept a removed picture",
  );
  assert.equal(count("voiceSession"), 1);
  assert.equal(count("captionSession"), 2);
  captions("partial_transcript", { text: followUp.slice(0, -12) });
  await words.filter({ hasText: "including the timing" }).waitFor();
  await save("long");
  unsent();
  assert.deepEqual(await tracks(), ["ended", "live"]);

  await press("Enter");
  await page.locator(".paper.review").waitFor();
  assert.deepEqual(await tracks(), ["ended", "ended"]);
  assert.equal(commits, 2);
  assert.equal(plans.length, 1);
  const { speech, marks } = plans[0];
  assert.deepEqual(
    speech.map((s) => s.text),
    [transcript],
  );
  assert.deepEqual(speech[0].replies, [{ after: question, text: reply }]);
  assert.deepEqual(
    marks.map((m) => m.through),
    [["line2"]],
  );
  assert.deepEqual(marks[0].speech, [transcript]);
  assert.equal(count("listen"), 0);
  await until(
    () => count("speak") === 1,
    "No confirmation for the explicit call",
  );
  assert.equal(actions.find((a) => a.action === "speak").voice, 0);
  await save("review");
  assert.deepEqual(index.errors, []);
  await page.close();
  console.log("Live voice passed at", width, "x", height);
}

try {
  await check(1440, 900);
  await check(1280, 720);
} finally {
  await browser.close();
  if (directory)
    await writeFile(
      join(directory, "voice-index.json"),
      JSON.stringify(index, null, 2) + "\n",
    );
}
