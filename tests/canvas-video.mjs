import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { joinClips } from "../server/join.mjs";
import { boardReady, solaURL } from "./board-ready.mjs";

const browser = await chromium.launch({ channel: "chromium" });
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const card = (id) => page.locator(`[data-id="${id}"]`);
  const tile = (id) => page.locator(`[data-card="${id}"]`);
  const toggle = (id) => tile(id).locator(".clip-toggle");
  const selected = () =>
    page
      .locator('[data-id][aria-pressed="true"]')
      .evaluateAll((nodes) => nodes.map((node) => node.dataset.id));
  async function snap(name) {
    if (!process.env.SCREENSHOTS) return;
    mkdirSync(process.env.SCREENSHOTS, { recursive: true });
    await page.mouse.move(70, 100);
    await page.screenshot({
      path: process.env.SCREENSHOTS + "/" + name + ".png",
    });
  }

  // Use the real video clock and wait for decoded frames, including on a cold load.
  async function frame(id, index = 0, after = 1.85) {
    const sample = await page.waitForFunction(
      ({ id, index, after }) => {
        const card = document.querySelector(`[data-card="${id}"]`);
        const video = card.querySelectorAll(".cut-picture video")[index];
        if (
          video &&
          !video.paused &&
          !video.seeking &&
          video.readyState >= 2 &&
          video.currentTime > after &&
          getComputedStyle(video.closest(".cut-picture")).opacity === "1"
        )
          return video.currentTime;
      },
      { id, index, after },
      { timeout: 20000 },
    );
    assert.match(await toggle(id).getAttribute("aria-label"), /^Pause /i);
    assert.equal(await page.locator("dialog[open]").count(), 0);
    return sample.jsonValue();
  }
  async function stopped(id) {
    await page.waitForFunction(
      (id) => {
        const card = document.querySelector(`[data-card="${id}"]`);
        return (
          !/^Pause /i.test(card.querySelector(".clip-toggle").ariaLabel) &&
          [...card.querySelectorAll(".cut-picture video")].every(
            (v) => v.paused,
          )
        );
      },
      id,
      { timeout: 12000 },
    );
  }

  // Only the choice of edit is a fixture. Typing keeps spoken replies off.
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
      { first: "shot2", second: "shot3", target: null, offset: -0.5 },
    );
    assert.equal(result.created, "cut1");
    return route.fulfill({ json: result });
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
  // A track plays in the composition. Move two shots and their paired reads
  // onto the canvas to audition each clip on its own card.
  const reel = page.locator('.reel[data-expanded="true"]');
  const transport = reel.locator(".reel-transport");
  for (const id of ["shot2", "shot3"]) {
    await reel.locator('[data-id="' + id + '"]').click();
    await page.getByRole("button", { name: "Move to canvas" }).click();
    await toggle(id).waitFor();
    await tile("line" + id.slice(4)).waitFor();
  }
  await page.keyboard.press("f");
  assert.equal(await page.locator(".tile:not(.reel-tile) video").count(), 0);
  await card("shot2").click();
  await toggle("shot3").click({ modifiers: ["Shift"] });
  assert.equal(await page.locator(".tile:not(.reel-tile) video").count(), 0);

  assert.deepEqual(await selected(), ["shot2", "shot3"]);
  assert.match(
    await toggle("shot2").getAttribute("aria-label"),
    /^Play .*First look/i,
  );
  await toggle("shot2").click();
  await frame("shot2", 0, 2.5);
  await snap("inline-shot");
  await toggle("shot2").click();
  await stopped("shot2");
  const video = tile("shot2").locator(".cut-picture video").first();
  const pausedAt = await video.evaluate((v) => v.currentTime);
  await page.waitForTimeout(350);
  assert.ok(
    Math.abs((await video.evaluate((v) => v.currentTime)) - pausedAt) < 0.1,
  );
  await toggle("shot2").click();
  const resumedAt = await frame("shot2");
  assert.ok(
    resumedAt >= pausedAt - 0.2 && resumedAt < pausedAt + 0.8,
    "Resume should keep the paused frame",
  );
  await toggle("shot3").click();
  await frame("shot3");
  await stopped("shot2");
  assert.deepEqual(await selected(), ["shot2", "shot3"]);

  await tile("line2").locator(".mini-play").click();
  await tile("line2").locator(".wave.playing").waitFor();
  await stopped("shot3");
  await toggle("shot2").click();
  await frame("shot2");
  assert.equal(await page.locator(".wave.playing").count(), 0);
  await transport.click();
  await reel.locator('.reel-transport[aria-label^="Pause "]').waitFor();
  await page.waitForFunction(
    () =>
      Number(
        document.querySelector(".ct-ruler")?.getAttribute("aria-valuenow"),
      ) > 0.15,
  );
  await stopped("shot2");
  await transport.click();
  await reel.locator('.reel-transport[aria-label^="Play "]').waitFor();
  await page.mouse.click(45, 130);

  await card("shot2").click();
  await card("shot3").click({ modifiers: ["Shift"] });
  await page.keyboard.press("/");
  await page.waitForFunction(() => !!window.letGo);
  await page.keyboard.press("j");
  await page.getByLabel("Write on the board").fill("Join these two clips.");
  await page.evaluate(() => window.letGo());
  await page.keyboard.press("Enter");
  await page.locator(".dock.done").waitFor();
  // Close the receipt immediately. The new card can start above the
  // viewport. Its glide must complete even when the panel is gone.
  await page.getByRole("button", { name: "Back to tools" }).click();
  await card("cut1").waitFor();
  await page.locator(".paper").waitFor({ state: "hidden" });
  await page.waitForFunction(
    () => {
      const cut = document
        .querySelector('[data-card="cut1"]')
        .getBoundingClientRect();
      const pane = document.querySelector(".surface").getBoundingClientRect();
      return cut.top > pane.top && cut.bottom < pane.bottom;
    },
    null,
    { timeout: 2000 },
  );
  assert.equal(
    await tile("cut1").locator(".clip-poster").getAttribute("src"),
    "/clip-1.webp",
  );
  await toggle("cut1").click();
  await frame("cut1", 0, 2.6);
  await snap("inline-cut");
  await frame("cut1", 1, 2.4);
  await snap("inline-cut-second");
  const box = await card("cut1").boundingBox();
  await page.mouse.move(box.x + 35, box.y + 35);
  await page.mouse.down();
  await page.mouse.move(box.x + 135, box.y + 35, { steps: 10 });
  await page.mouse.up();
  assert.ok((await card("cut1").boundingBox()).x > box.x + 60);
  await frame("cut1", 1, 2.8);
  await stopped("cut1");
  assert.equal(await tile("cut1").locator("video").count(), 0);
  assert.equal(await toggle("cut1").innerText(), "14s");
  assert.equal(
    await tile("cut1")
      .locator(".cut-picture")
      .evaluate((el) => getComputedStyle(el).opacity),
    "1",
  );
  await toggle("cut1").click();
  assert.ok((await frame("cut1")) < 3, "Replay should start on the first clip");
  // The little player is replaced in place. Keep a reference to its real
  // media elements so removing a button can't hide a second playback clock.
  const small = await tile("cut1").locator("video").elementHandles();
  assert.equal(small.length, 2);
  await card("cut1").dblclick();
  const expanded = tile("cut1").locator(".cut-player");
  await expanded.waitFor();
  for (const element of small)
    await page.waitForFunction(
      (v) => !v.isConnected && v.paused && !v.hasAttribute("src"),
      element,
    );
  await expanded.getByRole("button", { name: "Play cut" }).click();
  await page.waitForFunction(() => {
    const v = document.querySelector(".cut-player video");
    return v && !v.paused && v.readyState >= 2 && v.currentTime > 1.85;
  });
  const large = await expanded.locator("video").elementHandles();
  assert.equal(large.length, 2);
  await page.keyboard.press("Meta+i");
  await toggle("cut1").waitFor();
  for (const element of large)
    await page.waitForFunction(
      (v) => !v.isConnected && v.paused && !v.hasAttribute("src"),
      element,
    );
  await stopped("cut1");
  assert.deepEqual(errors, []);
  console.log(
    "Inline video, pause, resume, selection, voice and composition switching, cut, replay and inspection passed.",
  );
} finally {
  await browser.close();
}
