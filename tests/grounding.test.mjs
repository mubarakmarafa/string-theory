import test from "node:test";
import assert from "node:assert/strict";
import { frameAt, neighbors, readBoard } from "../src/grounding.mjs";
import { initial } from "../src/model.ts";
import { perform, readString } from "../server/agent.mjs";
import { cutTiming } from "../src/timing.mjs";

const board = structuredClone(initial);
const cut = {
  id: "cut1",
  name: "Cut 1",
  first: "shot3",
  second: "shot2",
  before: 2,
  after: 3,
  offset: -0.5,
};
board.cuts.push(cut);
const geometry = {
  line4: [0, -250, 140, 90],
  shot2: [5, -100, 150, 110],
  line2: [5, 90, 155, 90],
  shot3: [195, -100, 150, 110],
};
const input = (id, extra) => ({
  board,
  world: geometry,
  marks: [{ kind: "group", through: [id] }],
  speech: [{ text: "Adjust this.", focus: [] }],
  ...extra,
});
const grade = (shot) => ({
  name: "grade",
  args: { shot, name: "Warm", controls: [{ key: "warmth", value: 9 }] },
});
const assign = (line) => ({ name: "assign", args: { shot: "shot2", line } });

test("relative references use card positions, resist zoom, and exclude ties and diagonals", () => {
  const near = { above: "line4", below: "line2", right: "shot3" };
  assert.deepEqual(neighbors(geometry, "shot2"), near);
  const zoomed = Object.fromEntries(
    Object.entries(geometry).map(([id, [x, y, w, h]]) => [
      id,
      [x * 2 + 440, y * 2 - 120, w * 2, h * 2],
    ]),
  );
  assert.deepEqual(neighbors(zoomed, "shot2"), near);
  assert.equal(
    neighbors({ ...geometry, line1: [8, -250, 140, 90] }, "shot2").above,
    undefined,
  );
  assert.equal(neighbors(geometry, "shot3").below, undefined);
  assert.equal(
    neighbors({ ...geometry, line4: [0, NaN, 20, 0] }, "shot2").above,
    undefined,
  );
});

test("assigning from a direction leaves other slots alone, including a missing neighbor", () => {
  const result = perform(input("shot2"), [assign("above")]);
  assert.equal(result.board.shots[1].line, "line4");
  const back = perform(input("shot2", { board: result.board }), [
    assign("below"),
  ]);
  assert.deepEqual(back.board, board);
  const missing = perform(input("shot2", { world: {} }), [assign("above")]);
  assert.equal(missing.review, true);
  assert.deepEqual(missing.board, board);
  assert.equal(missing.changed.length, 0);
});

test("a selected line can refer to the picture above without opening unrelated shots", () => {
  assert.deepEqual(perform(input("line2"), [grade("above")]).changed, [
    "shot2",
  ]);
  for (const arg of ["shot3", "left", "frame"]) {
    const result = perform(input("line2"), [grade(arg)]);
    assert.equal(result.review, true);
    assert.deepEqual(result.board, board);
  }
});

test("a trimmed J-cut has separate source, card, sound and picture times", () => {
  assert.deepEqual(cutTiming(board, cut), {
    firstDuration: 7,
    secondDuration: 7,
    start: 5,
    split: 2,
    end: 5,
  });
  const at = (seconds) => frameAt(board, { id: cut.id, seconds });
  assert.deepEqual(at(1.75), {
    card: "cut1",
    seconds: 1.75,
    picture: "shot3",
    name: "Citrus burst",
    sourceSeconds: 6.75,
    sound: "shot2",
  });
  assert.equal(at(2).picture, "shot2");
  assert.equal(at(2).sourceSeconds, 0);
  assert.equal(at(4.1).sourceSeconds, 2.1);
  assert.equal(at(5).sourceSeconds, 3);
  for (const invalid of [-0.2, 5.1, NaN, Infinity, undefined])
    assert.equal(at(invalid), undefined);
  assert.equal(frameAt(board, { id: "lost", seconds: 1 }), undefined);
  const ad = frameAt(board, { id: "board", seconds: 15.5 });
  assert.equal(ad.picture, "shot3");
  assert.equal(ad.sound, "line3");
  assert.equal(ad.sourceSeconds, 0.5);
});

test("a source grade uses the visible frame, never a forged, missing or stale target", () => {
  const playhead = { id: "cut1", seconds: 1.75, picture: "shot1" };
  const result = perform(input("cut1", { playhead }), [grade("frame")]);
  assert.deepEqual(result.changed, ["shot3"]);
  assert.equal(result.board.shots[2].look.warmth, 9);
  assert.deepEqual(result.board.cuts, board.cuts);
  assert.deepEqual(result.board.lines, board.lines);
  assert.deepEqual(
    perform(input("shot4", { playhead }), [grade("frame")]).changed,
    [],
  );
  assert.deepEqual(perform(input("cut1"), [grade("frame")]).changed, []);
});

