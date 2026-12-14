// One real browser microphone stream with synthetic audio. Hold the replies
// at the server boundary and apply the normal writing tool to the live board.
import assert from "node:assert/strict";
import { author, readCatalog } from "../server/authoring.mjs";
import { stringFlow } from "./string-flow.mjs";

const { page, browser, open, key, errors, button, snap, card } =
  await stringFlow({ voice: true });
const notes = [
  ["The smile", "Hang on Jo’s smile for one more beat."],
  ["A second ending", "Try the laugh again over the last frame."],
  ["On the piano", "Bring in the piano just as the camera cuts."],
];
const requests = notes.map(() => Promise.withResolvers());
const responses = notes.map(() => Promise.withResolvers());
async function received(index) {
  const timer = setTimeout(
    () => requests[index].reject(new Error("Missing direction " + (index + 1))),
    8000,
  );
  try {
    return await requests[index].promise;
  } finally {
    clearTimeout(timer);
  }
}
const view = () =>
  page.locator(".workspace-board").evaluate((el) => el.style.transform);
const wait = (ms) => page.waitForTimeout(ms);
const summary = page.locator('.voice-progress [data-stage="applied"]');
const listening = page.locator(".voice.recording");
const signal = () =>
  page.evaluate(() =>
    document
      .getAnimations()
      .filter((a) => a.id === "saved-edit")
      .map((a) => a.effect.target.dataset.id),
  );

async function centered(id) {
  await page.waitForFunction(
    (id) => {
      const rect = (selector) =>
        document.querySelector(selector).getBoundingClientRect();
      const note = rect('.surface [data-id="' + id + '"]');
      const board = rect(".surface");
      const shelf = rect(".shelf-body");
      return (
        Math.abs(note.x + note.width / 2 - (board.left + board.right) / 2) <
          8 &&
        Math.abs(note.y + note.height / 2 - (board.top + shelf.top) / 2) < 8
      );
    },
    id,
    { timeout: 2000 },
  );
}

let transcribed = 0,
  submitted = 0;
try {
  await page.route("**/api/studio", async (route) => {
    const body = route.request().postDataJSON();
    if (body.action === "listen") {
      const text = notes[transcribed++]?.[1] ?? "";
      return route.fulfill({ json: { text, words: [{ text, start: 0.5 }] } });
    }
    if (body.action !== "direct") return route.fallback();
    const i = submitted++;
    const [name, text] = notes[i];
    requests[i].resolve(body);
    await responses[i].promise;
    const args = {
      kind: "note",
      id: null,
      name,
      text,
      voice: 0,
      include: false,
    };
    const json = author(
      body,
      [{ name: "write_card", args }],
      readCatalog(body),
    );
    return route.fulfill({ json });
  });
  await open();
  // Put the first addition completely to the left of the visible paper.
  await page.mouse.move(580, 320);
  const fit = await view();
  await page.mouse.wheel(1040, 0);
  await page.waitForFunction(
    (old) => document.querySelector(".workspace-board").style.transform !== old,
    fit,
  );
  await key("/");
  await listening.waitFor();
  await wait(1250);
  await key("Enter");
  await received(0);
  // The next stroke has started by the time the previous note arrives.
  await page.mouse.move(750, 310);
  await page.mouse.down();
  await page.mouse.move(881, 365, { steps: 5 });
  const during = await view();
  responses[0].resolve();
  await summary.waitFor();
  await wait(1850);
  assert.equal(await view(), during);
  assert.deepEqual(await signal(), []);
  const initial = await card("note4").boundingBox();
  assert.ok(initial.x + initial.width < 0);
  await page.mouse.up();
  await centered("note4");
  await listening.waitFor();
  assert.deepEqual(await signal(), ["note4"]);
  await snap("note-in-view");
  await wait(450);
  await page.mouse.wheel(-130, 0);
  await page.waitForFunction(
    () =>
      document
        .querySelector('.surface [data-id="note4"]')
        .getBoundingClientRect().x > 720,
  );
  const panned = await view();
  await wait(1910);
  assert.ok(await summary.isVisible(), "The check should outlast the ripple");
  assert.deepEqual(await signal(), []);
  assert.equal(await view(), panned);
  await summary.waitFor({ state: "detached", timeout: 3000 });
  await key("Escape");
  await page.locator(".dock.idle").waitFor();
  assert.equal(await view(), panned);

  // Save two more notes as fast as possible. Both must be on the board
  // while the first check is still up. Each reveal belongs to its own turn.
  await page.locator(".zoom button").nth(1).click();
  await page.mouse.move(690, 722);
  await key("/");
  await listening.waitFor();
  await wait(1250);
  await key("Enter");
  await received(1);
  await wait(1250);
  await key("Enter");
  responses[1].resolve();
  const second = await received(2);
  assert.equal(second.board.notes.at(-1).name, notes[1][0]);
  responses[2].resolve();
  await card("note6").waitFor();
  await centered("note5");
  assert.deepEqual(await signal(), ["note5"]);
  assert.equal(
    await summary.locator(".turn-update").textContent(),
    "Added note · " + notes[1][0],
  );
  await summary.filter({ hasText: notes[2][0] }).waitFor();
  await centered("note6");
  assert.deepEqual(await signal(), ["note6"]);
  await listening.waitFor();
  await key("Escape");
  await button("Undo").click();
  assert.equal(await card("note6").count(), 0);
  assert.deepEqual(await signal(), []);
  await button("Redo").click();
  await card("note6").waitFor();
  assert.deepEqual(await signal(), []);
  assert.equal(submitted, 3);
  assert.deepEqual(errors, []);
  console.log(
    "An offscreen note waited for the stroke, the check stayed legible, the hand could pan, and two quick writes got separate cues.",
  );
} catch (error) {
  await snap("follow-additions-error");
  throw error;
} finally {
  for (const gate of responses) gate.resolve();
  await browser.close();
}
