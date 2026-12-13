import test from "node:test";
import assert from "node:assert/strict";
import { initial } from "../src/model.ts";
import { author, starter, contents, removeCards } from "../src/workspace.ts";
import { program, voiceWindows, measuredRead } from "../src/timing.mjs";
import { place } from "../src/sections.ts";
import { composition } from "../src/composition.ts";

function shortCut() {
  const pages = starter();
  const result = author(
    pages,
    "home",
    {
      type: "compose",
      name: "Three glimpses",
      description: "",
      music: null,
      shots: [0, 1, 3].map((image, i) => ({
        image,
        duration: 2,
        source: null,
        words: i ? "" : initial.lines[0].text,
        voice: 0,
      })),
    },
    contents(pages, "home"),
  );
  return result.child.page;
}

test("a read crosses real picture cuts, then leaves the remaining picture time free", () => {
  const { board } = shortCut();
  const plan = composition(board);
  assert.deepEqual(
    plan.pictures.map((p) => p.start),
    [0, 2, 4],
  );
  assert.equal(plan.voices.length, 1);
  const [cue] = plan.voices;
  assert.deepEqual([cue.start, cue.end], [0, 6]);
  assert.equal(measuredRead(cue, 3.9).end, 3.9);
  const line = { ...cue.line, sound: { start: 0.3, rate: 0.75 } };
  assert.equal(measuredRead({ ...cue, line }, 3.9).end, 4.8);
  assert.throws(() => measuredRead({ ...cue, line }, 0.2), /trim/);
  assert.throws(() => measuredRead(cue, 6.9), /6.9s.*6s available/);
  assert.equal(program(board).duration, 6);
});

test("a second read, even an intentional repeat, remains a separate event", () => {
  const { board } = shortCut();
  board.shots[2].line = "line1";
  const plan = composition(board);
  assert.deepEqual(
    plan.voices.map((v) => [v.start, v.end]),
    [
      [0, 4],
      [4, 6],
    ],
  );
  assert.throws(() => measuredRead(plan.voices[0], 4.4), /Only 4s/);
  assert.equal(measuredRead(plan.voices[1], 1.4).end, 5.4);
});

test("a voice cannot run through a linked composition or into a sibling", () => {
  const { board } = shortCut();
  board.assets = [{ id: "asset1", ref: "child", duration: 6 }];
  board.sections[0].items.splice(1, 0, "asset1");
  const child = shortCut().board;
  const plan = composition(board, () => child);
  assert.deepEqual(
    plan.voices.map((v) => [v.start, v.end]),
    [
      [0, 2],
      [2, 8],
    ],
  );
  assert.equal(plan.duration, 12);
});

test("moving the entry picture carries the start, while removing the last shot contracts the available time", () => {
  const page = shortCut();
  const later = place(page, ["shot2"], { kind: "shots", index: 0 });
  assert.deepEqual(
    composition(later.board).voices.map((v) => [v.start, v.end]),
    [[2, 6]],
  );
  const less = removeCards(later, ["shot3"]);
  assert.deepEqual(
    composition(less.board).voices.map((v) => [v.start, v.end]),
    [[2, 4]],
  );
  const parked = place(page, ["shot1"]);
  assert.deepEqual(composition(parked.board).voices, []);
  const back = place(parked, ["shot1"], { kind: "shots", index: 0 });
  assert.deepEqual(voiceWindows(back.board), voiceWindows(page.board));
});

test("a deliberate stop stays on its picture and never crosses a new entry", () => {
  const page = shortCut();
  page.board.shots[0].voiceEnd = "shot2";
  assert.equal(voiceWindows(page.board)[0].end, 4);
  const removed = place(page, ["shot2"]);
  assert.equal(voiceWindows(removed.board)[0].end, 2);
  const back = place(removed, ["shot2"], { kind: "shots", index: 1 });
  assert.equal(voiceWindows(back.board)[0].end, 4);
  back.board.shots[1].line = "line1";
  assert.equal(voiceWindows(back.board)[0].end, 2);
});
