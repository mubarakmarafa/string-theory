import test from "node:test";
import assert from "node:assert/strict";
import { composition } from "../src/composition.ts";
import {
  graphicAlpha,
  graphicName,
  includeGraphic,
  newGraphic,
  validGraphic,
} from "../src/graphics.mjs";
import { emptyPage, track } from "../src/sections.ts";
import { applyEdit } from "../src/workspace.ts";
import { outputContext } from "../src/outputContext.ts";
import { proposeVersions } from "../server/framing.mjs";
import { draftLayers, editGraphic, graphicTool } from "../server/graphics.mjs";
import { runPlan } from "../server/runtime.mjs";
import { validScene } from "../server/scene.mjs";

function fixture() {
  const page = emptyPage("Edit");
  const { board } = page;
  board.shots = [2, 3, 4, 5].map((duration, image) => ({
    id: "shot" + (image + 1),
    name: "Picture " + (image + 1),
    image,
    duration,
  }));
  track(board, "shots").items = ["shot1", "shot2", "shot3"];
  board.graphics = [];
  for (const style of ["wordmark", "vignette"]) {
    const g = { ...newGraphic(board), style, text: "" };
    board.graphics.push({ ...g, name: graphicName(g) });
    page.layout[g.id] = { x: 600, y: board.graphics.length * 200, z: 1 };
  }
  return page;
}
const request = (board, ...through) => ({
  board,
  marks: through.length ? [{ kind: "group", through }] : [],
  speech: [{ text: "Place this graphic." }],
});

test("a loose wordmark follows just the selected pictures and keeps its ID", () => {
  const page = fixture();
  const before = structuredClone(page);
  const result = editGraphic(
    request(page.board, "graphic1", "shot1", "shot3"),
    {
      target: "graphic1",
      over: null,
      x: 100,
      y: 0,
      size: 75,
      opacity: 80,
      fade: 0.5,
    },
  );
  assert.deepEqual(page, before);
  assert.equal(result.created, undefined);
  assert.deepEqual(result.changed, ["graphic1"]);
  const next = applyEdit(page, result.board);
  assert.ok(validScene(request(next.board)));
  assert.equal(next.layout.graphic1, undefined);
  assert.ok(next.layout.graphic2);
  assert.deepEqual(track(next.board, "graphics").items, ["graphic1"]);
  assert.equal(next.board.graphics.length, 2);
  assert.deepEqual(next.board.graphics[0].over, ["shot1", "shot3"]);
  const { layers } = composition(next.board);
  assert.deepEqual(
    layers.map((l) => [l.start, l.end]),
    [
      [0, 2],
      [5, 9],
    ],
  );
  assert.equal(graphicAlpha(layers[0], 0.25), 0.4);
  assert.equal(graphicAlpha(layers[1], 6), 0.8);
  const retarget = editGraphic(request(next.board, "graphic1"), {
    target: "graphic1",
    over: ["shot2"],
  });
  assert.deepEqual(track(retarget.board, "graphics").items, ["graphic1"]);
  assert.deepEqual(retarget.board.graphics[0].over, ["shot2"]);
  assert.equal(retarget.board.graphics[0].size, 75);
});

test("a single string link uses its endpoints, never a card crossed on the way", () => {
  const { board } = fixture();
  const result = editGraphic(
    {
      ...request(board),
      marks: [
        {
          kind: "link",
          from: "shot3",
          to: "graphic1",
          through: ["shot3", "shot2", "graphic1"],
        },
      ],
    },
    { target: "graphic1", over: null },
  );
  assert.deepEqual(result.board.graphics[0].over, ["shot3"]);
  assert.equal(composition(result.board).layers[0].start, 5);
});

