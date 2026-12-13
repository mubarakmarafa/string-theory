import { test } from "node:test";
import assert from "node:assert/strict";
import { campaign } from "../src/campaign.ts";
import {
  initialSurface,
  showComposition,
  saveSurface,
  expanded,
} from "../src/surface.ts";
import { editLedger } from "../src/editLedger.ts";
import {
  author,
  contents,
  refresh,
  starter,
  removeCards,
  versions,
} from "../src/workspace.ts";
import { emptyPage, place, track, copyPage } from "../src/sections.ts";
import { validScene } from "../server/scene.mjs";
import { composition } from "../src/composition.ts";
import { objects } from "../src/model.ts";
import { makeRoom, surfaceLayout } from "../src/surfaceLayout.ts";

function check(pages) {
  const board = pages.home.board;
  assert.ok(validScene({ board, marks: [], speech: [] }));
  const all = objects(board).map((c) => c.id);
  assert.equal(new Set(all).size, all.length);
  assert.deepEqual(
    [
      ...Object.keys(pages.home.layout),
      ...board.sections.flatMap((s) => s.items),
    ].sort(),
    all.sort(),
  );
  assert.doesNotThrow(() => refresh(pages));
  for (const a of board.assets) {
    const actual = composition(
      pages[a.ref].board,
      (r) => pages[r].board,
      a.frame,
    );
    assert.equal(a.duration, actual.duration);
  }
}
test("a film opens on the same sheet as its loose work, notes and related edits", () => {
  let p = initialSurface(campaign());
  for (const name of [
    "asset1",
    undefined,
    "asset2",
    "asset1",
    "asset3",
    "asset2",
    undefined,
    "asset1",
  ]) {
    p = showComposition(p, name);
    check(p);
    assert.equal(expanded(p.home)?.id, name);
    assert.ok(p.home.board.notes.some((n) => n.name.includes("Film")));
    assert.ok(p.home.board.shots.some((s) => s.name === "The hug"));
    const portrait = p.home.board.assets.find((a) => a.id === "asset2");
    assert.equal(
      portrait.frame.crops[track(p.vertical.board, "shots").items[0]].x,
      64,
    );
  }
});
test("reusing a collapsed edit creates a live instance and refuses a cycle", () => {
  const p = initialSurface(campaign());
  const next = saveSurface(
    p,
    place(p.home, ["asset2"], { kind: "shots", index: 4 }),
  );
  check(next);
  assert.equal(expanded(next.home).duration, 19);
  assert.ok(next.home.layout.asset2);
  const link = track(next.home.board, "shots").items.at(-1);
  assert.notEqual(link, "asset2");
  assert.equal(
    next.home.board.assets.find((a) => a.id === link).ref,
    "vertical",
  );
  const alt = showComposition(next, "asset2");
  assert.throws(
    () =>
      saveSurface(
        alt,
        place(alt.home, ["asset1"], { kind: "shots", index: 0 }),
      ),
    /same board|loop|itself/,
  );
  assert.throws(
    () =>
      saveSurface(
        next,
        place(next.home, ["asset1"], { kind: "shots", index: 0 }),
      ),
    /itself/,
  );
  const edit = copyPage(alt.home);
  edit.board.shots[0].duration = 3.5;
  const revised = saveSurface(alt, edit);
  assert.equal(
    revised.home.board.assets.find((a) => a.id === "asset1").duration,
    20,
  );
  const main = showComposition(revised, "asset1");
  const lifted = saveSurface(main, place(main.home, [link]));
  assert.equal(expanded(lifted.home).duration, 13);
  assert.equal(
    lifted.home.board.assets.filter((a) => a.ref === "vertical").length,
    1,
  );
  check(lifted);
});
test("the open tracks and all linked aspect ratios see the same updated duration", () => {
  let p = initialSurface(starter());
  const v = versions(p, "home", "asset1", ["9:16"]);
  p = saveSurface(p, v.page);
  p = saveSurface(p, place(p.home, ["shot1"]));
  check(p);
  assert.deepEqual(
    p.home.board.assets.map((a) => a.duration),
    [22, 22],
  );
  const collapsed = showComposition(p);
  assert.ok(collapsed.home.layout.shot1);
  const expanded = showComposition(collapsed, "asset2");
  check(expanded);
  const placed = saveSurface(
    expanded,
    place(expanded.home, ["shot1"], { kind: "shots", index: 0 }),
  );
  assert.deepEqual(
    placed.home.board.assets.map((a) => a.duration),
    [30, 30],
  );
  check(placed);
});
test("a blank canvas can make an empty composition and put a picture in it", () => {
  let p = initialSurface({ home: emptyPage("Scratch", "", true) });
  const asset = author(
    p,
    "home",
    {
      type: "compose",
      name: "Sunday",
      description: "",
      shots: [],
      music: null,
    },
    [],
  );
  p = showComposition(saveSurface(p, asset.page, asset.child), asset.created);
  const entries = contents(p, "home");
  const image = entries.find((e) => e.kind === "shot");
  const use = author(
    p,
    "home",
    { type: "reuse", ids: [image.key], include: true },
    entries,
  );
  p = saveSurface(p, use.page);
  check(p);
  assert.equal(expanded(p.home).count, 1);
  const next = saveSurface(p, removeCards(p.home, [asset.created]));
  assert.equal(expanded(next.home), undefined);
  assert.ok(
    contents(next, "home").some(
      (e) => e.kind === "asset" && e.name === "Sunday",
    ),
  );
  check(next);
});
test("moving a group takes precedence over the temporary space around a film", () => {
  const pages = initialSurface(campaign());
  const page = pages.home;
  const ids = ["shot5", "shot6"];
  const target = {
    shot5: { x: -615, y: -310, z: 32 },
    shot6: { x: -604, y: -104, z: 33 },
  };
  const moved = saveSurface(pages, place(page, ids, undefined, target));
  for (const timeline of [true, false]) {
    const { layout } = surfaceLayout(
      moved.home,
      timeline,
      (ref) => moved[ref]?.board,
    );
    for (const id of ids) assert.deepEqual(layout[id], target[id]);
  }
  assert.equal(page.surface.placed, undefined);
  const placed = place(moved.home, ["shot6"], { kind: "shots", index: 1 });
  assert.deepEqual(placed.surface.placed, ["shot5"]);
  const shifted = place(placed, ["asset1"], undefined, {
    asset1: { x: -360, y: -410, z: 34 },
  });
  assert.equal(shifted.surface.placed, undefined);
  assert.equal(showComposition(moved).home.surface.placed, undefined);
});

