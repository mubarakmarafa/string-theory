import test from "node:test";
import assert from "node:assert/strict";
import { perform, readBoard, readString } from "../server/agent.mjs";
import {
  initial,
  classify,
  sample,
  alignSpeech,
  reviseSpeech,
  wordsAt,
} from "../src/model.ts";
const board = structuredClone(initial);
const assign = { name: "assign", args: { shot: "shot1", line: "line3" } };
const first = { x: 30, y: 20 },
  end = { x: 140, y: 190 };
const rect = (x, y) => ({
  x,
  y,
  width: 90,
  height: 70,
  right: x + 90,
  bottom: y + 70,
});
const boxes = new Map([
  ["shot1", rect(0, 0)],
  ["line2", rect(0, 150)],
  ["line3", rect(110, 150)],
]);
const mark = (...points) => classify({ at: 100, points }, boxes);
const plan = (...marks) => ({ board, marks, speech: [] });
test("an explicit annotation across cards never becomes a tentative link", () => {
  const stroke = classify(
    { at: 100, points: [first, { x: 98, y: 168 }] },
    boxes,
    true,
  );
  assert.equal(stroke.kind, "stroke");
  assert.equal(stroke.uncertain, false);
});
test("direction, names, timing, and ordered speech focus survive sampling", () => {
  const line = mark(first, end);
  assert.equal(line.kind, "link");
  const input = plan(line);
  input.speech.push({
    start: 105,
    end: 125,
    text: "that one",
    focus: [{ id: "line3", at: 112 }],
  });
  const result = readString(input);
  assert.equal(result.marks[0].start.name, "The grove");
  assert.equal(result.marks[0].end.name, "Line 3");
  assert.equal(readBoard(board).shots[0].type, "shot");
  assert.equal(result.speech[0].focus[0].name, "Line 3");
  assert.equal(mark(end, first).from, "line3");
  assert.deepEqual(sample([first, end], 64).at(-1), end);
});
test("a loop around a card selects the object without crossing its edge", () => {
  const loop = mark(
    { x: -30, y: -30 },
    { x: 125, y: -30 },
    { x: 125, y: 99 },
    { x: -30, y: 99 },
    { x: -30, y: -30 },
  );
  assert.equal(loop.kind, "circle");
  assert.deepEqual(loop.through, ["shot1"]);
});
test("a near miss sticks until resolved, including when speech corrects it", () => {
  const slip = mark(first, { x: 98, y: 168 });
  assert.equal(slip.to, "line2");
  const input = plan(slip);
  const wrong = perform(input, [
    { name: "assign", args: { shot: "shot1", line: "line2" } },
  ]);
  assert.equal(wrong.review, true);
  assert.equal(wrong.board.shots[0].line, "line2");
  input.speech = [
    { start: slip.end + 1, text: "I meant line three", focus: [] },
  ];
  const fixed = perform(input, [assign]);
  assert.equal(fixed.review, false);
  assert.equal(fixed.board.shots[0].line, "line3");
  assert.deepEqual(board, initial);
});
test("multiple actions are atomic and readback omits unchanged objects", () => {
  const same = { name: "assign", args: { shot: "shot2", line: "line2" } };
  const cast = { name: "cast", args: { line: "line3", voice: "Leo" } };
  const result = perform(plan(), [assign, same, cast]);
  assert.equal(result.board.lines[2].voice, 1);
  assert.deepEqual(result.changed, ["shot1", "line3"]);
  assert.ok(!result.report.includes("Line 2"));
  assert.throws(() =>
    perform(plan(), [
      assign,
      { name: "assign", args: { shot: "shot5", line: "line1" } },
    ]),
  );
  assert.deepEqual(board, initial);
  assert.deepEqual(
    perform(plan(), [
      assign,
      { name: "report", args: { purpose: "clarify", message: "Which one?" } },
    ]).board,
    initial,
  );
});
test("undo needs history and swaps keep audio at its old timing", () => {
  const undo = { name: "undo", args: {} };
  assert.equal(perform(plan(), [undo]).review, true);
  assert.equal(perform({ ...plan(), canUndo: true }, [undo]).undo, true);
  const changed = perform(plan(), [
    { name: "swap", args: { first: "shot1", second: "shot2" } },
  ]);
  assert.equal(changed.board.shots[0].name, "First look");
  assert.equal(changed.board.shots[0].line, "line1");
});
test("starting in the gutter keeps a freehand stroke even near a card", () => {
  const stroke = mark({ x: 96, y: 64 }, end);
  assert.equal(stroke.kind, "stroke");
  assert.equal(stroke.from, undefined);
});
test("timed words follow successive visits and keep the full direction", () => {
  const text = "Use this one here instead.";
  const segment = {
    text,
    start: 1000,
    end: 4200,
    focus: [
      { id: "shot1", at: 1020 },
      { id: "line2", at: 2300 },
      { id: "shot1", at: 3800 },
    ],
  };
  alignSpeech(segment, [
    { start: 0.2, text: "Use this one " },
    { start: 1.3, text: "here " },
    { start: 2.81, text: "instead." },
  ]);
  assert.equal(wordsAt({ kind: "hover", to: "line2" }, segment), "here");
  assert.equal(
    wordsAt({ kind: "hover", to: "shot1" }, segment),
    "Use this one … instead.",
  );
  assert.equal(wordsAt({ kind: "link" }, segment), text);
  assert.equal(segment.text, text);
  assert.equal(
    wordsAt(
      { kind: "hover", to: "line2" },
      { ...segment, focus: [{ id: "line2", at: 2000 }] },
    ),
    text,
  );
});
test("a corrected word follows its pointing visit, including repeated words", () => {
  const original = {
    text: "Lift this and lift this.",
    start: 1000,
    end: 3400,
    focus: [
      { id: "shot2", at: 1000, words: "Lift this" },
      { id: "shot3", at: 1900, words: "and lift this." },
    ],
  };
  const revised = reviseSpeech(original, "Lift this and soften this.");
  const phrases = (s) =>
    s.focus.map(({ id }) => wordsAt({ kind: "hover", to: id }, s));
  assert.deepEqual(phrases(revised), ["Lift this", "and soften this."]);
  assert.equal(revised.focus[1].at, 1900);
  assert.equal(original.focus[1].words, "and lift this.");
  assert.equal(reviseSpeech(original, "   "), original);
  const rewrite = reviseSpeech(original, "  Keep both\n dim. ");
  assert.deepEqual(phrases(rewrite), ["Keep both dim.", "Keep both dim."]);
});
test("a silent shot to line link cannot turn into a swap or drift to another line", () => {
  const swap = { name: "swap", args: { first: "shot1", second: "shot3" } };
  const other = { name: "assign", args: { shot: "shot1", line: "line2" } };
  for (const m of [mark(first, end), mark(end, first)]) {
    const input = plan(m);
    for (const calls of [[swap], [other], [assign, swap]]) {
      const result = perform(input, calls);
      assert.equal(result.review, true);
      assert.deepEqual(result.board, initial);
      assert.deepEqual(result.changed, []);
    }
    assert.equal(perform(input, [assign]).board.shots[0].line, "line3");
    assert.equal(
      perform(input, [
        { name: "report", args: { purpose: "clarify", message: "This line?" } },
      ]).report,
      "This line?",
    );
    input.speech.push({ text: "Swap the first and third shots instead." });
    assert.equal(perform(input, [swap]).board.shots[0].name, "Citrus burst");
  }
});

test("groups carry named members in click order and do not imply a link", () => {
  const group = {
    kind: "group",
    through: ["line3", "shot1"],
    points: [end, first],
  };
  const input = plan(group);
  const read = readString(input).marks[0];
  assert.deepEqual(
    read.objects.map((o) => o.name),
    ["Line 3", "The grove"],
  );
  assert.equal(read.start, undefined);
  assert.equal(read.end, undefined);
  const result = perform(input, [assign]);
  assert.equal(result.review, true);
  assert.deepEqual(result.changed, []);
  assert.deepEqual(result.board, board);
  input.speech.push({ text: "Use that line here.", focus: [] });
  assert.equal(perform(input, [assign]).board.shots[0].line, "line3");
});
