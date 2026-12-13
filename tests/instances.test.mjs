import test from "node:test";
import assert from "node:assert/strict";
import { workingDay } from "../src/campaign.ts";
import { program } from "../src/timing.mjs";
import { enroll, place, track } from "../src/sections.ts";
import { canvasSource, removalLabel } from "../src/sectionLayout.mjs";
import {
  initialSurface,
  showComposition,
  saveSurface,
  placedTargets,
} from "../src/surface.ts";
import { author, contents, removeCards } from "../src/workspace.ts";
import { changes } from "../src/historyActions.ts";
import { readBoard, visibleCards } from "../src/grounding.mjs";
import { validScene } from "../server/scene.mjs";
import { author as propose } from "../server/authoring.mjs";

function commit(pages, action) {
  const change = author(pages, "home", action, contents(pages, "home"));
  return saveSurface(pages, change.page, change.child);
}
function setup() {
  const sheets = initialSurface(workingDay());
  const pages = commit(sheets, {
    type: "compose",
    name: "New clip",
    description: "",
    shots: [],
    music: null,
  });
  return showComposition(pages, "asset3");
}
function check(pages) {
  const { board, layout } = pages.home;
  assert.ok(validScene({ board, speech: [], marks: [] }));
  assert.deepEqual(
    visibleCards(board)
      .map((c) => c.id)
      .sort(),
    [...Object.keys(layout), ...board.sections.flatMap((s) => s.items)].sort(),
  );
}
function use(pages, ids, include = true) {
  const input = {
    board: pages.home.board,
    marks: [{ kind: "group", through: ids }],
    speech: [
      {
        text: include
          ? "Use these clips in here"
          : "Remove these from this cut",
      },
    ],
  };
  return propose(input, [{ name: "place", args: { ids, include } }], []);
}
const row = (p) => track(p.home.board, "shots").items;
const sources = ["shot6", "shot7"];
test("an expanded composition uses the same media and leaves both originals in place", () => {
  const start = setup();
  const before = structuredClone(start);
  const request = use(start, sources);
  assert.equal(request.report, "Added 2 shots to New clip.");
  for (const next of [
    commit(start, request.authoring),
    saveSurface(start, place(start.home, sources, { kind: "shots", index: 0 })),
    saveSurface(start, enroll(start.home, sources, true)),
    commit(start, { type: "assemble", destination: "asset3", ids: sources }),
    commit(start, {
      type: "reuse",
      include: true,
      ids: sources.map((id) => "home_" + id),
    }),
    showComposition(
      commit(showComposition(start), {
        type: "assemble",
        destination: "asset3",
        ids: sources,
      }),
      "asset3",
    ),
  ]) {
    check(next);
    const { board, layout } = next.home;
    const [a, b] = row(next);
    assert.deepEqual(layout, before.home.layout);
    assert.deepEqual(placedTargets(start.home.board, board, sources), [a, b]);
    assert.deepEqual(
      row(next).map((id) => canvasSource(board, id)),
      sources,
    );
    assert.deepEqual(changes({ board: start.home.board, after: board }), [
      "Added After dark → Play it back to New clip",
    ]);
    assert.equal(program(board).duration, 5.5);
    for (const [i, id] of row(next).entries()) {
      assert.equal(removalLabel(board, id), "Remove");
      const original = board.shots.find((c) => c.id === sources[i]);
      assert.deepEqual(
        original,
        start.home.board.shots.find((c) => c.id === sources[i]),
      );
      assert.equal(board.shots.find((c) => c.id === id).image, original.image);
      assert.equal(
        readBoard(board).shots.find((c) => c.id === id).canvasSource,
        original.id,
      );
    }
    const lifted = saveSurface(next, enroll(next.home, [a], false));
    check(lifted);
    assert.deepEqual(row(lifted), [b]);
    assert.deepEqual(lifted.home.layout, before.home.layout);
    assert.ok(!visibleCards(lifted.home.board).some((c) => c.id === a));
    assert.deepEqual(changes({ board, after: lifted.home.board }), [
      "Removed After dark from New clip",
    ]);
    const remove = use(next, ["shot6"], false);
    assert.equal(remove.report, "Removed After dark from New clip.");
    assert.deepEqual(remove.authoring.ids, [a]);
    assert.deepEqual(commit(next, remove.authoring), lifted);
  }
  assert.deepEqual(start, before);
});

