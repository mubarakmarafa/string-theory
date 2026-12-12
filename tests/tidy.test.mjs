import test from "node:test";
import assert from "node:assert/strict";
import { initial } from "../src/model.ts";
import { tidyCards, tidyTool } from "../server/tidy.mjs";

function scene() {
  const board = structuredClone(initial);
  const layout = {};
  for (const [i, shot] of board.shots.entries()) {
    layout[shot.id] = [120 * i, 10, 100, 90];
    layout[shot.line] = [120 * i + 10, 150, 80, 65];
  }
  return { board, layout, offsets: {}, marks: [] };
}
function move({ layout, offsets }, id, x, y, z) {
  offsets[id] = { x, y, z };
  layout[id][0] += x;
  layout[id][1] += y;
}
const pair = { ids: ["line2", "line3"] };

test("a tidy uses only line IDs and restores the measured voice row in one edit", () => {
  const { strict, parameters } = tidyTool.function;
  assert.equal(strict, true);
  assert.equal(parameters.additionalProperties, false);
  assert.deepEqual(parameters.required, ["ids"]);
  assert.deepEqual(Object.keys(parameters.properties), ["ids"]);

  const input = scene();
  input.marks.push({ kind: "group", through: ["line3", "line2"] });
  move(input, "line2", -66.96, -588.46, 1);
  move(input, "line3", 618.68, 32.24, 2);
  input.layout.line2[0] += 0.00009;
  const before = structuredClone(input);
  const result = tidyCards(input, pair);
  assert.deepEqual(input, before);
  assert.deepEqual(result.changed, pair.ids);
  assert.deepEqual(result.offsets, {
    line2: { x: 0, y: 0, z: 3 },
    line3: { x: 0, y: 0, z: 4 },
  });
  assert.match(result.report, /Line 2.*Line 3/);
});

test("a speech-only tidy follows current assignments and the deepest caption", () => {
  const input = scene();
  input.board.shots[1].line = "line3";
  input.board.shots[2].line = "line2";
  move(input, "shot3", 10, 35, 6);
  move(input, "line2", 20, -100, 3);
  const result = tidyCards(input, pair);
  // Both lines share the original 50px gap below the lower picture.
  assert.deepEqual(result.offsets, {
    shot3: { x: 10, y: 35, z: 6 },
    line2: { x: 130, y: 35, z: 7 },
    line3: { x: -120, y: 35, z: 8 },
  });
});

test("a row clears successive obstacles without pushing another card", () => {
  const input = scene();
  input.board.cuts = [{ id: "cut1" }, { id: "cut2" }];
  input.layout.cut1 = [270, 250, 15, 60];
  input.layout.cut2 = [120, 155, 30, 60];
  const result = tidyCards(input, pair);
  assert.deepEqual(result.changed, pair.ids);
  assert.deepEqual(result.offsets, {
    line2: { x: 0, y: 180, z: 1 },
    line3: { x: 0, y: 180, z: 2 },
  });
  move(input, "line2", 0, 180, 1);
  move(input, "line3", 0, 180, 2);
  const repeat = tidyCards(input, pair);
  assert.deepEqual(repeat.changed, []);
  assert.deepEqual(repeat.offsets, result.offsets);
});

test("already aligned cards keep their depth even when a neighbour moves", () => {
  const input = scene();
  move(input, "line2", 0.0002, -0.0003, 5);
  move(input, "line3", -51, 61, 2);
  const result = tidyCards(input, pair);
  assert.deepEqual(result.changed, ["line3"]);
  assert.deepEqual(result.offsets.line2, input.offsets.line2);
  assert.deepEqual(result.offsets.line3, { x: 0, y: 0, z: 6 });
});

test("missing, incomplete and extra targets never produce a partial edit", () => {
  for (const kind of ["group", "circle"]) {
    const input = scene();
    input.marks.push({ kind, through: pair.ids });
    for (const args of [
      null,
      {},
      { ids: [] },
      { ids: ["line2"] },
      { ids: ["line2", "line2"] },
      { ids: ["line1", "line2", "line3"] },
      { ids: ["line2", "shot3"] },
      { ids: ["line2", "unknown"] },
      { ...pair, gap: 0 },
    ]) {
      const result = tidyCards(input, args);
      assert.equal(result.review, true);
      assert.equal(result.offsets, undefined);
    }
  }
});

test("ambiguous assignments, crowded pictures and invalid measurements ask for help", () => {
  for (const breakScene of [
    ({ board }) => (board.shots[0].line = "line2"),
    ({ board }) => (board.shots[1].line = "line1"),
    ({ layout }) => (layout.shot3[0] = 155),
    ({ layout }) => (layout.shot2[2] = NaN),
    ({ layout }) => delete layout.line1,
    ({ offsets }) => (offsets.line2 = { x: 1, y: Infinity, z: 3 }),
  ]) {
    const input = scene();
    breakScene(input);
    const result = tidyCards(input, pair);
    assert.equal(result.review, true);
    assert.equal(result.offsets, undefined);
  }
});
