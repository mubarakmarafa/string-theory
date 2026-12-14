import test from "node:test";
import assert from "node:assert/strict";
import { referencedPlan } from "../server/history.mjs";
import { snapshot } from "../src/workPlan.ts";
import { workingDay } from "../src/campaign.ts";
import { composition } from "../src/composition.ts";
import { layerFrame } from "../src/layerEdit.ts";
import { exchange } from "../src/direction.mjs";
import { reference } from "../server/guide.mjs";
import { author, catalog, contents } from "../src/workspace.ts";
import {
  expanded,
  initialSurface,
  saveSurface,
  showComposition,
} from "../src/surface.ts";
import { changes, layerReceipt } from "../src/historyActions.ts";
import { outputContext } from "../src/outputContext.ts";
import { editLedger } from "../src/editLedger.ts";
import { validScene } from "../server/scene.mjs";
import {
  author as propose,
  authoringTools,
  readCatalog,
} from "../server/authoring.mjs";
import { editGraphic } from "../server/graphics.mjs";
import { tool } from "../server/choices.mjs";

const start = () => initialSurface(workingDay());
function plan(pages, ids, library) {
  const board = pages.home.board;
  return {
    board,
    expanded: expanded(pages.home)?.id,
    speech: [{ text: "Put this on top of my film." }],
    marks: ids.length ? [{ kind: "group", through: ids }] : [],
    catalog: catalog(contents(pages, "home"), [], library),
    library,
    outputs: outputContext(board, (ref) => pages[ref].board, ids),
  };
}
function ask(input, destination, layers) {
  assert.ok(validScene(input));
  return propose(
    input,
    [{ name: "overlay", args: { destination, layers } }],
    readCatalog(input),
  );
}
function apply(pages, reply) {
  assert.equal(reply.review, false, reply.report);
  const change = author(
    pages,
    "home",
    reply.authoring,
    contents(pages, "home"),
  );
  const next = saveSurface(pages, change.page, change.child);
  assert.ok(validScene({ board: next.home.board, marks: [], speech: [] }));
  return { change, next };
}

test("pointing to the same logo and film has the same effect open, folded or alongside another edit", () => {
  const seed = start();
  for (const id of ["asset1", "asset2", undefined]) {
    const pages = showComposition(seed, id);
    const before = structuredClone(pages);
    const input = plan(pages, ["graphic1", "asset2"]);
    const { next, change } = apply(
      pages,
      ask(input, "asset2", [
        { source: "graphic1", edge: "end", duration: 2, x: 8, y: 8 },
      ]),
    );
    assert.deepEqual(pages, before);
    assert.equal(expanded(next.home)?.id, id);
    assert.deepEqual(next.home.layout, pages.home.layout);
    assert.deepEqual(
      next.home.board.graphics.find((g) => g.id === "graphic1"),
      pages.home.board.graphics.find((g) => g.id === "graphic1"),
    );
    assert.deepEqual(next.film.board, pages.film.board);
    const { duration, layers } = composition(next.vertical.board);
    assert.equal(duration, 6);
    assert.deepEqual(
      layers.map((l) => [l.start, l.end, l.graphic.style, l.graphic.x]),
      [[4, 6, "wordmark", 8]],
    );
    assert.equal(layerFrame(layers, change.assembly.layers), 5);
    assert.equal(
      layerReceipt(change.assembly),
      "Alder wordmark · Top left · Last 2s",
    );
    assert.deepEqual(
      changes({
        board: input.board,
        after: next.home.board,
        assembly: change.assembly,
      }),
      ["Layered Alder wordmark over The second laugh · 9:16"],
    );
    const ledger = editLedger(pages);
    const key = ledger.record(next);
    assert.equal(ledger.revert(key).undone, true);
    assert.deepEqual(ledger.pages, pages);
    ledger.redo();
    const opened = showComposition(ledger.pages, "asset2");
    assert.ok(validScene({ board: opened.home.board, marks: [], speech: [] }));
    assert.equal(opened.home.board.graphics.length, 3);
  }
});

