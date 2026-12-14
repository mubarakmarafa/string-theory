// Run with node tests/retake.mjs or BROWSER=webkit node tests/retake.mjs.
// Exercise the actual microphone worklet, decoder, player and browser store.
// Only generated tones enter the mic and all studio requests stay offline.
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { workspaceReady } from "./board-ready.mjs";
import { validScene } from "../server/scene.mjs";

const browser =
  process.env.BROWSER === "webkit"
    ? await webkit.launch()
    : await chromium.launch({ channel: "chromium" });
const page = await browser.newPage({
  viewport: { width: 1440, height: 900 },
  serviceWorkers: "block",
});
page.setDefaultTimeout(11000);
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const key = (k) => page.keyboard.press(k);
const button = (name, root = page) =>
  root.getByRole("button", { name, exact: true });
const card = (id) => page.locator(`.surface [data-id="${id}"]`).first();
const step = (name) =>
  page.locator(`.retake-shelf[data-step="${name}"]`).waitFor();
const idle = () => page.locator(".dock.idle").waitFor();
const saved = (id) =>
  page.evaluate(
    (id) =>
      JSON.parse(
        localStorage.getItem("studio.workspace.recent"),
      )?.home.board.lines.find((l) => l.id === id)?.performance,
    id,
  );
const tracks = () => page.evaluate(() => window.mics.map((m) => m.readyState));
const hear = (file) =>
  page.waitForFunction((file) => window.played.at(-1) === file, file);
const requests = [],
  plans = [];
let target, mode, hold;

await page.addInitScript(() => {
  window.mics = [];
  window.played = [];
  const play = HTMLAudioElement.prototype.play;
  HTMLAudioElement.prototype.play = function () {
    window.played.push(
      this.src.startsWith("blob:") ? "local" : this.src.split("/").pop(),
    );
    return play.call(this);
  };
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: {
      async getUserMedia() {
        if (window.deny) throw new DOMException("Blocked", "NotAllowedError");
        const ctx = new AudioContext();
        await ctx.resume();
        const dest = ctx.createMediaStreamDestination();
        const tone = ctx.createOscillator();
        tone.frequency.value = window.quiet ? 0 : 330;
        tone.connect(dest);
        tone.start();
        const [track] = dest.stream.getAudioTracks();
        const stop = track.stop.bind(track);
        track.stop = () => {
          stop();
          void ctx.close();
        };
        window.mics.push(track);
        return dest.stream;
      },
    },
  });
});

await page.route("**/api/studio", async (route) => {
  const body = route.request().postDataJSON();
  switch (body.action) {
    case "status":
      return route.fulfill({ json: { access: "open" } });
    case "captionSession":
      return route.fulfill({ status: 502, json: { error: "Offline" } });
    case "listen":
      return route.fulfill({
        json: {
          text: "Let me do this one.",
          words: [{ text: "Let me do this one.", start: 0.15 }],
        },
      });
    case "direct":
      plans.push(body);
      if (mode === "late") await hold.promise;
      return route.fulfill({
        json: {
          answer: true,
          board: body.board,
          changed: [],
          performance: { target },
          report: "Ready for your take.",
        },
      });
    case "perform":
      requests.push(body);
      if (mode === "pending") await hold.promise;
      if (mode === "retry")
        return route.fulfill({
          status: 503,
          json: { error: "Try again later." },
        });
      return route.fulfill({
        path: mode === "long" ? "public/take-0-10.mp3" : "public/take-2-9.mp3",
        contentType: "audio/mpeg",
      });
    default:
      errors.push(body.action);
      return route.abort();
  }
});

async function direct() {
  await card("line3").hover();
  await button("Retake Mina · Sunday").click();
}
async function record() {
  await step("recording");
  await page.waitForTimeout(420);
}
async function ask(line, send) {
  target = line;
  await card(line).hover();
  await key("/");
  await page.locator(".voice.recording").waitFor();
  await page.locator(`.hint[data-targets="${line}"]`).waitFor();
  await page.waitForTimeout(630);
  await key(send);
}

