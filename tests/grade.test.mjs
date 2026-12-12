import test from "node:test";
import assert from "node:assert/strict";
import { direct, perform, readBoard } from "../server/agent.mjs";
import { initial } from "../src/model.ts";

const plan = (board = initial) => ({
  board,
  marks: [{ kind: "group", through: ["shot2"] }],
  speech: [
    { text: "Warm this up. Leave warmth and saturation controls.", focus: [] },
  ],
});
const grade = (controls, overrides = {}) => ({
  name: "grade",
  args: { shot: "shot2", name: "Citrus dusk", controls, ...overrides },
});
const warm = grade([
  { key: "warmth", value: 24 },
  { key: "saturation", value: null },
]);

test("the agent chooses the inspector controls and sets a look on one picture", async (t) => {
  let request;
  t.mock.method(globalThis, "fetch", async (_, options) => {
    request = JSON.parse(options.body);
    const call = {
      function: { name: warm.name, arguments: JSON.stringify(warm.args) },
    };
    return Response.json({ choices: [{ message: { tool_calls: [call] } }] });
  });
  const result = await direct(plan(), "test");
  const tool = request.tools.find((t) => t.function.name === "grade").function;
  assert.equal(tool.strict, true);
  assert.equal(
    tool.parameters.properties.controls.items.additionalProperties,
    false,
  );
  assert.deepEqual(result.changed, ["shot2"]);
  assert.equal(result.review, false);
  const look = result.board.shots[1].look;
  assert.deepEqual(look, {
    name: "Citrus dusk",
    controls: ["warmth", "saturation"],
    saturation: 0,
    contrast: 0,
    brightness: 0,
    warmth: 24,
  });
  assert.deepEqual(readBoard(result.board).shots[1].look, look);
  assert.equal(result.board.shots[1].image, initial.shots[1].image);
  assert.equal(result.board.shots[1].line, initial.shots[1].line);
  assert.equal(initial.shots[1].look, undefined);
  assert.match(result.report, /Citrus dusk on First look/);
});

test("exposing sliders alone preserves manual settings and omitted adjustments", () => {
  const { board } = perform(plan(), [warm]);
  board.shots[1].look.saturation = -16;
  const controls = grade([
    { key: "saturation", value: null },
    { key: "brightness", value: null },
  ]);
  const result = perform(plan(board), [controls]);
  const look = result.board.shots[1].look;
  assert.deepEqual(look.controls, ["saturation", "brightness"]);
  assert.equal(look.saturation, -16);
  assert.equal(look.warmth, 24);
  assert.equal(look.brightness, 0);
  assert.deepEqual(perform(plan(result.board), [controls]).changed, []);
  const revised = perform(plan(result.board), [
    grade([
      { key: "saturation", value: 0 },
      { key: "brightness", value: 100 },
      { key: "warmth", value: -100 },
      { key: "contrast", value: 12 },
    ]),
  ]);
  assert.equal(revised.board.shots[1].look.saturation, 0);
  assert.equal(revised.board.shots[1].look.brightness, 100);
  assert.equal(revised.board.shots[1].look.warmth, -100);
});

test("the look travels with its image while the voiceover stays at its slot", () => {
  const { board } = perform(plan(), [warm]);
  const result = perform(
    {
      board,
      marks: [
        {
          kind: "link",
          from: "shot2",
          to: "shot3",
          through: ["shot2", "shot3"],
        },
      ],
      speech: [],
    },
    [{ name: "swap", args: { first: "shot2", second: "shot3" } }],
  );
  assert.equal(result.board.shots[1].look, undefined);
  assert.deepEqual(result.board.shots[2].look, board.shots[1].look);
  assert.equal(result.board.shots[2].name, board.shots[1].name);
  assert.equal(result.board.shots[2].line, "line3");
});

test("silent marks, replies alone and selections that exclude the image cannot create a look", () => {
  const input = plan();
  for (const speech of [
    [],
    [{ text: "   ", replies: [{ text: "Warm it up?" }] }],
  ]) {
    for (const marks of [
      input.marks,
      [{ kind: "link", from: "shot2", to: "line3" }],
    ]) {
      const result = perform({ ...input, marks, speech }, [warm]);
      assert.deepEqual(result.changed, []);
      assert.equal(result.review, true);
    }
  }
  assert.equal(
    perform({ ...input, marks: [{ kind: "group", through: ["shot1"] }] }, [
      warm,
    ]).review,
    true,
  );
});

test("a bad slider rejects the whole batch, including earlier edits", () => {
  const board = structuredClone(initial);
  const assign = { name: "assign", args: { shot: "shot2", line: "line1" } };
  for (const invalid of [
    [],
    null,
    [null],
    [{ key: "exposure", value: 1 }],
    [{ key: "contrast" }],
    [
      { key: "contrast", value: 12 },
      { key: "contrast", value: null },
    ],
    [{ key: "brightness", value: 1, extra: true }],
    ...[101, -101, 0.1, "10", false].map((value) => [
      { key: "saturation", value },
    ]),
  ]) {
    assert.throws(
      () => perform(plan(board), [assign, grade(invalid)]),
      /Invalid tool/,
    );
    assert.deepEqual(board, initial);
  }
  for (const name of ["  ", "a".repeat(37), "First\nlook"]) {
    const result = perform(plan(board), [
      assign,
      grade(warm.args.controls, { name }),
    ]);
    assert.deepEqual(result.board, initial);
    assert.deepEqual(result.changed, []);
    assert.equal(result.review, true);
  }
});
