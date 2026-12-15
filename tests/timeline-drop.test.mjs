import assert from "node:assert/strict";
import test from "node:test";
import { campaign } from "../src/campaign.ts";
import { initialSurface, saveSurface, toggleFilm } from "../src/surface.ts";
import { libraryEntries } from "../src/workspace.ts";
import { offerDrop, prepareDrop } from "../src/timelineDrop.ts";
import { tracksFor } from "../src/trackGeometry.ts";

const base = initialSurface(campaign());
const both = toggleFilm(base, "asset2");
function compare(pages, pickup, drop) {
  const entries = libraryEntries(pages);
  const before = structuredClone(pages);
  const { insertion, problem } = offerDrop(pages, entries, drop, pickup);
  assert.ok(insertion, problem);
  assert.deepEqual(pages, before);
  const { base, change } = prepareDrop(pages, entries, drop, pickup);
  const after = saveSurface(base, change.page);
  assert.deepEqual(insertion.board, after.home.board);
  const { rows } = tracksFor(insertion.board, true);
  const strips = rows
    .flatMap((r) => r.strips)
    .filter((c) => insertion.ids.includes(c.id));
  assert.equal(strips.length, insertion.ids.length);
  return { strips, after };
}

test("a loose clip and an Assets drag show the same trim in an inactive film", () => {
  for (const pickup of [{ cards: ["shot5"] }, { entry: "home_shot5" }]) {
    const {
      strips: [clip],
      after,
    } = compare(both, pickup, {
      destination: "asset1",
      kind: "shots",
      index: 2,
    });
    assert.equal(clip.start, 7.25);
    assert.equal(clip.end, 9.75);
    assert.equal(clip.name, "The hug");
    assert.equal(after.home.board.instances[clip.id], "shot5");
    assert.deepEqual(after.home.layout.shot5, both.home.layout.shot5);
  }
});

test("a strip copied from the active cut uses its own media and leaves its source alone", () => {
  const id = both.home.board.sections.find((s) => s.kind === "shots").items[0];
  const {
    strips: [clip],
    after,
  } = compare(
    both,
    { strip: id },
    {
      destination: "asset1",
      kind: "shots",
      index: 0,
    },
  );
  assert.equal(clip.start, 0);
  assert.equal(clip.name, both.home.board.shots.find((s) => s.id === id).name);
  assert.deepEqual(after.vertical, both.vertical);
});

test("a timed sound opens its own lane and leaves the original cue alone", () => {
  const {
    strips: [cue],
    after,
  } = compare(
    base,
    { cards: ["music4"] },
    {
      destination: "asset1",
      kind: "music",
      index: 1,
      seconds: 7.46,
    },
  );
  assert.equal(cue.start, 7.46);
  assert.equal(after.home.board.music.find((s) => s.id === "music4").at, 21.2);
});

test("a linked version cannot preview a copy inside its own timeline", () => {
  const pages = structuredClone(base);
  const first = pages.home.board.assets[0];
  pages.home.board.assets.push({
    ...first,
    id: "asset3",
    frame: { format: "1:1", crops: {}, placements: {} },
  });
  pages.home.layout.asset3 = { x: 800, y: 0, z: 35 };
  const result = offerDrop(
    pages,
    libraryEntries(pages),
    {
      destination: "asset1",
      kind: "shots",
      index: 1,
    },
    { cards: ["asset3"] },
  );
  assert.equal(result.insertion, undefined);
  assert.match(result.problem, /itself/);
});
