import assert from "node:assert/strict";
import { chromium } from "playwright";
import { neutral } from "../src/model.ts";
import { boardReady, solaURL } from "./board-ready.mjs";

const browser = await chromium.launch({ channel: "chromium" });
const page = await browser.newPage({
  viewport: { width: 1440, height: 900 },
  permissions: ["microphone"],
});
page.setDefaultTimeout(10000);
const dialog = page.locator("dialog.inline-inspector[open]");
const ask = dialog.getByLabel("Ask for a control");
const start = dialog.getByRole("button", { name: "Start voice", exact: true });
const stop = dialog.getByRole("button", { name: "Stop voice", exact: true });
const warmth = dialog.getByRole("slider", { name: "Warmth" });
const key = (k) => page.keyboard.press(k);
const errors = [],
  replies = [],
  plans = [];
let locked = false,
  calls = 0,
  takes = 0,
  transcript = "Make it warmer.";
page.on("pageerror", (error) => errors.push(error.message));

async function open(id) {
  await page.locator(`[data-id="${id}"]`).dblclick();
  await dialog.locator(".inspector-head strong").click();
}
async function record(button = false) {
  await start.waitFor();
  if (button) await start.click();
  else await key("/");
  await stop.waitFor();
  assert.equal(await stop.getAttribute("aria-pressed"), "true");
  assert.equal(await start.count(), 0);
  await page.waitForTimeout(350);
}
async function released(count) {
  await page.waitForFunction(() =>
    window.tracks.every((t) => t.readyState === "ended"),
  );
  assert.equal(await page.evaluate(() => window.micRequests), count);
}
async function review() {
  await page.waitForFunction(
    (text) =>
      document.querySelector('dialog [aria-label="Ask for a control"]')
        ?.value === text,
    transcript,
  );
}
function sent(id, text) {
  const { inspector, marks, speech } = plans.at(-1);
  assert.equal(inspector, id);
  assert.deepEqual(
    marks.map((m) => m.through),
    [[id]],
  );
  assert.deepEqual(
    speech.map((s) => s.text),
    [text],
  );
}

try {
  await page.addInitScript(() => {
    window.tracks = [];
    window.micRequests = 0;
    const media = navigator.mediaDevices;
    media.getUserMedia = async () => {
      window.micRequests++;
      // The default fake device begins with silence. Use a repeatable
      // signal so quiet-input suppression cannot bypass this fallback test.
      const context = new AudioContext();
      await context.resume();
      const tone = context.createOscillator();
      const destination = context.createMediaStreamDestination();
      tone.connect(destination);
      tone.start();
      const { stream } = destination;
      const [track] = stream.getAudioTracks();
      const stop = track.stop.bind(track);
      track.stop = () => {
        stop();
        void context.close();
      };
      window.tracks.push(...stream.getAudioTracks());
      return stream;
    };
  });
  // Record a fake microphone locally and force the fallback transcription path.
  await page.route("**/api/studio", (route) => {
    const body = route.request().postDataJSON();
    if (body.action === "status")
      return route.fulfill({ json: { access: locked ? "locked" : "open" } });
    if (body.action === "voiceSession") calls++;
    if (["voiceSession", "captionSession"].includes(body.action))
      return route.fulfill({ status: 502, json: { error: "Offline" } });
    if (body.action === "listen") {
      takes++;
      return route.fulfill({ json: { text: transcript, words: [] } });
    }
    if (body.action === "speak") {
      replies.push(body.text);
      return route.fulfill({
        path: "public/take-0-0.mp3",
        contentType: "audio/mpeg",
      });
    }
    if (body.action !== "direct") return route.abort();
    plans.push(body);
    const { board, inspector } = body;
    if (inspector === "shot4") board.shots[3].look = { ...neutral, warmth: 15 };
    if (inspector === "line4") board.lines[3].sound = { rate: 0.9 };
    return route.fulfill({
      json: { board, changed: [inspector], report: "Adjusted." },
    });
  });
  await page.goto(solaURL);
  await boardReady(page);
  await open("shot4");
  await ask.press("v");
  await ask.press("Space");
  await ask.press("/");
  assert.equal(await ask.inputValue(), "v /");
  await ask.fill("");
  await dialog.locator(".inspector-head strong").click();
  await released(0);

  // Stopping with the mic leaves an editable proposal for a correction.
  await record();
  assert.equal(plans.length, 0);
  await stop.click();
  await review();
  await released(1);
  assert.equal(plans.length, 0);
  const corrected = "Set warmth to 15.";
  await ask.fill(corrected);
  await ask.press("Enter");
  await dialog.locator('input[aria-label="Warmth"][value="15"]').waitFor();
  sent("shot4", corrected);
  assert.equal(await ask.inputValue(), "");

  // Slash still works immediately after a typed follow-up. Esc drops this
  // take without dismissing the inspector or discarding the previous edit.
  await record();
  await key("Escape");
  await start.waitFor();
  await released(2);
  assert.equal(takes, 1);
  assert.equal(plans.length, 1);
  assert.equal(await ask.inputValue(), "");
  await dialog.getByRole("button", { name: "Done", exact: true }).click();
  await dialog.waitFor({ state: "detached" });
  await open("shot4");
  assert.equal(await warmth.inputValue(), "15");
  await key("Escape");
  await dialog.waitFor({ state: "detached" });

  await open("line4");
  const script = dialog.getByLabel("Script wording");
  const original = await script.inputValue();
  await script.fill("");
  await script.press("/");
  await script.press("Space");
  assert.equal(await script.inputValue(), "/ ");
  assert.match(
    await dialog.locator(".script-bar").last().innerText(),
    /\b1 word\b/i,
  );
  await script.fill(original);
  await released(2);

  // A second slash waits for the last words, then submits exactly once.
  transcript = "Slow this to ninety percent.";
  await record(true);
  await key("/");
  await dialog.getByText("0.90× speed", { exact: true }).waitFor();
  await released(3);
  sent("line4", transcript);
  assert.equal(await script.inputValue(), original);
  await key("Escape");
  await dialog.waitFor({ state: "detached" });
  await open("line4");
  assert.equal(await dialog.getByText("0.90× speed").count(), 0);

  // An empty take cannot repeat the previous instruction.
  transcript = "";
  await record();
  await stop.click();
  await dialog.getByText(/No speech detected/).waitFor();
  await released(4);
  assert.equal(await ask.inputValue(), "");
  assert.equal(plans.length, 2);

  // The button loses focus when disabled during transcription. Enter should
  // still submit inside the inspector without an extra click into the field.
  transcript = "Take ten percent off the pace.";
  await record(true);
  await stop.click();
  await review();
  await released(5);
  assert.equal(plans.length, 2);
  await key("Enter");
  await dialog.getByText("0.90× speed", { exact: true }).waitFor();
  sent("line4", transcript);

  locked = true;
  await page.reload();
  await boardReady(page);
  await open("shot4");
  await dialog
    .getByRole("button", { name: "Unlock to ask for controls" })
    .waitFor();
  await key("/");
  await page.waitForTimeout(250);
  assert.equal(
    await dialog.locator('button[aria-label="Start voice"]:enabled').count(),
    0,
  );
  await released(0);
  assert.equal(takes, 4);
  assert.equal(plans.length, 3);
  assert.deepEqual(replies, []);
  assert.equal(calls, 0);
  assert.deepEqual(errors, []);
  console.log(
    "Inspector voice review, Enter, Escape, text editing and locked access passed.",
  );
} finally {
  await browser.close();
}