test("a loose lens can be tuned, previewed and placed across the edit", () => {
  const { board } = fixture();
  const tuned = editGraphic(request(board, "graphic2"), {
    target: "graphic2",
    opacity: 65,
    over: null,
  });
  assert.equal(composition(tuned.board).layers.length, 0);
  const audition = includeGraphic(tuned.board, "graphic2");
  assert.equal(composition(tuned.board).layers.length, 0);
  assert.equal(includeGraphic(audition, "graphic2"), audition);
  const placed = editGraphic(request(tuned.board, "graphic2"), {
    target: "graphic2",
    over: [],
  });
  assert.deepEqual(placed.board, audition);
  assert.equal(placed.report, "Placed the vignette across the edit.");
  const [lens] = composition(placed.board).layers;
  assert.deepEqual([lens.start, lens.end], [0, 9]);
  assert.equal(graphicAlpha(lens, 5), 0.65);
});

test("the vertical version can move the mark while inheriting both layers and timing", () => {
  const { board } = fixture();
  const wide = includeGraphic(includeGraphic(board, "graphic2"), "graphic1");
  const updated = editGraphic(request(wide, "graphic1"), {
    target: "graphic1",
    edge: "end",
    duration: 2,
    fade: 0.4,
    opacity: 90,
  });
  const input = {
    ...request(updated.board),
    outputs: outputContext(updated.board, undefined, [], []),
  };
  const portrait = (part) =>
    proposeVersions(input, {
      source: "current",
      formats: ["9:16"],
      changes: [{ part, x: 50, y: 10, scale: 120 }],
    });
  assert.ok(portrait("graphic2").review);
  const [frame] = portrait("graphic1").authoring.frames;
  const vertical = composition(updated.board, undefined, frame);
  const [lens, mark] = vertical.layers;
  assert.equal(lens.graphic.style, "vignette");
  assert.deepEqual([mark.start, mark.end, mark.graphic.opacity], [7, 9, 90]);
  const pose = (g) => [g.x, g.y, g.size];
  assert.deepEqual(pose(mark.graphic), [50, 10, 120]);
  assert.deepEqual(
    pose(composition(updated.board).layers[1].graphic),
    [0, 100, 100],
  );
});

test("the tool and new edit plans accept only the built-in art and meaningful settings", async () => {
  const { board } = fixture();
  const choices = graphicTool.function.parameters.properties.style.enum;
  assert.ok(choices.includes("wordmark") && choices.includes("vignette"));
  const { graphics } = draftLayers(board.shots, [
    { style: "vignette", over: [], opacity: 80 },
    { style: "wordmark", over: [2], size: 90 },
  ]);
  assert.deepEqual(
    graphics.map((g) => [g.name, g.over]),
    [
      ["Vignette", []],
      ["Wordmark", ["shot2"]],
    ],
  );
  const external = [{ style: "svg" }, { src: "/other.svg" }, { svg: "<svg/>" }];
  for (const fields of external)
    assert.ok(!validGraphic({ ...graphics[0], ...fields }, board));
  for (const bad of [
    ...external,
    { color: "#222222" },
    { size: 60 },
    { x: 50 },
    { y: 50 },
    { text: "Title" },
    { over: ["shot4"] },
    { over: ["shot2", "shot2"] },
  ]) {
    const rejected = await runPlan(request(board, "graphic2"), [
      { name: "graphic", args: { target: "graphic2", over: [] } },
      { name: "graphic", args: { target: "graphic2", ...bad } },
    ]);
    assert.ok(rejected.review, JSON.stringify(bad));
    assert.equal(rejected.board, board);
    assert.deepEqual(rejected.changed, []);
  }
  assert.ok(
    editGraphic(request(board, "graphic1", "shot1"), {
      target: "graphic1",
      over: ["shot2"],
    }).review,
  );
  assert.ok(
    editGraphic(request(board, "graphic1"), {
      target: "graphic2",
      over: [],
    }).review,
  );
  const workspace = emptyPage("Workspace", "", true).board;
  workspace.graphics = board.graphics;
  assert.equal(includeGraphic(workspace, "graphic2"), workspace);
  assert.ok(
    editGraphic(request(workspace, "graphic2"), {
      target: "graphic2",
      over: [],
    }).review,
  );
});
