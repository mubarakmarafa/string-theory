// Exercise the real board and pen with a controlled director. A delayed
// permission grant must stop cleanly when the first letter takes over.
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { boardReady, solaURL } from "./board-ready.mjs";

const browser =
  process.env.BROWSER === "webkit"
    ? await webkit.launch()
    : await chromium.launch({ channel: "chromium" });
const page = await browser.newPage({
  viewport: { width: 1440, height: 900 },
  reducedMotion: process.env.MOTION === "reduce" ? "reduce" : "no-preference",
});
const select = (selector) => page.locator(selector);
const shot = (id) => select('.composition-tracks [data-id="' + id + '"]');
const button = (name) => page.getByRole("button", { name, exact: true });
const field = page.getByLabel("Write on the board", { exact: true });
const press = (key) => page.keyboard.press(key);
const type = (text) => page.keyboard.type(text, { delay: 24 });
const wait = async () => {
  await page.waitForFunction(() => !document.documentElement.dataset.drawer);
  await page.evaluate(
    () =>
      new Promise((done) =>
        requestAnimationFrame(() => requestAnimationFrame(done)),
      ),
  );
};
const center = async (el) => {
  const b = await el.boundingBox();
  return [b.x + b.width / 2, b.y + b.height / 2];
};
const pad = select(".handwriting-pad");
const idle = async () => {
  await select(".paper").waitFor({ state: "detached" });
  await pad.waitFor({ state: "detached" });
};
const plan = () => select(".paper.plan").waitFor();
const entry = select(".history-entry");
const reply = pad.locator('[data-writer="agent"]');
const issues = [];
const plans = [];
let mode = "answer";
page.setDefaultTimeout(10000);
page.on("pageerror", (e) => issues.push(e.message));
try {
  await page.addInitScript(() => {
    window.pendingMics = [];
    window.stoppedMics = 0;
    Object.defineProperty(navigator, "mediaDevices", {
      value: {
        getUserMedia: () =>
          new Promise((resolve) => {
            window.pendingMics.push(() =>
              resolve({
                getTracks: () => [
                  {
                    stop() {
                      window.stoppedMics++;
                    },
                  },
                ],
              }),
            );
          }),
      },
    });
  });
  await page.route("**/api/studio", (r) => {
    const p = r.request().postDataJSON();
    if (p.action === "status") return r.fulfill({ json: { access: "open" } });
    if (p.action !== "direct" || !p.written) {
      issues.push(p.action);
      return r.abort();
    }
    plans.push(p);
    if (mode === "offline")
      return r.fulfill({ status: 503, json: { error: "Connection lost." } });
    if (mode === "review")
      return r.fulfill({
        json: {
          board: p.board,
          changed: [],
          review: true,
          report: "Which picture?",
        },
      });
    return r.fulfill({
      json: { answer: true, report: "It opens on the grove." },
    });
  });
  await page.goto(solaURL);
  await boardReady(page);
  await select("#history-toggle").click();
  await wait();
  await select(".history-empty").waitFor();
  const start = await center(shot("shot1"));
  await page.mouse.move(...start);
  await press("/");
  await plan();
  await page.waitForFunction(() => window.pendingMics.length === 1);
  // A first letter belongs to the note on keydown, even with a pending mic.
  await page.keyboard.down("s");
  assert.equal(await field.inputValue(), "s");
  await page.keyboard.up("s");
  await page.evaluate(() => window.pendingMics.shift()());
  await page.waitForFunction(() => window.stoppedMics === 1);
  await type("how me");
  await press("Shift+Enter");
  await type("the opening");
  assert.equal(await field.inputValue(), "show me\nthe opening");
  assert.equal(plans.length, 0);
  const draft = await pad.boundingBox();
  assert.ok(
    Math.min(
      Math.abs(draft.x - start[0]),
      Math.abs(draft.x + draft.width - start[0]),
    ) <= 24,
    "The first keystroke should start the pad beside the pointer.",
  );
  assert.ok(draft.y < start[1] && start[1] < draft.y + draft.height);
  await page.mouse.move(...(await center(shot("shot3"))));
  await press("Enter");
  await select(".paper.done").waitFor();
  await reply.waitFor();
  await select('.receipt [data-step="answered"]').waitFor();
  assert.equal(await select('[data-step="applied"]').count(), 0);
  assert.equal(plans.length, 1);
  assert.deepEqual(plans[0].marks[0].through, ["shot1"]);
  assert.equal(await entry.count(), 1);
  assert.match(await entry.innerText(), /grove/i);
  assert.equal(await reply.textContent(), "It opens on the grove.");
  assert.equal(await pad.count(), 1);
  assert.ok((await pad.boundingBox()).height > draft.height);
  // Closing the receipt clears ink only. The original target stays in reach.
  await button("Back to tools").click();
  await idle();
  assert.equal(await entry.count(), 1);
  await press("/");
  await plan();
  const prior = select('[data-history-part="target"]').first();
  await prior.hover();
  await select(".history-reference").waitFor();
  assert.equal(await prior.getAttribute("aria-pressed"), "true");
  await page.keyboard.down("a");
  assert.equal(await field.inputValue(), "a");
  await page.keyboard.up("a");
  await type(" little warmer");
  assert.equal(await field.inputValue(), "a little warmer");
  mode = "review";
  await press("/");
  await select(".paper.review").waitFor();
  await select('.receipt [data-step="clarifying"]').waitFor();
  await entry.nth(1).locator('[data-step="clarifying"]').waitFor();
  assert.equal(await select('[data-step="applied"]').count(), 0);
  assert.equal(plans[1].history.part, "target");
  assert.equal(plans[1].history.targets[plans[1].history.pointed].id, "shot1");
  assert.equal(plans[1].previous, undefined);
  assert.equal(await reply.textContent(), "Which picture?");
  assert.equal(await pad.count(), 1);
  await button("Edit words").click();
  await plan();
  await page.waitForFunction(
    () => document.activeElement?.tagName === "TEXTAREA",
  );
  assert.equal(await field.inputValue(), "a little warmer");
  assert.equal(await reply.count(), 0);
  assert.equal(await entry.count(), 2);
  await type(", just the first shot");
  mode = "offline";
  await press("Enter");
  await entry.nth(2).waitFor();
  await select('.dock [data-step="failed"]').waitFor();
  assert.equal(await select('[data-step="applied"]').count(), 0);
  await plan();
  assert.equal(
    await field.inputValue(),
    "a little warmer, just the first shot",
  );
  assert.equal(plans[2].history.part, "target");
  mode = "answer";
  await button("Send").click();
  await entry.nth(3).waitFor();
  await select(".paper.done").waitFor();
  assert.equal(plans[3].speech.at(-1).text, plans[2].speech.at(-1).text);
  assert.equal(await reply.count(), 1);
  await button("Back to tools").click();
  await idle();

  await select('[data-history-part="reply"]').first().click();
  await plan();
  await type("very gently");
  assert.equal(await field.inputValue(), "very gently");
  await press("Escape");
  await idle();
  assert.equal(await field.inputValue(), "");
  assert.equal(await entry.count(), 4);
  await select('[data-history-part="request"]').first().focus();
  await press("Enter");
  await select(".history .history-reference").waitFor();
  await button("Close Convo log").click();
  await select(".dock .history-reference").waitFor();
  await select("#history-toggle").click();
  await select(".history .history-reference").waitFor();
  await button("Remove reference").click();
  assert.equal(await select(".history-reference").count(), 0);
  await press("Escape");
  await idle();
  await button("Clear Convo log").click();
  await button("Confirm clear Convo log").click();
  await select(".history-empty").waitFor();
  assert.equal(await pad.count(), 0);
  await button("Assets").click();
  await wait();
  await page.setViewportSize({ width: 1050, height: 690 });
  await wait();
  assert.equal(await select(".history").count(), 0);
  // Pointing at an asset already on the board is useful even when copying
  // it would be redundant. No edit should land while referring to a source.
  const present = select(".library-item:disabled").first();
  const key = await present.getAttribute("data-library-key");
  const item = select('[data-library-key="' + key + '"]');
  const count = await select(".surface [data-id]").count();
  await press("/");
  await plan();
  assert.ok(await item.isEnabled());
  assert.equal(await item.getAttribute("draggable"), "false");
  await item.hover();
  await page.waitForFunction(
    (key) =>
      Array.from(
        document.querySelectorAll(".library-item[aria-pressed=true]"),
      ).some((el) => el.dataset.libraryKey === key),
    key,
  );
  await press("Escape");
  await idle();
  assert.ok(await item.isDisabled());
  assert.equal(await select(".surface [data-id]").count(), count);
  assert.equal(plans.length, 4);
  assert.deepEqual(issues, []);
  console.log(
    "First letter, late mic, silent reply, log reference, correction, retry and clearing passed.",
  );
} finally {
  await browser.close();
}
