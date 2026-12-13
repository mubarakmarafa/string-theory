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

import { validScene } from "../server/scene.mjs";
import { assignLine, placeRead } from "../src/narration.mjs";
import { readBoard } from "../src/grounding.mjs";
import { runPlan } from "../server/runtime.mjs";
import { perform } from "../server/agent.mjs";

test("moving one continuous read is reversible and can't overwrite a different read", () => {
  const { board } = shortCut();
  const placed = placeRead(board, "line1", "shot2", "shot3");
  assert.equal(board.shots[0].line, "line1");
  assert.deepEqual(
    placed.board.shots.map((s) => s.line),
    ["", "line1", ""],
  );
  assert.deepEqual(readBoard(placed.board).lines[0].readWindows, [
    { startsOn: "shot2", finishBy: "shot3", availableSeconds: 4 },
  ]);
  board.lines.push({ ...initial.lines[1] });
  board.shots[1].line = "line2";
  board.sections[1].items.push("line2");
  assert.ok(placeRead(board, "line1", "shot1", "shot3").review);
  assert.equal(voiceWindows(board)[0].end, 2);
  assert.ok(placeRead(board, "line1", "shot3", "shot1").review);
});
test("an explicit continuous instruction can replace repeated starts on just the same recording", () => {
  const { board } = shortCut();
  board.shots[2].line = "line1";
  assert.ok(placeRead(board, "line1", "shot1", "shot2").review);
  const placed = placeRead(board, "line1", "shot1", "shot3");
  assert.deepEqual(
    placed.board.shots.map((s) => s.line),
    ["line1", "", ""],
  );
  assert.equal(voiceWindows(placed.board).length, 1);
});
test("a cut or line outside the selected group stays unchanged if any timing instruction misses", async () => {
  const { board } = shortCut();
  const input = {
    board,
    marks: [{ kind: "group", through: ["shot1", "shot2", "line1"] }],
    speech: [{ text: "Play it over these two." }],
  };
  const resize = {
    name: "trim_shot",
    args: { target: "shot2", duration: 1.5 },
  };
  const across = (through) => ({
    name: "place_read",
    args: { target: "line1", first: "shot1", through },
  });
  const apply = (...calls) => runPlan(input, calls, perform);
  const result = await apply(resize, across("shot2"));
  assert.equal(voiceWindows(result.board)[0].end, 3.5);
  const rejected = await apply(resize, across("shot3"));
  assert.equal(rejected.review, true);
  assert.deepEqual(rejected.board, board);
  for (const bad of [0, 9, NaN]) {
    const attempt = await apply({
      ...resize,
      args: { ...resize.args, duration: bad },
    });
    assert.equal(attempt.review, true);
  }
});
test("copying a clip across boards never carries an end marker into a new ID space", () => {
  const pages = starter();
  pages.a1.board.shots[0].voiceEnd = "shot3";
  pages.a1.board.shots[0].voiceDelay = 1.25;
  const result = author(
    pages,
    "home",
    { type: "reuse", ids: ["a1_shot1"], include: false },
    contents(pages, "home"),
  );
  assert.equal(result.page.board.shots[0].voiceEnd, undefined);
  assert.equal(result.page.board.shots[0].voiceDelay, undefined);
});

import { frameAt } from "../src/grounding.mjs";
test("a pause midway through a carried sentence grounds the read in the active board", () => {
  const { board } = shortCut();
  const at = { id: "board", seconds: 2.6, speaking: true, voice: "line9" };
  assert.equal(frameAt(board, at).voice, "line1");
  assert.equal(frameAt(board, at).picture, "shot2");
  assert.equal(frameAt(board, { ...at, speaking: false }).voice, undefined);
  board.shots[0].voiceEnd = "shot1";
  assert.equal(frameAt(board, at).voice, undefined);
});

test("a pause shifts the recording intact, including when pictures move", () => {
  const page = shortCut();
  const { board } = placeRead(page.board, "line1", "shot1", "shot2", 1.25);
  assert.deepEqual(board.lines, page.board.lines);
  assert.deepEqual(readBoard(board).lines[0].readWindows, [
    {
      startsOn: "shot1",
      delay: 1.25,
      startsAt: 1.25,
      finishBy: "shot2",
      availableSeconds: 2.75,
    },
  ]);
  const [cue] = composition(board).voices;
  assert.equal(measuredRead(cue, 2.75).end, 4);
  assert.throws(() => measuredRead(cue, 2.9), /2.75s available/);
  for (const speaking of [true, undefined]) {
    assert.equal(
      frameAt(board, { id: "board", seconds: 1, speaking }).voice,
      undefined,
    );
    assert.equal(
      frameAt(board, { id: "board", seconds: 1.25, speaking }).voice,
      "line1",
    );
  }
  assert.equal(
    frameAt(board, { id: "board", seconds: 2.5, speaking: true }).voice,
    "line1",
  );
  const later = place({ ...page, board }, ["shot3"], {
    kind: "shots",
    index: 0,
  });
  assert.deepEqual(
    composition(later.board).voices.map((v) => [v.start, v.end]),
    [[3.25, 6]],
  );
  assert.equal(voiceWindows(board)[0].start, 1.25);
});

test("the timing belongs to one pairing, including in a nested edit", () => {
  const child = placeRead(
    shortCut().board,
    "line1",
    "shot1",
    "shot2",
    0.75,
  ).board;
  const { board } = shortCut();
  board.assets = [{ id: "asset1", ref: "child", duration: 6 }];
  board.sections[0].items.splice(1, 0, "asset1");
  assert.deepEqual(
    composition(board, () => child).voices.map((v) => [v.start, v.end]),
    [
      [0, 2],
      [2.75, 6],
    ],
  );
  assert.equal(
    placeRead(child, "line1", "shot1", null, null).board.shots[0].voiceDelay,
    0.75,
  );
  assert.equal(
    placeRead(child, "line1", "shot1", null, 0).board.shots[0].voiceDelay,
    undefined,
  );
  assert.equal(
    placeRead(child, "line1", "shot2", null, null).board.shots[1].voiceDelay,
    undefined,
  );
  const clip = child.shots[0];
  assignLine(clip, "line2");
  assert.equal(clip.voiceEnd, undefined);
  assert.equal(clip.voiceDelay, undefined);
});

test("the timing tool applies a precise pause and rejects an empty window without touching the board", async () => {
  const { board } = shortCut();
  const old = structuredClone(board);
  const input = {
    board,
    marks: [{ kind: "pick", through: ["line1"] }],
    speech: [{ text: "Come in a little later." }],
  };
  const apply = (delay) =>
    runPlan(
      input,
      [
        {
          name: "place_read",
          args: { target: "line1", first: "shot1", through: "shot2", delay },
        },
      ],
      perform,
    );
  const result = await apply(1.25);
  assert.equal(result.board.shots[0].voiceDelay, 1.25);
  assert.equal(result.review, true);
  assert.match(result.report, /Only 2.75s available/);
  assert.equal((await apply(0.05)).review, false);
  assert.equal(
    validScene({ board: result.board, marks: [], speech: [] }),
    true,
  );
  for (const delay of [4, 5.25, -1, 601, NaN, Infinity, "1"]) {
    const attempt = await apply(delay);
    assert.equal(attempt.review, true, String(delay));
    assert.deepEqual(attempt.board, old);
    if (!(delay === 4 || delay === 5.25)) {
      const bad = structuredClone(board);
      bad.shots[0].voiceDelay = delay;
      assert.ok(!validScene({ board: bad, marks: [], speech: [] }));
    }
  }
  assert.deepEqual(board, old);
});
