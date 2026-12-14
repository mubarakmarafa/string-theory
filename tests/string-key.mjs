// Exercise real key, recording and focus lifetimes without opening a microphone
// or making paid calls. A delayed permission grant can arrive after key-up.
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { boardReady, solaURL } from "./board-ready.mjs";

const browser =
  process.env.BROWSER === "webkit"
    ? await webkit.launch()
    : await chromium.launch({ channel: "chromium" });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.setDefaultTimeout(8000);
page.setDefaultNavigationTimeout(60000);
const errors = [],
  plans = [],
  actions = [];
let locked = false;
page.on("pageerror", (error) => errors.push(error.message));
await page.route("**/api/studio", (route) => {
  const body = route.request().postDataJSON();
  actions.push(body.action);
  const json = (data) => route.fulfill({ json: data });
  switch (body.action) {
    case "status":
      return json({
        access:
          locked && !route.request().headers()["x-demo"] ? "locked" : "open",
      });
    case "voiceSession":
    case "captionSession":
      return route.fulfill({ status: 502, json: { error: "Offline" } });
    case "listen":
      assert.ok(body.data);
      return json({ text: "Make this warmer." });
    case "direct":
      plans.push(body);
      return json({
        board: body.board,
        changed: [],
        review: false,
        report: "Ready.",
      });
    default:
      errors.push(body.action);
      return route.abort();
  }
});
await page.addInitScript(() => {
  window.requests = 0;
  window.tracks = [];
  Object.defineProperty(navigator, "mediaDevices", {
    value: {
      getUserMedia: async () => {
        window.requests++;
        if (window.deny) throw new DOMException("Declined", "NotAllowedError");
        if (window.defer)
          await new Promise((resolve) => (window.allow = resolve));
        const audio = (window.meter ??= new AudioContext());
        await audio.resume();
        const osc = audio.createOscillator();
        const out = audio.createMediaStreamDestination();
        const level = audio.createGain();
        level.gain.value = window.silent ? 0 : 0.2;
        osc.connect(level).connect(out);
        osc.start();
        osc.stop(audio.currentTime + (window.shortTake ? 0.35 : 2));
        window.tracks.push(...out.stream.getTracks());
        return out.stream;
      },
    },
  });
});
const k = page.keyboard;
const wait = (ms) => page.waitForTimeout(ms);
const shot = (id) => page.locator('[data-id="' + id + '"]');
const state = (phase) => page.locator(".paper." + phase).waitFor();
const closed = () => page.locator(".dock.idle .pull").waitFor();
const requests = () => page.evaluate(() => window.requests);
const ended = async () =>
  page.waitForFunction(() =>
    window.tracks.every((t) => t.readyState === "ended"),
  );
const recording = page.locator(".dock.plan .voice.recording");
const tool = (name) =>
  page.locator(".dock").getByRole("button", { name, exact: true });
