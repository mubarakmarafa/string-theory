// A real workspace mutation with a controlled reply. The words settle in
// both surfaces while the model is still away. No microphone or API needed.
import assert from "node:assert/strict";
import { stringFlow } from "./string-flow.mjs";
import { author, readCatalog } from "../server/authoring.mjs";

const { page, browser, errors, open, key, button, point, card } =
  await stringFlow({ safari: process.env.BROWSER === "webkit" });
const pending = page.locator(".history-pending");
const receipt = page.locator(".receipt");
const log = page.locator(".history-list");
const request = "Could you put this logo here for the last two seconds?";
const summary = "Put this logo here for the last two seconds?";
const waiting = [];
const interrupted = [];
const followups = [];
const count = async (step) =>
  page.locator('.turn-signal[data-step="' + step + '"]').count();
const animating = () =>
  page.evaluate(() =>
    document
      .getAnimations()
      .filter((a) => a.id === "saved-edit")
      .map((a) => a.effect.target.dataset.id),
  );
const glowing = () =>
  page.locator('.turn-glow[data-engine="vgpu"]:visible').count();

try {
  await page.route("**/api/studio", async (route) => {
    const body = route.request().postDataJSON();
    if (body.action !== "direct") return route.fallback();
    if (body.history) {
      followups.push(body);
      return route.fulfill({
        json: {
          board: body.board,
          answer: true,
          report: "Two seconds.",
          changed: [],
        },
      });
    }
    const gate = Promise.withResolvers();
    waiting.push(gate);
    await gate.promise;
    if (interrupted.includes(gate)) return route.abort();
    const result = author(
      body,
      [
        {
          name: "overlay",
          args: {
            destination: "asset2",
            layers: [
              { source: "graphic1", edge: "end", duration: 2, x: 7, y: 8 },
            ],
          },
        },
      ],
      readCatalog(body),
    );
    return route.fulfill({ json: result });
  });
  await open();
  await button("Convo log").click();
  await page.waitForFunction(() => !document.documentElement.dataset.drawer);
  async function submit() {
    await page.locator(".surface").focus();
    await key("f");
    await page.waitForTimeout(590);
    await point("graphic1");
    await card("asset2")
      .locator(".reel-header strong")
      .click({ modifiers: ["Shift"] });
    await key("/");
    await page.locator(".paper.plan").waitFor();
    await page.keyboard.type(request);
    await key("Enter");
    await pending.waitFor();
    await page.locator(".working-tools .turn-request").waitFor();
    assert.equal(
      await page.locator(".working-tools .turn-request").textContent(),
      summary,
    );
    assert.equal(
      await pending.locator(".history-words").textContent(),
      request,
    );
    assert.equal(await pending.locator("[data-history-entry]").count(), 0);
    assert.equal(await count("working"), 2);
    assert.equal(await count("applied"), 0);
    assert.deepEqual(await animating(), []);
    for (let i = 0; i < 50 && !waiting.length; i++)
      await page.waitForTimeout(20);
    const gate = waiting.shift();
    assert.ok(gate);
    return gate;
  }
  const canceled = await submit();
  interrupted.push(canceled);
  await key("Escape");
  canceled.resolve();
  await pending.waitFor({ state: "detached" });
  assert.equal(await log.locator(".history-entry").count(), 0);
  assert.deepEqual(await animating(), []);

  const live = await submit();
  const gpu = await page.locator('.shimmer[data-engine="vgpu"]').count();
  if (gpu) await page.locator('.turn-glow[data-engine="vgpu"]').waitFor();
  live.resolve();
  await receipt.waitFor();
  assert.equal(await count("applied"), 2);
  assert.equal(
    await receipt.locator(".receipt-top strong").innerText(),
    "Added",
  );
  assert.deepEqual(
    await animating(),
    ["asset2"],
    "The film owns the ripple, the source logo stays put",
  );
  assert.equal(await pending.count(), 0);
  const action = await log.locator(".history-action").textContent();
  assert.equal(action, "Alder wordmark · Top left · Last 2s");
  assert.equal(await receipt.locator("li").textContent(), action);
  assert.equal(
    await log.locator(".history-words").first().textContent(),
    request,
  );
  if (gpu) await page.locator('.turn-glow[data-engine="vgpu"]').waitFor();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.locator(".field[data-arriving]").waitFor({ state: "detached" });
  assert.deepEqual(await animating(), []);
  assert.equal(await glowing(), 0);
  await button("Undo this edit").click();
  await log.locator('[data-step="undone"]').waitFor();
  assert.equal(await count("applied"), 0);
  await button("Close Convo log").click();
  await button("Convo log").click();
  assert.equal(await pending.count(), 0);
  assert.deepEqual(await animating(), []);

  const still = await submit();
  assert.ok(
    await page.evaluate(
      () => matchMedia("(prefers-reduced-motion: reduce)").matches,
    ),
  );
  still.resolve();
  await receipt.waitFor();
  assert.equal(await count("applied"), 2);
  assert.equal(await glowing(), 0);
  assert.deepEqual(await animating(), []);
  assert.equal(
    await page
      .locator(".turn-signal")
      .evaluateAll(
        (els) =>
          els.flatMap((el) => el.getAnimations({ subtree: true })).length,
      ),
    0,
  );
  // The action says where the layer landed. Quoting its visible words is
  // more precise than forwarding the agent's separate spoken reply.
  await key("/");
  const pick = page.locator('.dock .turn-pick[data-history-part="reply"]');
  await pick.hover();
  await pick.and(page.locator('[aria-pressed="true"]')).waitFor();
  await page.locator(".turn-trace path[d]").waitFor();
  await page.keyboard.type("How long does this last?");
  await key("Enter");
  await receipt.locator('[data-stage="answered"]').waitFor();
  assert.equal(followups.length, 1);
  assert.equal(followups[0].history.quote, action);
  assert.notEqual(followups[0].history.reply, action);
  assert.equal(followups[0].outputs.asset2.layers[0].duration, 2);
  await page.locator(".turn-trace path[d]").waitFor({ state: "detached" });
  assert.deepEqual(errors, []);
  console.log(
    "Cancel, saved overlay, live motion preference change, undo and a static repeat passed.",
    { gpu: !!gpu },
  );
} finally {
  await browser.close();
}
