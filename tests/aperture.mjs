import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { boardReady } from "./board-ready.mjs";

const isWebKit = process.env.BROWSER === "webkit";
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
    const box = await dock.evaluate(async (el) => {
      const sheet = document.querySelector(".surface");
      await Promise.all(
        [...el.getAnimations(), ...sheet.getAnimations()].map(
          (a) => a.finished,
        ),
      );
      const { left, right, bottom, top, width, height } =
        el.getBoundingClientRect();
      const surface = sheet.getBoundingClientRect();
      const cx = (left + right) / 2,
        cy = (top + bottom) / 2;
      const paperAt = (x, y) =>
        document.elementsFromPoint(x, y).includes(sheet);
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
        punched: sheet.inert || (!paperAt(cx, cy) && paperAt(cx, bottom + 8)),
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
  await page.goto(process.env.STUDIO_URL || "http://127.0.0.1:5187");
  await boardReady(page);
  const rest = await check("rest");
  assert.equal(rest.width, rest.height);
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
  assert.ok(selection.width > pickup.width);
  await page.locator(".library-toggle").click();
  await page.waitForFunction(
    () => !document.documentElement.hasAttribute("data-drawer"),
  );
  await page.setViewportSize({ width: 920, height: 720 });
  await check("selected");
  await dock.locator(".ink").click();
  await check("drawing");
  await key("Escape");
  await check("marked");
  assert.equal(requests.length, 0);
  await dock.locator(".send").click();
  await check("working");
  assert.equal(requests.length, 1);
  assert.deepEqual(requests[0].marks[0].through, ["shot1"]);
  reply.resolve();
  await check("review");
  await dock.getByText("Pull back", { exact: true }).click();
  await check("marked");
  await dock.locator(".reel").click();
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
