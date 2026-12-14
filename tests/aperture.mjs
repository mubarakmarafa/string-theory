import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { boardReady, solaURL } from "./board-ready.mjs";

const isWebKit = process.env.BROWSER === "webkit";
const measure = process.env.MEASURE_MOTION === "1";
const browser = isWebKit
  ? await webkit.launch()
  : await chromium.launch({ channel: "chromium" });
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  page.setDefaultTimeout(8000);
  const requests = [],
    errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  // Hold the response until the working state has settled. The mock lets
  // us repeat the same correction without invoking the agent or a voice.
  const reply = Promise.withResolvers();
  await page.route("**/api/studio", async (route) => {
    const request = route.request().postDataJSON();
    switch (request.action) {
      case "status":
        return route.fulfill({ json: { access: "open" } });
      case "speak":
        return route.fulfill({
          path: "public/take-0-0.mp3",
          contentType: "audio/mpeg",
        });
      case "direct":
        requests.push(request);
        await reply.promise;
        return route.fulfill({
          json: {
            board: request.board,
            changed: ["shot1"],
            review: true,
            report:
              "Did you want the read to start on this shot or carry over from the first shot?",
          },
        });
      default:
        return route.abort();
    }
  });
  const key = (key) => page.keyboard.press(key);
  const dock = page.locator(".dock");
  const card = (id) => page.locator('[data-id="' + id + '"]');
  async function check(state) {
    await page.locator('.dock[data-state="' + state + '"]').waitFor();
    // A slow frame can postpone the start of a CSS transition. Wait for
    // the actual outline to reach its controls before testing hit targets.
    await page.waitForFunction(() => {
      const el = document.querySelector(".dock");
      const body = el.querySelector(".shelf-body");
      const sheet = document.querySelector(".surface");
      return (
        Math.abs(el.offsetWidth - body.offsetWidth) <= 1 &&
        Math.abs(el.offsetHeight - body.offsetHeight) <= 1 &&
        !el.getAnimations().length &&
        !sheet.getAnimations().length
      );
    });
    const box = await dock.evaluate((el) => {
      const sheet = document.querySelector(".surface");
      const { left, right, bottom, top, width, height } =
        el.getBoundingClientRect();
      const surface = sheet.getBoundingClientRect();
      const cx = (left + right) / 2,
        cy = (top + bottom) / 2;
      const covered = [...el.querySelectorAll("button")].filter((button) => {
        const rect = button.getBoundingClientRect();
        return (
          rect.left < left - 1 ||
          rect.right > right + 1 ||
          rect.top < top - 1 ||
          rect.bottom > bottom + 1 ||
          !button.contains(
            document.elementFromPoint(
              rect.left + rect.width / 2,
              rect.top + rect.height / 2,
            ),
          )
        );
      });
      return {
        width,
        height,
        centre: cx - (surface.left + surface.right) / 2,
        gap: surface.bottom - bottom,
        // In planning mode the whole sheet is inert to pointer events.
        punched: !el.contains(document.elementFromPoint(cx, bottom + 8)),
        covered: covered.map((button) => button.title || button.innerText),
      };
    });
    assert.ok(
      Math.abs(box.centre) < 1,
      state + " drifted from the canvas centre",
    );
    assert.ok(
      box.gap >= 16 && box.punched,
      state + " lost the strip of canvas below the opening",
    );
    assert.deepEqual(box.covered, [], state + " has inaccessible controls");
    return box;
  }
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () =>
      Promise.reject(new Error("denied"));
  });
  await page.goto(solaURL);
  await boardReady(page);
  const rest = await check("rest");
  assert.ok(rest.width > rest.height);
  const mic = await dock.locator(".pull").boundingBox();
  assert.equal(mic.width, mic.height);
  const pull = dock.locator(".pull");
  await page.locator(".help").focus();
  // WebKit uses Option-Tab to include buttons in keyboard navigation.
  await key(isWebKit ? "Alt+Tab" : "Tab");
  assert.ok(
    await pull.evaluate((el) => getComputedStyle(el).outlineStyle !== "none"),
  );
  await key("Enter");
  const pickup = await check("pickup");
  assert.ok(pickup.width > rest.width);
  await key("Escape");
  await check("rest");
  await card("shot1").click();
  const selection = await check("selected");
  assert.ok(selection.width > rest.width);
  await page.locator(".library-toggle").click();
  await page.waitForFunction(
    () => !document.documentElement.hasAttribute("data-drawer"),
  );
  await page.setViewportSize({ width: 920, height: 720 });
  await check("selected");
  if (measure) {
    // A narrow sheet hides the cost of animating dots across the viewport.
    await page.setViewportSize({ width: 1728, height: 900 });
    await check("selected");
  }
  await pull.click();
  await check("marked");
  await dock.getByRole("button", { name: "Arrow", exact: true }).click();
  await check("drawing");
  assert.equal(requests.length, 0);
  await page.keyboard.type("How should the read start?");
  await check("writing");
  await dock.locator(".send").click();
  await check("working");
  assert.equal(requests.length, 1);
  assert.deepEqual(requests[0].marks[0].through, ["shot1"]);
  if (measure) {
    await page.locator(".field.lit .field-live").waitFor();
    await page.evaluate(() => {
      const samples = (window.framesByState = {});
      const dock = document.querySelector(".dock");
      function tick(t) {
        const state = dock.dataset.state;
        if (!["working", "review"].includes(state)) return;
        const frames = (samples[state] ??= []);
        frames.push([t, dock.offsetHeight]);
        requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
    });
    await page.waitForTimeout(650);
  }
  // The background can ease into place, but it needs the new dimensions
  // in the same commit as the reply, before the browser paints a frame.
  await dock.evaluate((el) => {
    const observer = new MutationObserver(() => {
      if (el.dataset.state !== "review") return;
      observer.disconnect();
      const body = el.querySelector(".shelf-body");
      window.reviewSize = {
        target: [parseFloat(el.style.width), parseFloat(el.style.height)],
        content: [body.offsetWidth, body.offsetHeight],
      };
    });
    observer.observe(el, { attributes: true, attributeFilter: ["data-state"] });
  });
  reply.resolve();
  await check("review");
  const size = await page.evaluate(() => window.reviewSize);
  assert.deepEqual(
    size.target,
    size.content,
    "The response should begin resizing immediately",
  );
  if (measure) {
    await page.waitForTimeout(300);
    const samples = await page.evaluate(() => window.framesByState);
    for (const state of ["working", "review"]) {
      const frames = samples[state];
      const gaps = frames.slice(1).map(([t], i) => t - frames[i][0]);
      const heights = new Set(frames.map(([, h]) => h));
      console.log(
        state,
        frames.length,
        "frames, longest gap",
        Math.round(Math.max(...gaps)),
        "ms,",
        heights.size,
        "heights",
      );
      if (state === "review")
        assert.ok(
          heights.size >= 3,
          "The opening should pass through intermediate heights.",
        );
    }
  }
  await dock.getByRole("button", { name: "Edit words", exact: true }).click();
  await check("writing");
  await dock.getByRole("button", { name: "Cancel" }).click();
  await check("rest");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await pull.click();
  await check("pickup");
  assert.equal(
    await dock.evaluate((el) =>
      parseFloat(getComputedStyle(el).transitionDuration),
    ),
    0,
  );
  await key("Escape");
  await check("rest");
  assert.deepEqual(errors, []);
  console.log(
    "The opening follows the sheet through selection, sending, correction and reduced motion.",
  );
} finally {
  await browser.close();
}
