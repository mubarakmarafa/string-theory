import assert from "node:assert/strict";
import { test } from "node:test";
import { settleCards } from "../src/cardLayout.ts";
import { cardGap } from "../src/align.ts";
import { surfaceLayout } from "../src/surfaceLayout.ts";
import { initialSurface, toggleFilm, focusFilm } from "../src/surface.ts";
import { campaign, workingDay } from "../src/campaign.ts";
import { onDropLayout, place } from "../src/sections.ts";

const box = (x, y, width = 200, height = 190) => ({ x, y, width, height });
function checkClear(boxes) {
  const entries = Object.entries(boxes);
  for (const [index, [id, a]] of entries.entries()) {
    for (const [other, b] of entries.slice(index + 1)) {
      const clear = Math.max(
        b.x - a.x - a.width,
        a.x - b.x - b.width,
        b.y - a.y - a.height,
        a.y - b.y - b.height,
      );
      assert.ok(
        clear >= cardGap - 0.001,
        id + " and " + other + " are " + clear + " apart",
      );
    }
  }
}
function view(pages, timeline = true) {
  const { home } = pages;
  const result = surfaceLayout(home, timeline, (ref) => pages[ref]?.board);
  // A lane is inside a film and never a separate obstacle.
  const boxes = Object.fromEntries(
    Object.keys(home.layout).map((id) => [id, result.rects[id]]),
  );
  checkClear(boxes);
  return { ...result, boxes };
}

test("an outside preview uses the empty edge before disturbing a column", () => {
  const folded = {
    film: box(0, 0),
    upper: box(240, -180),
    lower: box(240, 40),
  };
  const desired = { ...folded, film: box(-200, -165, 600, 520) };
  const result = settleCards(desired, { opened: ["film"], folded });
  checkClear(result);
  assert.deepEqual(result.upper, folded.upper);
  assert.deepEqual(result.lower, folded.lower);
  assert.equal(result.film.x + result.film.width + cardGap, folded.upper.x);
  assert.deepEqual(desired.film, box(-200, -165, 600, 520));
});

test("a hand push consumes gaps down one row and leaves the next row alone", () => {
  const before = {
    grip: box(44, 0),
    near: box(225, 0),
    next: box(451, 0),
    far: box(720, 0),
    above: box(400, -273),
  };
  const result = settleCards(before, { held: ["grip"] });
  checkClear(result);
  assert.deepEqual(result.grip, before.grip);
  assert.equal(result.near.x, 260);
  assert.equal(result.next.x, 476);
  assert.deepEqual(result.far, before.far);
  assert.deepEqual(result.above, before.above);
  assert.deepEqual(settleCards(result), result);
});

test("changing timeline focus and repeatedly folding films cannot accumulate drift", () => {
  for (const make of [campaign, workingDay])
    for (const timeline of [false, true]) {
      const start = initialSurface(make());
      const initial = view(start, timeline).boxes;
      const films = start.home.board.assets.map(({ id }) => id);
      let pages = start;
      for (let i = 0; i < 4; ++i) {
        for (const id of films.slice(1)) {
          pages = toggleFilm(pages, id);
          view(pages, timeline);
        }
        const shown = view(pages, timeline).boxes;
        for (const id of films) {
          pages = focusFilm(pages, id);
          assert.deepEqual(view(pages, timeline).boxes, shown);
        }
        for (const id of films.slice(1).reverse())
          pages = toggleFilm(pages, id);
        assert.deepEqual(view(pages, timeline).boxes, initial);
        assert.deepEqual(pages.home.layout, start.home.layout);
      }
    }
});

test("a displaced open film lands at the pointer and folds about its new centre", () => {
  const pages = toggleFilm(initialSurface(workingDay()), "asset2");
  const { layout, dragging, insets } = view(pages);
  const drop = { x: layout.asset2.x - 80, y: layout.asset2.y + 36, z: 72 };
  const ids = ["asset2"];
  const grip = { ...layout, asset2: drop };
  const preview = dragging(grip, ids, false);
  const next = place(
    pages.home,
    ids,
    undefined,
    onDropLayout(pages.home, layout, grip, ids, insets),
  );
  const moved = { ...pages, home: next };
  assert.deepEqual(view(moved).layout.asset2, drop);
  assert.deepEqual(preview.asset2, drop);
  const folded = view(toggleFilm(moved, "asset2")).boxes.asset2;
  assert.equal(folded.x + folded.width / 2, drop.x + 356);
  assert.equal(
    folded.y + folded.height / 2,
    drop.y + view(moved).boxes.asset2.height / 2,
  );
  assert.deepEqual(next.layout.shot6, pages.home.layout.shot6);
});

test("when carrying a shot neither receiver slides out from under the hand", () => {
  const pages = toggleFilm(initialSurface(workingDay()), "asset2");
  const { layout, dragging } = view(pages);
  for (const id of ["asset1", "asset2"]) {
    const next = {
      ...layout,
      shot6: { x: layout[id].x + 10, y: layout[id].y + 12, z: 72 },
    };
    const preview = dragging(next, ["shot6"], true);
    for (const key of ["asset1", "asset2", "shot6"])
      assert.deepEqual(preview[key], next[key]);
  }
});

test("stacked cards separate deterministically, including negative and fractional positions", () => {
  const boxes = Object.fromEntries(
    Array.from({ length: 30 }, (_, n) => [
      "card" + n,
      box(-80.5 + (n % 3), -30.5, 150 + (n % 5), 90 + (n % 10)),
    ]),
  );
  const left = settleCards(boxes, { held: ["card1"] });
  checkClear(left);
  assert.deepEqual(left.card1, boxes.card1);
  assert.deepEqual(
    left,
    settleCards(Object.fromEntries(Object.entries(boxes).reverse()), {
      held: ["card1"],
    }),
  );
});

test("all eight arrangements of three films keep a separating edge through every fold", () => {
  // If the same edge has clearance at both endpoints, it also has it at
  // every intermediate point of the shared position and size easing.
  const clearances = (a, b) => [
    b.x - a.x - a.width,
    a.x - b.x - b.width,
    b.y - a.y - a.height,
    a.y - b.y - b.height,
  ];
  const first = initialSurface(campaign());
  const ids = first.home.board.assets.map((a) => a.id);
  for (const timeline of [true, false]) {
    const arrangements = Array.from({ length: 2 ** ids.length }, (_, mask) => {
      let pages = toggleFilm(first, ids[0]);
      for (const [bit, id] of ids.entries())
        if (mask & (1 << bit)) pages = toggleFilm(pages, id);
      return view(pages, timeline).boxes;
    });
    for (const [i, a] of arrangements.entries())
      for (const bit of ids.keys()) {
        const b = arrangements[i ^ (1 << bit)];
        const keys = Object.keys(a);
        for (const [j, id] of keys.entries())
          for (const other of keys.slice(j + 1)) {
            const start = clearances(a[id], a[other]);
            const end = clearances(b[id], b[other]);
            assert.ok(
              start.some(
                (space, side) => Math.min(space, end[side]) >= cardGap - 0.001,
              ),
              [i, ids[bit], id, other].join(" "),
            );
          }
      }
  }
});