const count = (action) => actions.filter((a) => a === action).length;
async function listeningIndicator(active) {
  const mic = page.locator(".tool-row .voice");
  await page.waitForFunction((active) => {
    const mic = document.querySelector(".tool-row .voice");
    if (!mic?.firstElementChild) return false;
    const style = getComputedStyle(mic);
    const red = (rgb) => {
      const [r, g, b] = rgb.match(/[\d.]+/g).map(Number);
      return r - Math.max(g, b) > 75;
    };
    return (
      red(getComputedStyle(mic.querySelector("svg")).color) === active &&
      red(style.backgroundColor) === active
    );
  }, active);
  assert.equal(await mic.getAttribute("aria-pressed"), String(active));
}
async function hold() {
  await k.down("/");
  await recording.waitFor();
  await wait(390);
}
async function hide() {
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", {
      value: true,
      configurable: true,
    });
    document.dispatchEvent(new Event("visibilitychange"));
  });
}
async function show() {
  await page.evaluate(() => {
    delete document.hidden;
    document.dispatchEvent(new Event("visibilitychange"));
  });
}
try {
  await page.goto(solaURL);
  await boardReady(page);
  await page.mouse.move(80, 140);
  await k.press("s");
  await closed();
  assert.equal(await requests(), 0);

  // A tap starts listening. A silent second tap puts the tool away without
  // inventing a request or opening a voice session.
  await page.evaluate(() => {
    window.silent = true;
  });
  await k.press("/");
  await recording.waitFor();
  await listeningIndicator(true);
  await wait(390);
  await k.press("/");
  await closed();
  await ended();
  assert.equal(await requests(), 1);
  assert.equal(plans.length, 0);
  await page.evaluate(() => {
    window.silent = false;
  });

  // OS repeat is neither another pickup nor another submission.
  await shot("shot2").click();
  await shot("line2").click({ modifiers: ["Shift"] });
  await page.mouse.move(80, 140);
  await hold();
  await k.down("/");
  await page.locator('.strand[data-orbit="shot2 line2"]').waitFor();
  assert.equal(await requests(), 2);
  assert.equal(plans.length, 0);
  await k.up("/");
  await state("done");
  await ended();
  assert.equal(plans.length, 1);
  assert.deepEqual(
    plans[0].marks.map((m) => m.through),
    [["shot2", "line2"]],
  );
  assert.match(plans[0].speech[0].text, /warmer/);

  // From a receipt go straight into a new plan. Enter owns the submission
  // if it lands first, and the subsequent release does nothing.
  await k.down("/");
  await recording.waitFor();
  await page.mouse.click(80, 140);
  await shot("shot3").click({ force: true });
  await page.mouse.move(80, 140);
  await page.locator('.strand[data-orbit="shot3"]').waitFor();
  await wait(390);
  await k.press("Enter");
  await k.up("/");
  await state("done");
  await ended();
  assert.equal(plans.length, 2);
  assert.deepEqual(
    plans[1].marks.map((m) => m.through),
    [["shot3"]],
  );
  assert.equal(count("voiceSession"), 0);
  assert.equal(count("speak"), 0);

  // A permission dialog can temporarily blur a visible page. A lost key
  // release must never submit a plan. Escape still cancels it.
  await hold();
  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  await k.up("/");
  await state("plan");
  await k.press("Escape");
  await closed();
  await ended();
  assert.equal(plans.length, 2);

  // Hiding the tab releases all tracks and cancels the hold. Returning
  // must not restart a mic or submit the words captured before hiding.
  await hold();
  const before = await requests();
  await hide();
  await ended();
  await show();
  await k.up("/");
  await state("plan");
  await tool("Turn on microphone").waitFor();
  await listeningIndicator(false);
  assert.equal(await requests(), before);
  assert.equal(plans.length, 2);
  await k.press("Escape");
  await closed();
  await tool("Start call").click();
  await recording.waitFor();
  await tool("End call").waitFor();
  await listeningIndicator(true);
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  await ended();
  await tool("Start call").waitFor();
  await tool("Turn on microphone").waitFor();
  await k.press("Escape");
  await closed();

  // Hanging up stops capture even if a permission response arrives later.
  const beforeHangUp = await page.evaluate(() => {
    window.defer = true;
    window.allow = undefined;
    return window.tracks.length;
  });
  await tool("Start call").click();
  await page.waitForFunction(() => !!window.allow);
  await listeningIndicator(false);
  await tool("End call").click();
  await tool("Turn on microphone").waitFor();
  await page.evaluate(() => window.allow());
  await page.waitForFunction(
    (n) => window.tracks.length === n + 1,
    beforeHangUp,
  );
  await ended();
  await state("plan");
  await k.press("Escape");
  await closed();
  assert.equal(plans.length, 2);

  // Hiding while permission is pending must also release a late grant.
  const n = await page.evaluate(() => {
    window.allow = undefined;
    window.defer = true;
    return window.tracks.length;
  });
  await k.down("/");
  await page.waitForFunction(() => !!window.allow);
  await hide();
  await k.up("/");
  await show();
  await page.evaluate(() => window.allow());
  await page.waitForFunction((n) => window.tracks.length === n + 1, n);
  await ended();
  assert.equal(await recording.count(), 0);
  await k.press("Escape");
  await closed();

  // A blocked microphone leaves annotation usable.
  await page.evaluate(() => {
    window.defer = false;
    window.deny = true;
  });
  await k.press("/");
  await page.getByText(/Microphone unavailable/).waitFor();
  await state("plan");
  await tool("Circle").click();
  await page.locator('.paper.plan[data-tool="circle"]').waitFor();
  await k.press("Escape");
  await closed();

  // The send arrow leaves the same mic hot. Closing it in the ensuing
  // silence must surface the last reply without submitting a second edit.
  await page.evaluate(() => {
    window.deny = false;
    window.shortTake = true;
  });
  const opens = await requests();
  await k.press("/");
  await recording.waitFor();
  await wait(580);
  await tool("Send").click();
  await page
    .locator('.voice-progress [data-stage="answered"] .turn-update')
    .filter({ hasText: "Ready." })
    .waitFor();
  await tool("Open Convo log").waitFor();
  await listeningIndicator(true);
  assert.equal(await requests(), opens + 1);
  await wait(440);
  await tool("Send and finish").click();
  await state("done");
  await ended();
  assert.equal(plans.length, 3);
  assert.equal(count("listen"), 3);
  assert.equal(await page.locator(".receipt").getByText("Ready.").count(), 1);

  // Slash belongs to the field when entering a code. Unlocking a plan
  // that has already switched to typing must leave the microphone off.
  locked = true;
  await page.reload();
  await boardReady(page);
  await shot("line1").click();
  await k.press("/");
  const code = page.getByLabel("Private demo code");
  await tool("Unlock live tools").click();
  await code.fill("test");
  await code.press("/");
  assert.equal(await code.inputValue(), "test/");
  await code.press("Escape");
  await code.waitFor({ state: "hidden" });
  await k.press("a");
  assert.equal(await page.getByLabel("Write on the board").inputValue(), "a");
  await tool("Unlock live tools").click();
  await code.fill("test-only");
  await code.press("Enter");
  await code.waitFor({ state: "hidden" });
  await tool("Turn on microphone").waitFor();
  assert.equal(await requests(), 0);
  assert.equal(plans.length, 3);
  assert.equal(count("listen"), 3);
  assert.equal(count("speak"), 0);
  assert.deepEqual(errors, []);
  console.log(
    "Slash repeat, early Enter, blur, hidden pages, permission and quiet unlock passed.",
  );
} finally {
  await browser.close();
}
