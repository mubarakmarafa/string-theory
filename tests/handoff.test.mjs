import assert from "node:assert/strict";
import test from "node:test";
import { initial } from "../src/model.ts";
import { canEditHandoff, editHandoff } from "../server/handoff.mjs";

function scene(
  text = "Make that second handoff ‘spark’ instead. Fix both sides.",
) {
  const board = structuredClone(initial);
  board.lines[0].text = "Bottle the sun.";
  board.lines[1].text = "Sun in a can. One “pop”!";
  board.lines[2].text = "Pop… and it's summer.";
  board.lines[2].voice = 1;
  board.lines[2].sound = { rate: 0.9, volume: 0.8 };
  return {
    board,
    marks: [{ kind: "group", through: ["line2"] }],
    speech: [{ text, focus: [] }],
  };
}
const next = { side: "next", from: "pop", to: "spark" };

test("the middle line can change its outgoing handoff without touching the incoming one", () => {
  const input = scene();
  assert.ok(canEditHandoff(input));
  const before = structuredClone(input.board);
  const result = editHandoff(input, next);
  assert.deepEqual(input.board, before);
  assert.deepEqual(result.changed, ["line2", "line3"]);
  before.lines[1].text = "Sun in a can. One “spark”!";
  before.lines[2].text = "Spark… and it's summer.";
  assert.deepEqual(result.board, before);
  assert.match(result.report, /Line 2 and Line 3.*spark/);
});

test("the old phrase or a direction disambiguates an incoming echo in playback order", () => {
  const input = scene(
    "Replace the shared phrase with ‘citrus rush’ on both lines.",
  );
  const { lines, shots } = input.board;
  // A moved or reassigned line keeps its card identity.
  [shots[0].line, shots[3].line] = [shots[3].line, shots[0].line];
  lines[3].text = "Slice a blood orange!";
  lines[1].text = "Blood orange, then a pop.";
  for (const ref of [
    { side: "previous", from: null },
    { side: null, from: "blood orange." },
  ]) {
    const result = editHandoff(input, { ...ref, to: "citrus rush" });
    assert.deepEqual(result.changed, ["line4", "line2"]);
    assert.equal(result.board.lines[3].text, "Slice a citrus rush!");
    assert.equal(result.board.lines[1].text, "Citrus rush, then a pop.");
    assert.equal(result.board.lines[2].text, lines[2].text);
  }
});

test("only user speech addressing shared words can extend a single selection", () => {
  const input = scene("Replace pop with spark on this line.");
  input.speech[0].replies = [{ text: "Change both sides of the handoff?" }];
  for (const outside of [
    input,
    { ...scene(), speech: [] },
    { ...scene(), inspector: "line2" },
    scene("Add a little echo to this voice."),
    scene("Keep the shared word on the other side. Change this line only."),
    { ...scene(), marks: [] },
    { ...scene(), marks: [{ kind: "point", through: ["shot2"] }] },
    { ...scene(), marks: [{ kind: "circle", through: ["line1", "line2"] }] },
  ]) {
    assert.equal(canEditHandoff(outside), false);
    assert.equal(editHandoff(outside, next).review, true);
  }
});

test("a second utterance can finish or narrow the request before sending", () => {
  const input = scene("Replace POP with fizz.");
  const line = input.board.lines[1];
  line.text = "Tilt. POP!";
  line.wording = { name: "Punchy", on: true, other: "Gently tip the can." };
  input.speech.push({ text: "Change both ends.", focus: [] });
  const result = editHandoff(input, { ...next, to: "fizz" });
  assert.equal(result.board.lines[1].text, "Tilt. FIZZ!");
  assert.equal(result.board.lines[2].text, "Fizz… and it's summer.");
  assert.deepEqual(result.board.lines[1].wording, line.wording);
  input.speech.push({ text: "Actually, only this line.", focus: [] });
  assert.equal(canEditHandoff(input), false);
});

test("a missing, ambiguous or reused boundary never changes a line", () => {
  const input = scene();
  const infer = { side: null, from: null, to: "spark" };
  assert.equal(editHandoff(input, infer).review, true);
  input.board.lines[1].text = "Pop to pop.";
  input.board.lines[0].text = "Another pop.";
  assert.equal(editHandoff(input, { ...infer, from: "pop" }).review, true);
  input.board.lines[0].text = "Another day.";
  assert.deepEqual(editHandoff(input, infer).changed, ["line2", "line3"]);
  input.board.lines[2].text = "A separate thought.";
  assert.equal(canEditHandoff(input), false);
  for (const id of ["line2", "line3"]) {
    const reused = scene();
    reused.board.shots[3].line = id;
    assert.equal(editHandoff(reused, next).review, true);
  }
});

test("reject stale references, invented words, extra targets and overlong edits", () => {
  for (const patch of [
    { side: "above" },
    { from: "sun" },
    { to: "blaze" },
    { to: "" },
    { target: "line3" },
    { to: "make that second handoff spark" },
  ]) {
    assert.equal(editHandoff(scene(), { ...next, ...patch }).review, true);
  }
  const input = scene();
  input.board.lines[2].text = "Pop " + "a".repeat(116);
  const before = structuredClone(input.board);
  assert.equal(editHandoff(input, next).review, true);
  assert.deepEqual(input.board, before);
  const same = scene("Use ‘Pop’ on both sides.");
  const unchanged = editHandoff(same, { ...next, to: "Pop" });
  assert.deepEqual(unchanged.changed, []);
  assert.equal(unchanged.board, same.board);
});

test("an echo can start a compound without turning a substring into a match", () => {
  const input = scene("Carry chill into the next line, in both places.");
  const [, left, right] = input.board.lines;
  left.text = "Sun on ice.";
  for (const hyphen of ["-", "‐", "‑"]) {
    right.text = "Ice" + hyphen + "cold bubbles.";
    const result = editHandoff(input, {
      side: "next",
      from: "ice",
      to: "chill",
    });
    assert.deepEqual(result.changed, ["line2", "line3"]);
    assert.equal(result.board.lines[2].text, "Chill bubbles.");
    assert.equal(result.board.lines[1].text, "Sun on chill.");
  }
  right.text = "Spice and bubbles.";
  assert.equal(
    editHandoff(input, { side: "next", from: "ice", to: "chill" }).review,
    true,
  );
  left.text = "Sun on blood-orange.";
  right.text = "Blood-orange bubbles.";
  assert.deepEqual(
    editHandoff(input, { side: "next", from: "blood-orange", to: "chill" })
      .changed,
    ["line2", "line3"],
  );
});
