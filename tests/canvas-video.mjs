import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { joinClips } from "../server/join.mjs";
import { boardReady } from "./board-ready.mjs";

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

  // Only the choice of edit and the spoken confirmation are fixtures.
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
      { first: "shot2", second: "shot3", target: null, offset: -0.5 },
    );
    assert.equal(result.created, "cut1");
    return route.fulfill({ json: result });
  });
  await page.goto(process.env.STUDIO_URL || "http://127.0.0.1:5187");
  await boardReady(page);
  assert.equal(await page.locator(".tile video").count(), 0);
  await card("shot2").click();
  await toggle("shot3").click({ modifiers: ["Shift"] });
  assert.equal(await page.locator(".tile video").count(), 0);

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
  await page.locator(".preview").click();
  await page.locator(".progress").waitFor();
  await stopped("shot2");
  await page.locator(".preview").click();
  await page.locator(".progress").waitFor({ state: "detached" });

  await card("shot2").click();
  await card("shot3").click({ modifiers: ["Shift"] });
  await page.keyboard.press("s");
  await page.keyboard.press("Enter");
  await card("cut1").waitFor();
  await page.locator(".paper").waitFor({ state: "hidden" });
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
  await card("cut1").dblclick();
  await page.locator("dialog[open] .cut-player").waitFor();
  await stopped("cut1");
  assert.deepEqual(errors, []);
  console.log(
    "Inline video, pause, resume, selection, voice and ad switching, cut, replay and inspection passed.",
  );
} finally {
  await browser.close();
}
