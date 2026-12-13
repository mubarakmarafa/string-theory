import assert from "node:assert/strict";
import test from "node:test";
import { workingDay } from "../src/campaign.ts";
import { composition } from "../src/composition.ts";
import { author, contents, versions } from "../src/workspace.ts";
import {
  expanded,
  initialSurface,
  saveSurface,
  showComposition,
} from "../src/surface.ts";
import { track } from "../src/sections.ts";
import { changes } from "../src/historyActions.ts";
import { editLedger } from "../src/editLedger.ts";
import { validScene } from "../server/scene.mjs";

function stage() {
  const surface = initialSurface(workingDay());
  const change = author(
    surface,
    "home",
    {
      type: "compose",
      name: "New clip",
      description: "A different ending",
      music: null,
      shots: [],
    },
    [],
  );
  return {
    pages: saveSurface(surface, change.page, change.child),
    target: change.created,
    ref: change.child.ref,
  };
}
function add(pages, destination, ids) {
  const change = author(
    pages,
    "home",
    { type: "assemble", destination, ids },
    contents(pages, "home"),
  );
  const next = saveSurface(pages, change.page, change.child);
  assert.deepEqual(change.changed, [destination]);
  assert.equal(change.created, undefined);
  assert.equal(expanded(next.home)?.id, expanded(pages.home)?.id);
  return { change, next };
}
function view(pages, ref) {
  return composition(pages[ref].board, (id) => pages[id].board);
}

test("the same two shots play inside the pointed card regardless of which tracks are visible", () => {
  const { pages, target, ref } = stage();
  for (const active of [undefined, "asset1", target]) {
    const start = showComposition(pages, active);
    const before = structuredClone(start);
    const { change, next } = add(start, target, ["shot7", "shot6"]);
    assert.deepEqual(start, before);
    assert.equal(Object.keys(next).length, Object.keys(start).length);
    assert.deepEqual(next.home.layout, start.home.layout);
    assert.deepEqual(next.film.board.shots, start.film.board.shots);
    assert.equal(view(next, "film").duration, 13);
    assert.deepEqual(
      next.home.board.shots.filter((s) => ["shot7", "shot6"].includes(s.id)),
      start.home.board.shots.filter((s) => ["shot7", "shot6"].includes(s.id)),
    );
    const card = next.home.board.assets.find((a) => a.id === target);
    assert.equal(card.count, 2);
    assert.equal(card.duration, 5.5);
    assert.equal(card.cover, 17);
    assert.equal(card.description, "A different ending");
    assert.deepEqual(
      view(next, ref).pictures.map((p) => [p.shot.name, p.start, p.end]),
      [
        ["Play it back", 0, 2.25],
        ["After dark", 2.25, 5.5],
      ],
    );
    assert.deepEqual(
      changes({
        board: start.home.board,
        after: next.home.board,
        assembly: change.assembly,
      }),
      ["Added Play it back → After dark to New clip"],
    );
    const ledger = editLedger(start),
      key = ledger.record(next);
    assert.equal(ledger.revert(key).undone, true);
    assert.deepEqual(ledger.pages, start);
    ledger.redo();
    const reopened = showComposition(ledger.pages, target);
    assert.ok(
      validScene({ board: reopened.home.board, speech: [], marks: [] }),
    );
    assert.equal(track(reopened.home.board, "shots").items.length, 2);
    assert.equal(view(reopened, ref).duration, 5.5);
  }
});

test("an append keeps earlier work and refreshes linked sizes while track IDs stay local", () => {
  const { pages, target, ref } = stage();
  const first = add(pages, target, ["shot5"]).next;
  const alt = versions(first, "home", target, ["9:16"]);
  const p = saveSurface(first, alt.page);
  const before = structuredClone(p);
  const { next } = add(p, target, ["shot4", "shot7", "music4", "graphic1"]);
  assert.deepEqual(p, before);
  assert.deepEqual(
    view(next, ref).pictures.map((p) => p.shot.name),
    [
      "The hug",
      p.home.board.shots.find((s) => s.id === "shot4").name,
      "Play it back",
    ],
  );
  assert.equal(next[ref].board.shots[1].sourceMuted, true);
  assert.equal(track(next[ref].board, "music").items.length, 1);
  assert.equal(track(next[ref].board, "graphics").items.length, 1);
  const siblings = next.home.board.assets.filter((a) => a.ref === ref);
  assert.deepEqual(
    siblings.map((a) => a.count),
    [3, 3],
  );
  assert.equal(siblings[0].duration, siblings[1].duration);
});

test("compositions stay linked and a bad final source or a cycle rolls back the whole assembly", () => {
  const { pages, target, ref } = stage();
  const { next } = add(pages, target, ["asset1"]);
  assert.equal(view(next, ref).duration, 13);
  const saved = structuredClone(next);
  assert.throws(() => add(next, "asset1", ["shot6", target]), /inside itself/);
  assert.throws(() => add(next, target, ["shot6", "missing"]), /point/i);
  assert.throws(() => add(next, target, [target]), /inside itself/);
  assert.throws(() => add(next, "asset999", ["shot7"]), /composition/);
  assert.deepEqual(next, saved);
});
