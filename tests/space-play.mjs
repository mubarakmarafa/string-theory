import assert from "node:assert/strict";
import { stringFlow } from "./string-flow.mjs";

const { browser, page, open, card, key, button, errors, snap } =
  await stringFlow({ safari: process.env.BROWSER === "webkit" });
const strip = card("shot2");
const film = card("asset1");
const screen = film.locator(".reel-screen");
const details = page.locator(".inline-card");
const advance = (selector, from) =>
  page.waitForFunction(
    ([selector, from]) =>
      Number(document.querySelector(selector)?.dataset.seconds) > from + 0.14,
    [selector, from],
  );
const seconds = async (el) => Number(await el.getAttribute("data-seconds"));
const time = (id) => `[data-id="${id}"] .reel-screen`;

try {
  await page.addInitScript(() => {
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      if (this instanceof HTMLAudioElement) window.lastSound = this;
      return play.call(this);
    };
  });
  await open();
  await page.waitForTimeout(360);
  await card("shot5").click();
  await key("Space");
  const selector = '[data-card="shot5"] .cut-frames';
  await advance(selector, 0);
  await key("Space");
  await button("Resume The hug").waitFor();
  const paused = await seconds(page.locator(selector));
  await page.waitForTimeout(220);
  assert.equal(await seconds(page.locator(selector)), paused);
  await key("Space");
  await advance(selector, paused);
  await key("Meta+i");
  await details.waitFor();
  await page.waitForTimeout(450);
  await key("Space");
  await details.getByRole("button", { name: "Pause The hug" }).waitFor();
  await key("Space");
  await details.getByRole("button", { name: "Resume The hug" }).waitFor();
  await key("Meta+i");
  await details.waitFor({ state: "detached" });
  await page.waitForTimeout(280);
  assert.equal(await card("shot5").getAttribute("aria-pressed"), "true");
  console.log(
    "A loose video and its expanded controls pause and resume without a fold.",
  );

  if (process.env.BROWSER !== "webkit") {
    // A parked pointer needn't be on the clip the keyboard reached.
    const onlyName = (id) =>
      page.waitForFunction((expected) => {
        const visible = Array.from(
          document.querySelectorAll(".ct-clip"),
        ).filter((el) => Number(getComputedStyle(el, "::after").opacity) > 0);
        return visible.length === 1 && visible[0].dataset.id === expected;
      }, id);
    await card("shot3").hover();
    await onlyName("shot3");
    await card("shot1").focus();
    await key("Tab");
    await onlyName("shot2");
    await card("shot4").hover();
    await onlyName("shot4");
    assert.ok(await strip.evaluate((el) => el === document.activeElement));
  }
  await strip.hover();
  await page.waitForFunction(
    () =>
      getComputedStyle(
        document.querySelector('.ct-clip[data-id="shot2"]'),
        "::after",
      ).opacity === "1",
  );
  await snap("strip-name");
  for (const id of ["shot2", "music2"]) {
    const item = card(id);
    await item.hover();
    await page.waitForFunction(
      (node) => getComputedStyle(node, "::after").opacity === "1",
      await item.elementHandle(),
    );
    const pill = await item.evaluate((node) => {
      const style = getComputedStyle(node, "::after");
      const duration = node.querySelector(".ct-length");
      return {
        name: style.content,
        expected: JSON.stringify(node.ariaLabel),
        center: [style.left, style.top].map(parseFloat),
        size: [node.offsetWidth / 2, node.offsetHeight / 2],
        quiet: !duration || getComputedStyle(duration).opacity === "0",
        matched:
          !duration ||
          ["color", "backgroundColor", "fontWeight"].every(
            (key) => style[key] === getComputedStyle(duration)[key],
          ),
      };
    });
    assert.equal(pill.name, pill.expected);
    assert.ok(pill.quiet);
    assert.ok(pill.matched);
    assert.ok(pill.center.every((n, i) => Math.abs(n - pill.size[i]) < 1));
  }
  await strip.click();
  await key("Space");
  await advance(time("asset1"), 3.75);
  await key("Space");
  const stopped = await seconds(screen);
  assert.ok(stopped > 3.75 && stopped < 7.25);
  await page.waitForTimeout(225);
  assert.equal(await seconds(screen), stopped);
  await key("Space");
  await advance(time("asset1"), stopped);
  await button("Play Ten more minutes").waitFor();
  assert.equal(await seconds(screen), 3.75);
  assert.equal(await details.count(), 0);
  await film.locator(".reel-header strong").click();
  await key("Space");
  await advance(time("asset1"), 3.75);
  await key("Space");
  const frame = await seconds(screen);
  await key("Control+i");
  await page.locator('[data-id="asset1"][aria-expanded=false]').waitFor();
  await page.waitForTimeout(330);
  await key("Space");
  await advance(time("asset1"), frame);
  await key("Space");
  assert.equal(await film.getAttribute("aria-expanded"), "false");
  await key("Meta+i");
  await strip.waitFor();
  await page.waitForTimeout(380);
  console.log(
    "The selected shot stopped at the next cut. The whole film kept its frame through a fold.",
  );

  await card("line4").click();
  await key("Space");
  await page.waitForFunction(
    () =>
      window.lastSound &&
      !window.lastSound.paused &&
      window.lastSound.currentTime > 0.32,
  );
  await key("Space");
  await page.waitForFunction(() => window.lastSound.paused);
  const at = await page.evaluate(() => window.lastSound.currentTime);
  await key("Space");
  await page.waitForFunction(() => !window.lastSound.paused);
  assert.ok(
    (await page.evaluate(() => window.lastSound.currentTime)) >= at - 0.04,
  );
  await key("Space");
  await card("music4").click();
  await key("Space");
  await button("Stop music4").waitFor();
  await key("Space");
  await button("Play music4").waitFor();
  await card("note1").click();
  await key("Space");
  assert.equal(await details.count(), 0);
  await key("Meta+i");
  await details.waitFor();
  const note = details.locator("textarea");
  await note.fill("A");
  await note.press("End");
  await note.press("Space");
  await note.press("b");
  await note.press("Meta+i");
  await details.waitFor({ state: "detached" });
  assert.match(await card("note1").innerText(), /A b/);
  await button("Undo").click();
  assert.deepEqual(errors, []);
  console.log(
    "A voice resumed from pause, a cue played alone and a note kept its spaces and edits.",
  );
} catch (error) {
  await snap("failed");
  throw error;
} finally {
  await browser.close();
}
