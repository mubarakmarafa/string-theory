import assert from "node:assert/strict";
import { chromium } from "playwright";
import { boardReady, solaURL } from "./board-ready.mjs";
import { joinClips } from "../server/join.mjs";
import { timings } from "../src/model.ts";

const browser = await chromium.launch({ channel: "chromium" });
try {
  for (const { i, trim } of [
    { i: 0 },
    { i: 2 },
    { i: 0, trim: { before: 1.5, after: 2.5, fadeIn: 1.5, fadeOut: 1.5 } },
  ]) {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 900 },
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const first = "shot" + (i + 1),
      second = "shot" + (i + 2);
    const full = timings[i + 1] - timings[i],
      split = trim?.before ?? full,
      start = full - split,
      total = split + (trim?.after ?? timings[i + 2] - timings[i + 1]);
    const early = i === 0;
    const offset = trim ? -0.3 : early ? -1 : 1;

    // Only the decision is stubbed. Both audio streams use the real clips.
    await page.route("**/api/studio", (route) => {
      const body = route.request().postDataJSON();
      if (body.action === "status")
        return route.fulfill({ json: { access: "open" } });
      if (body.action !== "direct") {
        errors.push("Unexpected request " + body.action);
        return route.abort();
      }
      assert.equal(body.written, true);
      const result = joinClips(
        { ...body, layout: body.world ?? body.layout },
        { first, second, target: null, offset },
      );
      assert.equal(result.created, "cut1");
      Object.assign(result.board.cuts[0], {
        volume: 0.8,
        fade: early && !trim ? 0 : 0.8,
        ...trim,
      });
      return route.fulfill({ json: result });
    });

    // Observe gain on the audio clock, including the overlap around a late cut.
    await page.addInitScript(() => {
      window.gains = [];
      // Seeking past the end of a source can skip creating it entirely.
      // An unused GainNode still reports its default value of 1.
      window.inputs = new WeakSet();
      const connect = AudioBufferSourceNode.prototype.connect;
      AudioBufferSourceNode.prototype.connect = function (target, ...args) {
        window.inputs.add(target);
        return connect.call(this, target, ...args);
      };
      const createGain = AudioContext.prototype.createGain;
      AudioContext.prototype.createGain = function () {
        const gain = createGain.call(this);
        window.gains.push(gain);
        return gain;
      };
    });
    await page.addInitScript(() => {
      // Keep permission unresolved until typing has taken over.
      navigator.mediaDevices.getUserMedia = () =>
        new Promise((resolve) => {
          window.letGo = () => resolve(new MediaStream());
        });
    });
    await page.goto(solaURL);
    await boardReady(page);
    await page.locator('[data-id="' + first + '"]').click();
    await page
      .locator('[data-id="' + second + '"]')
      .click({ modifiers: ["Shift"] });
    await page.keyboard.press("/");
    await page.waitForFunction(() => !!window.letGo);
    await page.keyboard.press("j");
    await page
      .getByLabel("Write on the board")
      .fill(
        "Join these clips with " +
          (early ? "an early" : "a late") +
          " audio cut.",
      );
    await page.evaluate(() => window.letGo());
    await page.keyboard.press("Enter");
    await page.locator(".dock.done").waitFor();
    await page.getByRole("button", { name: "Back to tools" }).click();
    await page.locator('[data-id="cut1"]').waitFor();
    await page.locator(".paper").waitFor({ state: "hidden" });
    await page.keyboard.press("f");
    const frames = page.locator(".cut-frames[data-seconds]");
    assert.equal(await frames.count(), 0);
    if (trim) {
      const toggle = page.locator('[data-card="cut1"] .clip-toggle');
      assert.equal(await toggle.innerText(), "4s");
      await page.locator('[data-id="cut1"]').click();
      await toggle.click();
      await verify(0.35, 0, 0.8, 0);
      await toggle.click();
      const paused = await frames.getAttribute("data-seconds");
      await page.waitForTimeout(150);
      assert.equal(await frames.getAttribute("data-seconds"), paused);
      await toggle.click();
      await verify(2.6, 1, 0, 0.8);
      // Beginning an instruction freezes the active preview on that frame.
      await page.evaluate(() => {
        window.letGo = undefined;
      });
      await page.keyboard.press("/");
      await page.waitForFunction(() => !!window.letGo);
      await page.locator('.clip-toggle[aria-label="Resume Cut 1"]').waitFor();
      const frozen = Number(await frames.getAttribute("data-seconds"));
      assert.ok(frozen >= 2.6 && frozen < total);
      await page.waitForTimeout(140);
      assert.equal(Number(await frames.getAttribute("data-seconds")), frozen);
      await page.keyboard.press("Escape");
      await page.evaluate(() => window.letGo());
    }
    await page.locator('[data-id="cut1"]').dblclick();
    const player = page.locator(".cut-player");
    await player.getByLabel("Preview cut").click();
    const bar = player.getByLabel("Cut position");
    assert.equal(await bar.getAttribute("max"), String(total));

    async function verify(at, picture, left, right) {
      const sample = await page.waitForFunction(
        ({ at, start, split, picture }) => {
          const frames = document.querySelector(".cut-frames[data-seconds]");
          const pos = Number(frames?.dataset.seconds);
          if (!(pos >= at) || window.gains.length < 3) return;
          const video = frames.querySelectorAll("video")[picture];
          const expected = pos + 1.5 + (picture ? -split : start);
          return {
            pos,
            visible: getComputedStyle(video.parentElement).opacity,
            drift: Math.abs(video.currentTime - expected),
            master: window.gains.at(-3).gain.value,
            volume: window.gains
              .slice(-2)
              .map((g) => (window.inputs.has(g) ? g.gain.value : 0)),
          };
        },
        { at, start, split, picture },
        { timeout: 20000 },
      );
      const { visible, drift, volume, master, pos } = await sample.jsonValue();
      assert.equal(visible, "1");
      assert.ok(drift < 0.16, `Video drifted by ${drift}s`);
      const level = trim
        ? Math.min(1, pos / trim.fadeIn, (total - pos) / trim.fadeOut)
        : 1;
      assert.ok(Math.abs(master - level) < 0.06, `Gain ${master} at ${pos}s`);
      const tolerance = left === right ? 0.18 : 0.04;
      assert.ok(
        Math.abs(volume[0] - left) < tolerance &&
          Math.abs(volume[1] - right) < tolerance,
        JSON.stringify(volume),
      );
    }
    await verify(trim ? 0.35 : split - 1.35, 0, 0.8, 0);
    if (trim) {
      // Halfway through the crossfade the master is still fading in.
      await verify(1.2, 0, 0.4, 0.4);
      // A restart in the gap between fades must stay at the chosen volume.
      await verify(1.85, 1, 0, 0.8);
      await player.getByLabel("Pause cut").click();
      await player.getByLabel("Play cut").click();
      await verify(2.15, 1, 0, 0.8);
    } else if (early) {
      await verify(split - 0.5, 0, 0, 0.8);
      // A live change puts the outgoing track back under the new picture.
      await page.getByRole("button", { name: "L-cut", exact: true }).click();
      await verify(split + 0.35, 1, 0.8, 0);
    } else {
      await verify(split + 0.25, 1, 0.8, 0);
      await verify(split + 1, 1, 0.4, 0.4);
    }
    await verify(split + 1.65, 1, 0, 0.8);
    await player.getByLabel("Pause cut").click();
    await bar.press("Home");
    await page.waitForFunction(
      (inPoint) =>
        document.querySelector(".cut-picture video").currentTime === inPoint,
      start + 1.5,
    );
    await bar.press("End");
    await page.waitForFunction(
      (value) =>
        Math.abs(
          document.querySelectorAll(".cut-picture video")[1].currentTime -
            value,
        ) < 0.02,
      total - split + 1.5,
    );
    if (trim) {
      // Resume from inside the outgoing master fade, then move the in point
      // while paused. The visible source frame should remain the same.
      await bar.press("PageDown");
      await bar.press("PageDown");
      await player.getByLabel("Play cut").click();
      await verify(3.35, 1, 0, 0.8);
      await player.getByLabel("Pause cut").click();
      const before = page.getByLabel("Before cut");
      const after = page.getByLabel("After cut");
      const previous = Number(await frames.getAttribute("data-seconds"));
      await before.press("PageUp");
      const extra = Number(await before.inputValue()) - split;
      assert.ok(extra > 0);
      await page.waitForFunction(
        (expected) => {
          const clip = document.querySelector(".cut-frames[data-seconds]");
          return Math.abs(Number(clip.dataset.seconds) - expected) < 0.001;
        },
        previous + extra,
        { timeout: 2500 },
      );
      await bar.press("Home");
      await before.press("Home");
      await after.press("Home");
      assert.equal(await bar.getAttribute("max"), "0.5");
      assert.equal(await page.getByLabel("Fade in").inputValue(), "0.25");
      assert.equal(await page.getByLabel("Fade out").inputValue(), "0.25");
      assert.equal(await frames.getAttribute("data-seconds"), "0");
      assert.match(await player.locator(".cut-time").innerText(), /0:00\.50/);
      const sound = page.getByLabel("Sound cut");
      const tick = player.locator(".sound-cut");
      await sound.press("Home");
      assert.equal(await tick.evaluate((el) => el.style.left), "0%");
      await sound.press("End");
      assert.equal(await tick.evaluate((el) => el.style.left), "100%");
    } else {
      await player.getByLabel("Play cut").click();
      await verify(0.2, 0, 0.8, 0);
    }
    await page.keyboard.press("Escape");
    await player.waitFor({ state: "detached" });
    await page.waitForFunction(
      () => window.gains.at(-1).context.state === "closed",
    );
    assert.deepEqual(errors, []);
    await page.close();
    console.log(
      trim
        ? "Trim, clip fades, seek, live timing and sound markers passed."
        : early
          ? "Early audio cut passed."
          : "Late audio cut and crossfade passed.",
    );
  }
} finally {
  await browser.close();
}
