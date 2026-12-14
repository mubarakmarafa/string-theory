import assert from "node:assert/strict";
import { test } from "node:test";
import { trace, annotation, projectMarks } from "../src/annotation.ts";

const point = (x, y) => ({ x, y });
const boxes = new Map(
  ["first", "middle", "last"].map((name, i) => {
    const x = 90 * i;
    return [
      name,
      { x, y: 0, right: x + 60, bottom: 60, width: 60, height: 60 },
    ];
  }),
);
function draw(shape, ...path) {
  const mark = {
    shape,
    kind: "stroke",
    points: [path[0]],
    through: [],
    at: 0,
    end: 0,
  };
  for (const p of path.slice(1)) trace(mark, p);
  return annotation(mark, boxes);
}

test("an arrow remembers its direction, ignoring intervening cards and arrowhead hits", () => {
  const start = point(212, 38),
    end = point(30, 16);
  const slow = draw("arrow", start, point(120, 50), end);
  assert.deepEqual(slow.points, draw("arrow", start, end).points);
  assert.deepEqual(slow.through, ["last", "first"]);
  assert.equal(slow.kind, "link");
  assert.equal(slow.from, "last");
  assert.equal(slow.to, "first");
  assert.deepEqual(slow.points.at(-1), end);
  const close = draw("arrow", start, point(68, 25));
  assert.equal(close.uncertain, true);
  assert.equal(close.to, "first");
});

for (const tool of ["circle", "rectangle"]) {
  test(
    tool + " encloses a group in either direction and never box-selects",
    () => {
      const a = point(-5, -3),
        b = point(171, 65);
      for (const path of [
        [a, b],
        [b, a],
        [a, point(250, 100), b],
      ]) {
        const mark = draw(tool, ...path);
        assert.equal(mark.kind, "circle");
        assert.equal(mark.shape, tool);
        assert.deepEqual(mark.through, ["first", "middle"]);
        assert.equal(mark.to, undefined);
        assert.equal(mark.from, undefined);
      }
      assert.deepEqual(draw(tool, point(2, 7), point(18, 15)).through, [
        "first",
      ]);
      assert.deepEqual(draw(tool, point(10, 120), point(170, 177)).through, []);
    },
  );
}

test("a click still selects with any annotation tool and a freehand line keeps its samples", () => {
  const a = point(112, 2),
    b = point(118, 22),
    c = point(131, 3);
  for (const shape of ["pen", "circle", "rectangle", "arrow"]) {
    const mark = draw(shape, a, point(113, 3));
    assert.equal(mark.kind, "point");
    assert.equal(mark.from, "middle");
  }
  assert.deepEqual(draw("pen", a, b, c).points, [a, b, c]);
  assert.equal(draw("pen", a, point(33, 30)).kind, "link");
});

test("a pan and pinch carry the whole stroke across empty paper without rewriting the sent copy", () => {
  const mark = draw("pen", point(-47, 93), point(-25, 105), point(29, 101));
  mark.voice = 11;
  const original = structuredClone(mark);
  const start = { x: 15, y: 25, zoom: 0.5 };
  const end = { x: -8, y: 7, zoom: 2 };
  const projected = projectMarks([mark], start, end);
  assert.deepEqual(projected[0].points, [
    point(-256, 279),
    point(-168, 327),
    point(48, 311),
  ]);
  assert.deepEqual(mark, original);
  assert.deepEqual(projectMarks(projected, end, start), [original]);
});

test("zooming an arrow keeps both endpoints, order and timing through a round trip", () => {
  const path = [draw("arrow", point(205, 35), point(15, 37))];
  const start = { x: 720, y: 400, zoom: 0.15 };
  const end = { x: -1065, y: 300, zoom: 4 };
  assert.equal(projectMarks(path, start, { ...start }), path);
  const closer = projectMarks(path, start, end);
  const [back] = projectMarks(closer, end, start);
  assert.deepEqual(back.through, ["last", "first"]);
  for (const [i, p] of path[0].points.entries())
    assert.ok(
      Math.hypot(p.x - back.points[i].x, p.y - back.points[i].y) < 1e-9,
    );
});
