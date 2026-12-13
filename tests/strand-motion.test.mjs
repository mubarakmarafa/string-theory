import assert from "node:assert/strict";
import test from "node:test";
import { knots } from "../src/budget.mjs";
import { distance } from "../src/model.ts";
import { variant } from "../src/orb.ts";
import { Traveller, defaultOrbitRadius } from "../src/thread.ts";

function extent(path, dot) {
  return Math.max(...path.map((point) => distance(point, dot)));
}

test("a one-pixel correction cannot flick the loose end across the board", () => {
  // The hand can set off from any phase of the idle orbit.
  for (const start of [640, 1632, 2656, 3712]) {
    const strand = new Traveller();
    strand.follow({ x: 0, y: 0 });
    for (let t = 0; t <= start + 320; t += 16) {
      const dot = { x: t < start ? 0 : 1, y: 0 };
      const before = strand.path;
      const path = strand.step(t, 16, dot, undefined, 0);
      if (t < start) continue;
      assert.ok(extent(path, dot) < defaultOrbitRadius + 8);
      assert.ok(path.every((p, i) => distance(p, before[i]) < 5));
    }
  }
});

test("slow continuous and pixel-stepped moves keep slack until the hand rests", () => {
  for (const interval of [8, 16, 32]) {
    for (const quantized of [false, true]) {
      const strand = new Traveller();
      strand.follow({ x: 0, y: 0 });
      let p;
      let last;
      for (let t = 0; t <= 2400; t += interval) {
        const pixels = Math.max(t - 640, 0) / 96;
        p = { x: quantized ? Math.floor(pixels) : pixels, y: 0 };
        const path = strand.step(t, interval, p, undefined, 0);
        if (t < 640) continue;
        // In less than one diameter of travel, don't cast out a full line.
        assert.ok(extent(path, p) < defaultOrbitRadius + pixels + 15);
        assert.ok(path.every((q) => distance(q, p) > 14));
        if (t === 1920) last = path[0];
      }
      // A slow trackpad can go nearly 100 ms between events. It shouldn't
      // restart the orbit between pixels.
      assert.ok(distance(last, strand.path[0]) < 15);
      for (let t = 2400 + interval; t <= 3000; t += interval)
        strand.step(t, interval, p, undefined, 0);
      assert.ok(
        strand.path.every(
          (q) => Math.abs(distance(q, p) - defaultOrbitRadius) < 2,
        ),
      );
      const tip = strand.path.at(-1);
      for (let t = 3000 + interval; t <= 3300; t += interval)
        strand.step(t, interval, p, undefined, 0);
      assert.ok(distance(tip, strand.path.at(-1)) > 6);
    }
  }
});

test("alternating horizontal and vertical pixels keep a quiet diagonal", () => {
  const strand = new Traveller();
  strand.follow({ x: 0, y: 0 });
  const offsets = [];
  let last;
  for (let t = 0; t <= 2400; t += 16) {
    const step = Math.floor(t / 64);
    const p = { x: Math.ceil(step / 2), y: Math.floor(step / 2) };
    const [end] = strand.step(t, 16, p, undefined, 0);
    if (t >= 640) {
      assert.ok(distance(last, end) < 5);
      offsets.push((end.x - end.y) / Math.SQRT2);
    }
    last = end;
  }
  assert.ok(Math.max(...offsets) - Math.min(...offsets) < 15);
});

test("a change of pace reaches the far end last", () => {
  const strand = new Traveller();
  strand.follow({ x: 0, y: 0 });
  // Double the speed for one straight run, then stop. The end should
  // carry some of the old velocity through both changes.
  let previous;
  for (let t = 0; t <= 1632; t += 16) {
    const x =
      Math.max(0, Math.min(400, t - 800)) / 2 +
      Math.max(0, Math.min(416, t - 1200));
    const path = strand.step(t, 16, { x, y: 0 }, undefined, 0);
    if (t === 1216 || t === 1632) {
      const near = path.at(-1).x - previous.at(-1).x;
      const far = path[0].x - previous[0].x;
      if (t === 1216) {
        assert.ok(near < 16 && far < near);
        assert.ok(far < 13);
      } else {
        assert.ok(far > near && far > 4);
      }
    }
    previous = path;
  }
});

