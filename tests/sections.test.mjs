import assert from "node:assert/strict";
import test from "node:test";
import { initial } from "../src/model.ts";
import {
  emptyPage,
  track,
  addTrack,
  centerSections,
  clearSpace,
  positions,
  moveSection,
  sectionBox,
  place,
  findDrop,
  enroll,
  slot,
  reconcile,
  sectionOf,
} from "../src/sections.ts";

function setup() {
  const page = emptyPage("Scene");
  Object.assign(page.board, structuredClone(initial));
  track(page.board, "shots").items = initial.shots.map((s) => s.id);
  track(page.board, "voice").items = initial.lines.map((l) => l.id);
  centerSections(page.board);
  return page;
}
test("sections contain their own heading and shift all members as a unit", () => {
  const page = setup();
  const before = positions(page);
  const next = moveSection(page, "shots", { x: 90, y: -120 });
  const after = positions(next);
  for (const { id } of initial.shots) {
    assert.equal(after[id].x, before[id].x + 90);
    assert.equal(after[id].y, before[id].y - 120);
  }
  assert.deepEqual(before.line1, after.line1);
  assert.deepEqual(positions(page), before);
  const s = track(next.board, "shots");
  assert.deepEqual(findDrop(next.board, "shots", { x: s.x + 1, y: s.y + 1 }), {
    kind: "shots",
    index: 0,
  });
  assert.equal(
    findDrop(next.board, "voice", { x: s.x + 1, y: s.y + 1 }),
    undefined,
  );
});
test("moving a shot from one end of the section to the other keeps its read", () => {
  const page = setup();
  const next = place(page, ["shot1"], { kind: "shots", index: 4 });
  assert.deepEqual(track(next.board, "shots").items, [
    "shot2",
    "shot3",
    "shot4",
    "shot1",
  ]);
  assert.equal(positions(next).shot1.x, positions(page).shot4.x);
  assert.deepEqual(next.board.shots, page.board.shots);
  assert.throws(() => place(page, ["shot3"], { kind: "voice", index: 0 }));
});
test("an empty track is a target and the fifth card pushes the following row clear", () => {
  const page = emptyPage("New");
  const box = sectionBox(track(page.board, "shots"));
  assert.ok(box.width > 0 && box.height > 0);
  assert.deepEqual(findDrop(page.board, "shots", box), {
    kind: "shots",
    index: 0,
  });
  const start = setup();
  start.board.shots.push({ ...initial.shots[0], id: "shot5", line: "" });
  const longer = enroll(start, ["shot5"], true);
  const top = sectionBox(track(longer.board, "shots"));
  const below = sectionBox(track(longer.board, "voice"));
  assert.ok(top.y + top.height <= below.y);
  assert.equal(positions(longer).shot5.x, positions(longer).shot1.x);
});
test("a dropped reference cannot obscure the header even after the row grows", () => {
  const page = setup();
  const top = track(page.board, "shots");
  const note = {
    id: "note1",
    name: "Timing",
    kind: "note",
    text: "Hold on the can",
  };
  page.board.notes.push(note);
  const placed = place(page, ["note1"], undefined, {
    note1: { x: top.x, y: top.y, z: 3 },
  });
  const p = placed.layout.note1;
  assert.ok(p.y + 184 <= top.y || p.x + 270 <= top.x);
  const empty = clearSpace({ x: 5, y: 7, width: 20, height: 30 }, []);
  assert.deepEqual(empty, { x: 5, y: 7 });
  const returned = moveSection(placed, "shots", {
    x: p.x - top.x,
    y: p.y - top.y,
  });
  assert.notDeepEqual(returned.layout.note1, p);
});
test("a voice keeps its link while loose and explicit reassignment can bring it back", () => {
  const page = setup(),
    loose = place(page, ["line2"]);
  assert.equal(sectionOf(loose.board, "line2"), undefined);
  assert.equal(loose.board.shots[1].line, "line2");
  assert.ok(loose.layout.line2);
  const board = structuredClone(loose.board);
  board.shots[2].line = "line2";
  const again = reconcile({ ...loose, board }, loose.board);
  assert.equal(sectionOf(again.board, "line2").kind, "voice");
  assert.equal(again.layout.line2, undefined);
});
test("the first picture and read pair whichever arrives first", () => {
  for (const order of [
    ["line1", "shot1"],
    ["shot1", "line1"],
  ]) {
    const page = emptyPage("Test");
    page.board.shots.push({ ...initial.shots[0], line: "" });
    page.board.lines.push({ ...initial.lines[0] });
    const result = enroll(page, order, true);
    assert.equal(result.board.shots[0].line, "line1");
    assert.equal(page.board.shots[0].line, "");
    assert.equal(track(result.board, "voice").items.length, 1);
  }
});
test("an added music section participates in the same placement geometry", () => {
  const page = setup();
  const music = addTrack(page.board, "music");
  assert.equal(addTrack(page.board, "music"), music);
  assert.equal(page.board.sections.length, 3);
  const start = slot(music, 0);
  assert.ok(start.y > sectionBox(track(page.board, "voice")).y);
});