test("separate uses can be reordered, retimed and removed without affecting the others", () => {
  const start = setup();
  const one = commit(start, use(start, sources).authoring);
  const two = commit(one, use(one, ["shot6"]).authoring);
  const [a, b, c] = row(two);
  assert.notEqual(a, c);
  const shifted = place(two.home, [c], { kind: "shots", index: 0 });
  shifted.board.shots.find((s) => s.id === c).duration = 1;
  const saved = saveSurface(two, shifted);
  const back = showComposition(
    showComposition(JSON.parse(JSON.stringify(saved)), "asset1"),
    "asset3",
  );
  check(back);
  assert.deepEqual(row(back), [c, a, b]);
  assert.deepEqual(
    [a, c, "shot6"].map(
      (id) => back.home.board.shots.find((s) => s.id === id).duration,
    ),
    [3.25, 1, 3.25],
  );
  const ask = use(back, ["shot6"], false);
  assert.equal(ask.review, true);
  assert.match(ask.report, /Which use/);
  const remove = use(back, [c], false);
  const last = commit(back, remove.authoring);
  check(last);
  assert.deepEqual(row(last), [a, b]);
  assert.deepEqual(last.home.layout, start.home.layout);
});

test("deleting the source while folded leaves a playable clip, even if its old ID is reused", () => {
  const start = setup();
  const p = showComposition(commit(start, use(start, sources).authoring));
  const deleted = saveSurface(p, removeCards(p.home, ["shot6"]));
  const reuse = commit(deleted, {
    type: "reuse",
    include: false,
    ids: ["home_shot7"],
  });
  const opened = showComposition(reuse, "asset3");
  check(opened);
  const [id, second] = row(opened);
  assert.equal(program(opened.home.board).duration, 5.5);
  assert.equal(removalLabel(opened.home.board, id), "Move to canvas");
  assert.equal(removalLabel(opened.home.board, second), "Remove");
  const request = use(opened, [id], false);
  assert.equal(request.report, "Moved After dark to the canvas.");
  const moved = commit(opened, request.authoring);
  check(moved);
  assert.ok(moved.home.layout[id]);
  assert.equal(
    moved.home.board.shots.find((c) => c.id === id).name,
    "After dark",
  );
});

test("placing a read and graphic with two clips remaps their targets together", () => {
  const start = setup();
  const ids = [...sources, "line3", "music4", "graphic1"];
  const before = structuredClone(start);
  const change = author(
    start,
    "home",
    {
      type: "place",
      ids,
      include: true,
      reads: [{ line: "line3", first: "shot6", through: "shot7", delay: 0.1 }],
    },
    [],
  );
  change.page.board.graphics = change.page.board.graphics.map((g) =>
    g.id === "graphic1" ? { ...g, over: ["shot7"] } : g,
  );
  const p = saveSurface(start, change.page);
  const { board } = p.home;
  check(p);
  const [a, b] = row(p);
  const [line] = track(board, "voice").items;
  const [graphic] = track(board, "graphics").items;
  const shot = board.shots.find((c) => c.id === a);
  assert.equal(shot.line, line);
  assert.equal(shot.voiceEnd, b);
  assert.equal(shot.voiceDelay, 0.1);
  assert.deepEqual(board.graphics.find((g) => g.id === graphic).over, [b]);
  assert.deepEqual(Object.values(board.instances).sort(), ids.sort());
  for (const id of ids)
    assert.deepEqual(
      visibleCards(board).find((c) => c.id === id),
      visibleCards(before.home.board).find((c) => c.id === id),
    );
  assert.deepEqual(start, before);
  const removed = saveSurface(p, enroll(p.home, [a], false));
  check(removed);
  assert.deepEqual(removed.home.layout, start.home.layout);
  assert.deepEqual(track(removed.home.board, "voice").items, []);
});

test("a last overlay follows its clip out without duplicating its canvas artwork", () => {
  const start = setup();
  const p = commit(start, use(start, ["shot6"]).authoring);
  const [id] = row(p);
  const layer = enroll(p.home, ["graphic2"], true);
  layer.board.graphics = layer.board.graphics.map((g) =>
    g.id === "graphic2" ? { ...g, over: [id] } : g,
  );
  const included = saveSurface(p, layer);
  const removed = saveSurface(included, enroll(included.home, [id], false));
  check(removed);
  assert.deepEqual(removed.home.layout, start.home.layout);
  assert.deepEqual(removed.home.board.graphics, start.home.board.graphics);
});

test("a full timeline refuses a new instance without consuming the source", () => {
  let p = setup();
  const origin = p.home.layout.shot6;
  while (p.home.board.shots.length < 32)
    p = saveSurface(p, enroll(p.home, ["shot6"], true));
  check(p);
  const before = structuredClone(p);
  assert.throws(() => saveSurface(p, enroll(p.home, ["shot6"], true)), /full/);
  assert.deepEqual(p, before);
  assert.deepEqual(p.home.layout.shot6, origin);
});
