import test from "node:test";
import assert from "node:assert/strict";
import { joinTool, joinClips } from "../server/join.mjs";
import { initial } from "../src/model.ts";

const layout = {
  shot1: [-520, -200, 240, 196],
  shot2: [-260, -200, 240, 196],
  shot3: [0, -200, 240, 196],
  shot4: [260, -200, 240, 196],
};
const pair = { first: "shot1", second: "shot2", target: null, offset: 0 };
const group = { kind: "group", through: ["shot2", "shot1"] };
const plan = { board: initial, layout, marks: [group] };

test("a join follows selection order and creates a card above the shot header", () => {
  const { strict, parameters } = joinTool.function;
  assert.equal(strict, true);
  assert.equal(parameters.additionalProperties, false);
  assert.deepEqual(parameters.required, Object.keys(pair));
  const offsets = { shot2: { x: 10, y: 0, z: 4 } };
  const input = structuredClone({ ...plan, offsets });
  const result = joinClips(input, pair);
  assert.equal(result.created, "cut1");
  assert.deepEqual(result.changed, ["cut1"]);
  assert.deepEqual(result.board.cuts[0], {
    id: "cut1",
    name: "Cut 1",
    first: "shot2",
    second: "shot1",
    offset: 0,
  });
  assert.deepEqual(result.offsets, {
    ...offsets,
    cut1: { x: -120, y: -464, z: 5 },
  });
  assert.match(result.report, /First look and The grove with a straight cut/);
  assert.deepEqual(input, { ...plan, offsets });
  assert.deepEqual(result.board.lines, initial.lines);
  assert.deepEqual(result.board.shots, initial.shots);
});

test("even a narrow thumbnail produces a full-size card above the composition", () => {
  for (const width of [14, 80, 162, 392]) {
    const board = {
      ...initial,
      assets: [{ id: "asset1", name: "Film", ref: "film" }],
      sections: [
        { kind: "shots", items: ["shot1", "shot2", "shot3", "shot4"] },
      ],
    };
    const input = {
      ...plan,
      board,
      layout: {
        ...layout,
        asset1: [-342, -334, 684, 435],
        shot2: [0, 115, width, 88],
      },
    };
    const { offsets } = joinClips(input, pair);
    assert.equal(offsets.cut1.x + 270 / 2, 0);
    assert.equal(offsets.cut1.y + 214 + 24, -334);
  }
});

test("a circle orders enclosed shots by position and ignores the path's contacts", () => {
  const marks = [
    { kind: "hover", through: ["shot4"] },
    { kind: "circle", from: "shot3", to: "shot3", through: ["shot1", "shot2"] },
  ];
  const moved = { ...layout, shot1: [30, -150, 240, 196] };
  const result = joinClips(
    { board: initial, layout: moved, marks },
    { ...pair, offset: -1.5 },
  );
  assert.equal(result.board.cuts[0].first, "shot2");
  assert.equal(result.board.cuts[0].second, "shot1");
  assert.equal(result.board.cuts[0].offset, -1.5);
  assert.match(result.report, /J-cut/);
  assert.deepEqual(marks[1].through, ["shot1", "shot2"]);
});

test("the next clip clears earlier cards and the four-clip limit preserves the board", () => {
  let input = { ...plan };
  for (let i = 1; i <= 4; i++) {
    const result = joinClips(input, pair);
    assert.equal(result.created, "cut" + i);
    assert.equal(result.offsets[result.created].y, -464 - 220 * (i - 1));
    input = { ...input, board: result.board, offsets: result.offsets };
  }
  const full = joinClips(input, pair);
  assert.equal(full.review, true);
  assert.equal(full.board, undefined);
  assert.equal(input.board.cuts.length, 4);
  const edited = joinClips(
    { ...input, marks: [] },
    { first: null, second: null, target: "cut4", offset: 1.5 },
  );
  assert.deepEqual(edited.changed, ["cut4"]);
  assert.equal(edited.board.cuts[3].offset, 1.5);
  assert.match(edited.report, /L-cut/);
});

test("adjusting a cut preserves the mix and only retires dials that own its timing", () => {
  const created = joinClips(plan, pair);
  const original = created.board.cuts[0];
  const mix = {
    name: "Soft",
    amount: 42,
    samples: [{ volume: 0.4, fade: 0.1 }],
  };
  const timing = {
    name: "Early",
    amount: 28,
    samples: [{ offset: 0, volume: 1 }],
  };
  Object.assign(original, { fade: 0.2, volume: 0.8, dials: [mix, timing] });
  const input = {
    board: created.board,
    marks: [{ kind: "group", through: ["cut1"] }],
    offsets: created.offsets,
  };
  const args = { first: null, second: null, target: "cut1", offset: 0.5 };
  const result = joinClips(input, args);
  assert.equal(result.created, undefined);
  assert.deepEqual(result.changed, ["cut1"]);
  assert.deepEqual(result.offsets, input.offsets);
  assert.deepEqual(result.board.cuts, [
    { ...original, offset: 0.5, dials: [mix] },
  ]);
  assert.deepEqual(original.dials, [mix, timing]);
  for (const bad of [
    { target: "cut4" },
    { target: "shot2" },
    { first: "shot1" },
  ])
    assert.equal(joinClips(input, { ...args, ...bad }).review, true);
  assert.equal(joinClips({ ...input, marks: [group] }, args).review, true);
});

test("ambiguous joins, invalid timing and missing geometry ask for clarification", () => {
  for (const through of [
    [],
    ["shot1"],
    ["shot1", "shot3"],
    ["shot1", "line2"],
    ["shot1", "shot2", "shot3"],
  ]) {
    for (const kind of ["circle", "group"]) {
      const result = joinClips({ ...plan, marks: [{ kind, through }] }, pair);
      assert.equal(result.review, true);
      assert.equal(result.created, undefined);
    }
  }
  for (const bad of [
    { second: "shot1" },
    { first: "shot5" },
    { first: "line1" },
    { target: "cut2" },
    { extra: 1 },
    { offset: 1.501 },
    { offset: -1.6 },
    { offset: Infinity },
    { offset: "0" },
  ])
    assert.equal(
      joinClips({ ...plan, marks: [] }, { ...pair, ...bad }).review,
      true,
    );
  for (const shot1 of [
    undefined,
    [0, 0, 0, 200],
    [0, 0, 200],
    [0, -99999, 240, 196],
  ])
    assert.equal(
      joinClips({ ...plan, layout: { ...layout, shot1 } }, pair).review,
      true,
    );
});