test("laying a loose card over a displaced card keeps both where they were left", () => {
  const space = { x: 0, y: 0, width: 712, height: 720 };
  const layout = {
    film: { x: 200, y: 200, z: 1 },
    bystander: { x: -60, y: 50, z: 2 },
    photo: { x: 980, y: 180, z: 3 },
  };
  const size = { width: 150, height: 95 };
  const boxes = {
    bystander: { ...layout.bystander, ...size },
    photo: { ...layout.photo, ...size },
  };
  const before = makeRoom(layout, boxes, "film", space);
  assert.ok(before.bystander.x < -150);
  const drop = { ...before.bystander, x: before.bystander.x + 18, z: 4 };
  const after = makeRoom(
    { ...layout, photo: drop },
    { ...boxes, photo: { ...drop, ...size } },
    "film",
    space,
    ["photo"],
  );
  assert.deepEqual(after.bystander, before.bystander);
  assert.deepEqual(after.photo, drop);
});

test("a log revert preserves later, independent moves and can itself be undone", () => {
  const p = initialSurface(campaign());
  const history = editLedger(p);
  const first = copyPage(p.home);
  first.board.shots[0].duration = 2;
  const key = history.record(saveSurface(p, first));
  const later = copyPage(history.pages.home);
  later.layout.asset2 = { x: 84, y: 104, z: 12 };
  history.record(saveSurface(history.pages, later));
  assert.equal(history.available(key), true);
  assert.deepEqual(history.revert(key), { key, undone: true });
  assert.deepEqual(history.pages.home.layout.asset2, later.layout.asset2);
  assert.equal(expanded(history.pages.home).duration, 13);
  assert.deepEqual(history.undo(), { key, undone: false });
  assert.equal(history.pages.home.board.shots[0].duration, 2);
  assert.deepEqual(history.redo(), { key, undone: true });
  assert.equal(history.available(key), false);
});
test("a log revert will not overwrite a later change to that timing", () => {
  const history = editLedger(initialSurface(campaign()));
  function shorten(time) {
    const next = copyPage(history.pages.home);
    next.board.shots[0].duration = time;
    return history.record(saveSurface(history.pages, next));
  }
  const key = shorten(3);
  shorten(2);
  assert.equal(history.available(key), false);
  assert.equal(history.revert(key), undefined);
  assert.equal(history.pages.home.board.shots[0].duration, 2);
});