test("a swap carries visual evidence, and edits keep the slot's assigned voice", () => {
  const result = perform(input("shot1"), [
    { name: "swap", args: { first: "shot1", second: "shot4" } },
  ]);
  const snapshot = readBoard(result.board, geometry);
  assert.match(snapshot.shots[0].picture, /coast/);
  assert.deepEqual(snapshot.shots[0].cue, [0, 8]);
  assert.deepEqual(snapshot.lines[0].usedBy, ["shot1"]);
  assert.equal(snapshot.cuts[0].timing.split, 2);
  assert.deepEqual(snapshot.cuts[0].voiceoverLines, []);
  assert.match(snapshot.cuts[0].audio, /Source sound only/);
  assert.deepEqual(snapshot.lines[1].near, { above: "shot2" });
  const rewrite = (line) => ({
    name: "rewrite",
    args: { line, words: "An afternoon by the water." },
  });
  const plan = input("shot1", { board: result.board });
  assert.deepEqual(perform(plan, [rewrite("line1")]).changed, ["line1"]);
  assert.deepEqual(
    perform(plan, [rewrite("line1"), rewrite("line4")]).board,
    result.board,
  );
});

test("a loop's grazed ends don't compete with its actual members", () => {
  const scene = input("shot4");
  Object.assign(scene.marks[0], { kind: "circle", from: "shot3", to: "shot3" });
  const [loop] = readString(scene).marks;
  assert.equal(loop.start, undefined);
  assert.deepEqual(loop.objects, [{ id: "shot4", name: "The coast" }]);
  assert.deepEqual(perform(scene, [grade("shot3")]).changed, []);
  const question = "Which picture?";
  const clarification = perform(scene, [
    {
      name: "report",
      args: {
        purpose: "clarify",
        message: "A long introduction. ".repeat(10) + question,
      },
    },
  ]);
  assert.equal(clarification.report, question);
});

test("both ends of an explicit pair and every selected move must stay in scope", async () => {
  const { runPlan } = await import("../server/runtime.mjs");
  const swap = { name: "swap", args: { first: "shot2", second: "shot4" } };
  const move = {
    name: "move",
    args: {
      ids: ["line4"],
      relation: "nudge",
      anchor: null,
      gap: 0,
      dx: 10,
      dy: 0,
    },
  };
  for (const kind of ["circle", "group", "point"]) {
    const scene = input("shot2", {
      marks: [{ kind, through: ["shot2", "shot3"] }],
    });
    assert.equal(perform(scene, [swap]).review, true);
    assert.equal((await runPlan(scene, [move], perform)).review, true);
    scene.marks[0].through = ["shot2", "line2"];
    const foreign = { name: "assign", args: { shot: "shot4", line: "line2" } };
    for (const call of [foreign, assign("line4")])
      assert.deepEqual(perform(scene, [call]).board, board);
  }
});

test("erasing a paused clip mark invalidates its old frame", () => {
  for (const marks of [[], [{ kind: "hover", through: ["shot4"] }]]) {
    const scene = input("cut1", {
      marks,
      playhead: { id: "cut1", seconds: 2.3 },
    });
    const result = perform(scene, [grade("frame")]);
    assert.equal(result.review, true);
    assert.deepEqual(result.board, board);
  }
});

test("spoken repair redraws the accepted pair in the original drawing direction", async () => {
  const { resolvedLink } = await import("../src/model.ts");
  const target = structuredClone(board);
  target.shots[0].line = "line3";
  const boxes = new Map([
    ["shot1", { left: 0, top: 0, width: 90, height: 70 }],
    ["line3", { left: 200, top: 100, width: 100, height: 100 }],
  ]);
  for (const reversed of [false, true]) {
    const [from, to] = reversed ? ["line2", "shot1"] : ["shot1", "line2"];
    const mark = {
      kind: "link",
      from,
      to,
      through: [from, to],
      points: [],
      uncertain: true,
    };
    const fixed = resolvedLink(mark, board, target, boxes);
    const pair = reversed ? ["line3", "shot1"] : ["shot1", "line3"];
    assert.deepEqual([fixed.from, fixed.to], pair);
    assert.deepEqual(fixed.through, pair);
    assert.deepEqual(fixed.points[reversed ? 0 : 1], { x: 250, y: 150 });
    assert.equal(fixed.uncertain, false);
    assert.equal(resolvedLink(mark, board, board, boxes), mark);
    assert.equal(mark.uncertain, true);
  }
});
