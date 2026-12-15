import assert from "node:assert/strict";
import { stringFlow } from "./string-flow.mjs";
import { validScene } from "../server/scene.mjs";
import { moveCards } from "../server/move.mjs";
import { author } from "../server/authoring.mjs";
import { surfaceLayout } from "../src/surfaceLayout.ts";

async function run(mode) {
  const pointing = mode === "pointing";
  const kind = pointing ? "hover" : mode;
  const voice = kind === "hover";
  const {
    browser,
    page,
    studio,
    open,
    plans,
    button,
    point,
    center,
    key,
    errors,
    snap,
  } = await stringFlow({ voice, safari: process.env.BROWSER === "webkit" });
  const wait = (ms) => page.waitForTimeout(ms);
  const take = "shot6";
  const target = { x: 1170, y: 717 };
  const read = () =>
    page.evaluate(() =>
      JSON.parse(localStorage.getItem("studio.workspace.recent")),
    );
  const boardPoint = () =>
    page.locator(".workspace-board").evaluate((el, p) => {
      const rect = el.getBoundingClientRect();
      const zoom = Number(el.style.getPropertyValue("--board-zoom"));
      return {
        x: Math.round((p.x - rect.x) / zoom),
        y: Math.round((p.y - rect.y) / zoom),
      };
    }, target);
  const text =
    kind === "typing"
      ? "Leave a note here saying Hold the smile."
      : "Move this clip right here.";
  studio.transcript = {
    text,
    words: [
      { text: "Move this clip ", start: 0.03 },
      { text: "right here.", start: pointing ? 0.9 : 0.55 },
    ],
  };
  studio.answer = (body) => {
    const ix = body.spots?.findIndex((s) => s.kind === kind) ?? -1;
    const spot = "p" + (ix + 1);
    return kind === "typing"
      ? author(
          body,
          [
            {
              name: "write_card",
              args: {
                kind: "note",
                id: null,
                name: "Timing",
                text: "Hold the smile.",
                voice: 0,
                include: false,
                spot,
              },
            },
          ],
          [],
        )
      : {
          board: body.board,
          ...moveCards(body, {
            ids: [take],
            relation: "point",
            anchor: spot,
            gap: 0,
            dx: 0,
            dy: 0,
          }),
        };
  };
  try {
    if (process.env.LIVE === "1")
      await page.route("**/api/studio", async (r) => {
        const body = r.request().postDataJSON();
        if (body.action !== "direct") return r.fallback();
        plans.push(body);
        return r.continue();
      });
    await open();
    await wait(350);
    for (let i = 0; i < 2; i++) await button("Zoom out").click();
    await wait(330);
    if (pointing) await page.mouse.move(...(await center(take)));
    else if (voice) await point(take);
    if (kind === "typing") await page.mouse.move(target.x, target.y);
    await key("/");
    await page.locator(voice ? ".voice.recording" : ".paper.plan").waitFor();
    const expected = await boardPoint();
    if (kind === "arrow") {
      await button("Arrow").click();
      await page.mouse.move(...(await center(take)));
      await page.mouse.down();
      await page.mouse.move(target.x, target.y, { steps: 21 });
      await page.mouse.up();
      await page.mouse.move(...(await center(take)));
    }
    if (voice) {
      await wait(pointing ? 590 : 275);
      await page.mouse.move(target.x, target.y, { steps: 7 });
      await wait(560);
    } else {
      await page.keyboard.type(text, { delay: 15 });
      await wait(300);
    }
    await snap(mode + "-request");
    if (pointing) {
      // A second empty spot in silence should not override “right here”.
      await page.mouse.move(140, 710, { steps: 4 });
      await wait(355);
    }
    // Sending from the controls must not move the spot. The recording
    // also crosses a zoom change before it gets its transcript.
    const send = button("Send");
    await send.hover();
    if (voice) {
      await button("Zoom in").click();
      await wait(340);
      assert.notDeepEqual(await boardPoint(), expected);
      await key("/");
    } else await send.click();
    await page
      .locator(".paper.done,.paper.review")
      .first()
      .waitFor({ timeout: 40000 });
    const body = plans[0];
    assert.ok(validScene(body));
    console.log(
      kind,
      expected,
      body.spots,
      await page.locator(".shelf-body").allTextContents(),
    );
    const actual = body.spots?.find((s) => s.kind === kind);
    assert.ok(actual);
    assert.deepEqual({ x: actual.x, y: actual.y }, expected);
    if (voice) assert.match(actual.words, /here/);
    if (pointing) {
      assert.equal(body.speech[0].focus[0].words, "Move this clip");
      assert.deepEqual(
        body.marks.map((m) => [m.kind, m.to]),
        [["hover", take]],
      );
      assert.equal(body.spots.length, 2);
      assert.equal(body.spots[1].words, undefined);
    }
    if (kind === "arrow") assert.equal(actual.from, take);
    await wait(630);
    const after = await read();
    assert.ok(after);
    const id = kind === "typing" ? after.home.board.notes.at(-1).id : take;
    const box = surfaceLayout(after.home, false, (ref) => after[ref]?.board)
      .rects[id];
    assert.deepEqual(
      { x: box.x + box.width / 2, y: box.y + box.height / 2 },
      expected,
    );
    // The reply and camera should leave an unobstructed, hand-picked
    // position alone. Check the rendered ink as well as the saved card.
    if (kind === "arrow") assert.deepEqual(await boardPoint(), expected);
    if (voice) {
      const ink = await page.locator(".strand").evaluate((canvas, id) => {
        const rect = document
          .querySelector('.tile > [data-id="' + id + '"]')
          .getBoundingClientRect();
        const bounds = canvas.getBoundingClientRect();
        const scale = canvas.width / bounds.width;
        const edge = 20;
        const { data } = canvas
          .getContext("2d")
          .getImageData(
            (rect.left - bounds.left - edge) * scale,
            (rect.top - bounds.top - edge) * scale,
            (rect.width + edge * 2) * scale,
            (rect.height + edge * 2) * scale,
          );
        let filled = 0;
        for (let i = 3; i < data.length; i += 4) if (data[i] > 80) filled++;
        return filled;
      }, id);
      assert.ok(
        ink > 180,
        "The confirmation should follow the clip to its new bounds.",
      );
    }
    assert.deepEqual(errors, []);
    await snap(mode + "-landed");
    console.log("Landed", id, expected);
  } catch (e) {
    await snap(mode + "-failure");
    throw e;
  } finally {
    await browser.close();
  }
}
for (const kind of process.argv.slice(2).length
  ? process.argv.slice(2)
  : process.env.BROWSER === "webkit"
    ? ["arrow", "typing"]
    : ["hover", "pointing", "arrow", "typing"])
  await run(kind);
