import { boardReady } from "./board-ready.mjs";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";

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
page.setDefaultNavigationTimeout(60000);
const host = process.env.STUDIO_URL || "http://127.0.0.1:5187";
const card = (id) => page.locator('[data-id="' + id + '"]');
const errors = [],
  plans = [];
let recordings = 0,
  locked = false;
let transcript = "Use the deeper voice.";
let answer = false;
page.on("pageerror", (error) => errors.push(error.message));
const save = async (name) => {
  if (!process.env.SCREENSHOTS) return;
  mkdirSync(process.env.SCREENSHOTS, { recursive: true });
  await page.screenshot({
    path: process.env.SCREENSHOTS + "/" + name + ".png",
  });
};

async function directVoice(ids, name) {
  const sent = plans.length;
  await card(ids[0]).click();
  for (const id of ids.slice(1)) await card(id).click({ modifiers: ["Shift"] });
  const orbit = '[data-orbit="' + ids.join(" ") + '"]';
  await page
    .locator('.dock[data-state="selected"] .pull')
    .waitFor({ timeout: 5000 });
  assert.equal(await page.locator(".strand[data-orbit]").count(), 0);
  assert.equal(await page.getByText("Use selection").count(), 0);
  await page.waitForTimeout(860);
  await save(name + "-selected");

  // Parking the pointer elsewhere before V is not a new pointing gesture.
  await card("shot4").hover();
  await page.keyboard.press("v");
  await page.locator(".recording").waitFor({ timeout: 5000 });
  await page.waitForTimeout(700);
  assert.equal(await page.locator(".strand" + orbit).count(), 1);
  assert.match(await page.locator(".user-words").innerText(), /when you stop/);
  await save(name + "-listening");
  await page.keyboard.press("v");
  await page.getByText(transcript, { exact: true }).waitFor({ timeout: 5000 });
  assert.equal(recordings, sent + 1);
  assert.equal(plans.length, sent);
  let expected = transcript;
  if (name === "single") {
    const field = page.getByRole("textbox", { name: "Edit transcript" });
    await field.fill("An accidental change");
    await field.press("Escape");
    assert.equal(await field.textContent(), transcript);
    await field.fill("Use a warmer ");
    await page.keyboard.type("voice.");
    expected = "Use a warmer voice.";
    assert.equal(await field.textContent(), expected);
    assert.equal(await page.locator(".recording").count(), 0);
    assert.equal(plans.length, sent);
  }
  await page.keyboard.press("Enter");
  await page.locator(".paper.review").waitFor({ timeout: 5000 });
  assert.equal(plans.length, sent + 1);
  const { marks, speech } = plans.at(-1);
  assert.deepEqual(
    marks.map((mark) => mark.through),
    [ids],
  );
  assert.deepEqual(
    speech.map((segment) => segment.text),
    [expected],
  );
  assert.equal(marks[0].kind, "group");
  assert.deepEqual(marks[0].speech, [expected]);
  assert.deepEqual(speech[0].focus, []);
}

