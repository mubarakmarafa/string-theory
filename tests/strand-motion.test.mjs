import assert from "node:assert/strict";
import test from "node:test";
import { knots } from "../src/budget.mjs";
import { distance } from "../src/model.ts";
import { variant } from "../src/orb.ts";
import { Traveller, defaultOrbitRadius } from "../src/thread.ts";

test("subpixel travel and one-pixel steps both keep the tail behind the pointer", () => {
  for (const interval of [8, 16, 32]) {
    for (const quantized of [false, true]) {
      const strand = new Traveller();
      strand.follow({ x: 0, y: 0 });
      let p;
      for (let t = 0; t <= 2400; t += interval) {
        const pixels = Math.max(t - 640, 0) / 96;
        p = { x: quantized ? Math.floor(pixels) : pixels, y: 0 };
        const path = strand.step(t, interval, p, undefined, 0);
        if (t < 1152) continue;
        assert.ok(path.every((q) => q.x < p.x - 19));
        assert.ok(path[0].x < p.x - 78);
      }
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

test("alternating horizontal and vertical pixels keep a diagonal bearing", () => {
  const strand = new Traveller();
  strand.follow({ x: 0, y: 0 });
  let last;
  for (let t = 0; t <= 2400; t += 16) {
    const step = Math.floor(t / 64);
    const p = { x: Math.ceil(step / 2), y: Math.floor(step / 2) };
    const [tail] = strand.step(t, 16, p, undefined, 0);
    if (t >= 640) {
      assert.ok(tail.x < p.x - 48 && tail.y < p.y - 48);
      assert.ok(distance(last, tail) < 5);
    }
    last = tail;
  }
});

test("the microphone keeps a free cable end for pickup inside the toolbar", () => {
  const center = { x: 512.5, y: 666.25 };
  for (const diameter of [40, 46, 64]) {
    for (const lift of [0, 0.5, 1]) {
      const at = (t) => variant("mic", center, diameter * 0.335, t, lift);
      const first = at(0);
      let prior = first;
      for (let frame = 1; frame <= 180; frame++) {
        const path = at(frame / 30);
        assert.equal(path.length, knots);
        assert.ok(
          path.every(
            (p, i) =>
              distance(center, p) < diameter / 2 - 6 &&
              distance(prior[i], p) < 0.2,
          ),
        );
        assert.ok(path.slice(0, -7).every((p) => distance(p, path.at(-1)) > 4));
        prior = path;
      }
      assert.ok(prior.every((p, i) => distance(first[i], p) < 1e-6));
      const strand = new Traveller();
      strand.rest(first);
      for (let ms = 0; ms < 135; ms += 16) {
        const path = strand.step(ms, 16, { x: 200, y: 170 }, undefined, 0);
        assert.deepEqual(path.at(-1), first.at(-1));
      }
    }
  }
});