test("a picture and a badge can share a moment without disturbing the original audio or taking either source", () => {
  const pages = start();
  const input = plan(pages, ["shot6", "shot2", "asset1"]);
  const original = composition(pages.film.board);
  const { next, change } = apply(
    pages,
    ask(input, "asset1", [
      { source: "shot6", over: null, fit: "inset", duration: 2 },
      { style: "badge", text: "Sunday", over: ["shot2"], duration: 1 },
    ]),
  );
  const { layers, ...mix } = composition(next.film.board);
  assert.deepEqual({ ...mix, layers: [] }, original);
  assert.deepEqual(next.home.layout, pages.home.layout);
  assert.equal(next.home.board.instances[layers[0].key], "shot6");
  assert.deepEqual(
    layers.map((l) => l.graphic.over),
    [["shot2"], ["shot2"]],
  );
  assert.equal(
    layerFrame(layers, change.assembly.layers),
    original.pictures[1].start + 0.5,
  );
  assert.equal(layerFrame(layers, ["graphic12"]), undefined);
  const { board } = editGraphic(
    { ...plan(next, [layers[0].key]), inspector: layers[0].key },
    { target: layers[0].key, stack: "front", fit: "fill" },
  );
  assert.equal(composition(board).layers.at(-1).graphic.fit, "fill");
});

test("a library still can cover the entire cut and a later instruction can adjust the folded full-frame layer", () => {
  const pages = start();
  const input = plan(pages, ["asset2"], "feed_shot3");
  const { next } = apply(
    pages,
    ask(input, "asset2", [{ source: "feed_shot3", fit: "fill", opacity: 50 }]),
  );
  const [layer] = composition(next.vertical.board).layers;
  assert.deepEqual(
    [layer.start, layer.end, layer.graphic.media[0].image],
    [0, 6, 14],
  );
  const later = plan(next, ["asset2"]);
  assert.equal(later.outputs.asset2.graphics.length, 0);
  assert.equal(later.outputs.asset2.layers[0].key, layer.key);
  const adjusted = apply(
    next,
    ask(later, "asset2", [
      { target: layer.key, fit: "inset", y: 50, opacity: 72 },
    ]),
  ).next;
  const updated = composition(adjusted.vertical.board).layers;
  assert.deepEqual(
    updated.map((l) => [l.key, l.graphic.fit, l.graphic.opacity]),
    [[layer.key, "inset", 72]],
  );
  assert.deepEqual(adjusted.feed, pages.feed);
});

test("an arrow can address a collapsed destination without collecting cards it crosses", () => {
  const input = plan(start(), ["graphic1", "asset2"]);
  input.marks = [
    {
      kind: "link",
      from: "graphic1",
      to: "asset2",
      through: ["graphic1", "shot6", "asset2"],
    },
  ];
  const tools = authoringTools(input, readCatalog(input), tool);
  const params = tools.find((t) => t.function.name === "overlay").function
    .parameters.properties;
  assert.deepEqual(params.destination.enum, ["asset2"]);
  assert.deepEqual(params.layers.items.properties.source.enum, [
    "graphic1",
    null,
  ]);
  assert.ok(ask(input, "asset2", [{ source: "graphic1" }]).authoring);
  assert.equal(ask(input, "asset2", [{ source: "shot6" }]).review, true);
});

test("phantom keys, foreign material and a bad second layer cannot partially change a film", () => {
  const pages = start(),
    before = structuredClone(pages),
    input = plan(pages, ["shot6", "asset2"]);
  for (const item of [
    { source: "shot7" },
    { source: "shot6", over: ["shot1.bad"] },
    { source: "shot6", over: false },
    { source: "shot6", fit: "stretched" },
    { source: "shot6", url: "film" },
    { style: "media" },
    { style: "title", text: "" },
    { target: "graphic2" },
    { source: "shot6", opacity: -1 },
  ]) {
    assert.equal(
      ask(input, "asset2", [{ source: "shot6" }, item]).review,
      true,
      JSON.stringify(item),
    );
  }
  assert.equal(ask(input, "asset1", [{ source: "shot6" }]).review, true);
  const later = ask(input, "asset2", [
    { source: "shot6" },
    { style: "title", text: "Too late", offset: 30 },
  ]);
  assert.throws(() => apply(pages, later), /outside/);
  assert.deepEqual(pages, before);
});

