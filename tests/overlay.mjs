// A label near the end of a folded film and a second moving picture on an
// open edit. Exercise the real tool and project transaction without a model.
import assert from "node:assert/strict";
import { initialSurface } from "../src/surface.ts";
import { workingDay } from "../src/campaign.ts";
import { author, readCatalog } from "../server/authoring.mjs";
import { validScene } from "../server/scene.mjs";
import { stringFlow } from "./string-flow.mjs";
const {
  browser,
  page,
  studio,
  plans,
  button,
  card,
  open,
  point,
  key,
  picked,
  errors,
  snap,
} = await stringFlow({ safari: process.env.BROWSER === "webkit" });
const wait = (ms) => page.waitForTimeout(ms);
const read = () =>
  page.evaluate(() =>
    JSON.parse(localStorage.getItem("studio.workspace.recent")),
  );
const folded = card("asset2"),
  openFilm = card("asset1");
const material = '.artwork[data-style="media"]';
const seen = async (film, css) =>
  film
    .locator(".reel-picture " + css)
    .first()
    .waitFor();
studio.answer = (body) =>
  author(
    body,
    [
      {
        name: "overlay",
        args: {
          destination: "asset2",
          layers: [
            { source: "graphic1", edge: "end", duration: 2, x: 0, y: 100 },
          ],
        },
      },
    ],
    readCatalog(body),
  );
try {
  await open();
  await wait(380);
  const initial =
    (await read()) ?? JSON.parse(JSON.stringify(initialSurface(workingDay())));
  await point("graphic1");
  await folded.locator(".reel-header strong").click({ modifiers: ["Shift"] });
  await key("/");
  await page.locator(".paper.plan").waitFor();
  await page.keyboard.type("Put this logo here for the last two seconds.");
  await key("Enter");
  await page.locator(".paper.done").waitFor();
  assert.ok(validScene(plans[0]));
  await seen(folded, '[data-style="wordmark"]');
  assert.equal(await folded.getAttribute("aria-expanded"), "false");
  assert.equal(
    await folded.locator(".reel-screen").getAttribute("data-seconds"),
    "5",
  );
  await card("graphic1").waitFor();
  await wait(700);
  const clock = await folded.locator(".reel-transport").boundingBox();
  const logo = await folded.locator('[data-style="wordmark"]').boundingBox();
  const viewer = await folded.locator(".preview-open").boundingBox();
  assert.ok(clock.x + clock.width < viewer.x, "Leave room for Preview");
  assert.equal(await folded.locator(".reel-clock").innerText(), "0:05");
  assert.ok(
    clock.y + clock.height < logo.y,
    "Play must leave the placed logo visible",
  );
  await snap("folded-wordmark");
  await button("Back to tools").click();
  await button("Convo log").click();
  const entry = page.locator(".history-entry").last();
  assert.match(
    await entry.innerText(),
    /Layered Alder wordmark on The second laugh/,
  );
  assert.equal(
    await entry.locator(".history-action").textContent(),
    "Alder wordmark · Bottom left · Last 2s",
  );
  await entry.getByRole("button", { name: "Undo this edit" }).click();
  await folded.locator('[data-style="wordmark"]').waitFor({ state: "hidden" });
  assert.deepEqual((await read()).vertical, initial.vertical);
  await button("Redo").click();
  await button("Close Convo log").click();
  await wait(560);
  await page.locator(".surface").focus();
  await key("f");
  await wait(660);
  await point("shot6");
  await button("Overlay").click();
  await seen(openFilm, material + '[data-fit="inset"]');
  await card("shot6").waitFor();
  await picked("graphic3");
  assert.deepEqual((await read()).film.board.shots, initial.film.board.shots);
  await key("Meta+i");
  await button("Fill frame").click();
  await page.locator(".art-stage " + material + '[data-fit="fill"]').waitFor();
  await button("Inset").click();
  await wait(500);
  await snap("overlay-inspector");
  await key("Meta+i");
  await wait(530);
  await button("Play Ten more minutes").click();
  await page.waitForFunction(
    () =>
      [...document.querySelectorAll(".reel-picture video")].filter(
        (v) => !v.paused && v.currentTime > 1.7,
      ).length >= 2,
  );
  await button("Pause Ten more minutes").click();
  await page.waitForFunction(() =>
    [...document.querySelectorAll(".reel-picture video")].every(
      (v) => v.paused,
    ),
  );
  await card("graphic3").click();
  await page.locator(".membership").click();
  await card("graphic3").waitFor({ state: "hidden" });
  await card("shot6").waitFor();
  await button("Undo").click();
  await card("graphic3").waitFor();
  await page.reload();
  await button("Tune").click();
  await page
    .locator(".dialkit-root")
    .getByRole("button", { name: "Workspace", exact: true })
    .click();
  await button("Resume last edit").click();
  await card("graphic3").waitFor();
  await card("shot6").waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "Folded proof, undo, manual overlay, fit, simultaneous playback, remove and reload kept the sources.",
  );
} catch (error) {
  await snap("overlay-failure");
  throw error;
} finally {
  await browser.close();
}
