import test from "node:test";
import assert from "node:assert/strict";
import {
  starter,
  addGraphic,
  refresh,
  versions,
  removeCards,
  author,
  contents,
} from "../src/workspace.ts";
import { composition } from "../src/composition.ts";
import { sizeOf, place } from "../src/sections.ts";
import { formats, validFrame, moveCrop, centre } from "../src/frames.mjs";
import { validScene } from "../server/scene.mjs";

test("several linked versions are one local edit, with their own playable footprints", () => {
  const pages = starter(),
    before = structuredClone(pages);
  const { page, changed } = versions(pages, "home", "asset1", formats);
  assert.deepEqual(pages, before);
  assert.deepEqual(changed, ["asset2", "asset3", "asset4", "asset5"]);
  assert.equal(page.board.assets.length, 5);
  const rects = [];
  for (const { id, ref, frame } of page.board.assets) {
    assert.equal(ref, "a1");
    const { width, height } = sizeOf(id, false, page.board);
    if (frame) {
      assert.ok(validFrame(frame));
      const [x, y] = frame.format.split(":").map(Number);
      assert.equal(width / (height - 76), x / y);
    }
    const { x, y } = page.layout[id];
    for (const p of rects)
      assert.ok(
        x >= p.x + p.width ||
          x + width <= p.x ||
          y >= p.y + p.height ||
          y + height <= p.y,
      );
    rects.push({ x, y, width, height });
  }
  assert.ok(validScene({ board: page.board, marks: [], speech: [] }));
  assert.throws(() =>
    versions({ ...pages, home: page }, "home", "asset1", ["9:16"]),
  );
  assert.deepEqual(refresh({ ...pages, home: page }).home, page);
});

test("wording, sound, timing and order stay shared while a crop and title position stay local", () => {
  let pages = starter();
  pages.a1 = addGraphic(pages.a1, ["shot1", "shot2"]).page;
  pages.home = versions(pages, "home", "asset1", ["9:16", "1:1"]).page;
  const portrait = pages.home.board.assets[1].frame;
  portrait.crops.shot2 = { x: 24, y: 42, zoom: 123 };
  portrait.placements.graphic1 = { x: 71, size: 120 };
  pages.a1 = place(pages.a1, ["shot2"], { kind: "shots", index: 0 });
  pages.a1.board.graphics[0].text = "Citrus at noon";
  pages.a1.board.graphics[0].y = 33;
  pages.a1.board.shots[1].duration = 4;
  pages.a1.board.lines[1].voice = 1;
  pages = refresh(pages);
  const views = pages.home.board.assets.map((a) =>
    composition(pages[a.ref].board, undefined, a.frame),
  );
  for (const view of views) {
    assert.equal(view.voices[0].line.voice, 1);
    assert.equal(view.pictures[0].shot.id, "shot2");
    assert.equal(view.duration, 27);
    assert.equal(view.layers[0].graphic.text, "Citrus at noon");
    assert.equal(view.layers[0].graphic.y, 33);
  }
  assert.deepEqual(
    views.map((v) => v.pictures[0].crop),
    [undefined, portrait.crops.shot2, undefined],
  );
  assert.deepEqual(
    views.map((v) => v.layers[0].graphic.x),
    [0, 71, 0],
  );
  assert.deepEqual(
    pages.home.board.assets.map((a) => a.duration),
    [27, 27, 27],
  );
});

test("removing an original link leaves its edit available behind a version", () => {
  const pages = starter();
  pages.home = removeCards(versions(pages, "home", "asset1", ["9:16"]).page, [
    "asset1",
  ]);
  const entries = contents(pages, "home");
  assert.ok(!entries.find((c) => c.key === "a1_board").disabled);
  const change = author(
    pages,
    "home",
    { type: "reuse", ids: ["a1_board"], include: false },
    entries,
  );
  assert.equal(change.page.board.assets.length, 2);
  assert.equal(change.page.board.assets[0].frame.format, "9:16");
  assert.equal(change.page.board.assets[1].frame, undefined);
});

test("a crop stops at the image edge and rejects invalid positions or keys", () => {
  assert.deepEqual(
    moveCrop(centre, { x: 1500, y: 300 }, { width: 200, height: 350 }, 1.5),
    { x: 0, y: 50, zoom: 100 },
  );
  assert.deepEqual(
    moveCrop(
      { ...centre, zoom: 180 },
      { x: -1500, y: -300 },
      { width: 200, height: 350 },
      1.5,
    ),
    { x: 100, y: 100, zoom: 180 },
  );
  const ok = {
    format: "9:16",
    crops: { "asset2.cut1.a": centre },
    placements: { graphic1: { y: 50 } },
  };
  assert.ok(validFrame(ok));
  for (const patch of [
    { format: "9/16" },
    { crops: { shot1: { ...centre, zoom: 90 } } },
    { placements: { shot1: { x: 17 } } },
    { placements: { graphic1: { text: "rewrite" } } },
    { placements: { graphic1: { x: 101 } } },
  ])
    assert.ok(!validFrame({ ...ok, ...patch }));
});

test("a different board can reuse a linked portrait with its own starting crop", () => {
  const pages = starter();
  pages.home = versions(pages, "home", "asset1", ["9:16"]).page;
  const view = pages.home.board.assets[1];
  view.frame.crops.shot1 = { x: 14, y: 50, zoom: 105 };
  const blank = author(
    pages,
    "home",
    {
      type: "compose",
      name: "Poster",
      description: "",
      shots: [],
      music: null,
    },
    [],
  );
  pages.home = blank.page;
  pages[blank.child.ref] = blank.child.page;
  const library = contents(pages, blank.child.ref);
  const row = library.find((c) => c.frame);
  assert.ok(row && !row.disabled);
  const placed = author(
    pages,
    blank.child.ref,
    { type: "reuse", ids: [row.key], include: true },
    library,
  );
  const plan = composition(placed.page.board, (id) => pages[id].board);
  assert.deepEqual(plan.pictures[0].crop, view.frame.crops.shot1);
  assert.equal(plan.duration, 30);
  assert.ok(!contents(pages, "a1").some((c) => c.frame));
});
