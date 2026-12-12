import assert from "node:assert/strict";
import test from "node:test";
import { initial } from "../src/model.ts";
import { readBoard, perform } from "../server/agent.mjs";
import { runPlan } from "../server/runtime.mjs";

const turn = (board = initial, target = "shot4") => ({
  board,
  marks: [{ kind: "group", through: [target] }],
  speech: [{ text: "Let me compare two versions.", focus: [] }],
});

const proposal = (overrides = {}) => ({
  name: "alternate_take",
  args: {
    target: "shot4",
    name: "Deadpan",
    words: "Yep. It’s orange.",
    take: "alternate",
    select: false,
    ...overrides,
  },
});
const edit = (input, changes) => runPlan(input, [proposal(changes)], perform);

test("a named switch preserves the current read and revises either side independently", async () => {
  const input = turn(structuredClone(initial));
  const line = input.board.lines[3];
  line.voice = 1;
  line.sound = { volume: 0.75, rate: 0.9 };
  const saved = structuredClone(input.board);
  const created = await edit(input);
  assert.deepEqual(input.board, saved);
  assert.deepEqual(created.changed, ["shot4", "line4"]);
  assert.deepEqual(created.board.shots, saved.shots);
  assert.deepEqual(created.board.lines.slice(0, 3), saved.lines.slice(0, 3));
  assert.deepEqual(created.board.lines[3], {
    ...line,
    wording: { name: "Deadpan", on: false, other: "Yep. It’s orange." },
  });
  const revised = await edit(
    { ...turn(created.board), inspector: "shot4" },
    {
      words: "Orange.",
      name: null,
    },
  );
  assert.equal(revised.board.lines[3].text, line.text);
  const flipped = await edit(turn(revised.board), {
    select: true,
    words: null,
    name: null,
  });
  assert.deepEqual(flipped.board.lines[3], {
    ...line,
    text: "Orange.",
    wording: { name: "Deadpan", on: true, other: line.text },
  });
  const next = await edit(turn(flipped.board, "line4"), {
    take: "original",
    words: "A sip of summer.",
    target: "line4",
    name: null,
  });
  assert.deepEqual(readBoard(next.board).lines[3].wording, {
    name: "Deadpan",
    selected: "alternate",
    original: "A sip of summer.",
    alternate: "Orange.",
  });
  const back = await edit(turn(next.board), {
    take: "original",
    select: true,
    name: null,
    words: null,
  });
  assert.deepEqual(back.board.lines[3], {
    ...line,
    text: "A sip of summer.",
    wording: { name: "Deadpan", on: false, other: "Orange." },
  });
});

test("a normal script rewrite changes only the audible wording", async () => {
  const on = await edit(turn(), { select: true });
  const rewritten = perform(turn(on.board), [
    { name: "rewrite", args: { line: "line4", words: "One orange." } },
  ]);
  const result = await edit(turn(rewritten.board), {
    select: true,
    take: "original",
    name: null,
    words: null,
  });
  assert.equal(result.board.lines[3].text, initial.lines[3].text);
  assert.equal(result.board.lines[3].wording.other, "One orange.");
});

test("a switch follows its assigned line and protects voices shared across shots", async () => {
  const input = turn(structuredClone(initial));
  input.board.shots[3].line = "line1";
  for (const inspector of [undefined, "shot4"]) {
    const result = await edit({ ...input, inspector });
    assert.equal(result.review, true);
    assert.match(result.report, /also plays/);
    assert.deepEqual(result.changed, []);
    assert.equal(result.board, input.board);
  }
  const line = await edit(turn(input.board, "line1"), { target: "line1" });
  assert.deepEqual(line.changed, ["line1"]);
  input.board.shots[0].line = "line4";
  assert.deepEqual((await edit(input)).changed, ["shot4", "line1"]);
});

test("a wording switch never silently replaces the sign-off or escapes its target", async () => {
  for (const args of [
    { name: null },
    { name: "" },
    { name: "x".repeat(27) },
    { name: "a\nb" },
    { take: "original" },
    { words: "" },
    { words: initial.lines[3].text },
    { words: null },
    { select: "true" },
    { words: "x".repeat(121) },
    { target: "line4" },
    { target: "shot3" },
  ]) {
    const result = await edit(turn(), args);
    assert.equal(result.review, true);
    assert.equal(result.board, initial);
    assert.deepEqual(result.changed, []);
  }
  const result = await runPlan(
    turn(),
    [
      proposal(),
      { name: "rewrite", args: { line: "line4", words: "Orange." } },
    ],
    perform,
  );
  assert.equal(result.board, initial);
  assert.deepEqual(result.changed, []);
});
