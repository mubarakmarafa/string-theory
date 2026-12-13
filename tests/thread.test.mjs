import test from "node:test";
import assert from "node:assert/strict";
import {
  coil,
  defaultOrbitRadius,
  redraw,
  stillOrbit,
  tail,
  track,
  Traveller,
} from "../src/thread.ts";
import { distance, sample } from "../src/model.ts";
import { voiceWave } from "../src/voiceWave.ts";

const length = (p) =>
  p.slice(1).reduce((sum, b, i) => sum + distance(p[i], b), 0);
const a = { x: 120, y: 100, width: 260, height: 180, bottom: 280 };
const b = { ...a, x: 420, y: 400, bottom: 580 };

test("slack bows the middle of a run while the corners keep their clearance", () => {
  const x = a.x + a.width / 2;
  for (const others of [[], [b]]) {
    const rim = (tension) =>
      track(a, others, [], 8, 20, "a", true, tension, 24);
    const high = rim(1),
      mid = rim(0.5),
      low = rim(0);
    const top = (path, x) => path.at(path.closest({ x, y: 0 })).y;
    assert.equal(top(high, x), 92);
    assert.ok(top(low, x) < top(mid, x) && top(mid, x) < top(high, x));
    const corner = { x: a.x + 12, y: 92 };
    assert.ok(distance(low.at(low.closest(corner)), corner) < 1e-6);
    assert.equal(low.opening, 24);
  }
});

test("a hovered arc tightens on click and a stretch carries through a group change", () => {
  const motion = new Traveller();
  const route = track(a, [], [], 5, 19, "a", true);
  motion.follow(a);
  for (let t = 0; t < 800; t += 16) motion.step(t, 16, a, route, 0, {}, 0.6);
  const loose = length(motion.path);
  assert.ok(loose > route.length * 0.5 && loose < route.length * 0.61);
  assert.ok(length(motion.step(800, 16, a, route, 0)) > loose);
  for (let t = 816; t < 1200; t += 16) motion.step(t, 16, a, route, 0);
  const stretched = sample(motion.path, 123).map((p) => ({
    x: p.x,
    y: p.y + Math.max(0, p.y - 244),
  }));
  const pair = track(a, [b], [], 5, 19, "a b", true);
  motion.reshape(
    stretched,
    pair,
    b,
    { draw: 185, retract: 100, ease: 2.2 },
    1200,
  );
  const start = motion.step(1200, 16, a, pair, 0);
  assert.deepEqual(start[0], stretched[0]);
  assert.ok(Math.max(...start.map((p) => p.y)) > 320);
  for (let t = 1216; t < 1600; t += 16) motion.step(t, 16, a, pair, 0);
  assert.ok(Math.abs(length(motion.path) - pair.length + pair.opening) < 1);
});

test("the tips depart from the facing edge, travel up opposite sides and return along the rims", () => {
  const below = { ...a, y: 400, bottom: 580 };
  const aim = { x: a.x + a.width / 2, y: a.y + a.height / 2 };
  const single = track(below, [], [], 5, 19, "below", true, 0.92);
  const pair = track(below, [a], [], 5, 19, "below top", true, 0.92);
  const timing = { draw: 185, retract: 100, ease: 2.2 };
  for (const [before, after] of [
    [single, pair],
    [pair, single],
  ]) {
    const path = sample(
      before.section(130, before.length - before.opening),
      123,
    );
    const trip = redraw(path, after, aim, timing);
    const departure = trip.duration - timing.retract - timing.draw;
    const facing = trip.frame(departure);
    assert.ok(facing[0].x > aim.x && facing.at(-1).x < aim.x);
    const along = trip.frame(departure + (before === single ? 141 : 35));
    assert.ok(along[0].x > a.x + a.width && along.at(-1).x < a.x);
    for (let ms = 0; ms < trip.duration; ms += 8) {
      const pts = trip.frame(ms);
      assert.ok(Math.max(...pts.map((p) => p.y)) >= below.bottom + 4);
      for (const p of pts) {
        assert.ok(
          Math.min(
            ...[before, after].map((r) => distance(p, r.at(r.closest(p)))),
          ) < 5,
        );
      }
    }
    const finish = trip.frame(trip.duration);
    assert.ok(Math.abs(length(finish) - after.length + after.opening) < 1);
  }
});

test("the box stays paid out as it settles around a single card or a group", () => {
  for (const others of [[], [b]]) {
    const flight = new Traveller();
    const box = track({ x: 80, y: 70, width: 650, height: 540 }, [], [], 0, 9);
    const route = track(a, others, [], 5, 19, "selected", true);
    const start = flight.enclose(box);
    const release = flight.step(0, 16, a, route, 0);
    assert.ok(distance(start[0], release[0]) < 0.01);
    assert.ok(length(release) > box.length * 0.99);
    for (let t = 16; t <= 320; t += 16) {
      const path = flight.step(t, 16, a, route, 0);
      assert.ok(length(path) > Math.min(box.length, route.length) * 0.8);
    }
    assert.ok(Math.abs(length(flight.path) - (route.length - 36)) < 1);
  }
});

