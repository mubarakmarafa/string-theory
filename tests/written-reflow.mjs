// A real board with a repeatable director. Putting the edit through
// the same tools as a live turn also exercises membership and undo.
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { author } from "../server/authoring.mjs";
import { editGraphic } from "../server/graphics.mjs";
import { mixMusic } from "../server/media.mjs";
import { runPlan } from "../server/runtime.mjs";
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
const instance = async (id) => {
  const match = await page.evaluate((id) => {
    const { home } = JSON.parse(
      localStorage.getItem("studio.workspace.recent"),
    );
    return Object.keys(home.board.instances ?? {}).find(
      (key) => home.board.instances[key] === id,
    );
  }, id);
  assert.ok(match && match !== id, "Expected an instance of " + id);
  assert.equal(await card(id).count(), 1);
  return match;
};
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
const pad = page.locator(".handwriting-pad");
const button = (name) => page.getByRole("button", { name, exact: true });
const track = (id) =>
  page.locator('.composition-tracks [data-id="' + id + '"]');
const shots = page.locator(
  '.composition-tracks [data-track-kind="shots"] [data-id]',
);
const url = new URL(process.env.STUDIO_URL || "http://127.0.0.1:5187");
url.searchParams.delete("workspace");

async function direct(text, x, y) {
  await page.mouse.move(x, y);
  await key("/");
  await page.locator(".paper.plan").waitFor();
  await page.keyboard.type(text, { delay: 4 });
  assert.equal(await page.getByLabel("Write on the board").inputValue(), text);
  await pad.waitFor();
  const request = await pad.boundingBox();
  await key("Enter");
  await page.locator(".paper.done").waitFor();
  await pad.locator('[data-writer="agent"]').waitFor();
  // The result panel grows from the toolbar. Wait for the real layout to
  // settle before measuring, including any ResizeObserver corrections.
  await page.evaluate(async () => {
    await Promise.allSettled(
      document
        .querySelector(".dock")
        .getAnimations()
        .filter((a) => a.effect.getTiming().iterations === 1)
        .map((a) => a.finished),
    );
    await new Promise((done) =>
      requestAnimationFrame(() => requestAnimationFrame(done)),
    );
  });
  assert.equal(await pad.count(), 1);
  const { sheet, user, reply, pane, tools } = await page.evaluate(() => {
    const box = (s) =>
      document.querySelector(s).getBoundingClientRect().toJSON();
    return {
      sheet: box(".handwriting-pad"),
      user: box('[data-writer="user"]'),
      reply: box('[data-writer="agent"]'),
      pane: box(".surface"),
      tools: box(".dock"),
    };
  });
  const inside = (r, into) =>
    r.left >= into.left - 1 &&
    r.right <= into.right + 1 &&
    r.top >= into.top - 1 &&
    r.bottom <= into.bottom + 1;
  assert.ok(inside(sheet, pane));
  assert.ok(inside(user, sheet) && inside(reply, sheet));
  assert.ok(user.bottom < reply.top);
  assert.ok(Math.abs(sheet.x - request.x) < 2);
  assert.ok(
    sheet.bottom <= tools.top ||
      sheet.right <= tools.left ||
      sheet.left >= tools.right,
  );
  // The pad can be clear of the controls but still cover the finished edit.
  await page.waitForFunction(
    () => {
      const box = (s) => document.querySelector(s).getBoundingClientRect();
      const film = box('[data-card="asset1"]');
      const pad = box(".handwriting-pad");
      const surface = box(".surface");
      return (
        film.top >= surface.top &&
        film.left >= surface.left &&
        film.right <= surface.right &&
        film.bottom < box(".shelf-body").top &&
        (film.right < pad.left ||
          film.left > pad.right ||
          film.top > pad.bottom ||
          film.bottom < pad.top)
      );
    },
    null,
    { timeout: 2000 },
  );
  assert.equal(await page.getByText(/Microphone unavailable/).count(), 0);
  await button("Back to tools").click();
  await pad.waitFor({ state: "detached" });
  await page.locator(".paper").waitFor({ state: "detached" });
}