test("an exclusive read leaves and returns with its shot without activating unrelated lines", () => {
  const page = setup();
  const out = place(page, ["shot2"]);
  assert.deepEqual(track(out.board, "voice").items, [
    "line1",
    "line3",
    "line4",
  ]);
  assert.ok(out.layout.line2);
  const back = place(out, ["shot2"], { kind: "shots", index: 1 });
  assert.deepEqual(
    track(back.board, "voice").items,
    track(page.board, "voice").items,
  );
  assert.equal(back.layout.line2, undefined);
  const withoutVoice = place(place(page, ["line3"]), ["shot3"]);
  const silent = place(withoutVoice, ["shot3"], { kind: "shots", index: 2 });
  assert.ok(silent.layout.line3);
  assert.equal(sectionOf(silent.board, "line3"), undefined);
});

test("Move to canvas keeps the pair next to its rows and respects explicit drag positions", () => {
  const page = setup();
  const aside = enroll(page, ["shot2"], false);
  const p = positions(aside);
  const shots = sectionBox(track(aside.board, "shots"));
  assert.equal(p.shot2.x, p.line2.x);
  assert.ok(p.shot2.x > shots.x + shots.width);
  assert.equal(p.shot2.y, p.shot1.y);
  assert.equal(p.line2.y, p.line1.y);

  const point = { x: -1060, y: -160, z: 2 };
  const dragged = place(page, ["shot2"], undefined, { shot2: point });
  assert.deepEqual(positions(dragged).shot2, point);
  assert.equal(sectionOf(dragged.board, "line2"), undefined);
  const restored = enroll(aside, ["shot2"], true);
  assert.equal(sectionOf(restored.board, "line2")?.kind, "voice");
  assert.deepEqual(restored.layout, {});
});

test("replacing a read keeps an editable alternate, and a shared take stays in the mix", () => {
  const page = setup();
  const edited = structuredClone(page);
  edited.board.shots[0].line = "line2";
  const next = reconcile(edited, page.board);
  assert.ok(next.layout.line1);
  assert.equal(sectionOf(next.board, "line1"), undefined);
  const out = place(next, ["shot1"]);
  assert.equal(sectionOf(out.board, "line2").kind, "voice");
});

test("an explicit voice drop replaces the read in that slot and preserves the old one outside", () => {
  const page = setup();
  page.board.lines.push({ ...page.board.lines[0], id: "line5" });
  const replaced = place(page, ["line5"], { kind: "voice", index: 2 });
  assert.equal(replaced.board.shots[2].line, "line5");
  assert.deepEqual(track(replaced.board, "voice").items, [
    "line1",
    "line2",
    "line5",
    "line4",
  ]);
  assert.ok(replaced.layout.line3);
});

test("a section cannot push a card on top of a later one or rearrange a hand-made stack", () => {
  const page = setup();
  const box = sectionBox(track(page.board, "shots"));
  const right = box.x + box.width + 1500;
  for (const [index, dx] of [-40, 260, 280].entries()) {
    const id = "note" + (index + 1);
    page.board.notes.push({
      id,
      kind: "note",
      name: "Scene " + index,
      text: "Take " + index,
    });
    page.layout[id] = { x: right + dx, y: box.y + 40, z: index + 2 };
  }
  const next = moveSection(page, "shots", { x: 1500, y: 0 });
  assert.deepEqual(next.layout.note2, page.layout.note2);
  assert.deepEqual(next.layout.note3, page.layout.note3);
  const a = next.layout.note1;
  assert.equal(a.z, 2);
  for (const b of [next.layout.note2, next.layout.note3]) {
    assert.ok(
      a.x + 270 <= b.x ||
        b.x + 270 <= a.x ||
        a.y + 184 <= b.y ||
        b.y + 184 <= a.y,
    );
  }
});
