import assert from "node:assert/strict";
import test from "node:test";
import { program, voiceWindows, preparedSeconds } from "../src/timing.mjs";
import { newGraphic } from "../src/graphics.mjs";
import { initial } from "../src/model.ts";
import { addTrack, emptyPage, place } from "../src/sections.ts";
import { sisters } from "../src/sources.mjs";
import {
  fractionAt,
  insertAt,
  rail,
  retime,
  secondsAt,
  stripRange,
  trackHeight,
  trackRects,
  tracksFor,
} from "../src/trackGeometry.ts";

function edit() {
  const page = emptyPage("A pause", "");
  const board = page.board;
  board.shots = [4, 6, 2].map((duration, i) => ({
    ...initial.shots[i],
    line: i < 2 ? "line" + (i + 1) : "",
    duration,
  }));
  board.shots[0].voiceDelay = 0.5;
  board.lines = [0, 1].map((i) => ({
    ...initial.lines[i],
    text: sisters[i],
    voice: i ? 0 : 2,
  }));
  board.music = [
    { id: "music1", name: "Piano", track: 7, volume: 0.2 },
    { id: "music2", name: "Tap", track: 5, volume: 0.4, at: 5.12 },
    { id: "music3", name: "Laugh", track: 8, volume: 0.7, at: 6.75 },
  ];
  for (const [kind, items] of [
    ["shots", board.shots],
    ["voice", board.lines],
    ["music", board.music],
  ]) {
    addTrack(board, kind).items.push(...items.map((i) => i.id));
  }
  return page;
}

const close = (a, b) =>
  assert.ok(Math.abs(a - b) < 1e-7, a + " should equal " + b);
const strip = (board, id) =>
  tracksFor(board, true)
    .rows.flatMap((r) => r.strips)
    .find((s) => s.id === id);

test("scrubbing and the playhead share a reversible clock in either view", () => {
  const { board } = edit();
  for (const timeline of [false, true]) {
    const { axis, rows } = tracksFor(board, timeline);
    assert.deepEqual(
      rows.map((row) => row.role),
      ["shots", "voice", "music", "effects"],
    );
    for (let i = 0; i <= 1200; i++) {
      const at = i / 100;
      close(secondsAt(axis, fractionAt(axis, at)), at);
    }
    close(secondsAt(axis, -0.05), 0);
    close(secondsAt(axis, 1.2), 12);
    close(fractionAt(axis, 10), timeline ? 10 / 12 : 2 / 3);
    const tap = rows[3].strips[0];
    const range = stripRange(axis, rows[3], tap);
    close(secondsAt(axis, range.left), 5.12);
    close(secondsAt(axis, range.left + range.width), 5.45);
  }
});

test("mapped target rectangles keep the actual voice entrances and source trim", () => {
  const { board } = edit();
  board.lines[0].sound = { start: 0.25, rate: 1.25 };
  const read = strip(board, "line1");
  close(read.start, 0.5);
  close(read.end, 0.5 + preparedSeconds(board.lines[0]));
  for (const timeline of [false, true]) {
    const { axis } = tracksFor(board, timeline);
    const rects = trackRects(board, timeline, rail + 780);
    close(rects.shot3.width, timeline ? 130 : 260);
    close(secondsAt(axis, (rects.line1.x - rail) / 780), 0.5);
    close(
      secondsAt(axis, (rects.line1.x + rects.line1.width - rail) / 780),
      read.end,
    );
    assert.deepEqual(Object.keys(rects), [
      "shot1",
      "shot2",
      "shot3",
      "line1",
      "line2",
      "music1",
      "music2",
      "music3",
    ]);
    assert.equal(
      rects.music3.y + rects.music3.height,
      trackHeight(board, timeline),
    );
  }
});

test("dragging across the midpoint gives the same insertion index as the board", () => {
  const page = edit();
  for (const timeline of [false, true]) {
    const {
      axis,
      rows: [row],
    } = tracksFor(page.board, timeline);
    const right = insertAt(axis, row, 0.98);
    assert.equal(right, 3);
    const next = place(page, ["shot1"], { kind: "shots", index: right });
    assert.deepEqual(
      program(next.board).cues.map((c) => c.id),
      ["shot2", "shot3", "shot1"],
    );
    close(strip(next.board, "line1").start, 8.5);
    assert.equal(insertAt(axis, row, 0.03), 0);
    assert.equal(insertAt(axis, row, 0.47), 1);
    assert.equal(insertAt(axis, row, 0.79), 2);
  }
});

