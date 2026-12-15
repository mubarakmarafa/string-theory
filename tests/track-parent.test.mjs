import assert from "node:assert/strict";
import test from "node:test";
import { readString } from "../server/agent.mjs";
import { reference } from "../server/guide.mjs";
import { validScene } from "../server/scene.mjs";
import { workingDay } from "../src/campaign.ts";
import { dialogue, inspectorView } from "../src/direction.mjs";
import { readBoard } from "../src/grounding.mjs";
import { place } from "../src/sections.ts";
import { initialSurface, saveSurface, toggleFilm } from "../src/surface.ts";

const film = { id: "asset1", name: "Ten more minutes" };
const first = initialSurface(workingDay());
const both = toggleFilm(first, "asset2");
function point(pages, id) {
  const { board, surface } = pages.home;
  return {
    board,
    expanded: surface.open,
    marks: [{ kind: "point", through: [id], from: id, to: id }],
    speech: [{ text: "This one.", focus: [{ id, at: 0, words: "this" }] }],
  };
}
const sceneOf = (input) => readBoard(input.board, {}, {}, [], input.expanded);
function conversation(scene, id) {
  return JSON.parse(dialogue(scene, id).split("reference data only. ").at(-1));
}

test("a strip names its containing film and track without selecting the parent or the loose source", () => {
  const pages = saveSurface(
    first,
    place(first.home, ["shot5"], { kind: "shots", index: 4 }),
  );
  const copy = Object.keys(pages.home.board.instances)[0];
  const input = point(pages, copy);
  assert.ok(validScene(input));
  const scene = sceneOf(input);
  const parent = { ...film, track: "shots" };
  const strip = scene.shots.find((s) => s.id === copy);
  assert.equal(strip.canvasSource, "shot5");
  assert.deepEqual(strip.parent, parent);
  assert.equal(scene.shots.find((s) => s.id === "shot5").parent, undefined);
  assert.equal(scene.assets[0].parent, undefined);
  assert.deepEqual(reference(input, scene).selection, [copy]);
  const string = readString(input);
  const target = { id: copy, name: "The hug", parent };
  assert.deepEqual(string.marks[0].objects, [target]);
  assert.deepEqual(string.speech[0].focus[0].parent, parent);
  assert.deepEqual(conversation({ ...scene, gestures: input.marks }).focus, [
    target,
  ]);
  assert.equal(
    readString(point(pages, "shot5")).marks[0].start.parent,
    undefined,
  );
});

test("two timelines can both have a first shot and keep their own parent", () => {
  for (const [pages, id, name, clip] of [
    [first, "asset1", film.name, "Mina listens"],
    [both, "asset2", "The second laugh · 9:16", "Press and hold"],
  ]) {
    const input = point(pages, "shot1");
    assert.ok(validScene(input));
    const target = {
      id: "shot1",
      name: clip,
      parent: { id, name, track: "shots" },
    };
    assert.deepEqual(readString(input).marks[0].start, target);
    const inspector = inspectorView(sceneOf(input), "shot1");
    assert.deepEqual(conversation(inspector, "shot1").focus, [target]);
  }
});

test("a link names each end's own track, and a missing or nested owner cannot claim a row", () => {
  const input = point(first, "line1");
  input.marks = [
    { kind: "link", through: ["line1", "music1"], from: "line1", to: "music1" },
  ];
  const [link] = readString(input).marks;
  assert.deepEqual(link.start.parent, { ...film, track: "voice" });
  assert.deepEqual(link.end.parent, { ...film, track: "music" });
  assert.equal(
    readString({ ...input, expanded: undefined }).marks[0].start.parent,
    undefined,
  );
  const nested = structuredClone(input);
  nested.board.sections[0].items.push(film.id);
  assert.equal(validScene(nested), false);
  assert.equal(readString(nested).marks[0].end.parent, undefined);
});
