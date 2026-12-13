import test from "node:test";
import assert from "node:assert/strict";
import { letters } from "../src/handwritingPaths.ts";
import { script, caret, nearest, leading, inkPath } from "../src/penScript.ts";
import {
  insertion,
  motions,
  strokes,
  trace,
} from "../src/handwritingMotion.ts";
import {
  column,
  moveExchange,
  overlap,
  pin,
  place,
  project,
} from "../src/handwritingPlace.ts";

test("each letter, figure and punctuation mark has finite, ordered pen movements", () => {
  for (const c of "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789.,;:!?%&")
    assert.ok(letters[c], c);
  const bodies = new Set();
  for (const [name, [width, ...paths]] of Object.entries(letters)) {
    assert.ok(width > 0 && paths.length);
    for (const path of paths) {
      assert.equal(path.length % 2, 0, name);
      assert.ok(path.length >= 4 && path.every(Number.isFinite), name);
    }
    const drawing = strokes(script(name, 100));
    assert.equal(drawing.length, paths.length, name);
    for (const stroke of drawing) {
      assert.match(stroke.ink, /^M.*Z$/, name);
      assert.doesNotMatch(stroke.ink, /NaN|Infinity|undefined/, name);
      for (const p of stroke.points)
        assert.ok(
          p.x >= -1 && p.x <= width + 8 && p.y >= -2 && p.y <= leading + 1,
          name,
        );
    }
    bodies.add(drawing.map((s) => s.ink).join(""));
  }
  assert.equal(bodies.size, Object.keys(letters).length);
});

test("joined letters meet exactly and new words and lines lift the nib", () => {
  const line = script("hello you\nthere", 200);
  const [h, e, l, secondL, o, , y, , u, , t] = line.cells;
  for (const [a, b] of [
    [h, e],
    [e, l],
    [l, secondL],
    [secondL, o],
  ])
    assert.deepEqual(a.paths[0].at(-1), b.paths[0][0]);
  assert.notDeepEqual(o.paths[0].at(-1), y.paths[0][0]);
  assert.notDeepEqual(u.paths[0].at(-1), t.paths[0][0]);
  assert.equal(t.y, h.y + leading);
  assert.equal(t.x, h.x);
  assert.deepEqual(h, script("h", 200).cells[0]);
  assert.deepEqual(line, script("hello you\nthere", 200));
});

test("a word wraps as a unit, long tokens break, and caret offsets round-trip", () => {
  const value = "one two three\naaaaaaaaaaaa";
  const line = script(value, 80);
  assert.ok(line.width <= 80);
  assert.equal(line.cells[4].x, line.cells[0].x);
  assert.equal(line.cells[4].y, line.cells[0].y + leading);
  assert.equal(line.cells[4].y, line.cells[6].y);
  assert.equal(line.height, leading * 5);
  for (let index = 0; index <= value.length; index++)
    assert.equal(nearest(line, caret(line, index)), index);
  const end = script("one\n", 90);
  assert.equal(end.end.y, end.cells[0].y + leading);
});

test("composing, accents and emoji never split a grapheme or change the original UTF-16 range", () => {
  const value = "Cafe\u0301 👩🏿‍🎨 夕";
  const line = script(value, 250);
  const composed = script("Café 👩🏿‍🎨 夕", 250);
  assert.deepEqual(line.cells[3].paths, composed.cells[3].paths);
  assert.equal(line.cells[3].paths.length, 2);
  assert.equal(line.cells[3].to, 5);
  assert.equal(line.cells[5].fallback, "👩🏿‍🎨");
  assert.equal(line.cells[7].fallback, "夕");
  assert.equal(line.cells.at(-1).to, value.length);
  for (const cell of line.cells)
    assert.equal(nearest(line, caret(line, cell.from)), cell.from);
  assert.equal(script("ï", 100).cells[0].paths.length, 3);
  assert.equal(script("i", 100).cells[0].paths.length, 2);
  assert.equal(script("Þór", 100).cells[0].fallback, "Þ");
  for (const word of ["Straße", "høj", "cœur", "mały", "ışık", "bær"]) {
    const { cells } = script(word, 160);
    for (const [i, cell] of cells.entries()) {
      assert.equal(cell.fallback, undefined, word);
      if (i && cells[i - 1].joined)
        assert.deepEqual(cells[i - 1].paths[0].at(-1), cell.paths[0][0], word);
    }
  }
});

