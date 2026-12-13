import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium, webkit } from "playwright";
import { boardReady, solaURL, workspaceReady } from "./board-ready.mjs";

// These journeys use only prepared media. A real microphone, unlocked
// studio or working external API would make the results less reproducible.
export async function stringFlow({
  voice = false,
  safari = false,
  scale = 1,
} = {}) {
  const browser = safari
    ? await webkit.launch()
    : await chromium.launch({
        channel: "chromium",
        args: voice
          ? [
              "--use-fake-device-for-media-stream",
              "--use-fake-ui-for-media-stream",
            ]
          : [],
      });
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: scale,
    ...(voice && { permissions: ["microphone"] }),
  });
  const errors = [];
  const actions = [];
  const plans = [];
  const studio = {
    transcript: { text: "Use these two." },
    answer: (body) => ({
      board: body.board,
      review: true,
      changed: [],
      report: "Which take?",
    }),
    call: false,
  };
  page.setDefaultTimeout(8000);
  page.setDefaultNavigationTimeout(60000);
  page.on("pageerror", (e) => errors.push(e.message));
  if (!voice)
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "mediaDevices", {
        value: {
          getUserMedia: async () => {
            throw new DOMException("Unavailable", "NotAllowedError");
          },
        },
      });
    });
  const callURL = "wss://example.invalid/voice";
  const scenes = [];
  if (voice)
    await page.routeWebSocket(callURL, (socket) => {
      socket.onMessage((data) => {
        const { type, session } = JSON.parse(data);
        if (type === "session.update") {
          const words = session.instructions;
          scenes.push(JSON.parse(words.slice(words.indexOf("{"))));
        }
      });
      socket.send(JSON.stringify({ type: "session.created" }));
    });
  async function route(r) {
    const body = r.request().postDataJSON();
    const { action } = body;
    actions.push(action);
    if (action === "status") return r.fulfill({ json: { access: "open" } });
    if (action === "direct") {
      plans.push(body);
      return r.fulfill({ json: studio.answer(body) });
    }
    if (voice && action === "captionSession")
      return r.fulfill({ status: 502, json: { error: "Offline" } });
    if (voice && action === "listen")
      return r.fulfill({ json: studio.transcript });
    if (voice && studio.call) {
      if (action === "voiceSession")
        return r.fulfill({ json: { url: callURL, secret: "test" } });
      if (action === "speak")
        return r.fulfill({
          path: "public/take-0-0.mp3",
          contentType: "audio/mpeg",
        });
    }
    errors.push("Unexpected studio action " + action);
    return r.abort();
  }
  await page.route("**/api/studio", route);
  async function open(demo = "alder") {
    const url = new URL(solaURL);
    if (demo !== "sola") url.searchParams.delete("workspace");
    await page.goto(url.href);
    if (demo === "sola") await boardReady(page);
    else {
      await workspaceReady(page);
      await page.locator('.composition-tracks [data-id="shot1"]').waitFor();
    }
  }
  const button = (name) => page.getByRole("button", { name, exact: true });
  const card = (id) => page.locator('.surface [data-id="' + id + '"]');
  const key = (k) => page.keyboard.press(k);
  const box = (id) => card(id).boundingBox();
  async function center(id) {
    const b = await box(id);
    return [b.x + b.width / 2, b.y + b.height / 2];
  }
  async function point(id, extend = false) {
    if (extend) await page.keyboard.down("Shift");
    await page.mouse.click(...(await center(id)));
    if (extend) await page.keyboard.up("Shift");
  }
  async function picked(...ids) {
    const selected = await page
      .locator('.surface [data-id][aria-pressed="true"]')
      .evaluateAll((els) => els.map((el) => el.dataset.id));
    assert.deepEqual(selected.sort(), ids.sort());
  }
  async function snap(name) {
    if (!process.env.SCREENSHOTS) return;
    mkdirSync(process.env.SCREENSHOTS, { recursive: true });
    await page.screenshot({
      path: process.env.SCREENSHOTS + "/" + name + ".png",
    });
  }
  return {
    browser,
    page,
    route,
    errors,
    actions,
    plans,
    studio,
    scenes,
    open,
    button,
    card,
    key,
    box,
    center,
    point,
    picked,
    snap,
  };
}
