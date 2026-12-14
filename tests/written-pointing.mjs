// Keep the keyboard on the note while the same hand points and draws.
// Use the real authoring check on a repeatable, silent turn.
import assert from "node:assert/strict";
import { author } from "../server/authoring.mjs";
import { validScene } from "../server/scene.mjs";
import { stringFlow } from "./string-flow.mjs";

const safari = process.env.BROWSER === "webkit";
const {
  browser,
  page,
  studio,
  plans,
  open,
  point,
  button,
  card,
  center,
  key,
  snap,
  errors,
} = await stringFlow({ safari, voice: !safari });
const ink = page.locator('.handwriting-note[data-writer="user"] circle');
const field = page.getByLabel("Write on the board");
const wait = (ms) => page.waitForTimeout(ms);
const draft = () => field.evaluate((el) => el === document.activeElement);
const orbit = (ids) =>
  page.locator('.strand[data-orbit="' + ids + '"]').waitFor();
const type = (s) => page.keyboard.type(s, { delay: 25 });
async function checkReadingRoom() {
  const box = (selector) => page.locator(selector).boundingBox();
  const result = await box('[data-card="asset2"]');
  const sheet = await box(".handwriting-pad");
  const summary = await box(".shelf-body");
  const pane = await box(".surface");
  assert.ok(
    result.x >= pane.x && result.x + result.width <= pane.x + pane.width,
  );
  assert.ok(result.y >= pane.y && result.y + result.height < summary.y);
  assert.ok(
    result.x + result.width < sheet.x ||
      result.x > sheet.x + sheet.width ||
      result.y + result.height < sheet.y ||
      result.y > sheet.y + sheet.height,
    JSON.stringify({ result, sheet }),
  );
}
const plan = async () => {
  await key("/");
  await page.locator(safari ? ".paper.plan" : ".voice.recording").waitFor();
};
studio.answer = (body) =>
  author(
    body,
    [
      {
        name: "assemble",
        args: { destination: "asset2", ids: ["shot6", "shot7"] },
      },
    ],
    [],
  );
try {
  await open();
  await point("shot6");
  await plan();
  await type("Use this ");
  await wait(245);
  assert.ok(Number(await ink.getAttribute("r")) > 0, "rest over a word space");
  assert.equal(await page.locator(".voice.recording").count(), 0);
  await snap("draft-pause");
  await page.mouse.move(...(await center("shot7")), { steps: 10 });
  await page.locator('.strand[data-preview="shot7"]').waitFor();
  await orbit("shot6");
  await page
    .locator(".hint", { hasText: /Click to add “Play it back”/ })
    .waitFor();
  await wait(590);
  assert.equal(Number(await ink.getAttribute("r")), 0);
  await snap("draft-reach");
  await point("shot7");
  assert.ok(await draft());
  await orbit("shot6 shot7");
  await point("shot7");
  await orbit("shot6");
  await point("shot7", true);
  await orbit("shot6 shot7");
  assert.equal(await field.inputValue(), "Use this ");
  await type("and this one.");
  await wait(875);
  await snap("draft-both");
  await button("Arrow").click();
  assert.ok(await draft());
  await page.mouse.move(...(await center("shot7")));
  await page.mouse.down();
  await page.mouse.move(...(await center("asset2")), { steps: 16 });
  await page.mouse.up();
  assert.ok(await draft());
  await orbit("shot6 shot7");
  await type(" Add them here.");
  await wait(815);
  await snap("draft-arrow");
  assert.equal(plans.length, 0);
  await key("Enter");
  await page.locator(".paper.done").waitFor();
  const [p] = plans;
  assert.ok(validScene(p));
  assert.equal(p.written, true);
  assert.equal(p.speech.at(-1).text, "Use this and this one. Add them here.");
  assert.deepEqual(
    p.marks.map((m) => [m.kind, m.through]),
    [
      ["group", ["shot6", "shot7"]],
      ["link", ["shot7", "asset2"]],
    ],
  );
  assert.equal(p.marks[1].shape, "arrow");
  await wait(805);
  await snap("draft-result");
  await checkReadingRoom();
  for (const name of ["Assets", "Convo log", "Assets", "Close Convo log"]) {
    await button(name).click();
    await wait(780);
    await checkReadingRoom();
  }
  // Once the hand takes over, opening the log to read the confirmation
  // should leave the chosen view intact when the drawer closes again.
  const view = () =>
    page.locator(".workspace-board").evaluate((el) => el.style.transform);
  const framed = await view();
  await page.mouse.move(690, 210);
  await page.mouse.wheel(215, 70);
  await page.waitForFunction(
    (old) => document.querySelector(".workspace-board").style.transform !== old,
    framed,
  );
  const manual = await view();
  for (const name of ["Convo log", "Close Convo log"]) {
    await button(name).click();
    await wait(780);
  }
  assert.equal(await view(), manual);
  // Steering the camera after a result acknowledges it without
  // swallowing the pan. The previous turn stays in the log.
  await page.locator(".receipt").waitFor({ state: "detached" });
  await page.locator(".dock.idle").waitFor();
  await page.locator(".handwriting-pad").waitFor({ state: "hidden" });
  await page.locator(".surface").focus();
  await key("Escape");
  await key("f");
  await wait(395);
  await page.mouse.move(...(await center("shot6")));
  await plan();
  // Linger long enough to register a voice hover before choosing to type.
  // The silent take is dropped. The first letter still points at this card.
  if (!safari) await page.locator('.hint[data-targets="shot6"]').waitFor();
  await type("Keep this one");
  await orbit("shot6");
  await point("shot7");
  await orbit("shot6 shot7");
  await key("Escape");
  await page.locator(".paper").waitFor({ state: "hidden" });
  assert.equal(plans.length, 1);
  assert.deepEqual(errors, []);
  console.log(
    "The pad kept focus, a word space held the pen, a click extended the selection and a directed arrow reached the composition.",
  );
} catch (e) {
  await snap("draft-failure");
  throw e;
} finally {
  await browser.close();
}
