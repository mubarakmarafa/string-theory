import assert from "node:assert/strict";
import test from "node:test";
import {
  mediaAt,
  mediaDuration,
  mediaPieces,
  newGraphic,
  stackGraphic,
  spansFor,
  validGraphic,
} from "../src/graphics.mjs";
import { composition } from "../src/composition.ts";
import { initialSurface } from "../src/surface.ts";
import { workingDay } from "../src/campaign.ts";
import { addTrack } from "../src/sections.ts";
import { validScene } from "../server/scene.mjs";
import { pictures } from "../src/sources.mjs";

function example(source = "shot6") {
  const {
    home: { board },
  } = initialSurface(workingDay());
  const layer = {
    ...newGraphic(board),
    name: "Inset",
    text: "",
    style: "media",
    fit: "inset",
    media: mediaPieces(board, source),
  };
  board.graphics.push(layer);
  addTrack(board, "graphics").items.push(layer.id);
  board.instances = { [layer.id]: source };
  return { board, layer };
}
test("the inset borrows pixels, with no sound or time added to the cut", () => {
  const { board, layer } = example();
  const before = composition(initialSurface(workingDay()).home.board);
  const view = composition(board);
  assert.ok(validScene({ board, speech: [], marks: [] }));
  assert.equal(view.duration, before.duration);
  assert.deepEqual(view.beds, before.beds);
  assert.deepEqual(view.voices, before.voices);
  assert.deepEqual(view.pictures, before.pictures);
  assert.equal(view.layers[0].end, 3.25);
  assert.equal(mediaAt(layer, 2.55).time, 2.55);
  assert.equal(mediaAt(layer, 3.25), undefined);
  assert.equal(mediaAt(layer, -1), undefined);
  assert.equal(mediaAt(layer, NaN), undefined);
  layer.edge = "end";
  layer.offset = 0.5;
  const [span] = composition(board).layers;
  assert.deepEqual([span.start, span.end], [9.25, 12.5]);
  assert.equal(
    spansFor(layer, [{ id: "shot1", start: 0, end: 13 }], true)[0].start,
    0,
  );
  assert.equal(mediaDuration(layer), 3.25);
});
test("stills can hold, including an imported image known only by local number", () => {
  const { board, layer } = example();
  layer.media[0].image = pictures.findIndex((p) => p.still);
  assert.equal(mediaDuration(layer), Infinity);
  assert.equal(composition(board).layers[0].end, 13);
  layer.media[0].image = 2459137;
  assert.ok(validGraphic(layer, board));
  assert.equal(mediaAt(layer, 11.3).piece.image, 2459137);
  assert.equal(composition(board).layers[0].end, 13);
  layer.duration = 0.8;
  assert.equal(composition(board).layers[0].end, 0.8);
});
test("a joined overlay keeps its trimmed in point and switches on the split", () => {
  const { board, layer } = example();
  board.cuts.push({
    id: "cut1",
    first: "shot6",
    second: "shot7",
    name: "An evening",
    before: 1,
    after: 1.75,
    offset: 0,
  });
  layer.media = mediaPieces(board, "cut1");
  board.instances[layer.id] = "cut1";
  assert.ok(validScene({ board, speech: [], marks: [] }));
  assert.equal(mediaDuration(layer), 2.75);
  assert.equal(mediaAt(layer, 0.25).time, 2.5);
  assert.equal(mediaAt(layer, 1).index, 1);
  assert.equal(mediaAt(layer, 1.125).time, 0.125);
  assert.equal(mediaAt(layer, 2.75), undefined);
});
test("unknown media, remote sources and cross-type instance claims cannot enter a plan", () => {
  const { board, layer } = example();
  for (const patch of [
    { media: [] },
    { media: [null] },
    { media: [...layer.media, ...layer.media, ...layer.media] },
    { fit: "repeat" },
    { fit: undefined },
    { style: "wordmark" },
    ...[
      { src: "any" },
      { duration: -1 },
      { trim: -1 },
      { image: 4444 },
      { trim: 3 },
      { look: { url: "any" } },
    ].map((p) => ({ media: [{ ...layer.media[0], ...p }] })),
  ])
    assert.equal(
      validGraphic({ ...layer, ...patch }, board),
      false,
      JSON.stringify(patch),
    );
  board.instances[layer.id] = "line3";
  assert.equal(validScene({ board, speech: [], marks: [] }), false);
});
test("stacking only changes paint order, also in a linked crop", () => {
  const { board, layer } = example();
  board.sections.find((s) => s.kind === "graphics").items.push("graphic2");
  const after = stackGraphic(board, layer.id, "front");
  assert.deepEqual(
    composition(after).layers.map((l) => l.key),
    ["graphic2", layer.id],
  );
  assert.deepEqual(
    composition(board).layers.map((l) => l.key),
    [layer.id, "graphic2"],
  );
  const version = composition(after, undefined, {
    format: "9:16",
    placements: { [layer.id]: { x: 27 } },
    crops: {},
  });
  assert.equal(version.layers[1].graphic.x, 27);
  assert.equal(layer.x, 0);
  assert.deepEqual(stackGraphic(after, layer.id, "back"), board);
});
