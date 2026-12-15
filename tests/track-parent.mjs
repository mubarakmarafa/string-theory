// Keep both compositions open and give each one's first strip a different
// direction. A bare "shot1" would silently grade the wrong picture.
import assert from "node:assert/strict";
import { perform, readString } from "../server/agent.mjs";
import { validScene } from "../server/scene.mjs";
import { stringFlow } from "./string-flow.mjs";

const safari = process.env.BROWSER === "webkit";
const { browser, page, open, studio, plans, key, errors, button, snap } =
  await stringFlow({ safari, voice: !safari });
const wait = (ms = 560) => page.waitForTimeout(ms);
const tile = (id) => page.locator('[data-card="' + id + '"]');
const strip = (id, child = "shot1") =>
  tile(id)
    .locator('.ct-clip[data-clip="' + child + '"]')
    .first();
const current = () =>
  page.locator(".reel[data-current] .reel-face").getAttribute("data-id");
const storage = () =>
  page.evaluate(() =>
    JSON.parse(localStorage.getItem("studio.workspace.recent")),
  );
const warmth = (pages, film) =>
  pages[film].board.shots.find((s) => s.id === "shot1").look?.warmth;
const at = async (el) => {
  const rect = await el.boundingBox();
  return [rect.x + rect.width / 2, rect.y + rect.height / 2];
};
const main = "asset1",
  portrait = "asset2";
const text = "Make this a little warmer.";
async function ask(owner, child = "shot1") {
  const old = await current();
  assert.notEqual(owner, old);
  const clip = strip(owner, child);
  const coords = await at(clip);
  assert.equal(await clip.getAttribute("data-strip"), owner + "/" + child);
  await page.mouse.move(104, 145);
  await key("/");
  await page
    .locator(safari ? ".paper.plan" : ".dock.plan .recording")
    .waitFor();
  await page.mouse.move(...coords);
  await wait(635);
  assert.equal(await current(), old);
  assert.ok(await clip.evaluate((el) => el.hasAttribute("data-hover")));
  if (safari) await page.keyboard.type(studio.transcript.text);
  await snap("point-" + owner + "-" + child);
  await key(safari ? "Enter" : "/");
  await page.locator(".dock.done, .dock.review").first().waitFor();
  const plan = plans.at(-1);
  assert.ok(validScene(plan));
  assert.equal(plan.expanded, owner);
  assert.equal(plan.otherStrips, undefined);
  const { marks, speech } = readString(plan);
  const picked = marks.find((m) => m.kind === "hover")?.objects[0];
  assert.equal(picked?.id, child);
  assert.equal(picked.name, await clip.getAttribute("aria-label"));
  assert.deepEqual(picked.parent, {
    id: owner,
    name: plan.board.assets.find((a) => a.id === owner).name,
    track: child === "shot1" ? "shots" : "voice",
  });
  assert.deepEqual(speech[0].focus[0].parent, picked.parent);
  assert.equal(await current(), owner);
  assert.equal(await page.locator(".reel .composition-tracks").count(), 2);
  await snap("result-" + owner + "-" + child);
  await key("Escape");
  await page.locator(".dock.idle").waitFor();
  await key("f");
  await wait();
}
async function continuous() {
  // The second hover starts while the first transcript is outstanding.
  // Switching which timeline supplies "shot1" mustn't retarget the mic.
  const gate = Promise.withResolvers();
  let held = false;
  await page.route("**/api/studio", async (route) => {
    if (route.request().postDataJSON().action !== "listen" || held)
      return route.fallback();
    held = true;
    await gate.promise;
    return route.fallback();
  });
  const start = plans.length;
  await page.mouse.move(104, 145);
  await key("/");
  await page.locator(".dock.plan .recording").waitFor();
  await page.mouse.move(...(await at(strip(portrait))));
  await wait(640);
  await key("Enter");
  await page.mouse.move(...(await at(strip(main))));
  await wait(660);
  gate.resolve();
  assert.ok(held);
  await tile(portrait).locator(".reel[data-current]").waitFor();
  await wait(350);
  // Leave the pointer still through the next handoff.
  await key("Enter");
  await tile(main).locator(".reel[data-current]").waitFor();
  await wait(680);
  await key("/");
  await page.locator(".dock.done, .dock.review").first().waitFor();
  const sent = plans.slice(start);
  assert.equal(sent.length, 3);
  for (const [i, owner] of [portrait, main, main].entries()) {
    const plan = sent[i];
    assert.ok(validScene(plan));
    assert.equal(plan.expanded, owner);
    const { marks, speech } = readString(plan);
    assert.deepEqual(
      marks.map((m) => m.objects[0].parent.id),
      [owner],
    );
    assert.deepEqual(
      speech[0].focus.map((o) => o.parent.id),
      [owner],
    );
  }
}
try {
  studio.transcript = { text, words: [{ start: 0.25, text }] };
  studio.answer = (body) =>
    perform(body, [
      {
        name: "grade",
        args: {
          shot: "shot1",
          name: "Warmth",
          controls: [
            { key: "warmth", value: body.expanded === main ? 17 : 23 },
          ],
        },
      },
    ]);
  await open();
  await wait();
  await tile(portrait).locator(".reel-header strong").dblclick();
  await wait();
  await key("Escape");
  await key("f");
  await wait();
  const initial = await storage();
  await ask(main);
  const first = await storage();
  assert.equal(warmth(first, "film"), 17);
  assert.deepEqual(first.vertical.board, initial.vertical.board);
  assert.deepEqual(first.home.layout, initial.home.layout);
  await ask(portrait);
  const second = await storage();
  assert.equal(warmth(second, "vertical"), 23);
  assert.deepEqual(second.film.board, first.film.board);
  assert.deepEqual(second.home.layout, first.home.layout);
  await button("Undo").click();
  await wait();
  assert.equal(warmth(await storage(), "vertical"), undefined);
  assert.equal(warmth(await storage(), "film"), 17);
  await button("Redo").click();
  await wait();
  assert.equal(warmth(await storage(), "vertical"), 23);
  await key("f");
  await wait();
  const question = "What is this?";
  studio.transcript = {
    text: question,
    words: [{ start: 0.25, text: question }],
  };
  studio.answer = (body) => ({
    board: body.board,
    answer: true,
    changed: [],
    report: "I found that strip.",
  });
  await ask(main, "line1");
  assert.equal(plans.length, 3);
  if (!safari) await continuous();
  assert.deepEqual(errors, []);
  console.log(
    "Each pointed strip kept its film through playback context, editing and undo.",
  );
} catch (e) {
  await snap("failure");
  console.error(
    errors,
    plans.map((p) => [p.expanded, p.marks.map((m) => m.through)]),
  );
  throw e;
} finally {
  await browser.close();
}
