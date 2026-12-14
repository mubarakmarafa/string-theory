import assert from "node:assert/strict";
import test from "node:test";
import { perform } from "../server/agent.mjs";
import { validScene } from "../server/scene.mjs";
import { workingDay } from "../src/campaign.ts";
import {
  referencedIn,
  swapOptions,
  swapPictures,
} from "../src/clipReferences.mjs";
import { formatName } from "../src/frames.mjs";
import { enroll } from "../src/sections.ts";
import {
  initialSurface,
  saveSurface,
  showComposition,
} from "../src/surface.ts";
import { versions } from "../src/workspace.ts";

const shot = (board, id) => board.shots.find((s) => s.id === id);
const uses = (pages, id) =>
  referencedIn(pages.home.board, id, (ref) => pages[ref]?.board).map(
    (a) => a.name,
  );

test("loose clips list real uses even after folding, linking and removing", () => {
  const start = initialSurface(workingDay());
  const original = start.home.board;
  assert.deepEqual(swapOptions(original, "shot6"), []);
  assert.deepEqual(uses(start, "shot6"), []);
  const added = saveSurface(start, enroll(start.home, ["shot6"], true));
  const placed = Object.keys(added.film.board.instances)[0];
  assert.deepEqual(uses(added, "shot6"), ["Ten more minutes"]);
  assert.deepEqual(uses(added, placed), []);
  const options = swapOptions(added.home.board, placed);
  assert.ok(options.some((s) => s.id === "shot1"));
  assert.ok(!options.some((s) => s.id === "shot6"));
  const version = versions(added, "home", "asset1", ["1:1"]);
  const folded = showComposition(saveSurface(added, version.page));
  assert.deepEqual(uses(folded, "shot6"), [
    "Ten more minutes",
    "Ten more minutes · 1:1",
  ]);
  const active = showComposition(folded, "asset1");
  const removed = saveSurface(active, enroll(active.home, [placed], false));
  assert.deepEqual(uses(removed, "shot6"), []);
  assert.deepEqual(shot(removed.home.board, "shot6"), shot(original, "shot6"));
});

test("a shared name or image, a nested instance and a stale link cannot invent uses", () => {
  const pages = initialSurface(workingDay());
  const { board } = pages.home;
  const loose = shot(board, "shot6");
  const same = shot(pages.film.board, "shot2");
  Object.assign(loose, { name: same.name, image: same.image });
  pages.film.board.instances = { shot31: loose.id };
  assert.deepEqual(uses(pages, loose.id), []);
  pages.film.board.instances = { shot1: loose.id, shot2: loose.id };
  const nested = { ...board.assets[0], id: "asset7" };
  board.assets.push(nested);
  board.sections.find((s) => s.kind === "shots").items.push(nested.id);
  assert.deepEqual(uses(pages, loose.id), ["Ten more minutes"]);
});

test("inspector and agent replace only the timeline picture, in either direction", () => {
  const pages = initialSurface(workingDay());
  const board = pages.home.board;
  const before = structuredClone(board);
  const slot = shot(board, "shot1");
  const take = shot(board, "shot6");
  const edit = swapPictures(board, slot, take);
  assert.equal(shot(edit, slot.id).image, take.image);
  assert.equal(shot(edit, slot.id).line, slot.line);
  assert.equal(shot(edit, slot.id).duration, slot.duration);
  assert.equal(shot(edit, take.id), take);
  assert.deepEqual(edit.instances, { shot1: "shot6" });
  assert.ok(validScene({ board: edit, marks: [], speech: [] }));
  for (const [first, second] of [
    [slot.id, take.id],
    [take.id, slot.id],
  ]) {
    const turn = perform(
      { board, marks: [{ kind: "link", from: first, to: second }], speech: [] },
      [{ name: "swap", args: { first, second } }],
    );
    assert.deepEqual(turn.changed, [slot.id]);
    assert.equal(turn.report, "Replaced Mina listens with After dark.");
    assert.deepEqual(turn.board, edit);
  }
  const swapped = swapPictures(edit, shot(edit, "shot1"), shot(edit, "shot2"));
  assert.deepEqual(swapped.instances, { shot2: "shot6" });
  assert.equal(shot(swapped, "shot2").image, take.image);
  const saved = saveSurface(pages, { ...pages.home, board: swapped });
  assert.deepEqual(uses(saved, take.id), ["Ten more minutes"]);
  assert.deepEqual(board, before);
});

test("linked version names show the format once even if supplied by the author", () => {
  assert.equal(formatName("Sunday", "1:1"), "Sunday · 1:1");
  assert.equal(formatName("Sunday · 1:1", "1:1"), "Sunday · 1:1");
  assert.equal(formatName("Sunday · 9:16", "1:1"), "Sunday · 1:1");
  assert.equal(formatName("Sunday (1:1)", "1:1"), "Sunday (1:1)");
  assert.equal(formatName("Sunday 11:1", "1:1"), "Sunday 11:1 · 1:1");
});
