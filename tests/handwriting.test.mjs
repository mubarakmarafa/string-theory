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
import { column, place } from "../src/handwritingPlace.ts";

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
const right = (r) => r.x + r.width;
const bottom = (r) => r.y + r.height;
const inside = (item, container) =>
  item.x >= container.x &&
  item.y >= container.y &&
  right(item) <= right(container) &&
  bottom(item) <= bottom(container);

test("the first letter is beside the pointer, even on a full card", () => {
  const point = { x: 480, y: 215 };
  const { sheet, user, agent } = place(column(pane, point, []), point, leading);
  assert.equal(sheet.x, point.x + 16);
  assert.equal(user.y + 21, point.y);
  assert.ok(inside(sheet, pane));
  assert.ok(inside(user, sheet));
  assert.equal(agent, undefined);
  const edge = { x: 944, y: 215 };
  const left = place(column(pane, edge, []), edge, leading);
  assert.equal(right(left.sheet), edge.x - 16);
});

test("the reply grows from the same notepad without displacing the question", () => {
  const point = { x: 442, y: 170 };
  const area = column(pane, point, []);
  const first = place(area, point, 2 * leading);
  const both = place(area, point, 2 * leading, 3 * leading);
  assert.deepEqual(first.user, both.user);
  assert.equal(both.user.x, both.agent.x);
  assert.ok(bottom(both.user) < both.agent.y);
  assert.ok(inside(both.user, both.sheet));
  assert.ok(inside(both.agent, both.sheet));
  assert.ok(inside(both.sheet, pane));
});

test("a first letter low on the left of the film leaves the picture clear", () => {
  const pane = { x: 16, y: 70, width: 1120, height: 634 };
  const pointer = { x: 454, y: 418 };
  const dock = { x: 400, y: 488, width: 352, height: 198 };
  const film = { x: 385, y: 156, width: 380, height: 351 };
  const before = place(column(pane, pointer, [], film), pointer, 2 * leading);
  const after = place(
    column(pane, pointer, [dock], film),
    pointer,
    2 * leading,
    3 * leading,
  );
  assert.equal(right(before.sheet), film.x - 16);
  assert.equal(before.sheet.x, after.sheet.x);
  assert.deepEqual(before.user, after.user);
});

test("writing at either end of the shot strip keeps its controls visible with a drawer open", () => {
  const pane = { x: 16, y: 70, width: 816, height: 634 };
  const film = { x: 288, y: 202, width: 267, height: 257 };
  const tools = [{ x: 248, y: 537, width: 352, height: 149 }];
  for (const x of [324, 520]) {
    const pointer = { x, y: 379 };
    const { sheet, agent } = place(
      column(pane, pointer, tools, film),
      pointer,
      leading,
      4 * leading,
    );
    assert.ok(right(sheet) <= film.x - 16 || sheet.x >= right(film) + 16);
    assert.ok(sheet.width >= 230);
    assert.ok(inside(sheet, pane));
    assert.ok(inside(agent, sheet));
    assert.ok(bottom(sheet) <= tools[0].y - 12);
  }
  const centre = { x: 420, y: 204 };
  assert.equal(column(pane, centre, tools, film).x, centre.x + 16);
});

test("a growing toolbar leaves the question and answer together above it", () => {
  const point = { x: 502, y: 505 };
  for (const y of [460, 384, 300]) {
    const toolbar = { x: 396, y, width: 440, height: 536 - y };
    const area = column(pane, point, [toolbar]);
    const { sheet, user, agent } = place(area, point, 8 * leading, 8 * leading);
    assert.ok(bottom(sheet) <= toolbar.y - 12);
    assert.ok(inside(sheet, pane));
    assert.ok(inside(user, sheet));
    assert.ok(inside(agent, sheet));
    assert.ok(user.height >= leading && agent.height >= leading);
    assert.ok(bottom(user) < agent.y);
  }
});

test("the pad uses the bottom of the sheet beside controls", () => {
  const point = { x: 28, y: 640 };
  const sheet = { x: 16, y: 70, width: 1240, height: 600 };
  const dock = { x: 471, y: 472, width: 330, height: 182 };
  const here = place(column(sheet, point, [dock]), point, leading);
  assert.ok(here.user.y > dock.y);
  assert.ok(inside(here.sheet, sheet));
});

test("both messages stay legible inside a resized sheet or open drawer", () => {
  for (const room of [
    pane,
    { x: 9, y: 40, width: 174, height: 245 },
    { x: 16, y: 78, width: 318, height: 132 },
  ]) {
    for (const x of [-30, 100, 460, 620, 754, 1900]) {
      for (const y of [0, 540, 740]) {
        const area = column(room, { x, y }, []);
        const { sheet, user, agent } = place(area, { x, y }, 248, 248);
        assert.ok(inside(sheet, room));
        assert.ok(inside(user, sheet));
        assert.ok(inside(agent, sheet));
        assert.ok(user.height >= leading && agent.height >= leading);
        assert.ok(bottom(user) < agent.y);
      }
    }
  }
});