test("native layout takes over for shaped runs, very long input and more than eight lines", () => {
  for (const value of [
    "اكتب هنا",
    "नमस्ते",
    "a".repeat(100_000),
    "repeat\n".repeat(10),
    "\n".repeat(8),
  ])
    assert.equal(script(value, 300), undefined);
});

test("the stroke being revealed ends at the current tip, with real gaps for the i dot and t cross", () => {
  const text = "it moves";
  const paths = strokes(script(text, 320));
  assert.deepEqual(
    paths.slice(0, 4).map((s) => s.cell.from),
    [0, 1, 0, 1],
  );
  const { moves, length, duration } = motions(paths, "", text, false);
  assert.ok(duration > 0 && duration <= 680);
  assert.ok(moves.some((m) => m.index < 0));
  assert.equal(moves.at(-1).end, length);
  for (const [i, move] of moves.entries()) {
    assert.equal(move.start, i ? moves[i - 1].end : 0);
    assert.ok(move.end > move.start);
    assert.deepEqual(trace(move, move.start).at(-1), move.path[0]);
    assert.deepEqual(trace(move, move.end).at(-1), move.path.at(-1));
    if (move.index < 0) continue;
    const half = trace(move, (move.start + move.end) / 2);
    assert.ok(half.length >= 2 && half.length <= move.path.length);
    assert.notEqual(inkPath(half), paths[move.index].ink);
    assert.equal(inkPath(trace(move, move.end)), paths[move.index].ink);
  }
});

test("inserting a word in the middle only replays the new ink and deleting it replays none", () => {
  const before = "make it dark",
    after = "make it less dark";
  assert.deepEqual(insertion(before, after), { from: 8, to: 13 });
  const add = strokes(script(after, 300));
  const { moves } = motions(add, before, after, false, { x: 150, y: -4 });
  assert.equal(moves[0].index, -1);
  const drawn = moves
    .filter((m) => m.index >= 0)
    .map((m) => add[m.index].cell.from);
  assert.deepEqual(drawn, [8, 9, 10, 11]);
  assert.equal(
    motions(strokes(script(before, 300)), after, before, false).moves.length,
    0,
  );
  const reply = strokes(script(after, 300, true));
  const answer = motions(reply, "", after, true);
  assert.equal(reply[answer.moves[0].index].cell.from, -1);
  assert.ok(answer.duration <= 3200);
});

test("the pen follows the caret when inserting into a repeated letter or word", () => {
  assert.deepEqual(insertion("look", "loook", 2), { from: 1, to: 2 });
  const after = "go go now";
  const paths = strokes(script(after, 180));
  const { moves } = motions(paths, "go now", after, false, undefined, 3);
  assert.deepEqual(
    moves.filter((m) => m.index >= 0).map((m) => paths[m.index].cell.from),
    [0, 1],
  );
  assert.deepEqual(insertion("no", "ok", 2), { from: 0, to: 2 });
  assert.deepEqual(insertion("ok", "o", 1), { from: 1, to: 1 });
});

const pane = { x: 260, y: 74, width: 704, height: 480 };
test("a note holds its world position while zooming, panning or opening a drawer", () => {
  const point = { x: 620, y: 260 };
  const camera = { x: 350, y: 200, zoom: 0.5 };
  const at = pin(point, pane, camera);
  assert.deepEqual(project(at, pane, camera), { ...point, scale: 1 });
  const next = project(at, { ...pane, x: 110 }, { x: 450, y: 190, zoom: 1.5 });
  assert.deepEqual(next, { x: 590, y: 222, scale: 3 });
});

