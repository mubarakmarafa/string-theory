import test from "node:test";
import assert from "node:assert/strict";
import { moveTool, moveCards } from "../server/move.mjs";

const board = {
  shots: [{ id: "shot1", name: "The grove" }],
  lines: [{ id: "line1", name: "Line 1" }],
  cuts: [{ id: "cut1", name: "Cut 1" }],
};
const layout = {
  shot1: [100, 200, 300, 240],
  line1: [10, 40, 100, 60],
  cut1: [-100, 60, 80, 100],
};
const place = {
  ids: ["line1"],
  relation: "below",
  anchor: "shot1",
  gap: 20,
  dx: 0,
  dy: 0,
};
const nudge = {
  ids: ["line1", "cut1"],
  relation: "nudge",
  anchor: null,
  gap: 0,
  dx: 23,
  dy: -65,
};

test("the strict tool names every field and places cards by their measured edges", () => {
  const { strict, parameters } = moveTool.function;
  assert.equal(strict, true);
  assert.equal(parameters.additionalProperties, false);
  assert.deepEqual(parameters.required, Object.keys(place));
  for (const [relation, x, y] of [
    ["left", -20, 290],
    ["right", 420, 290],
    ["above", 200, 120],
    // The shot height includes its caption.
    ["below", 200, 460],
  ]) {
    const result = moveCards({ board, layout }, { ...place, relation });
    assert.deepEqual(result.changed, ["line1"]);
    assert.deepEqual(result.offsets, { line1: { x: x - 10, y: y - 40, z: 1 } });
    assert.match(result.report, /Line 1.*The grove/);
  }
});

test("a spoken nudge preserves manual offsets, relative depth and the undo snapshot", () => {
  const offsets = {
    shot1: { x: -40, y: 6, z: 7 },
    line1: { x: 4.5, y: 2, z: 5 },
    cut1: { x: -8, y: 0, z: 3 },
  };
  const input = {
    board,
    layout,
    offsets,
    marks: [{ kind: "group", through: nudge.ids }],
  };
  const snapshot = structuredClone(input);
  const result = moveCards(input, nudge);
  assert.deepEqual(result.offsets, {
    shot1: { x: -40, y: 6, z: 7 },
    line1: { x: 27.5, y: -63, z: 9 },
    cut1: { x: 15, y: -65, z: 8 },
  });
  assert.deepEqual(result.changed, nudge.ids);
  assert.match(result.report, /23 right and 65 up/);
  assert.deepEqual(input, snapshot);
});

test("a group moves as one relative to an anchor outside the selection", () => {
  const input = {
    board,
    layout,
    marks: [{ kind: "group", through: nudge.ids }],
  };
  const result = moveCards(input, {
    ...place,
    ids: nudge.ids,
    relation: "right",
    gap: 12,
  });
  // Group starts at (-100,40), its centre is at y=100.
  assert.deepEqual(result.offsets, {
    line1: { x: 512, y: 220, z: 1 },
    cut1: { x: 512, y: 220, z: 2 },
  });
  const outside = { ...nudge, ids: ["shot1"] };
  assert.equal(moveCards(input, outside).review, true);
  assert.deepEqual(moveCards({ board, layout }, outside).changed, ["shot1"]);
});

test("invalid moves ask for correction and return no partial layout", () => {
  const input = { board, layout };
  for (const args of [
    { ...place, ids: [] },
    { ...place, ids: ["line1", "line1"] },
    { ...place, ids: ["line1", "missing"] },
    { ...place, ids: ["__proto__"] },
    { ...place, anchor: "line1" },
    { ...place, anchor: "missing" },
    { ...place, dx: 2 },
    { ...place, gap: -1 },
    { ...place, gap: 501 },
    { ...place, relation: "inside" },
    { ...place, extra: true },
    { ...nudge, dx: Infinity },
    { ...nudge, dx: -2001 },
    { ...nudge, dy: 0.5 },
    { ...nudge, anchor: "shot1" },
    { ...nudge, dx: 0, dy: 0 },
  ]) {
    const result = moveCards(input, args);
    assert.equal(result.review, true);
    assert.equal(result.offsets, undefined);
    assert.equal(result.changed, undefined);
  }
  for (const shot1 of [
    null,
    [0, 0, 1],
    [0, 0, 0, 5],
    [0, 0, 1, NaN],
    [10000, 0, 100, 100],
  ]) {
    assert.equal(
      moveCards({ board, layout: { ...layout, shot1 } }, place).review,
      true,
    );
  }
});
