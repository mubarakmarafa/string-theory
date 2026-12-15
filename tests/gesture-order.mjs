// A repeatable recording with no live captions. Clicks must survive
// before the first word reaches the board, even on a fast second tap.
import assert from "node:assert/strict";
import { stringFlow } from "./string-flow.mjs";
import { initialSurface } from "../src/surface.ts";
import { workingDay } from "../src/campaign.ts";
import { validScene } from "../server/scene.mjs";
import { author } from "../server/authoring.mjs";
import { readString } from "../server/agent.mjs";

async function rehearse(voice) {
  const { browser, page, studio, open, point, card, key, plans, snap, errors } =
    await stringFlow({ voice: true });
  const order = voice
    ? ["shot7", "shot5", "shot6"]
    : ["shot5", "shot6", "shot7", "shot8", "shot9"];
  const words = voice
    ? ["Add this one, ", "then this one, ", "then this one to the end."]
    : ["Let’s finish the commercial. Add these in this order."];
  studio.transcript = {
    text: words.join(""),
    words: words.map((text) => ({ text, start: 0 })),
  };
  studio.answer = (body) =>
    author(
      body,
      [{ name: "assemble", args: { destination: "asset1", ids: [] } }],
      [],
    );
  const read = () =>
    page.evaluate(() =>
      JSON.parse(localStorage.getItem("studio.workspace.recent")),
    );
  try {
    if (process.env.LIVE === "1") {
      await page.route("**/api/studio", async (route) => {
        const body = route.request().postDataJSON();
        if (body.action !== "direct") return route.fallback();
        plans.push(body);
        await route.continue();
      });
    }
    await open();
    await page.waitForTimeout(340);
    const before = initialSurface(workingDay());
    const names = order.map(
      (id) => before.home.board.shots.find((s) => s.id === id).name,
    );
    if (!voice) for (const [i, id] of order.entries()) await point(id, i > 0);
    await key("/");
    await page.locator(".voice.recording").waitFor();
    const began = Date.now();
    if (voice) {
      for (const [i, id] of order.entries()) {
        await point(id);
        await page.waitForTimeout(85);
        studio.transcript.words[i].start = (Date.now() - began) / 1000;
        await page.waitForTimeout(120);
      }
    } else await page.waitForTimeout(560);
    await snap(voice ? "three-clicks" : "five-picks");
    await key("/");
    await page
      .locator(".paper.done,.paper.review")
      .first()
      .waitFor({ timeout: 40000 });
    assert.ok(validScene(plans[0]));
    const gestures = readString(plans[0]);
    assert.deepEqual(gestures.order, order);
    if (voice)
      assert.deepEqual(
        gestures.speech[0].focus.map((f) => f.id),
        order,
      );
    await page.waitForTimeout(680);
    const after = await read();
    const section = after.home.board.sections.find((s) => s.kind === "shots");
    const shots = section.items.map(
      (id) => after.home.board.shots.find((s) => s.id === id).name,
    );
    const summary = await page
      .locator(".shelf-body")
      .first()
      .textContent({ timeout: 2000 })
      .catch(() => "");
    console.log({ order, shots, summary });
    assert.equal(shots.length, 4 + order.length);
    assert.deepEqual(shots.slice(4), names);
    for (const id of order) {
      assert.equal(await card(id).count(), 1);
      assert.deepEqual(after.home.layout[id], before.home.layout[id]);
    }
    if (!voice)
      assert.equal(
        after.home.board.assets.find((a) => a.id === "asset1").duration,
        30,
      );
    await snap(voice ? "three-clicks-result" : "finished-cut");
    assert.deepEqual(errors, []);
  } catch (e) {
    await snap("order-failure");
    throw e;
  } finally {
    await browser.close();
  }
}
await rehearse(false);
await rehearse(true);
