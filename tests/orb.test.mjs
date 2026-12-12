import assert from "node:assert/strict";
import test from "node:test";
import { knots } from "../src/budget.mjs";
import { distance } from "../src/model.ts";
import { variant } from "../src/orb.ts";

const center = { x: 450.75, y: 320.125 };
for (const shape of ["loop", "orbit"]) {
  test(`${shape} keeps a clear moving tip inside the smallest disc`, () => {
    const radius = 44 * 0.335;
    for (const lift of [0, 0.5, 1]) {
      const at = (t) => variant(shape, center, radius, t, lift);
      const first = at(0);
      let previous = first;
      for (let i = 1; i <= 180; i++) {
        const path = at(i / 30);
        assert.equal(path.length, knots);
        assert.ok(
          path.every(
            (p, j) =>
              distance(p, center) < 17 && distance(previous[j], p) < 0.4,
          ),
        );
        assert.ok(path.slice(0, -7).every((p) => distance(p, path.at(-1)) > 5));
        previous = path;
      }
      assert.ok(previous.every((p, j) => distance(p, first[j]) < 1e-6));
    }
  });
  test(`${shape} responds to time and lift without exchanging its ends`, () => {
    const at = (seconds, lift) => variant(shape, center, 20, seconds, lift);
    const rest = at(0, 0);
    const raised = at(0, 1);
    assert.ok(distance(rest.at(-1), at(1.5, 0).at(-1)) > 2);
    assert.ok(distance(rest.at(-1), raised.at(-1)) > 4);
    assert.ok(distance(rest[0], raised[0]) < 1e-6);
  });
}
