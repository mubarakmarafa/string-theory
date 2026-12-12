import assert from "node:assert/strict";
import test from "node:test";
import { Magnet, rubberWidth } from "../src/magnet.ts";
import { track } from "../src/thread.ts";
import { distance, sample } from "../src/model.ts";

const tuning = {
  strength: 1,
  radius: 320,
  displacement: 6,
  elasticity: 190,
  damping: 23,
  stretch: 54,
};
const card = { x: 100, y: 300, width: 250, height: 180 };
const other = { ...card, y: 0 };
const aim = { x: 225, y: 120 };
const rim = track(card, [], [], 5, 19, "card", true, 0.92);
const wrap = (offset, span = rim.length - 36) =>
  sample(rim.section(offset, span), 123);
const points = wrap(45);
const lift = (bent, plain = points) =>
  Math.max(...bent.map((p, i) => plain[i].y - p.y));
const settle = (magnet, cursor, candidate, shift = false) => {
  let path;
  for (let i = 0; i < 60; i++)
    path = magnet.bend(points, rim, cursor, candidate, shift, 16, tuning);
  return path;
};

test("a card attracts the facing edge more than empty space and Shift previews a longer stretch", () => {
  const m = new Magnet();
  const before = structuredClone(points);
  const near = lift(settle(m, aim));
  const over = lift(settle(m, aim, other));
  const stretched = settle(m, aim, other, true);
  assert.ok(near > 1 && near < over && over < 7);
  assert.ok(lift(stretched) > 50 && lift(stretched) < 55);
  points.forEach((p, i) => {
    if (p.y > 400) assert.deepEqual(stretched[i], p);
  });
  assert.deepEqual(points, before);
  const release = lift(m.bend(points, rim, null, undefined, false, 16, tuning));
  assert.ok(release < lift(stretched) && release > over);
  assert.ok(lift(settle(m, null)) < 0.01);
});

test("the bow stays at the same place as the opening travels past", () => {
  const m = new Magnet();
  settle(m, aim, other, true);
  for (let i = 0; i < 60; i++) {
    const path = wrap(
      (i * rim.length) / 60,
      i % 2 ? rim.length - 36 : rim.length,
    );
    const bent = m.bend(path, rim, aim, other, true, 16, tuning);
    const high = lift(bent, path);
    const peak = bent.findIndex((p, j) => path[j].y - p.y === high);
    assert.ok(high > 48 && Math.abs(path[peak].x - aim.x) < 25);
  }
});

test("moving over the selection or resetting cannot transfer a bend into a new group", () => {
  const m = new Magnet();
  assert.equal(settle(m, { x: 223, y: 400 }), points);
  settle(m, aim, other, true);
  const group = track(card, [other]);
  const plain = sample(group.section(0, group.length - 36), 123);
  assert.equal(m.bend(plain, group, aim, undefined, false, 16, tuning), plain);
  settle(m, aim, other);
  m.reset();
  assert.equal(m.bend(points, rim, null, undefined, false, 16, tuning), points);
});

test("slow frames and lively springs cannot pull the string back across the card", () => {
  const m = new Magnet();
  const lively = { ...tuning, elasticity: 600, damping: 3, stretch: 160 };
  for (let i = 0; i < 100; i++) {
    const bent = m.bend(
      points,
      rim,
      i < 8 ? aim : null,
      other,
      true,
      64,
      lively,
    );
    bent.forEach((p, j) => {
      assert.ok(distance(p, points[j]) <= lively.stretch + 0.001);
      assert.ok(p.y <= points[j].y + 0.001);
    });
  }
});

test("the stroke thins with actual spring travel and fills back out on release", () => {
  const m = new Magnet();
  assert.equal(rubberWidth(m.strain, 0.56), 1);
  settle(m, aim, other);
  const hover = m.strain;
  assert.ok(hover > 0 && hover < 0.08);
  m.bend(points, rim, aim, other, true, 16, tuning);
  const starting = m.strain;
  settle(m, aim, other, true);
  const stretched = m.strain;
  assert.ok(hover < starting && starting < stretched);
  assert.ok(stretched > 0.53 && stretched < 0.57);
  assert.ok(rubberWidth(stretched, 0.56) < rubberWidth(hover, 0.56));
  assert.equal(rubberWidth(stretched, 0), 1);
  m.bend(points, rim, null, undefined, false, 16, tuning);
  assert.ok(m.strain < stretched && m.strain > hover);
  settle(m, null);
  assert.equal(m.strain, 0);
});

test("strain saturates on a long pull and clears on reset", () => {
  const m = new Magnet();
  const far = { ...other, y: -200 };
  const cursor = { ...aim, y: -80 };
  for (let i = 0; i < 60; i++)
    m.bend(points, rim, cursor, far, true, 16, { ...tuning, stretch: 160 });
  assert.equal(m.strain, 1);
  assert.equal(rubberWidth(m.strain, 0.56), 1 - 0.56);
  m.reset();
  assert.equal(m.strain, 0);
});
