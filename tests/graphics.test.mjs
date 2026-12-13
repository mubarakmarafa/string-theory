import test from "node:test";
import assert from "node:assert/strict";
import {
  addGraphic,
  author,
  contents,
  removeCards,
  starter,
} from "../src/workspace.ts";
import { enroll, place, track, emptyPage } from "../src/sections.ts";
import { composition } from "../src/composition.ts";
import { graphicAlpha, spansFor, validGraphic } from "../src/graphics.mjs";
import { program } from "../src/timing.mjs";
import { readBoard } from "../src/grounding.mjs";
import { editGraphic } from "../server/graphics.mjs";
import { validScene } from "../server/scene.mjs";
import { runPlan } from "../server/runtime.mjs";

const input = (board, ...through) => ({
  board,
  marks: through.length ? [{ kind: "group", through }] : [],
  speech: [{ text: "Add a closing title." }],
});
const title = {
  text: "A sip of summer",
  edge: "end",
  duration: 2,
  fade: 0.2,
  style: "title",
};

test("an end title moves with the shot and leaves the sound and source alone", () => {
  const { board } = starter().a1,
    before = structuredClone(board);
  const result = editGraphic(input(board, "shot4"), title);
  assert.deepEqual(board, before);
  assert.ok(validScene(input(result.board)));
  assert.equal(result.report, "Added a title over The coast for the last 2s.");
  const { graphics } = readBoard(result.board);
  assert.equal(graphics[0].section, "graphics");
  assert.deepEqual(graphics[0].over, ["shot4"]);
  const [layer] = composition(result.board).layers;
  assert.deepEqual([layer.start, layer.end], [28, 30]);
  assert.equal(graphicAlpha(layer, 27.9), 0);
  assert.ok(Math.abs(graphicAlpha(layer, 28.1) - 0.5) < 0.001);
  assert.equal(graphicAlpha(layer, 29), 1);
  assert.equal(graphicAlpha(layer, 30), 0);
  const moved = place({ ...starter().a1, board: result.board }, ["shot4"], {
    kind: "shots",
    index: 0,
  });
  const after = composition(moved.board).layers[0];
  assert.deepEqual([after.start, after.end], [6, 8]);
  assert.equal(after.graphic.text, title.text);
  assert.deepEqual(composition(result.board).voices, composition(board).voices);
});

test("an overlay stays continuous on adjacent pictures, even in a linked composition", () => {
  const { page } = addGraphic(starter().a1, ["shot1", "shot2"]);
  assert.deepEqual(spansFor(page.board.graphics[0], program(page.board).cues), [
    { start: 0, end: 15 },
  ]);
  const changed = place(page, ["shot3"], { kind: "shots", index: 1 });
  assert.deepEqual(
    spansFor(page.board.graphics[0], program(changed.board).cues),
    [
      { start: 0, end: 8 },
      { start: 15, end: 22 },
    ],
  );
  const outer = emptyPage("Whole");
  outer.board.assets = [starter().home.board.assets[0]];
  track(outer.board, "shots").items.push("asset1");
  const parent = addGraphic(outer);
  assert.deepEqual(
    composition(parent.page.board, () => page.board).layers.map((l) => [
      l.scope,
      l.start,
      l.end,
    ]),
    [
      ["a1", 0, 15],
      [undefined, 0, 30],
    ],
  );
});

test("a loose graphic stays in scratch and deleting its last target parks the layer", () => {
  const { page } = addGraphic(starter().a1, ["shot4"]);
  const loose = enroll(page, ["graphic1"], false);
  assert.equal(composition(loose.board).layers.length, 0);
  assert.equal(
    composition(enroll(loose, ["graphic1"], true).board).layers[0].start,
    22,
  );
  const removed = removeCards(page, ["shot4"]);
  assert.ok(removed.layout.graphic1);
  assert.ok(validScene(input(removed.board)));
  assert.equal(composition(removed.board).layers.length, 0);
  assert.deepEqual(page.board.graphics[0].over, ["shot4"]);
});

test("a copy from another board drops its local anchors", () => {
  const pages = starter();
  pages.a1 = addGraphic(pages.a1, ["shot3"]).page;
  const list = contents(pages, "home");
  const graphic = list.find((e) => e.kind === "graphic");
  const result = author(
    pages,
    "home",
    { type: "reuse", ids: [graphic.key], include: false },
    list,
  );
  assert.deepEqual(result.page.board.graphics[0].over, []);
  assert.ok(result.page.layout.graphic1);
  assert.ok(validScene(input(result.page.board)));
});

test("a graphic can't leave the selected pictures or escape the inspector", async () => {
  const { board } = starter().a1,
    request = input(board, "shot3");
  const make = editGraphic(request, title);
  assert.ok(editGraphic(request, { ...title, over: ["shot2"] }).review);
  assert.ok(
    editGraphic(input(board), { ...title, over: ["shot3"], offset: 9 }).review,
  );
  const draft = { ...input(make.board, "graphic1"), inspector: "graphic1" };
  assert.ok(editGraphic(draft, title).review);
  const changed = editGraphic(draft, {
    target: "graphic1",
    x: 75,
    style: "badge",
  });
  assert.equal(changed.board.graphics[0].x, 75);
  assert.equal(changed.board.graphics[0].text, title.text);
  for (const bad of [
    { color: "url()" },
    { fade: -0.2 },
    { opacity: 199 },
    { size: 1 },
    { over: ["line1"] },
    { over: ["shot1", "shot1"] },
  ])
    assert.ok(!validGraphic({ ...make.board.graphics[0], ...bad }, make.board));
  const rejected = await runPlan(request, [
    { name: "graphic", args: title },
    { name: "graphic", args: { ...title, x: 999 } },
  ]);
  assert.ok(rejected.review);
  assert.deepEqual(rejected.board, board);
});
