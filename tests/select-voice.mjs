import { boardReady, solaURL } from "./board-ready.mjs";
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
page.setDefaultTimeout(8000);
const host = solaURL;
const press = (key) => page.keyboard.press(key);
const tool = (name) =>
  page.locator(".dock").getByRole("button", { name, exact: true });
const recording = page.locator(".dock.plan .recording");
const selection = page.locator(".dock.plan [data-targets]");
let timings = [];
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

  // Parking the pointer elsewhere before pickup is not a new pointing gesture.
  await card("shot4").hover();
  await press("/");
  await recording.waitFor();
  await page.waitForTimeout(700);
  assert.equal(await page.locator(".strand" + orbit).count(), 1);
  assert.equal(await selection.getAttribute("data-targets"), ids.join(" "));
  await save(name + "-listening");
  await tool("Mute microphone").click();
  await page
    .getByRole("textbox", { name: "Edit transcript" })
    .filter({ hasText: transcript })
    .waitFor();
  assert.equal(recordings, sent + 1);
  assert.equal(plans.length, sent);
  let expected = transcript;
  if (name === "single") {
    const field = page.getByRole("textbox", { name: "Edit transcript" });
    await field.fill("An accidental change");
    await field.press("/");
    assert.match(await field.textContent(), /\//);
    await field.press("Escape");
    assert.equal(await field.textContent(), transcript);
    await field.fill("Use a warmer ");
    await page.keyboard.type("voice.");
    expected = "Use a warmer voice.";
    assert.equal(await field.textContent(), expected);
    assert.equal(await page.locator(".recording").count(), 0);
    assert.equal(plans.length, sent);
  }
  await press(name === "single" ? "Enter" : "/");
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
    if (body.action === "captionSession")
      return route.fulfill({ status: 502, json: { error: "Service offline" } });
    if (body.action === "listen") {
      recordings++;
      return route.fulfill({ json: { text: transcript, words: timings } });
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
    if (body.action !== "status") {
      errors.push("Unexpected action " + body.action);
      return route.abort();
    }
    const access =
      locked && !route.request().headers()["x-demo"] ? "locked" : "open";
    return route.fulfill({ json: { access } });
  });
  await page.goto(host);
  await boardReady(page);
  await card("line1").click();
  await card("line1").press("Space");
  const editor = page.getByLabel("Script wording");
  await editor.fill("");
  await editor.press("v");
  await editor.press("Shift+KeyV");
  assert.equal(await editor.inputValue(), "vV");
  await editor.press("a");
  await editor.press("/");
  assert.equal(await editor.inputValue(), "vVa/");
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
  // A fresh hover while speaking contributes timed context alongside the
  // original selection, without adding a second microphone or a Shift-click.
  await page.reload();
  await boardReady(page);
  await card("line2").click();
  await page.mouse.move(45, 130);
  transcript = "Keep the read over this picture and that one.";
  timings = [
    { start: 0, text: "Keep the read over this picture " },
    { start: 1.4, text: "and that one." },
  ];
  await press("/");
  await recording.waitFor();
  for (const id of ["shot1", "shot3"]) {
    const box = await card(id).boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.locator('.dock.plan [data-targets~="' + id + '"]').waitFor();
  }
  await page.waitForTimeout(800);
  await press("Enter");
  await page.locator(".dock.review").waitFor();
  assert.equal(await page.evaluate(() => window.micRequests), 1);
  const directed = plans.at(-1);
  assert.deepEqual(
    directed.speech[0].focus.map((f) => f.id),
    ["shot1", "shot3"],
  );
  assert.deepEqual(
    directed.marks.map((m) => [m.kind, m.through, m.speech]),
    [
      ["group", ["line2"], [transcript]],
      ["hover", ["shot1"], ["Keep the read over this picture"]],
      ["hover", ["shot3"], ["and that one."]],
    ],
  );
  timings = [];

  // A locked pickup keeps its target. Only granting access to the active
  // request may start this microphone, and it must happen exactly once.
  locked = true;
  await page.reload();
  await boardReady(page);
  await card("line2").click();
  await press("/");
  await tool("Unlock live tools").click();
  const code = page.getByLabel("Private demo code");
  await code.waitFor();
  assert.equal(await page.evaluate(() => window.micRequests), 0);
  await code.fill("test-only");
  await code.press("Enter");
  await code.waitFor({ state: "hidden" });
  await recording.waitFor();
  assert.equal(await page.evaluate(() => window.micRequests), 1);
  await page.locator(".strand[data-orbit=line2]").waitFor();
  await press("Escape");
  assert.equal(plans.length, 3);
  assert.equal(recordings, 3);

  // A factual question keeps its selected card for a follow-up. Returning
  // to the collapsed composition starts with that composition as context.
  locked = false;
  await page.reload();
  await boardReady(page);
  answer = true;
  async function ask(text) {
    transcript = text;
    await press("/");
    await recording.waitFor();
    await page.waitForTimeout(700);
    await press("/");
    await page
      .locator(".dock.done .request-line")
      .filter({ hasText: text })
      .waitFor();
    assert.equal(
      await page.locator(".dock.done .agent-line").innerText(),
      "Leo is the deeper voice.",
    );
    assert.equal(await page.locator(".dock.done .end-call").count(), 0);
  }
  await card("line2").click();
  await ask("Which voice is deeper?");
  assert.equal(await card("line2").getAttribute("aria-pressed"), "true");
  await ask("What was the name again?");
  assert.deepEqual(plans.at(-1).previous, {
    request: "Which voice is deeper?",
    reply: "Leo is the deeper voice.",
    focus: ["line2"],
    status: "answered",
  });
  await tool("Back to tools").click();
  assert.equal(await tool("Undo").isEnabled(), false);
  await page.locator('.reel-header button[aria-label^="Collapse"]').click();
  await page
    .locator('.reel-face[aria-expanded="false"][aria-pressed="true"]')
    .waitFor();
  await page.mouse.move(45, 130);
  await ask("How long is this spot?");
  assert.equal(plans.at(-1).previous, undefined);
  assert.deepEqual(
    plans.at(-1).marks.map((m) => m.through),
    [["asset1"]],
  );
  assert.deepEqual(errors, []);
  console.log(
    "Selected and pointed speech, editable words, unlock and composition context passed.",
  );
} finally {
  await browser.close();
}
