import { test } from "node:test";
import assert from "node:assert/strict";
import { moveCards } from "../server/move.mjs";
import { objects } from "../src/model.ts";
import { program } from "../src/timing.mjs";
import { place, track, positions } from "../src/sections.ts";
import {
  applyEdit,
  author,
  catalog,
  contents,
  refresh,
  removeCards,
  starter,
  wouldLoop,
} from "../src/workspace.ts";

function blank(pages, current = "home", shots = []) {
  const { page, child } = author(
    pages,
    current,
    {
      type: "compose",
      name: "Alternative",
      description: "A shorter version",
      shots,
      music: null,
    },
    contents(pages, current),
  );
  pages[current] = page;
  pages[child.ref] = child.page;
  return child.ref;
}
function borrow(pages, current, ...ids) {
  const { page } = author(
    pages,
    current,
    { type: "reuse", ids, include: true },
    contents(pages, current),
  );
  pages[current] = page;
  return page;
}

test("a shot and a line are independent copies while a whole asset follows its original", () => {
  let pages = starter();
  const ref = blank(pages);
  const child = borrow(pages, ref, "a1_shot2", "a1_line2", "a1_board");
  assert.equal(program(child.board).duration, 37);
  assert.equal(child.board.shots[0].line, "line1");
  const before = pages.a1.board.lines[1].text;
  child.board.lines[0].text = "A different read.";
  assert.equal(pages.a1.board.lines[1].text, before);
  pages.a1 = place(pages.a1, ["shot4"]);
  pages = refresh(pages);
  assert.deepEqual(
    pages.home.board.assets.map((c) => c.duration),
    [22, 29],
  );
  assert.equal(pages[ref].board.assets[0].count, 3);
  assert.equal(pages[ref].board.shots[0].name, "First look");
  assert.equal(pages[ref].board.shots[0].duration, 7);
  assert.equal(wouldLoop(pages, "a1", ref), true);
  assert.throws(() => borrow(pages, "a1", ref + "_board"), /Contains this/);
  assert.throws(() => borrow(pages, ref, "a1_board"), /Already on board/);
});

test("a nested link updates every parent and a loop is rejected even via a second path", () => {
  let pages = starter();
  const left = blank(pages),
    right = blank(pages),
    child = blank(pages, left);
  borrow(pages, left, "a1_shot1");
  pages[left] = place(pages[left], ["asset1"], { kind: "shots", index: 0 });
  borrow(pages, right, child + "_board");
  borrow(pages, child, "a1_shot3");
  pages = refresh(pages);
  assert.deepEqual(
    pages.home.board.assets.map((c) => c.duration),
    [30, 15, 7],
  );
  assert.ok(wouldLoop(pages, child, left));
  assert.ok(wouldLoop(pages, child, right));
  assert.ok(!wouldLoop(pages, right, left));
  pages[child].board.assets.push({ ...pages.home.board.assets[1] });
  assert.throws(() => refresh(pages), /same board/);
});

test("a reference card can leave the workspace without losing the source", () => {
  const pages = starter();
  pages.home = removeCards(pages.home, ["asset1"]);
  assert.equal(pages.home.board.assets.length, 0);
  assert.deepEqual(pages.home.layout, {});
  const restored = borrow(pages, "home", "a1_board");
  assert.equal(restored.board.assets[0].duration, 30);
  assert.equal(program(restored.board).duration, 0);
});

test("a copied read keeps the take name from Assets even when its local ID changes", () => {
  const pages = starter();
  const take = pages.a1.board.lines[1];
  take.name = "Mina · Three hours";
  const copied = borrow(pages, "home", "a1_line2").board.lines[0];
  assert.notEqual(copied.id, take.id);
  assert.equal(copied.name, take.name);
  assert.equal(copied.text, take.text);
  assert.equal(copied.voice, take.voice);
});

test("a borrowed cut brings its two sources without adding visible cards", () => {
  const pages = starter();
  pages.a1.board.cuts.push({
    id: "cut1",
    name: "Groves",
    first: "shot1",
    second: "shot3",
    offset: -0.5,
    before: 4,
    after: 3,
  });
  const copied = borrow(pages, "home", "a1_cut1");
  assert.deepEqual(
    objects(copied.board).map((c) => c.id),
    ["cut1", "asset1"],
  );
  assert.deepEqual(
    copied.board.shots.map((c) => c.image),
    [0, 2],
  );
  assert.equal(
    contents(pages, "home").find((c) => c.key === "home_cut1").duration,
    7,
  );
  assert.equal(removeCards(copied, ["cut1"]).board.shots.length, 0);
  const removed = removeCards(pages.a1, ["shot3"]);
  assert.equal(removed.board.shots.find((c) => c.id === "shot3").hidden, true);
  assert.ok(!objects(removed.board).some((c) => c.id === "shot3"));
  assert.equal(removed.board.cuts[0].second, "shot3");
});

test("a draft keeps its brief, timing, and chosen takes without changing its source", () => {
  const pages = starter();
  const ref = blank(pages, "home", [
    {
      source: "a1_shot4",
      image: 3,
      duration: 3,
      words: "At the coast.",
      voice: 1,
    },
    { source: "a1_shot2", image: 1, duration: 2, words: "", voice: 0 },
  ]);
  const p = pages[ref];
  assert.equal(p.description, "A shorter version");
  assert.equal(program(p.board).duration, 5);
  assert.equal(p.board.lines.length, 1);
  assert.equal(p.board.lines[0].voice, 1);
  assert.deepEqual(track(p.board, "shots").items, ["shot1", "shot2"]);
  assert.equal(program(pages.a1.board).duration, 30);
});