test("pointing at a result corrects the same folded film without reviving old selections", () => {
  const pages = showComposition(start(), undefined);
  const { next, change } = apply(
    pages,
    ask(plan(pages, ["asset1", "graphic1"]), "asset1", [
      { source: "graphic1", x: 93, y: 8, edge: "end", duration: 2 },
    ]),
  );
  const history = {
    request: "Put this logo in the corner for the last two seconds.",
    reply: "Layered Alder wordmark on Ten more minutes.",
    part: "reply",
    quote: layerReceipt(change.assembly),
    status: "applied",
    source: "typed",
    targets: [
      {
        id: "graphic1",
        kind: "graphic",
        name: "Alder wordmark",
        roles: ["selected"],
      },
      {
        id: "asset1",
        kind: "asset",
        name: "Ten more minutes",
        roles: ["selected", "changed"],
      },
    ],
  };
  const follow = (ids = [], past = history) =>
    referencedPlan(
      snapshot(
        next,
        true,
        {
          speech: [
            { text: "I meant bottom right. Make it a little bigger too." },
          ],
          marks: ids.length ? [{ kind: "group", through: ids }] : [],
          history: past,
          canUndo: true,
        },
        { x: 0, y: 0, zoom: 1 },
      ),
    );
  const destinations = (input) =>
    authoringTools(input, readCatalog(input), tool).find(
      (t) => t.function.name === "overlay",
    )?.function.parameters.properties.destination.enum;
  const input = follow();
  assert.deepEqual(input.marks, []);
  assert.deepEqual(destinations(input), ["asset1"]);
  const corrected = apply(
    next,
    ask(input, "asset1", [
      { target: input.outputs.asset1.layers[0].key, x: 93, y: 92, size: 115 },
    ]),
  ).next;
  assert.deepEqual(
    composition(corrected.film.board).layers.map(({ graphic: g }) => [
      g.x,
      g.y,
      g.size,
      g.edge,
      g.duration,
    ]),
    [[93, 92, 115, "end", 2]],
  );
  assert.deepEqual(corrected.home.board.graphics, pages.home.board.graphics);
  assert.deepEqual(corrected.vertical.board, pages.vertical.board);
  assert.equal(expanded(corrected.home), undefined);
  assert.ok(follow(["shot6"]).outputs.asset1.layers);
  const elsewhere = follow(["asset2"]);
  assert.deepEqual(destinations(elsewhere), ["asset2"]);
  assert.equal(elsewhere.outputs.asset1, undefined);
  assert.equal(
    destinations(follow([], { ...history, status: "undone" })),
    undefined,
  );
  assert.equal(
    destinations(
      follow([], {
        ...history,
        targets: [{ ...history.targets[1], roles: ["selected"] }],
      }),
    ),
    undefined,
  );
  assert.equal(
    destinations(
      follow([], {
        ...history,
        targets: [{ ...history.targets[1], missing: true, id: undefined }],
      }),
    ),
    undefined,
  );
});

