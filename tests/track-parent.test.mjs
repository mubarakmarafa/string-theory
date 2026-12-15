import assert from "node:assert/strict";
import test from "node:test";
import { readString } from "../server/agent.mjs";
import { reference } from "../server/guide.mjs";
import { validScene } from "../server/scene.mjs";
import { workingDay } from "../src/campaign.ts";
import { dialogue, inspectorView } from "../src/direction.mjs";
import { readBoard } from "../src/grounding.mjs";
import { enroll, place } from "../src/sections.ts";
import {
  stripIndex,
  pointedFilm,
  otherStrips,
  projectDirection,
} from "../src/trackFocus.ts";
import {
  focusFilm,
  initialSurface,
  saveSurface,
  toggleFilm,
} from "../src/surface.ts";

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
  const prompt = dialogue(scene, id);
  return JSON.parse(prompt.slice(prompt.indexOf("{")));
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

const through = (...ids) => {
  const speech = [
    { text: "These two.", focus: ids.map((id, at) => ({ id, at })) },
  ];
  return { marks: [{ kind: "group", through: ids }], speech, spoken: speech };
};

test("a comparison retains the names of both first shots without exposing the other timeline as local cards", () => {
  const strips = stripIndex(both);
  const target = through("asset1/shot1", "shot1");
  const owner = pointedFilm(strips, target.marks);
  assert.equal(owner, "asset1");
  const open = focusFilm(both, owner);
  const local = projectDirection(target, strips, both, open);
  const references = otherStrips(stripIndex(open), local.marks, local.speech);
  assert.deepEqual(
    references.map((r) => r.id),
    ["asset2/shot1"],
  );
  const input = { ...point(open, "shot1"), ...local, otherStrips: references };
  assert.ok(validScene(input));
  const string = readString(input);
  assert.deepEqual(
    string.marks[0].objects.map((o) => [o.name, o.parent.id]),
    [
      ["Mina listens", "asset1"],
      ["Press and hold", "asset2"],
    ],
  );
  assert.deepEqual(
    string.speech[0].focus.map((f) => f.id),
    ["shot1", "asset2/shot1"],
  );
  assert.deepEqual(string.order, ["shot1", "asset2/shot1"]);
  const live = conversation({
    ...sceneOf(input),
    gestures: input.marks,
    otherStrips: references,
  });
  assert.deepEqual(live.focus, string.marks[0].objects);
  for (const patch of [
    { id: "shot1" },
    { id: "asset1/shot1" },
    { parent: { ...references[0].parent, track: "voice" } },
    { parent: { ...references[0].parent, name: "Different film" } },
  ])
    assert.equal(
      validScene({ ...input, otherStrips: [{ ...references[0], ...patch }] }),
      false,
    );
  assert.equal(validScene({ ...input, inspector: "asset2/shot1" }), false);
});

test("a paused frame and an arrow crossing a sibling are context, not instructions to edit it", () => {
  const strips = stripIndex(both);
  const group = { kind: "group", playback: true, through: ["shot1"] };
  const arrow = {
    kind: "link",
    from: "asset1/line1",
    to: "asset1/shot3",
    through: ["shot1", "asset1/shot3"],
  };
  const input = { ...through(arrow.from, arrow.to), marks: [group, arrow] };
  assert.equal(pointedFilm(strips, input.marks), "asset1");
  const open = focusFilm(both, "asset1");
  const local = projectDirection(input, strips, both, open);
  assert.deepEqual(local.marks, [
    {
      kind: "link",
      from: "line1",
      to: "shot3",
      through: ["asset2/shot1", "shot3"],
    },
  ]);
  assert.deepEqual(
    local.spoken[0].focus.map((f) => f.id),
    ["line1", "shot3"],
  );
  assert.equal(pointedFilm(strips, [group]), undefined);
  const loose = through("line3");
  assert.equal(projectDirection(loose, strips, both), loose);
});

test("track addresses survive a loose card taking the same number between openings", () => {
  const pages = structuredClone(both);
  // The other film is free to use a number already occupied on the canvas.
  const { board } = pages.film;
  board.shots.find((s) => s.id === "shot1").id = "shot5";
  board.sections[0].items[0] = "shot5";
  const open = focusFilm(pages, "asset1");
  const local = projectDirection(
    through("asset1/shot5", "shot5"),
    stripIndex(pages),
    pages,
    open,
  );
  const target = open.home.board.sections[0].items[0];
  assert.notEqual(target, "shot5");
  assert.deepEqual(local.marks[0].through, [target, "shot5"]);
  assert.deepEqual(
    readString({ ...point(open, target), ...local }).marks[0].objects.map(
      (c) => [c.name, c.parent?.id],
    ),
    [
      ["Mina listens", "asset1"],
      ["The hug", undefined],
    ],
  );
});

test("an active strip keeps its film through a queued take and a live call", () => {
  const id = "asset2/shot1";
  const strips = stripIndex(both);
  const draft = through(id);
  const live = conversation({
    ...sceneOf(point(both, "shot1")),
    gestures: draft.marks,
    otherStrips: otherStrips(strips, draft.marks),
  });
  assert.equal(live.focus[0].parent.id, "asset2");
  assert.equal(live.focus[0].name, "Press and hold");
  const local = projectDirection(draft, strips, both);
  assert.deepEqual(local.marks[0].through, ["shot1"]);
  assert.equal(local.speech[0].focus[0].id, "shot1");
  assert.equal(otherStrips(strips, local.marks, local.speech), undefined);
});

test("a graphic and a nested composition identify the outer film, leaving each original loose", () => {
  const pages = saveSurface(
    first,
    enroll(first.home, ["graphic1", "asset2"], true),
  );
  for (const [id, source] of Object.entries(pages.home.board.instances)) {
    const input = point(pages, id);
    assert.ok(validScene(input));
    const row = source === "graphic1" ? "graphics" : "shots";
    assert.deepEqual(readString(input).marks[0].start.parent, {
      ...film,
      track: row,
    });
    assert.equal(
      readString(point(pages, source)).marks[0].start.parent,
      undefined,
    );
  }
});

test("the latest hover identifies the cut until a deliberate pick takes precedence", () => {
  const strips = stripIndex(both);
  const visits = ["shot1", "asset1/shot1"].map((id) => ({
    kind: "hover",
    through: [id],
  }));
  assert.equal(pointedFilm(strips, visits), "asset1");
  assert.equal(
    pointedFilm(strips, [...through("shot1").marks, ...visits]),
    "asset2",
  );
});
