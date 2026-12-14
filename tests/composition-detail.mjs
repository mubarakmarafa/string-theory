// Zoom the real camera. Extra controls may fade but nothing can grow
// outside its card, steal a drag or move a clip under the playhead.
import assert from "node:assert/strict";
import { stringFlow } from "./string-flow.mjs";

const safari = process.env.BROWSER === "webkit";
const { browser, page, open, button, card, key, errors, snap } =
  await stringFlow({ safari });
const wide = card("asset1");
const save = wide.locator(".save-review");
const fold = wide.locator(".reel-fold");
const settings = wide.locator(".reel-settings");
const play = wide.locator(".reel-transport");
const tracks = page.locator(".composition-tracks");
const dial = page.getByRole("radiogroup", { name: "Level Of Detail" });
const mode = (name) => dial.getByRole("radio", { name });
const slider = (name) => page.getByRole("slider", { name, exact: true });
const opacity = (target) =>
  target.evaluate((el) => Number(getComputedStyle(el).opacity));
const waitForDetail = (alpha) =>
  page.waitForFunction((value) => {
    const el = document.querySelector(".reel-settings");
    return Math.abs(Number(getComputedStyle(el).opacity) - value) < 0.001;
  }, alpha);
async function zoomTo(percent) {
  await page.locator(".surface").evaluate((el, goal) => {
    const box = el.getBoundingClientRect();
    const now = Number(
      el
        .querySelector(".workspace-board")
        .style.getPropertyValue("--board-zoom"),
    );
    for (const type of ["gesturestart", "gesturechange", "gestureend"]) {
      const e = new Event(type, { bubbles: true, cancelable: true });
      Object.assign(e, {
        clientX: box.left + box.width / 2,
        clientY: box.top + box.height / 2,
        scale: type === "gesturestart" ? 1 : goal / now,
      });
      el.dispatchEvent(e);
    }
  }, percent / 100);
  await page.waitForFunction(
    (goal) =>
      Math.abs(
        Number(
          document
            .querySelector(".workspace-board")
            .style.getPropertyValue("--board-zoom"),
        ) - goal,
      ) < 0.0001,
    percent / 100,
  );
  await settle();
}
async function settle() {
  await page.locator(".reel").evaluateAll(async (films) => {
    const transitions = films
      .flatMap((el) => el.getAnimations({ subtree: true }))
      .filter((a) => a instanceof CSSTransition);
    await Promise.allSettled(transitions.map((a) => a.finished));
  });
}
async function contained() {
  const outside = await page.locator(".reel").evaluateAll((films) => {
    const errors = [];
    for (const film of films)
      for (const el of film.querySelectorAll(
        ".reel-header > *, .reel-transport, .preview-open",
      )) {
        const r = el.getBoundingClientRect();
        if (!r.width) continue;
        const box = el.parentElement.getBoundingClientRect();
        if (
          r.left < box.left - 0.1 ||
          r.top < box.top - 0.1 ||
          r.right > box.right + 0.1 ||
          r.bottom > box.bottom + 0.1
        )
          errors.push([
            film.getAttribute("aria-label"),
            el.outerHTML.slice(0, 80),
            r.toJSON(),
            box.toJSON(),
          ]);
      }
    return errors;
  });
  assert.deepEqual(outside, []);
}
try {
  page.setDefaultTimeout(8500);
  await open();
  await zoomTo(60);
  await contained();
  assert.equal(await opacity(save), 1);
  await zoomTo(44);
  await waitForDetail(0.5);
  await contained();
  assert.equal(await opacity(tracks.locator(".ct-length").first()), 0.5);
  await zoomTo(15);
  await contained();
  await zoomTo(36);
  await waitForDetail(0);
  await contained();
  for (const el of [
    fold,
    play,
    wide.locator("strong"),
    card("asset2").locator('[data-icon="Crop"]'),
  ])
    assert.equal(await opacity(el), 1);
  const bounds = await play.boundingBox();
  assert.ok(Math.abs(bounds.width - bounds.height) < 0.5);
  for (const el of [save, settings]) {
    assert.equal(await opacity(el), 0);
    assert.equal(
      await el.evaluate((e) => {
        const r = e.getBoundingClientRect();
        return !!document
          .elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
          ?.closest("button");
      }),
      false,
    );
  }
  await snap("composition-overview");

  // Tab makes the control visible as soon as it receives focus.
  const tab = safari ? "Alt+Tab" : "Tab";
  await wide.focus();
  await key(tab);
  assert.ok(await save.evaluate((el) => el.matches(":focus-visible")));
  assert.equal(await opacity(save), 1);
  await key(tab);
  assert.ok(await settings.evaluate((el) => el.matches(":focus-visible")));
  assert.equal(await opacity(settings), 1);
  await play.click();
  await page.waitForFunction(
    () => Number(document.querySelector(".reel-screen").dataset.seconds) > 0.12,
  );
  await zoomTo(62);
  assert.match(await play.getAttribute("aria-label"), /^Pause /);
  await play.click();
  await zoomTo(36);
  const cue = await wide.locator(".reel-screen").getAttribute("data-seconds");
  const first = await card("shot1").boundingBox();
  await button("Tune").click();
  await button("Surface").click();
  assert.ok(await mode("On").isChecked());
  await mode("Off").click();
  await waitForDetail(1);
  await settle();
  await contained();
  assert.equal(await opacity(wide.locator(".reel-clock")), 1);
  assert.equal(
    await wide.locator(".reel-screen").getAttribute("data-seconds"),
    cue,
  );
  assert.deepEqual(await card("shot1").boundingBox(), first);
  await snap("composition-scale");
  await mode("On").click();
  await slider("Fade Below (%)").press("Home");
  await waitForDetail(1);
  await zoomTo(29);
  await waitForDetail(0.5);
  await slider("Fade Range (%)").press("Home");
  await waitForDetail(0);
  await button("Reset tuning").click();
  await button("Tune").click();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await zoomTo(60);
  assert.equal(await opacity(settings), 1);
  await zoomTo(35);
  assert.equal(await opacity(settings), 0);
  assert.deepEqual(errors, []);
  console.log(
    "Contained headers, adjustable detail, keyboard focus, playback and stable tracks passed.",
  );
} finally {
  await browser.close();
}