try {
  // Denying the mic must leave the pad available, without starting a call.
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "mediaDevices", {
      value: {
        getUserMedia: async () => {
          throw new DOMException("Unavailable", "NotAllowedError");
        },
      },
    });
  });
  await page.route("**/api/studio", async (r) => {
    const input = r.request().postDataJSON();
    if (input.action === "status")
      return r.fulfill({ json: { access: "open" } });
    if (input.action !== "direct" || !input.written) {
      issues.push(input.action);
      return r.abort();
    }
    if (input.marks.some((mark) => mark.through.includes("note1"))) {
      return r.fulfill({
        json: await runPlan(input, [
          { name: "trim_shot", args: { target: "shot3", duration: 3.75 } },
        ]),
      });
    }
    turn++;
    const json =
      turn === 1
        ? author(input, [place], [])
        : turn === 2
          ? mixMusic(input, { target: "music4", at: 21.2, volume: 0.48 })
          : editGraphic(input, {
              target: "graphic1",
              over: [
                input.board.sections
                  .find((s) => s.kind === "shots")
                  .items.at(-1),
              ],
              duration: 2.5,
              edge: "end",
              fade: 0.5,
            });
    return r.fulfill({ json });
  });
  // The runtime returns all the coordinates it saw. The open film and
  // loose cards must stay put when the only edit is a timing change.
  await page.goto(url.href);
  await workspaceReady(page);
  await track("shot3").waitFor();
  const positions = () =>
    page
      .locator("[data-card]")
      .evaluateAll((tiles) =>
        Object.fromEntries(
          tiles.map((el) => [
            el.dataset.card,
            [el.style.left, el.style.top, el.style.transform],
          ]),
        ),
      );
  const before = await positions();
  assert.ok(before.asset1[0] && before.shot6[2]);
  await card("note1").click();
  await track("shot3").click({ modifiers: ["Shift"] });
  await direct("Give Jo half a second more.", 715, 465);
  assert.match(
    await track("shot3").getAttribute("aria-description"),
    /0:07\.25 – 0:11 /,
  );
  assert.deepEqual(await positions(), before);
  for (const [width, height] of [
    [1440, 900],
    [1280, 800],
    [1152, 720],
  ]) {
    turn = 0;
    await page.setViewportSize({ width, height });
    await page.goto(url.href);
    await workspaceReady(page);
    await track("shot1").waitFor();
    assert.equal(await shots.count(), 4);
    const pane = await page.locator(".surface").boundingBox();
    await direct(
      "Finish with the loose shots in order. Sunday on the hug, Every day on Play it back, This bit 3.47s into Kitchen light.",
      Math.round(pane.x + 14),
      Math.round(pane.y + pane.height / 2),
    );
    assert.equal(await shots.count(), 9);
    for (const id of ["line3", "line4", "line5"])
      await track(await instance(id)).waitFor();
    await card("music4").click();
    await direct(
      "Bring this back at 21.2s, 48%",
      Math.round(0.65 * width),
      Math.round(0.54 * height),
    );
    const cue = await instance("music4");
    await track(cue).waitFor();
    await card("graphic1").click();
    await track(await instance("shot9")).click({ modifiers: ["Shift"] });
    await direct(
      "Fade this in over the last 2.5s",
      Math.round(0.65 * width),
      Math.round(0.77 * height),
    );
    const layer = await instance("graphic1");
    await track(layer).waitFor();
    await page.locator("#history-toggle").click();
    const edits = page.locator(".history-entry");
    await edits.nth(2).waitFor();
    assert.equal(await edits.count(), 3);
    for (const edit of await edits.all()) {
      assert.ok((await edit.locator(".history-action").count()) > 0);
    }
    await edits.last().getByRole("button", { name: "Undo this edit" }).click();
    await track(layer).waitFor({ state: "detached" });
    assert.ok(await card("graphic1").isVisible());
    assert.match(await edits.last().innerText(), /Undone/i);
    assert.equal(await shots.count(), 9);
    assert.ok(await track(cue).isVisible());
    assert.equal(turn, 3);
    assert.deepEqual(issues, []);
    console.log(
      width,
      "×",
      height,
      "kept the pad clear of controls, logged three edits and undid only the graphic.",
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