try {
  await page.goto(process.env.STUDIO_URL || "http://127.0.0.1:5187/");
  await workspaceReady(page);
  await page.evaluate(() => (window.deny = true));
  await direct();
  await step("ready");
  assert.match(
    await page.locator(".take-error").textContent(),
    /Allow microphone/,
  );
  await page.evaluate(() => {
    window.deny = false;
    window.quiet = true;
  });
  await button("Record").click();
  await record();
  await key("Enter");
  await step("ready");
  assert.match(await page.locator(".take-error").textContent(), /hear/);
  await key("Escape");
  await idle();
  await page.evaluate(() => (window.quiet = false));
  assert.equal(requests.length, 0);

  // Closing a sent comparison must not apply its eventual response.
  mode = "pending";
  hold = Promise.withResolvers();
  await direct();
  await record();
  const sent = page.waitForRequest(
    (r) =>
      r.url().endsWith("/api/studio") && r.postDataJSON().action === "perform",
  );
  await key("/");
  await sent;
  await key("Escape");
  await idle();
  hold.resolve();
  assert.equal(await saved("line3"), undefined);
  assert.ok((await tracks()).every((state) => state === "ended"));

  mode = "long";
  await ask("line1", "/");
  await step("ready");
  assert.ok(
    (await tracks()).every((state) => state === "ended"),
    "slash must leave the microphone off",
  );
  await button("Record").click();
  await record();
  await key("Enter");
  await step("compare");
  assert.ok(await button("Keep retake").isDisabled());
  assert.match(await page.locator(".take-error").textContent(), /3.25s/);
  assert.equal(await button("In context").count(), 0);
  await button("Try again").click();
  await record();
  await key("Escape");
  await idle();
  assert.equal(await saved("line1"), undefined);

  // An instruction can still be running when the user ends dictation.
  // Its eventual answer must not open a fresh mic after Escape.
  mode = "late";
  hold = Promise.withResolvers();
  const pending = page.waitForRequest(
    (r) =>
      r.url().endsWith("/api/studio") && r.postDataJSON().action === "direct",
  );
  await ask("line2", "Enter");
  await pending;
  await key("Escape");
  const acquired = (await tracks()).length;
  hold.resolve();
  await idle();
  assert.equal((await tracks()).length, acquired);
  assert.ok((await tracks()).every((state) => state === "ended"));

  mode = "retry";
  await ask("line2", "Enter");
  await record();
  assert.ok(validScene(plans.at(-1)));
  assert.ok(plans.at(-1).marks.some((m) => m.through.includes("line2")));
  assert.deepEqual((await tracks()).slice(-2), ["ended", "live"]);
  await key("Enter");
  await step("retry");
  const count = (await tracks()).length;
  mode = "ok";
  await button("Resend").click();
  await step("compare");
  assert.equal((await tracks()).length, count);
  assert.deepEqual(requests.at(-1), requests.at(-2));
  assert.equal(requests.at(-1).voice, 0);
  assert.deepEqual(Object.keys(requests.at(-1)).sort(), [
    "action",
    "data",
    "voice",
  ]);
  assert.ok((await tracks()).every((state) => state === "ended"));
  assert.equal(await saved("line2"), undefined);
  assert.equal(await button("In context").getAttribute("aria-pressed"), "true");
  await hear("local");
  assert.ok(
    await page.evaluate(() => !window.played.includes("take-2-8.mp3")),
    "the lead-in should not include the tail of the previous sentence",
  );
  await button("Play current take").click();
  await hear("take-0-9.mp3");
  await button("In context").click();
  await button("Play retake").click();
  await hear("local");
  await button("Keep retake").click();
  await idle();
  const kept = await saved("line2");
  assert.ok(kept?.seconds > 3);
  await button("Convo log").click();
  await button("Undo this edit").click();
  assert.equal(await saved("line2"), undefined);
  await button("Redo").click();
  assert.deepEqual(await saved("line2"), kept);
  await button("Close Convo log").click();

  await page.reload();
  await workspaceReady(page);
  await button("Tune").click();
  await button("Workspace", page.locator(".dialkit-root")).click();
  await button("Resume last edit").click();
  await card("line2").dblclick();
  const toggle = page.getByRole("switch", { name: "Use my retake" });
  await toggle.waitFor();
  assert.equal(await toggle.getAttribute("aria-checked"), "true");
  await toggle.click();
  await button("Done", page.locator("dialog[open]")).click();
  assert.equal((await saved("line2")).off, true);
  await card("line2").dblclick();
  await toggle.click();
  await button("Done", page.locator("dialog[open]")).click();
  await page.locator(".reel[data-current] .reel-transport").click();
  await hear("local");
  assert.deepEqual(errors, []);
  console.log(
    "Retakes passed through mic handoff, cancellation, timing, comparison, undo, resume and film playback.",
  );
} catch (e) {
  console.error(
    await page
      .locator(".dock")
      .innerText()
      .catch(() => ""),
    errors,
  );
  throw e;
} finally {
  await browser.close();
}
