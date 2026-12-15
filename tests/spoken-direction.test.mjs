import test from "node:test";
import assert from "node:assert/strict";
import { resolveDirection } from "../src/spokenDirection.ts";

const at = { x: 45, y: 92 };
const target = (id, time, voice, kind = "hover") => ({
  at: time,
  end: time,
  through: [id],
  points: [at],
  kind,
  voice,
});
const selection = target("shot1", 20, undefined, "group");
const closed = {
  end: 200,
  text: "",
  marks: [selection],
  said: [],
  selection: 20,
};

test("a quiet finish discards only the hover and does not send the original selection twice", () => {
  const marks = [selection, target("shot2", 88, 55)];
  const result = resolveDirection(
    { ...closed, marks },
    { result: "empty", segments: [] },
  );
  assert.equal(result.empty, true);
  assert.deepEqual(result.marks, [selection]);
  assert.deepEqual(result.speech, []);
  const arrow = target("shot2", 136, undefined, "link");
  const drawn = resolveDirection(
    { ...closed, marks: [...marks, arrow] },
    { result: "empty", segments: [] },
  );
  assert.equal(drawn.empty, false);
  assert.deepEqual(drawn.marks, [selection, arrow]);
});

test("sealed captions include earlier parts once and retain only the visits that were spoken", () => {
  const first = { start: 30, end: 90, text: "Bring this", focus: [] };
  const last = { start: 130, end: 200, text: "over here", focus: [] };
  const marks = [
    selection,
    target("shot2", 51, 30),
    target("shot3", 101, 90),
    target("shot4", 155, 130),
  ];
  const result = resolveDirection(
    { ...closed, marks, said: [first] },
    { result: "speech", segments: [last] },
  );
  assert.deepEqual(result.speech, [first, last]);
  assert.deepEqual(
    result.marks.map((m) => [m.through[0], m.voice, m.end]),
    [
      ["shot1", 130, 200],
      ["shot2", 30, 51],
      ["shot4", 130, 155],
    ],
  );
  assert.equal(selection.end, 20);
  assert.equal(marks.length, 4);
});

test("typing into a fresh take keeps the first pointer unless a reference or a mark supersedes it", () => {
  const note = {
    ...closed,
    text: "Use this.",
    first: { at, time: 75, pointed: "shot5" },
    marks: [],
  };
  const result = resolveDirection(note);
  assert.deepEqual(result.marks[0].through, ["shot5"]);
  assert.deepEqual(result.speech[0].focus, [
    { at: 75, id: "shot5", words: note.text },
  ]);
  assert.deepEqual(resolveDirection({ ...note, library: "other" }).marks, []);
  assert.deepEqual(resolveDirection({ ...note, marks: [selection] }).marks, [
    selection,
  ]);
});

test("the first typed letter can point at a voice card beside an automatic frame", () => {
  const first = { time: 100, at, pointed: "line3" };
  const plan = { ...closed, first, text: "Change this word." };
  const frame = { ...selection, playback: true };
  const result = resolveDirection({ ...plan, marks: [frame] });
  assert.deepEqual(
    result.marks.map((m) => m.through),
    [["shot1"], ["line3"]],
  );
  assert.equal(result.speech[0].focus[0].id, "line3");
  for (const extra of [
    { marks: [selection] },
    { marks: [frame], library: "sample" },
    { marks: [frame], first: { ...first, pointed: "shot1" } },
  ])
    assert.equal(resolveDirection({ ...plan, ...extra }).marks.length, 1);
});
