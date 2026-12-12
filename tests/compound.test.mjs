import assert from "node:assert/strict";
import test from "node:test";
import { perform } from "../server/agent.mjs";
import { runPlan } from "../server/runtime.mjs";
import { initial } from "../src/model.ts";

const scene = (...ids) => ({
  board: structuredClone(initial),
  marks: [{ kind: "group", through: ids }],
  speech: [{ text: "Adjust this one.", start: 500, focus: [] }],
});
const link = {
  kind: "link",
  from: "shot1",
  to: "line4",
  through: ["shot1", "line3", "line4"],
  end: 400,
};
const assign = (shot, line) => ({ name: "assign", args: { shot, line } });
const grade = (shot, controls = [{ key: "brightness", value: 10 }]) => ({
  name: "grade",
  args: { shot, name: "Image", controls },
});
const swap = { name: "swap", args: { first: "shot1", second: "shot2" } };

test("a separate link cannot authorize changes to a shared voice it crossed", async () => {
  const input = scene("shot2");
  input.board.shots[1].line = "line3";
  input.marks.push(link);
  const mix = {
    name: "mix_voice",
    args: { target: "line3", rate: null, start: null, volume: 0.7 },
  };
  const pair = assign("shot1", "line4");
  for (const call of [
    mix,
    { name: "cast", args: { line: "line3", voice: "Leo" } },
  ]) {
    const blocked = await runPlan(input, [pair, call], perform);
    assert.equal(blocked.review, true);
    assert.match(blocked.report, /also plays over Citrus burst/);
    assert.deepEqual(blocked.board, input.board);
    assert.deepEqual(blocked.changed, []);
  }
  const hovered = {
    ...input,
    marks: [{ kind: "hover", through: ["shot2"] }, link],
  };
  for (const target of ["line3", "line1"]) {
    const result = await runPlan(
      hovered,
      [pair, { ...mix, args: { ...mix.args, target } }],
      perform,
    );
    assert.equal(result.review, true);
    assert.deepEqual(result.board, input.board);
  }
  assert.deepEqual(perform(hovered, [assign("shot1", "line3")]).changed, [
    "shot1",
    "line3",
  ]);
  input.marks[0].through.push("line3");
  const ok = await runPlan(input, [pair, mix], perform);
  assert.equal(ok.board.shots[0].line, "line4");
  assert.equal(ok.board.lines[2].sound.volume, 0.7);
});

test("a spoken correction can replace one endpoint while unrelated cards stay protected", () => {
  const input = scene("shot2", "line2");
  input.marks.push({ ...link, uncertain: true });
  for (const [shot, line] of [
    ["shot1", "line3"],
    ["shot3", "line4"],
  ]) {
    const result = perform(input, [assign(shot, line)]);
    assert.deepEqual(result.changed, [shot, line]);
    assert.equal(result.review, false);
  }
  for (const call of [
    assign("shot3", "line1"),
    grade("shot3"),
    { name: "rewrite", args: { line: "line3", words: "A new read." } },
  ]) {
    const result = perform(input, [assign("shot1", "line4"), call]);
    assert.equal(result.review, true);
    assert.deepEqual(result.board, input.board);
    assert.deepEqual(result.changed, []);
  }
});

test("a paused frame follows the picture through a swap in either call order and a board move", async () => {
  const move = {
    name: "move",
    args: {
      ids: ["shot2"],
      relation: "nudge",
      anchor: null,
      gap: 0,
      dx: 30,
      dy: 0,
    },
  };
  for (const playhead of [
    { id: "shot2", seconds: 2 },
    { id: "board", seconds: 10 },
    { id: "cut1", seconds: 3 },
  ]) {
    const input = scene("shot2");
    input.playhead = playhead;
    if (playhead.id === "cut1") {
      input.marks[0].through.push("cut1");
      input.board.cuts.push({
        id: "cut1",
        name: "Cut 1",
        first: "shot1",
        second: "shot2",
        before: 2,
        offset: 1.5,
      });
    }
    for (const calls of [
      [swap, grade("frame"), move],
      [move, grade("frame"), swap],
    ]) {
      const result = await runPlan(input, calls, perform);
      assert.equal(result.review, false);
      assert.equal(result.offsets.shot2.x, 30);
      assert.equal(result.board.shots[0].name, "First look");
      assert.equal(result.board.shots[0].look.brightness, 10);
      assert.equal(result.board.shots[1].look, undefined);
      assert.match(result.report, /Image on First look/);
      assert.deepEqual(result.board.cuts, input.board.cuts);
    }
  }
});

test("neither a link nor a swap into a selected slot authorizes an old frame", () => {
  const input = scene("shot1");
  input.playhead = { id: "shot2", seconds: 2 };
  input.marks.push({ ...link, from: "shot2", through: ["shot2", "line4"] });
  const result = perform(input, [swap, grade("frame")]);
  assert.equal(result.review, true);
  assert.deepEqual(result.board, initial);
  assert.deepEqual(result.changed, []);
});

test("a grade only releases custom sliders whose actual settings change", async () => {
  const input = scene("shot2");
  const control = {
    name: "control",
    args: {
      target: "shot2",
      name: "Late Sun",
      amount: 60,
      preset: "custom",
      code: "return {warmth: amount*0.6, contrast: -amount*0.3};",
    },
  };
  const { board } = await runPlan(input, [control], perform);
  const [dial] = board.shots[1].dials;
  assert.equal(dial.name, "Late Sun");
  const adjust = (warmth) =>
    perform({ ...input, board }, [
      grade("shot2", [
        { key: "brightness", value: 10 },
        { key: "warmth", value: warmth },
        { key: "contrast", value: null },
      ]),
    ]).board.shots[1];
  for (const warmth of [null, 36]) {
    const shot = adjust(warmth);
    assert.equal(shot.look.brightness, 10);
    assert.equal(shot.look.warmth, 36);
    assert.equal(shot.look.contrast, -18);
    assert.deepEqual(shot.dials, [dial]);
  }
  assert.deepEqual(adjust(40).dials, []);
});
