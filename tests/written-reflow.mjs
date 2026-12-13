// A real board with a repeatable director. Putting the edit through
// the same tools as a live turn also exercises membership and undo.
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { author } from "../server/authoring.mjs";
import { editGraphic } from "../server/graphics.mjs";
import { mixMusic } from "../server/media.mjs";
import { workspaceReady } from "./board-ready.mjs";

const browser =
  process.env.BROWSER === "webkit"
    ? await webkit.launch()
    : await chromium.launch({ channel: "chromium" });
const page = await browser.newPage();
const issues = [];
page.setDefaultTimeout(12000);
page.on("pageerror", (e) => issues.push(e.message));
const key = (k) => page.keyboard.press(k);
const card = (id) => page.locator('.surface [data-id="' + id + '"]');
let turn = 0;
const place = {
  name: "place",
  args: {
    include: true,
    ids: [
      "shot5",
      "shot6",
      "shot7",
      "shot8",
      "shot9",
      "line3",
      "line4",
      "line5",
    ],
    reads: [
      { line: "line3", first: "shot5", through: "shot6", delay: 1.55 },
      { line: "line4", first: "shot7", through: "shot7", delay: 0.16 },
      { line: "line5", first: "shot8", through: null, delay: 3.47 },
    ],
  },
};
async function direct(text, x, y) {
  await page.mouse.move(x, y);
  await key("s");
  await page.locator(".paper.plan").waitFor();
  await page.keyboard.type(text, { delay: 4 });
  assert.equal(await page.getByLabel("Write on the board").inputValue(), text);
  await key("Enter");
  await page.locator(".paper").waitFor({ state: "detached" });
}
async function check(count) {
  const { covered, outside, notes, sections } = await page.evaluate(() => {
    const boxes = (s) =>
      Array.from(document.querySelectorAll(s), (el) =>
        el.getBoundingClientRect(),
      );
    const [pane] = boxes(".surface"),
      sections = boxes(".surface [data-section]");
    const notes = boxes(".handwriting-note"),
      cards = boxes(".surface [data-card], .surface .row-label");
    const inside = (r) =>
      r.left >= pane.left - 1 &&
      r.right <= pane.right + 1 &&
      r.top >= pane.top - 1 &&
      r.bottom <= pane.bottom + 1;
    const covered = [];
    notes.forEach((n, i) => {
      for (const other of [...cards, ...notes.slice(0, i)]) {
        if (
          n.left < other.right &&
          n.right > other.left &&
          n.top < other.bottom &&
          n.bottom > other.top
        )
          covered.push([n.toJSON(), other.toJSON()]);
      }
    });
    return {
      covered,
      outside: [...sections, ...notes]
        .filter((r) => !inside(r))
        .map((r) => r.toJSON()),
      notes: notes.length,
      sections: sections.length,
    };
  });
  assert.equal(notes, 2 * count);
  assert.equal(sections, count === 3 ? 4 : 3);
  assert.deepEqual(covered, []);
  assert.deepEqual(outside, []);
}
try {
  await page.route("**/api/studio", (r) => {
    const input = r.request().postDataJSON();
    if (input.action === "status")
      return r.fulfill({ json: { access: "open" } });
    if (input.action !== "direct" || !input.written) {
      issues.push(input.action);
      return r.abort();
    }
    turn++;
    const json =
      turn === 1
        ? author(input, [place], [])
        : turn === 2
          ? mixMusic(input, { target: "music4", at: 21.2, volume: 0.48 })
          : editGraphic(input, {
              target: "graphic1",
              over: ["shot9"],
              duration: 2.5,
              edge: "end",
              fade: 0.5,
            });
    return r.fulfill({ json });
  });
  for (const [width, height] of [
    [1440, 900],
    [1280, 800],
    [1152, 720],
  ]) {
    turn = 0;
    await page.setViewportSize({ width, height });
    await page.goto(process.env.STUDIO_URL || "http://127.0.0.1:5187");
    await workspaceReady(page);
    await card("asset1").dblclick();
    await page.locator("[data-section=shots]").waitFor();
    await page.waitForFunction(() => !document.documentElement.dataset.travel);
    await direct(
      "Finish with the loose shots in order. Sunday on the hug, Every day on Play it back, This bit 3.47s into Kitchen light.",
      Math.round(0.17 * width),
      Math.round(0.81 * height),
    );
    await check(1);
    await card("music4").click();
    await direct(
      "Bring this back at 21.2s, 48%",
      Math.round(0.65 * width),
      Math.round(0.54 * height),
    );
    await check(2);
    await card("graphic1").click();
    await card("shot9").click({ modifiers: ["Shift"] });
    await direct(
      "Fade this in over the last 2.5s",
      Math.round(0.65 * width),
      Math.round(0.77 * height),
    );
    await check(3);
    assert.equal(turn, 3);
    assert.deepEqual(issues, []);
    console.log(
      width,
      "×",
      height,
      "kept all sections, three exchanges and nine pictures clear.",
    );
  }
} catch (e) {
  if (process.env.EVIDENCE)
    await page.screenshot({
      path: process.env.EVIDENCE + "/reflow-failed.png",
    });
  throw e;
} finally {
  await browser.close();
}
