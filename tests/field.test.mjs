import { connection, gather, pulse } from "../src/fieldLinks.ts";
import assert from "node:assert/strict";
import test from "node:test";
import { grid, nudge, crest } from "../src/fieldGrid.ts";
import { arrivalDuration } from "../src/turnProgress.ts";

test("panning preserves the world position of alternating rows and columns", () => {
  for (const zoom of [0.125, 0.31, 0.75, 1, 1.3, 1.5, 2, 4]) {
    for (const x of [-1904, -642.5, 0, 255.25, 4244]) {
      const g = grid({ x, y: -x, zoom });
      assert.ok(g.pitch >= 12 && g.pitch < 24);
      for (const [offset, origin] of [
        [g.x, x],
        [g.y, -x],
      ]) {
        assert.ok(offset >= -2 * g.pitch && offset <= 0);
        const count = (origin - offset) / (2 * g.pitch);
        assert.ok(Math.abs(count - Math.round(count)) < 1e-9);
      }
    }
  }
});

test("minor dots fade out before the lattice doubles its pitch", () => {
  const at = (zoom) => grid({ x: 0, y: 0, zoom });
  assert.equal(at(1).pitch, 16);
  assert.equal(at(1).minor, 1);
  assert.equal(at(12.75 / 16).minor, 0.5);
  assert.equal(at(0.75).minor, 0);
  assert.ok(at(0.74999).pitch > 23.99);
  assert.equal(at(0.74999).minor, 1);
});

test("a local disturbance pushes outward, easing back to zero at the edge", () => {
  assert.equal(nudge(0, 0, 1).weight, 1);
  assert.equal(nudge(24, 0, 1).dx, 4);
  assert.equal(nudge(0, -24, 0.5).dy, -2);
  assert.ok(nudge(48, 0, 1).dx < 4);
  assert.equal(nudge(72, 0, 1).dx, 0);
  assert.equal(nudge(72, 72, 1).weight, 0);
});

const first = { left: 20, top: 30, right: 130, bottom: 90 };
const second = { left: 180, top: 65, right: 240, bottom: 100 };

test("a connection takes the shortest route between facing edges or corners", () => {
  const line = connection(first, second);
  assert.deepEqual(line, {
    start: { x: 130, y: 77.5 },
    end: { x: 180, y: 77.5 },
    length: 50,
  });
  assert.deepEqual(connection(second, first).start, line.end);
  assert.deepEqual(connection(first, { ...second, top: 98 }).end, {
    x: 180,
    y: 98,
  });
  assert.deepEqual(connection(first, { ...second, top: 98, left: 90 }), {
    start: { x: 110, y: 90 },
    end: { x: 110, y: 98 },
    length: 8,
  });
  assert.equal(connection(first, { ...second, left: 129 }), undefined);
  assert.equal(connection(first, { ...second, left: 130 }), undefined);
});

test("gathering reuses unique lattice cells and forms one evenly spaced row", () => {
  const line = connection(first, second);
  const origin = { x: 11, y: 3 };
  const cells = gather(line, origin, 16, 1);
  assert.equal(new Set(cells.map((c) => [c.x, c.y].join())).size, cells.length);
  for (const c of cells) {
    assert.equal((c.x - origin.x) % 16, 0);
    assert.equal((c.y - origin.y) % 16, 0);
  }
  const dots = cells
    .filter((c) => c.along !== undefined)
    .sort((a, b) => a.along - b.along);
  assert.equal(dots.length, 7);
  dots.forEach(({ target }, i) => {
    assert.equal(target.x, 130 + 50 * ((i + 0.5) / dots.length));
    assert.equal(target.y, 77.5);
  });
  assert.ok(
    cells.some(
      (c) =>
        c.along === undefined &&
        Math.abs(c.target.y - 77.5) > Math.abs(c.y - 77.5),
    ),
  );
});

test("pulse travels from the first object to the second", () => {
  assert.ok(pulse(0.1, 600) > pulse(0.9, 600));
  assert.ok(pulse(0.1, 1800) < pulse(0.9, 1800));
  assert.equal(pulse(0.5, 1200), 1);
});

test("a hidden face or a collapsed gap has no connection", () => {
  assert.equal(
    connection({ ...first, right: first.left }, second, 15),
    undefined,
  );
  assert.equal(
    connection(first, { ...second, bottom: second.top }, 15),
    undefined,
  );
  assert.equal(connection(first, first, 15), undefined);
  assert.equal(
    connection(first, { ...second, left: first.right }, 15),
    undefined,
  );
});

test("diagonal links reach the rounded edge without changing direction", () => {
  const lower = { ...second, top: 120, bottom: 190 };
  const line = connection(first, lower, 15);
  const distance = (point, x, y) => Math.hypot(point.x - x, point.y - y);
  assert.ok(Math.abs(distance(line.start, 115, 75) - 15) < 1e-8);
  assert.ok(Math.abs(distance(line.end, 195, 135) - 15) < 1e-8);
  const { start, end } = line;
  assert.ok(Math.abs((end.y - start.y) / (end.x - start.x) - 30 / 50) < 1e-8);
});

test("a short shared edge holds a readable row of dots", () => {
  const line = connection(first, { ...second, left: 151 });
  const dots = gather(line, { x: 0, y: 0 }, 16, 1).filter(
    (c) => c.along !== undefined,
  );
  assert.equal(dots.length, 4);
});

test("the light moves out from the saved edge once and stops within 96 screen pixels", () => {
  assert.equal(crest(10, 0), 0);
  assert.ok(crest(23, 0.16) > crest(60, 0.16));
  assert.ok(crest(60, 0.5) > crest(23, 0.5));
  // At least one row stays legible as the 380 ms glide finishes, even
  // with the widest 24 px pitch and an edge between two rows.
  for (let offset = 0; offset < 24; offset++) {
    for (const ms of [380, 720, 1000]) {
      const rows = [0, 24, 48, 72].map((d) =>
        crest(d + offset, ms / arrivalDuration),
      );
      assert.ok(Math.max(...rows) > 0.45);
    }
  }
  for (let t = 0; t <= 1; t += 0.02) {
    assert.equal(crest(98, t), 0);
    assert.ok(crest(40, t) >= 0 && crest(40, t) <= 1);
  }
  assert.equal(crest(78, 1), 0);
  assert.equal(crest(20, 1.2), 0);
});
