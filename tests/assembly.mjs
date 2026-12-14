// Rehearse three deictic phrases with a repeatable microphone and the
// actual assembly tool. The timeline for a different film stays open.
import assert from "node:assert/strict";
import { author } from "../server/authoring.mjs";
import { stringFlow } from "./string-flow.mjs";
import { validScene } from "../server/scene.mjs";

const {
  browser,
  page,
  studio,
  plans,
  button,
  card,
  open,
  center,
  key,
  errors,
  snap,
} = await stringFlow({ voice: true });
const wait = (ms) => page.waitForTimeout(ms);
const surface = page.locator(".surface");
const target = card("asset3");
const read = () =>
  page.evaluate(() =>
    JSON.parse(localStorage.getItem("studio.workspace.recent")),
  );
const clips = ["shot7", "shot6"];
const words = ["Use this one, ", "then this one. ", "Put them in here."];
const transcript = {
  text: words.join(""),
  words: words.map((text) => ({ text, start: 0 })),
};
studio.transcript = transcript;
studio.answer = (body) =>
  author(
    body,
    [{ name: "assemble", args: { destination: "asset3", ids: clips } }],
    [],
  );

async function framed() {
  const bounds = await page.locator('[data-card="asset3"]').boundingBox();
  const pane = await surface.boundingBox();
  const summary = await page.locator(".dock .shelf-body").boundingBox();
  assert.ok(
    Math.abs(bounds.x + bounds.width / 2 - pane.x - pane.width / 2) < 8.1,
  );
  assert.ok(
    Math.abs(bounds.y + bounds.height / 2 - (pane.y + summary.y) / 2) < 8.1,
  );
  assert.ok(bounds.y + bounds.height < summary.y);
}
try {
  await open();
  await button("Add to board").click();
  await button("Composition").click();
  await page.getByRole("dialog").getByLabel("Name").fill("New clip");
  await button("Create empty").click();
  await page.locator('[data-id="asset3"][aria-pressed=true]').waitFor();
  await key("Escape");
  await surface.focus();
  await key("f");
  await wait(645);
  const before = await read();
  const ref = await target.getAttribute("data-ref");
  const old = await target.boundingBox();
  await page.mouse.move(...(await center(clips[0])));
  await key("/");
  await page.locator(".voice.recording").waitFor();
  const began = Date.now();
  for (const [i, id] of [...clips, "asset3"].entries()) {
    if (i) await page.mouse.move(...(await center(id)), { steps: 12 });
    await page.locator('.hint[data-targets="' + id + '"]').waitFor();
    await wait(520);
    transcript.words[i].start = (Date.now() - began) / 1000;
    await wait(360);
  }
  await key("/");
  await page.locator(".paper.done").waitFor();
  assert.equal(plans.length, 1);
  assert.ok(validScene(plans[0]));
  assert.deepEqual(
    plans[0].speech[0].focus.map((p) => p.id),
    [...clips, "asset3"],
  );
  await wait(625);
  await framed();
  assert.ok((await target.boundingBox()).y > old.y + 40);
  await snap("folded-result");
  const result = await read();
  assert.equal(result.home.surface.open, "asset1");
  assert.deepEqual(result.home.layout, before.home.layout);
  assert.deepEqual(result.film, before.film);
  assert.deepEqual(
    result[ref].board.shots.map((s) => s.name),
    ["Play it back", "After dark"],
  );
  assert.equal(await target.getAttribute("aria-expanded"), "false");
  for (const id of clips) await card(id).waitFor();

  // Changing the size of the sheet while the summary is up must also
  // respect the controls in the new layout.
  await page.setViewportSize({ width: 1280, height: 800 });
  await wait(670);
  await framed();
  await button("Back to tools").click();
  await button("Play New clip").click();
  await page.waitForFunction(
    () =>
      Number(
        document.querySelector('[data-id="asset3"] .reel-screen')?.dataset
          .seconds,
      ) > 2.5,
  );
  await button("Pause New clip").click();
  await button("Convo log").click();
  const entry = page.locator(".history-entry").last();
  assert.match(
    await entry.innerText(),
    /Added Play it back → After dark to New clip/,
  );
  await entry.getByRole("button", { name: "Undo this edit" }).click();
  await button("Play New clip").waitFor({ state: "hidden" });
  assert.deepEqual((await read())[ref], before[ref]);
  await button("Redo").click();
  await button("Play New clip").waitFor();
  await button("Close Convo log").click();
  await wait(620);
  await target.locator(".reel-header strong").click();
  await key("Space");
  await target.locator('[title="Collapse (Space)"]').waitFor();
  await wait(630);
  const shots = page
    .locator('[data-card="asset3"]')
    .locator('.composition-tracks [data-track-kind="shots"] .ct-clip');
  assert.deepEqual(
    await shots.evaluateAll((els) =>
      els.map((el) => el.getAttribute("aria-label")),
    ),
    ["Play it back", "After dark"],
  );
  await shots.first().click();
  const remove = page.locator(".dock .membership");
  assert.equal(await remove.innerText(), "Remove");
  await remove.click();
  await page.waitForFunction(
    () =>
      document.querySelectorAll(
        '[data-card="asset3"] [data-track-kind="shots"] .ct-clip',
      ).length === 1,
  );
  for (const id of clips) await card(id).waitFor();
  await button("Undo").click();
  assert.equal(await shots.count(), 2);
  assert.deepEqual(errors, []);
  console.log(
    "Three points, two shots and one folded edit. Framing, preview, Undo, Redo and Remove kept the originals.",
  );
} catch (e) {
  await snap("assembly-failure");
  throw e;
} finally {
  await browser.close();
}