test("move it and half size address the copy inside the folded film on successive directions", () => {
  const pages = start();
  const original = pages.home.board.graphics.find((g) => g.id === "graphic1");
  const placement = ask(plan(pages, ["asset2", "graphic1"]), "asset2", [
    { source: "graphic1", x: 8, y: 8, edge: "end", duration: 2 },
  ]);
  let { change, next } = apply(pages, placement);
  let previous = exchange(
    "Put the logo on this.",
    placement.report,
    change.changed,
    "applied",
    change.assembly,
  );
  for (const [text, settings] of [
    ["Move it.", { x: 92, y: 92 }],
    ["Half size.", { size: 50 }],
  ]) {
    const input = { ...plan(next, []), speech: [{ text }], previous };
    assert.deepEqual(reference(input, {}).previous.placement, {
      destination: "asset2",
      layers: ["graphic1"],
    });
    const edit = ask(input, "asset2", [{ target: "graphic1", ...settings }]);
    ({ change, next } = apply(next, edit));
    assert.match(
      changes({
        board: input.board,
        after: next.home.board,
        assembly: change.assembly,
      })[0],
      settings.size ? /^Resized .*50% size/ : /^Moved /,
    );
    previous = exchange(
      text,
      edit.report,
      change.changed,
      "applied",
      change.assembly,
    );
    assert.deepEqual(
      next.home.board.graphics.find((g) => g.id === "graphic1"),
      original,
    );
    assert.deepEqual(next.film.board, pages.film.board);
  }
  const { layers } = composition(next.vertical.board);
  assert.deepEqual(
    layers.map(({ graphic: g, start, end }) => [
      g.id,
      g.x,
      g.y,
      g.size,
      start,
      end,
    ]),
    [["graphic1", 92, 92, 50, 4, 6]],
  );
  const newTarget = { ...plan(next, ["asset1"]), previous };
  assert.equal(reference(newTarget, {}).previous.placement, undefined);
  assert.equal(
    ask(newTarget, "asset2", [{ target: "graphic1", opacity: 0 }]).review,
    true,
  );
  const stale = { ...plan(pages, []), previous };
  assert.equal(reference(stale, {}).previous.placement, undefined);
  assert.equal(
    ask(stale, "asset2", [{ target: "graphic1", opacity: 0 }]).review,
    true,
  );
  assert.equal(
    exchange("a", "b", ["asset2"], "applied", {
      destination: "asset1",
      layers: ["graphic1"],
    }).placement,
    undefined,
  );
  assert.equal(
    exchange("a", "b", ["asset2"], "applied", {
      destination: "asset2",
      layers: ["not-a-layer"],
    }).placement,
    undefined,
  );
});

test("a follow-up in a linked square moves its inset without moving the wide cut", () => {
  const pages = start();
  const { next } = apply(
    pages,
    ask(plan(pages, ["asset1", "shot6"]), "asset1", [
      { source: "shot6", fit: "inset", x: 90, y: 10 },
    ]),
  );
  const [original] = composition(next.film.board).layers;
  const add = author(
    next,
    "home",
    {
      type: "versions",
      source: "asset1",
      formats: ["1:1"],
      frames: [
        {
          format: "1:1",
          crops: {},
          placements: { [original.key]: { x: 20, size: 60 } },
        },
      ],
    },
    contents(next, "home"),
  );
  const versions = saveSurface(next, add.page);
  for (const active of ["asset1", "asset2", add.created, undefined]) {
    const focused = showComposition(versions, active);
    const before = structuredClone(focused);
    const input = plan(focused, [add.created]);
    const [layer] = input.outputs[add.created].graphics;
    assert.equal(layer.x, 20);
    const update = ask(input, add.created, [
      { target: layer.key, x: 72, y: 83, opacity: 65 },
    ]);
    const { next: updated } = apply(focused, update);
    assert.deepEqual(focused, before);
    const applied = plan(updated, []).outputs;
    const [square] = applied[add.created].graphics;
    assert.deepEqual([square.x, square.y, square.size], [72, 83, 60]);
    const [wide] = applied.asset1.graphics;
    assert.deepEqual([wide.x, wide.y, wide.size], [90, 10, 100]);
    assert.equal(applied.asset1.layers[0].opacity, 65);
    assert.equal(applied[add.created].layers[0].opacity, 65);
  }
});

test("a compact confirmation reports the accepted settings without guessing the active layer", () => {
  const edit = (settings) =>
    layerReceipt({
      names: ["Credit"],
      edits: [{ target: "graphic3", settings }],
    });
  assert.equal(edit({ x: 95, y: 86 }), "Credit · Bottom right");
  assert.equal(edit({ x: 40, y: 67 }), "Credit · X 40%, Y 67%");
  assert.equal(edit({ x: 8, y: 8, fit: "fill" }), "Credit · Full frame");
  assert.equal(edit({ size: 50 }), "Credit · 50% size");
  assert.equal(edit({ opacity: 0 }), "Credit · 0% opacity");
  assert.equal(
    edit({ edge: "end", duration: 3, offset: 1 }),
    "Credit · 3s · 1s offset",
  );
  assert.equal(edit({}), undefined);
  assert.equal(
    layerReceipt({ names: ["Title", "Logo"], edits: [{}, {}] }),
    undefined,
  );
});