try {
  // Count microphone opens independently of the recorder and transcription.
  await page.addInitScript(() => {
    const media = navigator.mediaDevices;
    const acquire = media.getUserMedia.bind(media);
    window.micRequests = 0;
    media.getUserMedia = (options) => {
      window.micRequests++;
      return acquire(options);
    };
  });
  await page.route("**/api/studio", (route) => {
    const body = route.request().postDataJSON();
    // If live access is interrupted, the local recording still submits once.
    if (["voiceSession", "captionSession"].includes(body.action))
      return route.fulfill({ status: 502, json: { error: "Service offline" } });
    if (body.action === "listen") {
      recordings++;
      return route.fulfill({ json: { text: transcript } });
    }
    if (body.action === "direct") {
      plans.push(body);
      if (answer)
        return route.fulfill({
          json: {
            board: body.board,
            changed: [],
            answer: true,
            review: false,
            report: "Leo is the deeper voice.",
          },
        });
      return route.fulfill({
        json: {
          board: body.board,
          changed: [],
          review: true,
          report: "Which take?",
        },
      });
    }
    if (body.action === "speak")
      return route.fulfill({
        path: "public/take-0-1.mp3",
        contentType: "audio/mpeg",
      });
    const access =
      locked && !route.request().headers()["x-demo"] ? "locked" : "open";
    return route.fulfill({ json: { access } });
  });
  await page.goto(host);
  await boardReady(page);
  await card("line1").click();
  await page.keyboard.press("Meta+i");
  const editor = page.getByLabel("Script wording");
  await editor.fill("");
  await editor.press("v");
  await editor.press("Shift+KeyV");
  assert.equal(await editor.inputValue(), "vV");
  await editor.press("a");
  assert.equal(await editor.inputValue(), "vVa");
  assert.equal(await page.locator(".paper.annotating").count(), 0);
  assert.equal(await page.locator(".recording").count(), 0);
  assert.equal(await page.evaluate(() => window.micRequests), 0);
  await page.keyboard.press("Escape");
  await page.locator("dialog").waitFor({ state: "detached" });

  await directVoice(["shot2"], "single");
  await page.reload();
  await boardReady(page);
  // Reverse DOM order to check the group preserves the user's sequence.
  await directVoice(["line3", "line2"], "group");
  // Unlocking keeps the selection, but a blocked V cannot start a recording.
  locked = true;
  await page.reload();
  await boardReady(page);
  await page.waitForSelector(".unlock");
  await card("line2").click();
  await page.keyboard.press("v");
  const code = page.getByLabel("Private demo code");
  await code.waitFor({ timeout: 5000 });
  assert.equal(await page.evaluate(() => window.micRequests), 0);
  await code.fill("test-only");
  await code.press("Enter");
  await code.waitFor({ state: "hidden", timeout: 5000 });
  await page.locator(".tools .voice").click({ timeout: 5000 });
  await page.locator(".recording").waitFor({ timeout: 5000 });
  assert.equal(await page.evaluate(() => window.micRequests), 1);
  await page.locator(".strand[data-orbit=line2]").waitFor({ timeout: 5000 });
  await page.keyboard.press("Escape");
  assert.equal(plans.length, 2);
  assert.equal(recordings, 2);
  // A factual question keeps its selected card, ready for a short follow-up.
  locked = false;
  await page.reload();
  await boardReady(page);
  answer = true;
  async function ask(text) {
    transcript = text;
    await page.keyboard.press("v");
    await page.locator(".recording").waitFor();
    await page.waitForTimeout(590);
    await page.keyboard.press("v");
    await page.locator(".user-words").filter({ hasText: text }).waitFor();
    await page.keyboard.press("Enter");
    await page.locator(".hint.answer").waitFor();
  }
  await card("line2").click();
  await ask("Which voice is deeper?");
  assert.equal(await card("line2").getAttribute("aria-pressed"), "true");
  await page.locator(".strand[data-orbit]").waitFor({ state: "detached" });
  assert.ok(!(await page.getByLabel("Undo", { exact: true }).isEnabled()));
  assert.equal(await page.locator(".recall").count(), 0);
  await ask("What was the name again?");
  assert.deepEqual(plans.at(-1).previous, {
    request: "Which voice is deeper?",
    reply: "Leo is the deeper voice.",
    focus: ["line2"],
    status: "answered",
  });
  await page.getByRole("button", { name: "Back to parent board" }).click();
  await card("asset1").waitFor();
  await page.waitForFunction(() => !document.documentElement.dataset.travel);
  await ask("How long is this spot?");
  assert.equal(plans.at(-1).previous, undefined);
  assert.equal(plans.at(-1).marks.length, 0);
  assert.deepEqual(errors, []);
  console.log(
    "Direct voice for singles and groups, Enter, text editing and locked access passed.",
  );
} finally {
  await browser.close();
}
