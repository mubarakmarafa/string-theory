import assert from "node:assert/strict";
import { chromium } from "playwright";
import { boardReady } from "./board-ready.mjs";
import { joinClips } from "../server/join.mjs";
import { timings } from "../src/model.ts";

const browser = await chromium.launch({ channel: "chromium" });
try {
  for (const i of [0, 2]) {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 900 },
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const first = "shot" + (i + 1),
      second = "shot" + (i + 2);
    const split = timings[i + 1] - timings[i],
      total = timings[i + 2] - timings[i];
    const early = i === 0;

    // Stub the decision and spoken confirmation. Both streams use the real clips.
    await page.route("**/api/studio", (route) => {
      const body = route.request().postDataJSON();
      if (body.action === "status")
        return route.fulfill({ json: { access: "open" } });
      if (body.action === "speak")
        return route.fulfill({
          path: "public/take-0-0.mp3",
          contentType: "audio/mpeg",
        });
      assert.equal(body.action, "direct");
      const result = joinClips(
        { ...body, layout: body.world ?? body.layout },
        { first, second, target: null, offset: early ? -1 : 1 },
      );
      assert.equal(result.created, "cut1");
      Object.assign(result.board.cuts[0], {
        volume: 0.8,
        fade: early ? 0 : 0.8,
      });
      return route.fulfill({ json: result });
    });

    // Observe gain on the audio clock, including the overlap around a late cut.
    await page.addInitScript(() => {
      window.gains = [];
      const createGain = AudioContext.prototype.createGain;
      AudioContext.prototype.createGain = function () {
        const gain = createGain.call(this);
        window.gains.push(gain);
        return gain;
      };
    });
    await page.goto(process.env.STUDIO_URL || "http://127.0.0.1:5187");
    await boardReady(page);
    await page.locator('[data-id="' + first + '"]').click();
    await page
      .locator('[data-id="' + second + '"]')
      .click({ modifiers: ["Shift"] });
    await page.keyboard.press("s");
    await page.keyboard.press("Enter");
    await page.locator('[data-id="cut1"]').waitFor();
    await page.locator(".paper").waitFor({ state: "hidden" });
    await page.locator('[data-id="cut1"]').dblclick();
    const player = page.locator(".cut-player");
    await player.getByLabel("Preview cut").click();
    const bar = player.getByLabel("Cut position");
    assert.equal(await bar.getAttribute("max"), String(total));

    async function verify(at, picture, left, right) {
      const sample = await page.waitForFunction(
        ({ at, split, picture }) => {
          const pos = document.querySelector(".cut-player input").valueAsNumber;
          if (pos < at || window.gains.length < 2) return;
          const video =
            document.querySelectorAll(".cut-picture video")[picture];
          const expected = pos + 1.5 - (picture ? split : 0);
          return {
            visible: getComputedStyle(video.parentElement).opacity,
            drift: Math.abs(video.currentTime - expected),
            volume: window.gains.slice(-2).map((g) => g.gain.value),
          };
        },
        { at, split, picture },
        { timeout: 20000 },
      );
      const { visible, drift, volume } = await sample.jsonValue();
      assert.equal(visible, "1");
      assert.ok(drift < 0.16, `Video drifted by ${drift}s`);
      const tolerance = left === right ? 0.18 : 0.04;
      assert.ok(
        Math.abs(volume[0] - left) < tolerance &&
          Math.abs(volume[1] - right) < tolerance,
        JSON.stringify(volume),
      );
    }
    await verify(split - 1.35, 0, 0.8, 0);
    if (early) {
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
      () => document.querySelector(".cut-picture video").currentTime === 1.5,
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
    await player.getByLabel("Play cut").click();
    await verify(0.2, 0, 0.8, 0);
    await page.keyboard.press("Escape");
    await player.waitFor({ state: "detached" });
    await page.waitForFunction(
      () => window.gains.at(-1).context.state === "closed",
    );
    assert.deepEqual(errors, []);
    await page.close();
    console.log(
      early
        ? "Early audio cut passed."
        : "Late audio cut and crossfade passed.",
    );
  }
} finally {
  await browser.close();
}