test("the resting coil stays inside the disc with both loose ends clear", () => {
  const center = { x: 0, y: 0 };
  for (const size of [54, 62]) {
    for (const lift of [0, 1]) {
      for (let step = 0; step < 180; step++) {
        const path = coil(center, size * 0.335, step / 30, lift);
        assert.ok(path.every((p) => distance(p, center) < size / 2 - 5));
        // Leave space between each end and the neighboring turn.
        assert.ok(path.slice(6).every((p) => distance(p, path[0]) > 6));
        assert.ok(path.slice(0, -6).every((p) => distance(p, path.at(-1)) > 6));
      }
    }
  }
});

test("the waiting coil unwinds to its own tip and leaves no tether", () => {
  const path = coil({ x: 550, y: 720 }, 18, 2);
  const flight = new Traveller();
  flight.rest(path);
  const cursor = { x: 950, y: 110 };
  // The first frame must retain the whole coil, including on a wide turn.
  assert.ok(
    Math.abs(length(flight.step(0, 10, cursor, undefined, 0)) - length(path)) <
      0.001,
  );
  for (let t = 10; t < 135; t += 10) {
    assert.deepEqual(
      flight.step(t, 10, cursor, undefined, 0).at(-1),
      path.at(-1),
    );
  }
  for (let t = 140; t <= 1400; t += 10) {
    const pts = flight.step(t, 10, cursor, undefined, 0);
    assert.ok(length(pts) <= 92.001);
  }
  assert.ok(
    flight.path.every(
      (p) => Math.abs(distance(p, cursor) - defaultOrbitRadius) < 2,
    ),
  );
  assert.deepEqual(
    tail(
      [
        { x: 0, y: 0 },
        { x: 400, y: 0 },
      ],
      80,
    ),
    [
      { x: 320, y: 0 },
      { x: 400, y: 0 },
    ],
  );
});

test("moving away leaves the unwinding part of a wrap on its card", () => {
  const flight = new Traveller();
  const rim = track(a, [], [], 5, 19, "a", true);
  flight.follow(a);
  for (let t = 0; t < 1000; t += 16) flight.step(t, 16, a, rim, 0);
  const tip = flight.path.at(-1);
  flight.step(1008, 16, tip, undefined, 0);
  const end = flight.step(
    1024,
    16,
    { x: tip.x + 20, y: tip.y + 18 },
    undefined,
    0,
  )[0];
  assert.ok(distance(end, rim.at(rim.closest(end))) < 0.1);
});

test("the orbit clears the dot through a turn and a burst of speech", () => {
  const flight = new Traveller();
  const start = { x: 250, y: 300 };
  flight.follow(start);
  let stretched = false;
  for (let t = 0; t <= 4000; t += 16) {
    // Let the orbit settle, then change direction several times.
    const u = Math.max(0, t - 1200) / 180;
    const p = {
      x: start.x + 135 * Math.sin(u),
      y: start.y + 35 * Math.sin(2 * u),
    };
    const level = t > 2400 ? Math.sin(t / 140) ** 2 : 0;
    const path = flight.step(t, 16, p, undefined, level);
    if (t < 1200) continue;
    const radii = voiceWave(sample(path, 64), t, level).map((q) =>
      distance(q, p),
    );
    // 10 px dot radius plus 2 px of stroke, with room for the wave.
    assert.ok(Math.min(...radii) > 14);
    stretched ||= Math.max(...radii) > defaultOrbitRadius + 12;
    assert.ok(length(path) <= 92.001);
  }
  assert.ok(stretched);
});

