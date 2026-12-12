import test from "node:test";
import assert from "node:assert/strict";
import { contour } from "../src/contour.ts";

const box = (x, y, width = 280, height = 180) => ({ x, y, width, height });

function encloses(path, x, y) {
  let inside = false;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1],
      b = path[i];
    if (
      a.y > y !== b.y > y &&
      x < a.x + ((b.x - a.x) * (y - a.y)) / (b.y - a.y)
    )
      inside = !inside;
  }
  return inside;
}

function verify(path) {
  assert.deepEqual(path[0], path.at(-1));
  let signedArea = 0;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1],
      b = path[i];
    assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > 1e-6, "stationary segment");
    signedArea += a.x * b.y - a.y * b.x;
  }
  assert.ok(signedArea > 0, "clockwise on screen");
}

test("neighbours share a single rounded rim with no internal seam", () => {
  const pair = [box(0, 0), box(302, 0)];
  const rim = contour(pair);
  verify(rim);
  assert.deepEqual(rim, contour([box(0, 0, 582)]));
  assert.deepEqual(rim, contour(pair.toReversed()));
  assert.deepEqual(contour(pair, 8, [], 0), [
    { x: -8, y: -8 },
    { x: 590, y: -8 },
    { x: 590, y: 188 },
    { x: -8, y: 188 },
    { x: -8, y: -8 },
  ]);
});

test("an L has a rounded inside turn and leaves the fourth card out", () => {
  const rim = contour([box(0, 0), box(302, 0), box(302, 302)]);
  verify(rim);
  assert.ok(encloses(rim, 295, 187));
  assert.ok(!encloses(rim, 285, 197));
  assert.ok(!encloses(rim, 140, 392));
  assert.ok(rim.filter((p) => p.x < 297 && p.y > 185).length > 3);
});

test("overlap, containment and zero-sized cards don't split the orbit", () => {
  const a = box(-130, 12);
  const path = contour([a, a, box(-30, 34, 12, 22), box(5, 6, 0, 12)]);
  assert.deepEqual(path, contour([a]));
  assert.deepEqual(contour([]), []);
  const stacked = contour([a, box(-15, 26.5)]);
  verify(stacked);
  assert.ok(encloses(stacked, 200, 100));
  assert.ok(encloses(stacked, -95, 90));
});

test("one orbit contains exactly the selected card centres for every board subset at three zoom levels", () => {
  for (const scale of [0.15, 1, 4]) {
    const cards = Array.from({ length: 8 }, (_, i) =>
      box(
        (i % 4) * 302 * scale,
        Math.floor(i / 4) * 302 * scale,
        280 * scale,
        180 * scale,
      ),
    );
    for (let mask = 1; mask < 256; mask++) {
      const picked = (_, i) => Boolean(mask & (1 << i));
      const path = contour(
        cards.filter(picked),
        5,
        cards.filter((c, i) => !picked(c, i)),
      );
      verify(path);
      cards.forEach((card, i) =>
        assert.equal(
          encloses(path, card.x + card.width / 2, card.y + card.height / 2),
          picked(card, i),
          `zoom ${scale}, selection ${mask}, card ${i}`,
        ),
      );
    }
  }
});
