import test from "node:test";
import assert from "node:assert/strict";
import { align } from "../src/align.ts";

const rect = (x, y = 0, width = 100, height = 100) => ({ x, y, width, height });

test("alignment uses screen distance and ignores far-away targets", () => {
  const peer = rect(0, 130);
  assert.equal(align(rect(3), [peer], 2).dx, -3);
  assert.equal(align(rect(4), [peer], 2).dx, 0);
  assert.equal(align(rect(-10), [peer], 0.5).dx, 10);
  assert.deepEqual(align(rect(2), [rect(0, 670)], 1), {
    dx: 0,
    dy: 0,
    guides: [],
  });
});

test("nearest anchors on each axis win and boxes may overlap", () => {
  const { dx, dy, guides } = align(
    rect(22, 83, 60, 40),
    [rect(0), rect(18, 185)],
    1,
  );
  assert.equal(dx, -2);
  assert.equal(dy, -3);
  assert.equal(guides[0].x1, 50);
  assert.equal(guides[1].y1, 100);
  assert.equal(align(rect(32, 35), [rect(0)], 1).guides.length, 0);
});

test("repeating a gap works at both ends and between cards", () => {
  for (const [x, peers] of [
    [-115, [0, 120]],
    [125, [0, 240]],
    [245, [0, 120]],
  ]) {
    const target = rect(x);
    const before = { ...target };
    const { dx, guides } = align(
      target,
      peers.map((p) => rect(p)),
      1,
    );
    assert.equal(dx, -5);
    assert.deepEqual(
      guides.slice(0, 2).map((g) => g.x2 - g.x1),
      [20, 20],
    );
    assert.deepEqual(target, before);
  }
});

test("a first pair can snap to the board gutter from each direction", () => {
  for (const sign of [1, -1]) {
    const x = align(rect(119 * sign), [rect(0)], 1);
    assert.equal(x.dx, -3 * sign);
    assert.equal(x.guides[0].x2 - x.guides[0].x1, 16);
    const y = align(rect(0, 112 * sign), [rect(0)], 1);
    assert.equal(y.dy, 4 * sign);
    assert.equal(align(rect(0, 112 * sign), [rect(0)], 2).dy, 0);
  }
});

test("vertical spacing uses the free space around unequal heights", () => {
  const { dy, guides } = align(
    rect(0, 98, 100, 120),
    [rect(0, 0, 100, 70), rect(0, 240)],
    1,
  );
  assert.equal(dy, -3);
  assert.deepEqual(
    guides.slice(-2).map((g) => g.y2 - g.y1),
    [25, 25],
  );
  assert.equal(
    align(rect(0, 98, 100, 120), [rect(0, 0, 100, 70), rect(150, 240)], 1).dy,
    0,
  );
});

test("axis lock leaves the constrained coordinate untouched", () => {
  const moving = rect(4, 3);
  const { dx, dy, guides } = align(moving, [rect(0)], 1, "y");
  assert.equal(dx, -4);
  assert.equal(dy, 0);
  assert.equal(guides.length, 1);
  assert.equal(guides[0].x1, guides[0].x2);
});