test("a read can enter later without changing trim or accidentally losing its endpoint", () => {
  const { board } = edit();
  board.shots[1].voiceEnd = "shot3";
  board.lines[1].sound = { start: 0.15 };
  const clip = strip(board, "line2");
  const next = retime(board, clip, 7.65);
  assert.ok(!("report" in next));
  close(voiceWindows(next.board)[1].start, 7.65);
  assert.equal(next.board.shots[1].voiceEnd, "shot3");
  assert.equal(next.board.lines[1].sound.start, 0.15);
  assert.equal(board.shots[1].voiceDelay, undefined);
  assert.match(retime(board, clip, 0.5).report, /Another read/);
  assert.match(retime(board, clip, 10.8).report, /needs/);
});

test("crossing a cut reanchors the read and protects the previous voice", () => {
  const { board } = edit();
  board.shots[2].duration = 5;
  const later = retime(board, strip(board, "line2"), 10.4).board;
  assert.equal(later.shots[1].line, "");
  assert.equal(later.shots[2].line, "line2");
  close(later.shots[2].voiceDelay, 0.4);
  later.shots[0].voiceDelay = 2;
  const earlier = retime(later, strip(later, "line2"), 4.1);
  assert.match(earlier.report, /Line 1 needs/);
});

test("retimed effects stack on collision and remain distinct from a continuous bed", () => {
  const { board } = edit();
  const first = strip(board, "music2");
  const next = retime(board, first, 7.345).board;
  close(next.music[1].at, 7.35);
  assert.deepEqual(next.music[0], board.music[0]);
  assert.equal(
    tracksFor(next, true).rows.filter((r) => r.role === "effects").length,
    2,
  );
  close(retime(board, first, -2).board.music[1].at, 0);
  assert.ok(
    retime(board, first, 55).board.music[1].at < program(board).duration,
  );
});

test("noncontiguous graphics and out-of-range sounds are still selectable", () => {
  const { board } = edit();
  board.music[1].at = 16;
  board.graphics = [newGraphic(board, ["shot1", "shot3"])];
  addTrack(board, "graphics").items.push("graphic1");
  const { rows } = tracksFor(board, true);
  assert.deepEqual(
    rows.find((r) => r.kind === "graphics").strips.map((c) => [c.start, c.end]),
    [
      [0, 4],
      [10, 12],
    ],
  );
  const waiting = rows.find((r) => r.waiting);
  assert.equal(waiting.strips[0].id, "music2");
  assert.ok(trackRects(board, true, 820).music2.width > 0);
});

test("empty, audio-only and linked projects keep their own time base", () => {
  const empty = emptyPage("Sound", "").board;
  const { axis, rows } = tracksFor(empty, false);
  assert.deepEqual(rows[0].strips, []);
  assert.equal(fractionAt(axis, 0), 0);
  assert.equal(secondsAt(axis, 1), 0);
  empty.music = [{ id: "music1", name: "Piano", track: 7, volume: 0.2 }];
  addTrack(empty, "music").items.push("music1");
  const song = tracksFor(empty, false);
  assert.equal(song.axis.duration, 30);
  assert.equal(song.rows[0].role, "music");
  const outer = emptyPage("Outer", "").board;
  outer.assets = [{ id: "asset1", ref: "a", duration: 3, name: "Cut" }];
  addTrack(outer, "shots").items.push("asset1");
  const link = tracksFor(outer, false, () => empty);
  assert.equal(link.axis.duration, 30);
  assert.equal(link.rows[0].strips[0].id, "asset1");
});

test("a generated read uses its actual decoded duration while playing", () => {
  const { board } = edit();
  board.lines[0].text = "A new line with no prepared recording.";
  const known = tracksFor(board, true, undefined, [
    { line: "line1", start: 0.5, end: 2.153 },
  ]);
  close(known.rows[1].strips[0].end, 2.153);
  const nested = tracksFor(board, true, undefined, [
    { line: "line1", start: 0.5, end: 2.153, scope: "other" },
  ]);
  close(nested.rows[1].strips[0].end, 4);
});
