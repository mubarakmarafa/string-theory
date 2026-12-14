import test from "node:test";
import assert from "node:assert/strict";
import { Traveller } from "../src/thread.ts";
import { distance } from "../src/model.ts";
import { followDefaults } from "../src/looseStrand.ts";
import { StrandReach, waitingSpot } from "../src/strandReach.ts";

const paper = { left: 16, top: 70, right: 1424, bottom: 884 };
const dock = { left: 535, top: 771, right: 905, bottom: 866 };
function sweep(options = {}, dt = 16, speed = 1) {
  const thread = new Traveller();
  thread.follow({ x: 0, y: 0 });
  let moving, paused;
  for (let t = 0; t <= 3328; t += dt) {
    const dot = { x: speed * Math.max(0, Math.min(t - 672, 960)), y: 0 };
    const path = thread.step(t, dt, dot, undefined, 0, {
      follow: { ...followDefaults, ...options },
    });
    const stats = () => ({
      gap: distance(path.at(-1), dot),
      reach: distance(path[0], dot),
      length: path.reduce(
        (sum, p, i) => sum + (i ? distance(p, path[i - 1]) : 0),
        0,
      ),
      width: thread.looseWidth,
    });
    if (t === 1632) moving = stats();
    if (t === 2048) paused = stats();
  }
  return { moving, paused, end: thread.looseWidth };
}
test("distance, length and extra stretch are independently adjustable", () => {
  const near = sweep({ distance: 0 }).moving,
    far = sweep({ distance: 80 }).moving;
  assert.ok(far.gap > near.gap + 36);
  assert.ok(Math.abs(near.length - far.length) < 0.1);
  const slack = sweep({ stretch: 0 }).moving,
    taut = sweep({ stretch: 100 }).moving;
  assert.ok(taut.length > slack.length + 48);
  assert.ok(Math.abs(taut.gap - slack.gap) < 0.1);
  assert.ok(sweep({ length: 120, stretch: 0 }).moving.length > 118);
  assert.ok(
    sweep({ lag: 112 }).moving.gap > sweep({ lag: 28 }).moving.gap + 10,
  );
  assert.ok(
    sweep({ damping: 1.2 }).moving.gap > sweep({ damping: 0.5 }).moving.gap + 6,
  );
});
test("only motion thins the stroke and the maximum is set at a known speed", () => {
  for (const dt of [8, 16, 32]) {
    const curve = { thinning: 60, fullSpeed: 1000 };
    const low = sweep(curve, dt, 0.5);
    const high = sweep(curve, dt, 1.75);
    assert.ok(Math.abs(low.moving.width - 0.7) < 0.002);
    assert.ok(Math.abs(high.moving.width - 0.4) < 0.002);
    assert.ok(high.paused.width > 0.98 && high.end > 0.999);
    assert.equal(sweep({ thinning: 0 }, dt).moving.width, 1);
    assert.ok(sweep({ orbitDelay: 1000 }, dt).paused.reach > 72);
    assert.ok(sweep({ orbitDelay: 140 }, dt).paused.reach < 25);
  }
});
test("an unreachable hand leaves the line in place, then catches it up without jumping", () => {
  const r = new StrandReach();
  const entry = { x: 630, y: 770 };
  r.step(entry, 16, paper, 32);
  let last;
  for (let i = 0; i < 55; i++)
    last = r.step({ x: 630 + i * 5, y: 810 }, 16, paper, 32, dock);
  assert.deepEqual(last, { x: 630, y: 739 });
  for (let i = 0; i < 56; i++) {
    const now = r.step({ x: 1020 + i, y: 610 }, 16, paper, 32);
    assert.ok(distance(now, last) <= 2.4 * 16 + 0.01);
    last = now;
  }
  assert.deepEqual(last, { x: 1075, y: 610 });
  assert.deepEqual(waitingSpot({ x: 0, y: 0 }, paper, 34), { x: 50, y: 104 });
  assert.deepEqual(
    waitingSpot({ x: 1180, y: 490 }, paper, 30, {
      left: 1150,
      right: 1400,
      top: 66,
      bottom: 862,
    }),
    { x: 1120, y: 490 },
  );
});
test("the waiting stroke curls inside its berth, stays alive and can be stilled", () => {
  for (const size of [8, 18, 32]) {
    for (const speed of [0, 1, 3]) {
      const thread = new Traveller(),
        p = { x: 650, y: 724 };
      thread.follow(p);
      const wait = {
        follow: { ...followDefaults, swirlSize: size, swirlSpeed: speed },
      };
      let prior,
        max = 0,
        travel = 0;
      for (let t = 0; t < 9900; t += 16) {
        const path = thread.step(t, 16, p, undefined, 0, wait, 1, true);
        if (t < 2600) continue;
        if (prior) travel += distance(prior, path.at(-1));
        prior = path.at(-1);
        for (const q of path) max = Math.max(max, distance(p, q));
      }
      assert.ok(max <= size * 1.25 + 6);
      assert.ok(max > size * 0.8);
      assert.equal(travel > size * 2, !!speed);
      assert.equal(thread.looseWidth, 1);
    }
  }
});