test("a moving hand pays out a tail, which catches up and curls at rest", () => {
  function sweep(dt, tuning = {}) {
    const flight = new Traveller();
    flight.follow({ x: 0, y: 0 });
    const ticks = new Map();
    for (let t = 0; t <= 2112; t += dt) {
      const x = 0.75 * Math.max(0, Math.min(480, t - 960));
      const path = flight.step(t, dt, { x, y: 0 }, undefined, 0, tuning);
      ticks.set(
        t,
        path.map((q) => ({ x: q.x - x, y: q.y })),
      );
    }
    return ticks;
  }
  const frames = sweep(16);
  const moving = frames.get(1440);
  assert.ok(moving.every((q) => q.x < -20));
  assert.ok(moving[0].x < moving.at(-1).x - 60);
  const reach = (path) => Math.max(...path.map((q) => Math.hypot(q.x, q.y)));
  const stopped = [1440, 1472, 1504, 1568, 1728].map((t) =>
    reach(frames.get(t)),
  );
  assert.ok(stopped[0] > 100 && stopped[1] > 80 && stopped.at(-1) < 25);
  assert.ok(stopped.every((d, i) => !i || d < stopped[i - 1]));
  for (const dt of [8, 32]) {
    const other = sweep(dt);
    for (const t of [1120, 1440, 1504, 1664]) {
      const points = other.get(t);
      assert.ok(frames.get(t).every((p, i) => distance(p, points[i]) < 2));
    }
  }
  const fast = sweep(16, { followLag: 28 });
  const loose = sweep(16, { followDamping: 0.55 });
  assert.ok(reach(fast.get(1440)) < reach(moving) - 15);
  assert.ok(reach(loose.get(1440)) < reach(moving) - 6);
});

test("a reversal folds the loose end before swinging across to the other side", () => {
  const flight = new Traveller();
  flight.follow({ x: 0, y: 0 });
  let previous;
  for (let t = 0; t <= 1920; t += 16) {
    const x = Math.max(0, 480 - Math.abs(t - 1440)) * 0.75;
    const path = flight.step(t, 16, { x, y: 0 }, undefined, 0);
    if (t > 960) assert.ok(path.every((p, i) => distance(p, previous[i]) < 32));
    previous = path;
  }
  assert.ok(flight.path.every((q) => q.x > 20));
  const tip = flight.path.at(-1);
  const next = flight.step(1936, 16, { x: 1100, y: 0 }, undefined, 0);
  assert.ok(distance(tip, next.at(-1)) <= 49);
});

test("the radius and tail settings also work with motion reduced", () => {
  const center = { x: 90, y: 120 };
  for (const orbitRadius of [16, defaultOrbitRadius, 32]) {
    const flight = new Traveller();
    flight.follow(center);
    for (let t = 0; t < 1400; t += 16)
      flight.step(t, 16, center, undefined, 0, { orbitRadius, tail: 80 });
    const still = stillOrbit(center, orbitRadius, 80);
    assert.ok(
      still.every((p) => Math.abs(distance(p, center) - orbitRadius) < 0.01),
    );
    assert.ok(
      flight.path.every((p) => Math.abs(distance(p, center) - orbitRadius) < 2),
    );
    assert.ok(Math.abs(length(flight.path) - length(still)) < 0.1);
    assert.ok(length(still) <= 80);
  }
});

test("a link leaves the strand on one card, even at a small zoom", () => {
  for (const box of [a, b, { ...a, width: 40, height: 18 }]) {
    const orbit = track(box);
    for (let d = 0; d < orbit.length; d += 2) {
      const p = orbit.at(d);
      assert.ok(p.x >= box.x - 5 && p.x <= box.x + box.width + 5);
      assert.ok(p.y >= box.y - 5 && p.y <= box.y + box.height + 5);
    }
    assert.deepEqual(orbit.at(0), orbit.at(orbit.length));
  }
  const orbit = track(a);
  assert.equal(orbit.at(orbit.closest({ x: 140, y: 110 })).y, 95);
});
test("the moving end leaves the card, travels and winds into the live coil", () => {
  const flight = new Traveller();
  const orbit = track(a);
  const center = { x: 460, y: 740 };
  const homeAt = (t) => coil(center, 20, t / 1000);
  const point = { x: 202, y: 120 };
  flight.follow(point);
  for (let t = 0; t < 1200; t += 16) flight.step(t, 16, point, orbit, 0);
  const tip = flight.path.at(-1);
  assert.deepEqual(flight.home(1200, homeAt(1200)).at(-1), tip);
  assert.ok(flight.returning);
  let last = tip,
    travelled = false;
  for (let t = 1216; t < 2300; t += 16) {
    const path = flight.home(t, homeAt(t));
    assert.ok(length(path) > 30);
    assert.ok(distance(path.at(-1), last) < 60);
    last = path.at(-1);
    if (distance(last, center) > 115 && distance(last, tip) > 115)
      travelled = true;
  }
  assert.ok(travelled);
  assert.equal(flight.returning, false);
  assert.deepEqual(flight.home(2300, homeAt(2300)), homeAt(2300));
});
test("intercepting the return carries on from the current tip", () => {
  const flight = new Traveller();
  const p = { x: 350, y: 280 };
  flight.follow(p);
  const home = coil({ x: 700, y: 700 }, 20, 0);
  flight.home(0, home);
  const tip = flight.home(260, home).at(-1);
  const next = flight.step(276, 16, p, undefined, 0);
  assert.ok(distance(tip, next.at(-1)) < 75);
  assert.equal(flight.returning, false);
});
