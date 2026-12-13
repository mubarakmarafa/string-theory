// Run the actual board, keyboard and renderer with a controlled director.
// No gate, microphone, synthesis or model credentials are needed for this flow.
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
const card = (id) => select('.surface [data-id="' + id + '"]');
const button = (name) => page.getByRole("button", { name, exact: true });
const field = page.getByLabel("Write on the board", { exact: true });
const press = (key) => page.keyboard.press(key);
const type = (text) => page.keyboard.type(text, { delay: 38 });
const wait = async () => {
  await page.waitForFunction(() => !document.documentElement.dataset.travel);
  await page.waitForTimeout(460);
};
const center = async (el) => {
  const b = await el.boundingBox();
  return [b.x + b.width / 2, b.y + b.height / 2];
};
const idle = () => select(".paper").waitFor({ state: "detached" });
const plan = () => select(".paper.plan").waitFor();
const entry = select(".history-entry");
const reply = select('[data-writer="agent"]');
const issues = [];
const plans = [];
let mode = "answer";
page.setDefaultTimeout(10000);
page.on("pageerror", (e) => issues.push(e.message));
try {
  await page.route("**/api/studio", (r) => {
    const p = r.request().postDataJSON();
    if (p.action === "status") return r.fulfill({ json: { access: "open" } });
    if (p.action !== "direct") {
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
  await button("History").click();
  await wait();
  await select(".history-empty").waitFor();
  await page.mouse.move(...(await center(card("shot1"))));
  await press("s");
  await plan();
  // An initial lowercase shortcut is part of the word when typing continues.
  await type("show me");
  await press("Shift+Enter");
  await type("the opening");
  assert.equal(await field.inputValue(), "show me\nthe opening");
  assert.equal(plans.length, 0);
  await page.mouse.move(...(await center(card("shot3"))));
  await press("Enter");
  await reply.waitFor();
  await idle();
  assert.equal(plans.length, 1);
  assert.equal(plans[0].written, true);
  assert.deepEqual(plans[0].marks[0].through, ["shot1"]);
  assert.equal(await entry.count(), 1);
  assert.match(await entry.innerText(), /grove/i);
  assert.equal(await reply.textContent(), "It opens on the grove.");

  // Reference the old target with the end of a captured pull, not the cards
  // crossed on the way to the right drawer.
  await page.mouse.move(...(await center(button("Pull string"))));
  await page.mouse.down();
  await page.mouse.move(
    ...(await center(select('[data-history-part="target"]').first())),
    { steps: 14 },
  );
  await page.mouse.up();
  await select(".history-reference").waitFor();
  // A WebKit run paused for a second between keydown and keyup here.
  // Drawing must wait until we know this isn't the start of a sentence.
  await page.keyboard.down("a");
  await page.waitForTimeout(1080);
  assert.equal(await select(".paper.annotating").count(), 0);
  await page.keyboard.up("a");
  await type(" little warmer");
  assert.equal(await field.inputValue(), "a little warmer");
  mode = "review";
  await press("Enter");
  await select(".paper.review").waitFor();
  assert.equal(plans[1].history.part, "target");
  assert.equal(plans[1].history.targets[plans[1].history.pointed].id, "shot1");
  assert.equal(plans[1].previous, undefined);
  assert.equal(await reply.count(), 2);
  // Editing a misread keeps the exchange in the log. Its ink becomes
  // editable again, without leaving two copies on top of one another.
  await button("Edit words").click();
  await plan();
  await page.waitForFunction(
    () => document.activeElement?.tagName === "TEXTAREA",
  );
  assert.equal(await field.inputValue(), "a little warmer");
  assert.equal(await reply.count(), 1);
  assert.equal(await entry.count(), 2);
  await type(", just the first shot");
  mode = "offline";
  await press("Enter");
  await entry.nth(2).waitFor();
  await plan();
  assert.equal(
    await field.inputValue(),
    "a little warmer, just the first shot",
  );
  assert.equal(plans[2].history.part, "target");
  mode = "answer";
  await button("Send").click();
  await entry.nth(3).waitFor();
  await idle();
  assert.equal(plans[3].speech.at(-1).text, plans[2].speech.at(-1).text);
  assert.equal(await reply.count(), 2);

  await select('[data-history-part="reply"]').first().click();
  await plan();
  await page.keyboard.down("v");
  await page.waitForTimeout(350);
  await page.keyboard.up("v");
  await type("ery gently");
  assert.equal(await field.inputValue(), "very gently");
  await press("Escape");
  await idle();
  assert.equal(await field.inputValue(), "");
  assert.equal(await entry.count(), 4);
  await select('[data-history-part="request"]').first().focus();
  await press("Enter");
  await select(".history .history-reference").waitFor();
  await button("Close history").click();
  await select("main > .history-reference").waitFor();
  await button("History").click();
  await select(".history .history-reference").waitFor();
  await button("Remove history reference").click();
  assert.equal(await select(".history-reference").count(), 0);
  await press("Escape");
  await idle();
  await button("Clear history").click();
  await button("Confirm clear history").click();
  await select(".history-empty").waitFor();
  assert.equal(await reply.count(), 2);
  await button("Dismiss writing").first().press("Enter");
  assert.equal(await reply.count(), 1);
  await button("Assets").click();
  await wait();
  await page.setViewportSize({ width: 1050, height: 690 });
  await wait();
  assert.equal(await select(".history").count(), 0);
  assert.equal(plans.length, 4);
  assert.deepEqual(issues, []);
  console.log(
    "Typed selection, silent reply, reference, correction, retry and clearing passed.",
  );
} finally {
  await browser.close();
}
