import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium, webkit } from "playwright";
import { workspaceReady } from "./board-ready.mjs";

const browser =
  process.env.BROWSER === "webkit"
    ? await webkit.launch()
    : await chromium.launch({ channel: "chromium" });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.setDefaultTimeout(16000);
const problems = [];
page.on("pageerror", (e) => problems.push(e.message));
page.on("response", (r) => {
  if (r.status() >= 400) problems.push([new URL(r.url()).pathname, r.status()]);
});
const button = (name, root = page) =>
  root.getByRole("button", { name, exact: true });
const card = (id) => page.locator('.surface [data-id="' + id + '"]');
const key = (k) => page.keyboard.press(k);
const dialog = page.getByRole("dialog");
const edit = async (id) => {
  await card(id).click();
  await key("Meta+i");
  await dialog.waitFor();
};
const saved = () =>
  page.evaluate(() =>
    JSON.parse(localStorage.getItem("studio.workspace.recent")),
  );
const tracks = page.locator(".composition-tracks");
const transport = (id) => card(id).locator(".reel-transport");
const tune = async (name) => {
  await button("Tune").click();
  const group = button("Workspace", page.locator(".dialkit-root"));
  assert.equal(await group.getAttribute("aria-expanded"), "false");
  await group.click();
  await button(name).click();
};
const snap = async (name) => {
  if (!process.env.EVIDENCE) return;
  mkdirSync(process.env.EVIDENCE, { recursive: true });
  await page.mouse.move(10, 170);
  await page.waitForTimeout(650);
  await page.screenshot({ path: process.env.EVIDENCE + "/" + name + ".png" });
};
try {
  await page.route("**/api/studio", (r) => {
    const action = r.request().postDataJSON().action;
    if (action === "status") return r.fulfill({ json: { access: "locked" } });
    problems.push(action);
    return r.abort();
  });
  // Use the browser's own decode and audio clocks. Record the start times of
  // sources scheduled by the mix, so a second cue cannot replace the music.
  await page.addInitScript(() => {
    window.cues = [];
    window.takes = [];
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (when, ...args) {
      window.cues.push([when, this.buffer?.duration]);
      return start.call(this, when, ...args);
    };
    const play = HTMLAudioElement.prototype.play;
    HTMLAudioElement.prototype.play = function () {
      if (this.src) window.takes.push(new URL(this.src).pathname);
      return play.call(this);
    };
  });
  await page.goto(process.env.STUDIO_URL || "http://127.0.0.1:5187", {
    timeout: 60000,
  });
  await workspaceReady(page);
  const title = page.locator(".project-title");
  assert.equal(await title.textContent(), "Alder Ring");
  await tracks.waitFor();
  assert.equal(
    await tracks.locator('[data-track-kind="shots"] [data-id]').count(),
    4,
  );
  assert.equal(
    await tracks.locator('[data-track-kind="voice"] [data-id]').count(),
    2,
  );
  assert.match(await card("note1").innerText(), /linger on Jo/i);
  assert.match(await card("note3").innerText(), /Daisy Bell/);
  assert.equal(await card("asset3").count(), 0);
  const version = card("asset2");
  assert.match(
    await version.getAttribute("aria-description"),
    /Linked version/,
  );
  const header = version.locator(".reel-header");
  assert.ok(await header.locator('[data-icon="Crop"]').isVisible());
  assert.equal((await header.innerText()).match(/9:16/g)?.length, 1);
  await snap("sisters-board");
  const strip = page.locator(".swap-strip");
  await edit("shot5");
  assert.equal(await strip.count(), 0);
  assert.equal(await page.locator(".clip-uses").count(), 0);
  await snap("loose-clip");
  await key("Escape");
  await dialog.waitFor({ state: "detached" });
  await key("Escape");
  await edit("shot1");
  await strip.waitFor();
  await snap("timeline-clip");
  await page.waitForFunction(() => {
    const r = document.querySelector(".swap-strip")?.getBoundingClientRect();
    if (!r?.width) return false;
    const items = [...document.querySelectorAll(".swap-strip .swap")].map(
      (item) => item.getBoundingClientRect(),
    );
    const fullyVisible = items.filter(
      (b) => b.left >= r.left && b.right <= r.right,
    );
    return (
      fullyVisible.length >= 4 &&
      !items.some((b) => b.left < r.right - 1 && b.right > r.right + 1)
    );
  });
  await page.keyboard.press("Escape");
  await strip.waitFor({ state: "detached" });
  await page.keyboard.press("Escape");
  const playAll = button("Play Ten more minutes");
  await playAll.hover();
  // Even over a white frame the hover state must separate the icon and
  // clock from their backing. Allow the theme and opacity to vary.
  await page.waitForFunction(() => {
    const pill = document.querySelector(".reel[data-expanded] .reel-transport");
    if (!pill?.matches(":hover")) return false;
    const css = getComputedStyle(pill);
    const rgb = (s) => s.match(/[\d.]+/g).map(Number);
    const [r, g, b, a = 1] = rgb(css.backgroundColor);
    const foreground = rgb(css.color);
    return [r, g, b].every(
      (value, i) => foreground[i] - (value * a + 255 * (1 - a)) > 120,
    );
  });
  await playAll.click();
  for (const id of [15, 6, 16, 8]) {
    await page.waitForFunction((i) => {
      const v = document.querySelector(
        '[data-ref="film"] video[data-clip="/clip-' + i + '.webm"]',
      );
      return v?.readyState >= 2 && !v.paused && v.currentTime > 1.6;
    }, id);
  }
  await button("Play Ten more minutes").waitFor();
  const { cues, takes } = await page.evaluate(() => ({
    cues: window.cues,
    takes: window.takes,
  }));
  assert.deepEqual(takes, ["/take-2-8.mp3", "/take-0-9.mp3"]);
  const ordered = cues
    .filter(([at]) => Number.isFinite(at))
    .sort((a, b) => a[0] - b[0]);
  assert.equal(ordered.length, 3);
  assert.deepEqual(
    ordered.map(([at]) => Math.round((at - ordered[0][0]) * 100) / 100),
    [0, 4.72, 6.84],
  );
  assert.ok(
    ordered[0][1] >= 29.9 &&
      ordered[1][1] > 0.28 &&
      ordered[1][1] < 0.4 &&
      ordered[2][1] > 3.4 &&
      ordered[2][1] < 3.6,
  );
  // Watch the whole transition. The outer frame once stepped sideways
  // for a few frames even though its resting positions matched.
  await page.evaluate(() => {
    const film = document
      .querySelector('.reel-face[data-ref="film"]')
      .closest(".reel");
    const positions = [];
    function measure() {
      const { left, top, width, height } = film.getBoundingClientRect();
      positions.push([left + width / 2, top + height / 2]);
      frame = requestAnimationFrame(measure);
    }
    let frame;
    measure();
    window.finishFold = () => {
      cancelAnimationFrame(frame);
      return positions;
    };
  });
  await button("Collapse Ten more minutes").click();
  await tracks.waitFor({ state: "hidden" });
  assert.equal(await page.locator(".track-face [data-id]").count(), 0);
  await page.locator(".track-face").waitFor({ state: "detached" });
  const centres = await page.evaluate(() => window.finishFold());
  for (const [x, y] of centres) {
    assert.ok(
      Math.abs(x - centres[0][0]) <= 1 && Math.abs(y - centres[0][1]) <= 1,
      "Folding moves the edge but keeps the centre in place",
    );
  }

  // The other treatment starts in Assets. Bring it onto the sheet while
  // the main composition is folded so it stays an independent preview.
  await button("Assets").click();
  await button("Link Stay for dinner").click();
  await card("asset3").waitFor();
  await button("Assets").click();
  await page.waitForFunction(() => !document.documentElement.dataset.drawer);
  assert.equal(await card("asset3").getAttribute("data-ref"), "feed");
  assert.equal(await card("asset2").getAttribute("data-format"), "9:16");
  for (const id of ["asset2", "asset3"]) {
    const play = transport(id);
    await play.click();
    await page.waitForFunction((id) => {
      const el = document.querySelector('[data-id="' + id + '"] video');
      return el?.readyState >= 2 && !el.paused && el.currentTime > 1.6;
    }, id);
    await play.click();
    assert.equal(await tracks.count(), 0);
  }
  console.log(
    "Four pictures, both voices, music and two timed sounds. Both alternate edits play independently.",
  );
  await button("Expand Ten more minutes").click();
  await tracks.waitFor();
  assert.equal(await title.textContent(), "Alder Ring");
  await snap("sisters-rough");
  await edit("line1");
  const delay = dialog.getByLabel("Delay (seconds)");
  assert.equal(await delay.inputValue(), "0.5");
  await delay.fill("0.9");
  await dialog.getByText(/Only 2.85s available.*Delay to 0.65s/).waitFor();
  await snap("sisters-too-late");
  await delay.fill("0.35");
  await dialog.getByText(/recording takes 3.095s/).waitFor();
  await dialog.getByText(/Starts at 0.35s/).waitFor();
  await snap("sisters-pause");
  await button("Done", dialog).click();
  await dialog.waitFor({ state: "detached" });
  assert.equal((await saved()).film.board.shots[0].voiceDelay, 0.35);
  await key("Meta+z");
  await page.waitForFunction(
    () =>
      JSON.parse(localStorage.getItem("studio.workspace.recent")).film.board
        .shots[0].voiceDelay === 0.5,
  );
  console.log(
    "Delayed the entrance without trimming the line, then restored the original pause.",
  );
  await edit("graphic1");
  await button("Add to Graphics", dialog).waitFor();
  await snap("sisters-wordmark");
  await button("Add to Graphics", dialog).click();
  await button("Done", dialog).click();
  await dialog.waitFor({ state: "detached" });
  const layered = (await saved()).film.board;
  const layers = layered.sections.find((s) => s.kind === "graphics").items;
  assert.equal(layers.length, 1);
  assert.equal(layered.instances[layers[0]], "graphic1");
  assert.equal(await card("graphic1").count(), 1);
  await edit("graphic2");
  await button("Over Press and hold", dialog).click();
  await button("Add to Graphics", dialog).click();
  await button("Done", dialog).click();
  await dialog.waitFor({ state: "detached" });
  const studio = await saved();
  assert.deepEqual(studio.film.board.graphics[1].over, ["shot2"]);
  assert.equal(
    studio.film.board.instances[studio.film.board.graphics[1].id],
    "graphic2",
  );
  assert.deepEqual(
    studio.home.board.graphics.find((g) => g.id === "graphic2").over,
    [],
  );
  await edit("music3");
  await dialog.getByLabel("Start at (seconds)").fill("7.05");
  await button("Play cue alone", dialog).click();
  await page.waitForFunction(() =>
    document.querySelector(".cue-wave .mix-now"),
  );
  await button("Done", dialog).click();
  await dialog.waitFor({ state: "detached" });
  assert.equal((await saved()).film.board.music[2].at, 7.05);
  console.log(
    "Two loose layers entered Graphics, and an adjusted sound auditioned from its first frame.",
  );
  await tune("Reset to blank");
  await button("New composition").waitFor();
  assert.equal(await page.locator(".surface [data-id]").count(), 0);
  await snap("sisters-blank");
  await button("Add to board").click();
  const chooser = page.waitForEvent("filechooser");
  await button("Image").click();
  await (await chooser).setFiles(["public/clip-8.webp", "public/clip-5.webp"]);
  await card("shot2").waitFor();
  assert.equal(await page.locator(".surface .clip-toggle").count(), 0);
  const before = await saved();
  assert.equal(before.home.board.shots.length, 2);
  assert.doesNotMatch(JSON.stringify(before), /data:image|blob:/);
  await page.reload();
  await workspaceReady(page);
  await card("asset1").waitFor();
  assert.equal(await title.textContent(), "Alder Ring");
  await tune("Resume last edit");
  await card("shot2").locator('img[src^="blob:"]').waitFor();
  assert.equal(await page.locator(".surface [data-id]").count(), 2);
  await card("shot2")
    .locator("img")
    .evaluate((el) => el.decode());
  assert.deepEqual(await saved(), before);
  await tune("Open Sola");
  await page.locator('[data-ref="a1"]').waitFor();
  await tune("Restore Alder");
  await page.locator('[data-ref="film"]').waitFor();
  assert.deepEqual(problems, []);
  console.log(
    "Blank reset, multi-image import, fresh demo on reload, local image restore and switching examples passed without a live call.",
  );
} catch (error) {
  console.log("Browser errors", problems);
  await snap("sisters-failure");
  throw error;
} finally {
  await browser.close();
}