test("placement respects the pointer, the selected face, a previous note and the dock", () => {
  const desired = { x: 490, y: 184, width: 278, height: 31 };
  const other = { x: 472, y: 113, width: 303, height: 31 };
  const face = { x: 470, y: 152, width: 277, height: 116 };
  const dock = { x: 395, y: 471, width: 416, height: 66 };
  assert.deepEqual(place(pane, desired, [], []), desired);
  const placed = place(pane, desired, [], [face, other, dock]);
  for (const obstacle of [face, other, dock])
    assert.equal(overlap(placed, obstacle), 0);
  assert.equal(placed.x, desired.x);
  const reply = place(
    pane,
    { ...desired, y: placed.y + 40 },
    [face],
    [dock, placed],
  );
  assert.equal(overlap(reply, placed), 0);
  assert.equal(overlap(reply, dock), 0);
});

test("writing stays in the visible pane even at its corners and on a narrow screen", () => {
  for (const room of [pane, { x: 9, y: 40, width: 174, height: 245 }]) {
    for (const x of [-30, 100, 700, 1900]) {
      for (const y of [0, 540, 740]) {
        const width = column(room, { x, y });
        const note = place(room, { x, y, width, height: 140 }, [], []);
        assert.ok(width > 0 && width < room.width);
        assert.ok(note.x >= room.x && note.x + width <= room.x + room.width);
        assert.ok(
          note.y >= room.y && note.y + note.height <= room.y + room.height,
        );
      }
    }
  }
});

test("a busy row leaves room for the answer beside or directly below the request", () => {
  const face = { x: 450, y: 198, width: 254, height: 190 };
  const label = { x: 260, y: 171, width: 704, height: 23 };
  const nextRow = { x: 260, y: 440, width: 704, height: 114 };
  const first = place(
    pane,
    { x: 490, y: 303, width: 270, height: 31 },
    [label, nextRow],
    [face],
    { reserve: true },
  );
  const reply = place(
    pane,
    { ...first, y: first.y + 40 },
    [label, nextRow],
    [face, first],
    { after: first },
  );
  assert.equal(reply.x, first.x);
  assert.equal(reply.y, first.y + 40);
  for (const obstacle of [face, label, nextRow])
    assert.equal(overlap(reply, obstacle), 0);

  const row = { x: 390, y: 90, width: 220, height: 62 };
  const adjacent = place(
    pane,
    { x: row.x, y: row.y + row.height + 9, width: 140, height: 62 },
    [label],
    [face, row],
    { after: row },
  );
  assert.equal(adjacent.y, row.y);
  assert.ok(adjacent.x > row.x + row.width);
});

test("a growing section leaves the writing and answer together beside the new rows", () => {
  const pane = { x: 16, y: 70, width: 1408, height: 815 };
  const request = { x: 392, y: 566, width: 364, height: 124 };
  const reply = { x: 773, y: 566, width: 293, height: 94 };
  const section = { x: 368, y: 110, width: 521, height: 604 };
  const controls = { x: 541, y: 795, width: 323, height: 70 };
  const earlier = { x: 946, y: 153, width: 291, height: 96 };
  const [q, a] = moveExchange(
    pane,
    [request, reply],
    [section, controls, earlier],
  );
  assert.equal(q.x, a.x);
  assert.equal(a.y, q.y + q.height + 9);
  for (const block of [section, controls, earlier])
    for (const note of [q, a]) assert.equal(overlap(block, note, 4), 0);
});

test("a short pane can fit an answer to the right of the question", () => {
  const room = { x: 0, y: 0, width: 710, height: 140 };
  const line = { x: 70, y: 26, width: 250, height: 90 };
  const [q, a] = moveExchange(room, [line, line], []);
  assert.equal(overlap(q, a), 0);
  assert.ok(a.x > q.x);
});
