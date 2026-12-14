import { test } from "node:test";
import assert from "node:assert/strict";
import { campaign, workingDay } from "../src/campaign.ts";
import { runPlan } from "../server/runtime.mjs";
import {
  initialSurface,
  showComposition,
  saveSurface,
  expanded,
} from "../src/surface.ts";
import { applyDraft, editLedger } from "../src/editLedger.ts";
import {
  applyEdit,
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
import { surfaceLayout } from "../src/surfaceLayout.ts";
import { settleCards } from "../src/cardLayout.ts";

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
test("lengthening Jo’s laugh leaves the composition and the loose work in place", async () => {
  const pages = initialSurface(workingDay());
  const page = pages.home;
  for (const timeline of [false, true]) {
    const { layout } = surfaceLayout(page, timeline);
    assert.notEqual(layout.asset1.x, page.layout.asset1.x);
    const reply = await runPlan(
      {
        board: page.board,
        offsets: structuredClone(layout),
        marks: [{ kind: "group", through: ["note1", "shot3"] }],
        speech: [{ text: "Give Jo half a second more.", focus: [] }],
      },
      [{ name: "trim_shot", args: { target: "shot3", duration: 3.75 } }],
    );
    assert.deepEqual(reply.changed, ["shot3"]);
    assert.deepEqual(reply.offsets, layout);
    const edit = applyEdit(page, reply.board, reply.offsets, layout);
    const updated = saveSurface(pages, edit);
    assert.equal(expanded(updated.home).duration, 13.5);
    assert.deepEqual(updated.home.layout, page.layout);
    assert.deepEqual(updated.home.surface, page.surface);
    assert.deepEqual(showComposition(updated).home.layout, page.layout);
  }
});

test("an agent can move an open film by the distance it saw on the sheet", () => {
  const page = initialSurface(workingDay()).home;
  const { layout } = surfaceLayout(page, true);
  const offsets = structuredClone(layout);
  offsets.asset1.x += 84;
  offsets.asset1.y -= 32;
  const edit = applyEdit(page, page.board, offsets, layout);
  assert.deepEqual(edit.layout, {
    ...page.layout,
    asset1: {
      ...page.layout.asset1,
      x: page.layout.asset1.x + 84,
      y: page.layout.asset1.y - 32,
    },
  });
});

test("an echoed neighbour stays temporary while an explicit position sticks", () => {
  const page = initialSurface(workingDay()).home;
  const under = { x: -90, y: -50, z: 81 };
  page.layout.shot6 = under;
  const { layout } = surfaceLayout(page, false);
  assert.notDeepEqual(layout.shot6, under);

  const unchanged = applyEdit(
    page,
    page.board,
    structuredClone(layout),
    layout,
  );
  assert.equal(unchanged.surface.placed, undefined);
  assert.deepEqual(unchanged.layout.shot6, under);

  // Sending a card to the same point as its folded position is a real
  // move while an open film has pushed it aside.
  const moved = applyEdit(
    page,
    page.board,
    { ...layout, shot6: under },
    layout,
  );
  assert.deepEqual(moved.surface.placed, ["shot6"]);
  assert.deepEqual(surfaceLayout(moved, false).layout.shot6, under);
});

test("moving a group takes precedence over the temporary space around a film", () => {
  const pages = initialSurface(campaign());
  const page = pages.home;
  const ids = ["shot5", "shot6"];
  const target = {
    shot5: { x: -615, y: -310, z: 32 },
    shot6: { x: -604, y: -76, z: 33 },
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
  assert.deepEqual(shifted.surface.placed, ["asset1"]);
  assert.equal(showComposition(moved).home.surface.placed, undefined);
});

test("the last card dropped takes priority and a displaced neighbour stays visible", () => {
  const space = { x: 0, y: 0, width: 712, height: 720 };
  const layout = {
    bystander: { x: -60, y: 50, z: 2 },
    photo: { x: 980, y: 180, z: 3 },
  };
  const size = { width: 150, height: 95 };
  const boxes = {
    film: space,
    bystander: { ...layout.bystander, ...size },
    photo: { ...layout.photo, ...size },
  };
  const before = settleCards(boxes, { opened: ["film"] });
  assert.ok(before.bystander.x < -150);
  const drop = { ...before.bystander, x: before.bystander.x + 18, z: 4 };
  const after = settleCards(
    { ...boxes, photo: drop },
    { opened: ["film"], held: ["photo"] },
  );
  assert.notDeepEqual(after.bystander, before.bystander);
  for (const other of [after.photo, after.film])
    assert.ok(
      Math.abs(after.bystander.x - other.x) >= size.width + 16 ||
        Math.abs(after.bystander.y - other.y) >= size.height + 16,
    );
  assert.deepEqual(after.photo, drop);
});

test("an open draft keeps edits on other cards and refuses a conflicting cut", () => {
  const original = initialSurface(workingDay()).home.board;
  const draft = structuredClone(original);
  draft.shots[0].duration = 2;
  const current = structuredClone(original);
  current.shots[1].duration = 5;
  const result = applyDraft(original, draft, current);
  assert.equal(result.shots[0].duration, 2);
  assert.equal(result.shots[1].duration, 5);
  assert.equal(current.shots[0].duration, original.shots[0].duration);
  current.shots[0].duration = 3;
  assert.equal(applyDraft(original, draft, current), undefined);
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
