import assert from "node:assert/strict";
import { stringFlow } from "./string-flow.mjs";
const { browser, page, open, card, button, key, plans, errors, actions } =
  await stringFlow({ safari: process.env.BROWSER === "webkit" });
const ruler = page.getByRole("slider", { name: "Scrub composition" });
const screen = page.locator(".reel[data-expanded] .reel-screen");
const toggle = async (mode) => {
  await button("Tune").click();
  if ((await button("Surface").getAttribute("aria-expanded")) === "false")
    await button("Surface").click();
  await page
    .getByRole("radiogroup", { name: "Timeline" })
    .getByRole("radio", { name: mode })
    .click();
  await button("Tune").click();
  await page
    .locator(
      '.composition-tracks[data-mode="' +
        (mode === "On" ? "timeline" : "storyboard") +
        '"]',
    )
    .waitFor();
};
async function width(id) {
  return (await card(id).boundingBox()).width;
}
async function lead(id) {
  return (await card(id).boundingBox()).x;
}
async function sendTyped(text) {
  await key("/");
  await page.locator(".paper.plan").waitFor();
  await page.keyboard.type(text);
  await key("Enter");
  await page.locator(".paper.review").waitFor();
  const result = plans.at(-1);
  await key("Escape");
  if (await page.locator(".paper.plan").count()) await key("Escape");
  return result;
}
try {
  await open("sola");
  assert.ok(Math.abs((await width("shot1")) - (await width("shot2"))) < 1);
  await toggle("On");
  assert.ok((await width("shot1")) > (await width("shot2")) + 12);
  await ruler.focus();
  await key("Home");
  for (let i = 0; i < 10; i++) await key("Shift+ArrowRight");
  assert.equal(await ruler.getAttribute("aria-valuenow"), "10");
  assert.equal(+(await screen.getAttribute("data-seconds")), 10);
  await page.mouse.move(80, 380);
  const request = await sendTyped("What would go here?");
  assert.equal(request.playhead.id, "board");
  assert.equal(request.playhead.seconds, 10);
  assert.ok(request.marks.some((m) => m.through.includes("shot2")));
  const initial = await lead("line2");
  await card("line2").press("Alt+ArrowRight");
  await page.waitForFunction(
    (x) =>
      document.querySelector('[data-id="line2"]').getBoundingClientRect().x >
      x + 1,
    initial,
  );
  const delta = (await lead("line2")) - initial;
  assert.ok(Math.abs(delta - (await ruler.boundingBox()).width / 300) < 0.5);
  await button("Undo").click();
  assert.ok(Math.abs(initial - (await lead("line2"))) < 0.5);
  await toggle("Off");
  assert.ok(Math.abs((await width("shot1")) - (await width("shot2"))) < 1);
  await card("shot1").click();
  await key("Meta+i");
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Voiceover").selectOption("line4");
  await button("Done").click();
  await dialog.waitFor({ state: "hidden" });
  await key("Escape");
  assert.equal(await card("line4").count(), 2);
  for (let i = 0; i < 2; i++) {
    const clip = card("line4").nth(i);
    const bb = await clip.boundingBox();
    await page.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2);
    await key("/");
    await page.locator('.strand[data-hover="line4"]').waitFor();
    await page.waitForFunction((index) => {
      const copies = document.querySelectorAll('.ct-clip[data-id="line4"]');
      return Array.from(copies).every(
        (el, i) =>
          Number(getComputedStyle(el, "::after").opacity) ===
          (i === index ? 1 : 0),
      );
    }, i);
    await page.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2);
    await key("Enter");
    await page.locator(".paper.review").waitFor();
    const request = plans.at(-1);
    assert.deepEqual(request.marks[0].through, ["line4"]);
    assert.ok(Math.abs(request.layout.line4[0] - bb.x) < 2);
    await key("Escape");
    await key("Escape");
  }
  await page.mouse.move(80, 380);
  await key("Meta+a");
  const selection = await sendTyped("Which cards are selected?");
  const ids = selection.marks.flatMap((mark) => mark.through);
  assert.ok(ids.length >= 8);
  assert.equal(ids.filter((id) => id === "line4").length, 1);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(plans.length, 4);
  assert.ok(actions.every((a) => a === "status" || a === "direct"));
  assert.deepEqual(errors, []);
  console.log(
    "Proportional tracks, paused frame grounding, 100ms nudge and undo, both entrances to one voice line passed.",
  );
} finally {
  await browser.close();
}