test("catalog entries identify documents without shipping their full text to another board", () => {
  const pages = starter();
  pages.home = author(
    pages,
    "home",
    {
      type: "write",
      kind: "document",
      name: "Outline",
      text: "Private outline.",
      include: false,
      id: null,
      voice: 0,
    },
    [],
  ).page;
  const item = catalog(contents(pages, "a1")).find(
    (c) => c.kind === "document",
  );
  assert.equal(item.name, "Outline");
  assert.equal(item.text, undefined);
  const pointed = catalog(contents(pages, "a1"), [], item.id)[0];
  assert.equal(pointed.text, "Private outline.");
  assert.equal(pointed.local, undefined);
  borrow(pages, "a1", "home_note1");
  assert.equal(pages.a1.board.notes[0].text, "Private outline.");
  assert.equal(program(pages.a1.board).duration, 30);
});

test("an agent move uses the same section boundary as a drag", () => {
  const { a1 } = starter();
  const offsets = positions(a1);
  offsets.shot1 = { x: -995, y: -195, z: 1 };
  const p = applyEdit(a1, a1.board, offsets);
  assert.deepEqual(p.layout.shot1, offsets.shot1);
  assert.equal(program(p.board).duration, 22);
  assert.equal(program(a1.board).duration, 30);
});
test("new versions start side by side and show their own opening frame", () => {
  const pages = starter();
  blank(pages, "home", [
    { source: "a1_shot1", image: 0, duration: 6, words: "", voice: 0 },
    { source: "a1_shot4", image: 3, duration: 3, words: "", voice: 0 },
  ]);
  const { layout, board } = pages.home;
  assert.equal(layout.asset1.y, layout.asset2.y);
  assert.ok(layout.asset1.x + 416 < layout.asset2.x);
  assert.equal(board.assets[0].cover, 3);
  assert.equal(board.assets[1].cover, 0);
});

test("when every shot has a read a new alternate stays available without claiming it plays", () => {
  const pages = starter();
  const change = author(
    pages,
    "a1",
    { type: "reuse", ids: ["a1_line2"], include: true },
    contents(pages, "a1"),
  );
  assert.match(change.hint, /Voiceover is full/);
  assert.ok(change.page.layout.line5);
  assert.deepEqual(program(change.page.board), program(pages.a1.board));
  const placed = place(change.page, ["line5"], { kind: "voice", index: 1 });
  assert.equal(program(placed.board).cues[1].line, "line5");
  assert.ok(placed.layout.line2);
});

test("including a new read fills the vacant shot without borrowing another assignment", () => {
  const pages = starter();
  pages.a1 = place(pages.a1, ["line2"]);
  const { page } = author(
    pages,
    "a1",
    {
      type: "write",
      kind: "line",
      id: null,
      name: "Second take",
      text: "Taste summer.",
      voice: 0,
      include: true,
    },
    [],
  );
  assert.deepEqual(
    program(page.board).cues.map((c) => c.line),
    ["line1", "line5", "line3", "line4"],
  );
  assert.deepEqual(track(page.board, "voice").items, [
    "line1",
    "line5",
    "line3",
    "line4",
  ]);
  assert.ok(page.layout.line2);
  assert.equal(pages.a1.board.shots[1].line, "line2");
});

test("a full library keeps prepared sounds and the selected board's active shots in view", () => {
  const pages = starter();
  let latest;
  for (let i = 0; i < 6; i++)
    latest = blank(
      pages,
      "home",
      Array.from({ length: 8 }, (_, i) => ({
        source: null,
        image: i % 4,
        duration: 4,
        words: "A different take.",
        voice: 1,
      })),
    );
  const items = contents(pages, "home");
  assert.ok(items.length > 96);
  const scene = catalog(items, [latest]);
  assert.equal(scene.length, 96);
  assert.equal(
    scene.filter((c) => c.kind === "shot" && c.groupId === latest).length,
    8,
  );
  assert.equal(
    scene.filter((c) => c.kind === "music" && c.groupId === "builtin").length,
    2,
  );
  const missing = items.find((i) => !scene.some((e) => e.id === i.key));
  const pinned = catalog(items, [latest], missing.key);
  assert.equal(pinned.length, 96);
  assert.equal(pinned[0].id, missing.key);
  const first = catalog(items, [], latest + "_board");
  assert.equal(first[0].id, latest + "_board");
  assert.ok(first[0].local);
  assert.equal(first.filter((c) => c.groupId === latest && c.order).length, 8);
});

test("putting a shot before or after another one maintains membership at both edges", () => {
  const { a1 } = starter();
  const input = { board: a1.board, offsets: positions(a1) };
  for (const [id, anchor, relation, order] of [
    ["shot4", "shot3", "left", [1, 2, 4, 3]],
    ["shot4", "shot1", "left", [4, 1, 2, 3]],
    ["shot1", "shot4", "right", [2, 3, 4, 1]],
  ]) {
    const result = moveCards(input, {
      ids: [id],
      anchor,
      relation,
      dx: 0,
      dy: 0,
      gap: 20,
    });
    const page = applyEdit(a1, result.board, input.offsets);
    const { duration, cues } = program(page.board);
    assert.equal(duration, 30);
    assert.deepEqual(
      cues.map((c) => c.id),
      order.map((i) => "shot" + i),
    );
    assert.deepEqual(
      cues.map((c) => c.line),
      order.map((i) => "line" + i),
    );
    assert.deepEqual(page.layout, {});
  }
  const move = moveCards(
    { ...input, layout: { shot1: [0, 0, 270, 214] } },
    { ids: ["shot1"], relation: "nudge", anchor: null, dx: 0, dy: -60, gap: 0 },
  );
  assert.equal(move.review, true);
  assert.equal(program(a1.board).duration, 30);
});