test("the near end, middle and far end take the same bend in turn", () => {
  const strand = new Traveller();
  const radius = 60;
  const center = { x: 0, y: 0 };
  strand.follow({ x: -320, y: -radius });
  const crossings = [];
  for (let t = 0; t <= 2160; t += 8) {
    const travel = Math.max(0, t - 960) / 2 - 320;
    const angle = travel / radius;
    // Two horizontal runs joined by a semicircle at 500 px/s.
    let p;
    if (angle < 0) p = { x: travel, y: -radius };
    else if (angle > Math.PI) p = { x: Math.PI * radius - travel, y: radius };
    else p = { x: radius * Math.sin(angle), y: -radius * Math.cos(angle) };
    const path = strand.step(t, 8, p, undefined, 0);
    if (travel < 0) continue;
    for (const q of path) {
      if (q.x > 0)
        assert.ok(
          Math.abs(distance(q, center) - radius) < 16,
          "missed the bend",
        );
    }
    for (const [i, q] of [
      path.at(-1),
      path[Math.floor(path.length / 2)],
      path[0],
    ].entries()) {
      if (q.y < 0 || crossings[i]) continue;
      crossings[i] = t;
    }
  }
  const [near, middle, far] = crossings;
  assert.ok(near > 1600 + Math.PI * radius);
  assert.ok(middle > near && far > middle);
  assert.ok(far - near >= 64);
});

test("doubling back folds the string without snapping it short or whipping it out", () => {
  for (const dt of [8, 16, 32]) {
    for (const direction of [-1, 1]) {
      const strand = new Traveller();
      strand.follow({ x: 0, y: 0 });
      let length = 0;
      const speed = 0.75;
      for (let t = 0; t <= 1920; t += dt) {
        const x = direction * Math.max(0, 480 - Math.abs(t - 1440)) * speed;
        const dot = { x, y: 0 };
        const path = strand.step(t, dt, dot, undefined, 0);
        if (t < 1440) continue;
        const before = length;
        length = 0;
        for (let i = 1; i < path.length; i++)
          length += distance(path[i - 1], path[i]);
        // Even at the tightest point there's a full diameter to see.
        // As the fold opens, pay out only as much as the hand draws away.
        assert.ok(length >= 2 * defaultOrbitRadius);
        if (before) assert.ok(length - before <= speed * dt + 1);
        assert.ok(path.every((q) => Math.abs(q.y) < 2 * defaultOrbitRadius));
        assert.ok(path.every((q) => distance(q, dot) > 14));
      }
    }
  }
});

test("one continuous stroke passes over the microphone and redraws it without a jump", () => {
  const center = { x: 512.5, y: 666.25 };
  for (const diameter of [40, 45, 64]) {
    for (const lift of [0, 0.5, 1]) {
      const at = (t) => variant("mic", center, diameter * 0.335, t, lift);
      const first = at(0);
      assert.deepEqual(at(4), first);
      assert.ok(first[0].x < center.x && first.at(-1).x > center.x);
      assert.ok(Math.abs(first[0].y - first.at(-1).y) < 0.01);
      const scale = diameter / 45;
      let prior = first;
      let overhead = false;
      for (let frame = 1; frame <= 360; frame++) {
        const path = at(frame / 60);
        assert.equal(path.length, knots);
        let length = 0;
        for (const [i, p] of path.entries()) {
          assert.ok(distance(center, p) < diameter / 2 - 5);
          assert.ok(distance(prior[i], p) < 3.4 * scale);
          if (i) {
            const step = distance(path[i - 1], p);
            assert.ok(step < 1.7 * scale);
            length += step;
          }
        }
        assert.ok(length > 20 * scale);
        if (path.every((p) => p.y < center.y)) overhead = true;
        prior = path;
      }
      assert.ok(overhead);
      assert.deepEqual(prior, first);
    }
  }
});

test("pickup can interrupt the sweep and the return draws the whole microphone", () => {
  const center = { x: 640, y: 710 };
  const at = (t) => variant("mic", center, 45 * 0.335, t, 0);
  const home = at(0);
  for (const second of [0, 4.48, 4.94, 5.12, 5.4, 5.71, 5.97]) {
    const strand = new Traveller();
    const idle = at(second);
    strand.rest(idle);
    const point = { x: 380, y: 250 };
    for (let t = 0; t < 640; t += 16) {
      const path = strand.step(t, 16, point, undefined, 0);
      if (t < 135) assert.deepEqual(path.at(-1), idle.at(-1));
    }
    const tip = strand.path.at(-1);
    assert.deepEqual(strand.home(640, home, 440).at(-1), tip);
    assert.ok(strand.returning);
    let left = false,
      crown = false;
    for (let t = 656; t < 1830; t += 16) {
      const before = strand.path.at(-1);
      const path = strand.home(t, home, 440);
      const end = path.at(-1);
      assert.ok(distance(before, end) < 30);
      if (distance(end, home[0]) < 4) left = true;
      if (left && end.y < center.y - 9 && Math.abs(end.x - center.x) < 3)
        crown = true;
    }
    assert.ok(left && crown);
    assert.equal(strand.returning, false);
    assert.deepEqual(strand.path, home);
  }
});
