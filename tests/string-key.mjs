// Exercise real key, recording and focus lifetimes without opening a microphone
// or making paid calls. A delayed permission grant can arrive after key-up.
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { boardReady } from "./board-ready.mjs";

const browser =
  process.env.BROWSER === "webkit"
    ? await webkit.launch()
    : await chromium.launch({ channel: "chromium" });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.setDefaultTimeout(8000);
page.setDefaultNavigationTimeout(60000);
const errors = [],
  plans = [];
let locked = false;
page.on("pageerror", (error) => errors.push(error.message));
await page.route("**/api/studio", (route) => {
  const body = route.request().postDataJSON();
  const json = (data) => route.fulfill({ json: data });
  switch (body.action) {
    case "status":
      return json({ access: locked ? "locked" : "open" });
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
    case "speak":
      return route.fulfill({
        path: "public/take-0-1.mp3",
        contentType: "audio/mpeg",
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
        osc.connect(out);
        osc.start();
        osc.stop(audio.currentTime + 2);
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
const ready = () =>
  page
    .locator('.dock[data-state="ready"] .user-words')
    .filter({ hasText: "Make this warmer." })
    .waitFor();
async function hold() {
  await k.down("s");
  await page.locator(".voice.recording").waitFor();
  await wait(390);
}
try {
  await page.goto(process.env.STUDIO_URL || "http://127.0.0.1:5187");
  await boardReady(page);
  await page.mouse.move(80, 140);
  await k.press("s");
  await state("plan");
  await k.press("s");
  await closed();
  await wait(300);
  assert.equal(await requests(), 0);
  await shot("shot2").click();
  await shot("line2").click({ modifiers: ["Shift"] });
  await shot("shot4").hover();
  await hold();
  await k.down("s"); // OS repeat
  await page.locator('.strand[data-orbit="shot2 line2"]').waitFor();
  await k.up("s");
  await ready();
  await ended();
  assert.equal(await requests(), 1);
  assert.equal(plans.length, 0);
  // Clearing a spoken selection frees the pointer but keeps its speech.
  await page.mouse.click(80, 140);
  await page.locator(".strand[data-orbit]").waitFor({ state: "detached" });
  await k.press("Enter");
  await state("done");
  assert.equal(plans.length, 1);
  assert.deepEqual(
    plans[0].marks.map((m) => m.through),
    [["shot2", "line2"]],
  );
  assert.match(plans[0].speech[0].text, /warmer/);
  // Pick up during the confirmation, then discard an unspoken target.
  await k.press("s");
  await state("plan");
  await shot("shot1").click({ force: true });
  await page.mouse.click(80, 140);
  await shot("shot3").click({ force: true });
  await page.locator('.strand[data-orbit="shot3"]').waitFor();
  await hold();
  await k.press("Enter");
  await k.up("s");
  await state("done");
  assert.equal(plans.length, 2);
  assert.deepEqual(
    plans[1].marks.map((m) => m.through),
    [["shot3"]],
  );
  await ended();
  // Blur and Escape cannot strand a hot mic or submit a plan.
  await k.press("s");
  await hold();
  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  await ready();
  await ended();
  await k.up("s");
  await state("plan");
  await k.press("s");
  await closed();
  await k.down("s");
  await k.press("Escape");
  await wait(350);
  await k.up("s");
  await closed();
  assert.equal(await requests(), 3);
  await page.evaluate(() => (window.defer = true));
  await k.down("s");
  await page.waitForFunction(() => !!window.allow);
  await k.up("s");
  await page.evaluate(() => window.allow());
  await page.waitForFunction(() => window.tracks.length === 4);
  await ended();
  await state("plan");
  assert.equal(await page.locator(".recording").count(), 0);
  await k.press("Escape");
  await page.evaluate(() => (window.deny = true));
  await k.down("s");
  await page.getByText(/Microphone unavailable/).waitFor();
  await k.up("s");
  await state("plan");
  assert.equal(await requests(), 5);
  await k.press("s");
  await closed();
  locked = true;
  await page.reload();
  await boardReady(page);
  await shot("line1").click();
  await k.down("s");
  await page.locator(".access").waitFor();
  await k.up("s");
  await page.locator(".access input").fill("s");
  await k.press("s");
  assert.equal(await page.locator(".access input").inputValue(), "ss");
  assert.equal(await requests(), 0);
  assert.equal(plans.length, 2);
  assert.deepEqual(errors, []);
  console.log(
    "Tap, hold, repeats, protected targets, blank release, immediate pickup, blur, permission and locked demo passed.",
  );
} finally {
  await browser.close();
}
