import assert from "node:assert/strict";
import { test } from "node:test";
import { arrangeCards, arrangeTool } from "../server/arrange.mjs";
import { cardGap } from "../src/align.ts";
import { workingDay } from "../src/campaign.ts";
import { gap } from "../src/sectionLayout.mjs";
import { initialSurface, saveSurface, toggleFilm } from "../src/surface.ts";
import { direct } from "../server/agent.mjs";
import { surfaceLayout, worldBounds } from "../src/surfaceLayout.ts";
import { applyEdit, versions } from "../src/workspace.ts";

const group = (kind, layout = "row", side = "main", ids = []) => ({
  kind,
  layout,
  side,
  ids,
});
const tidy = {
  scope: "board",
  groups: [
    group("voice"),
    group("clips"),
    group("notes"),
    group("compositions", "column", "right"),
    group("other", "grid"),
  ],
};
function scene(pages, timeline = true) {
  const { home } = pages;
  const {
    layout: offsets,
    rects,
    insets,
  } = surfaceLayout(home, timeline, (ref) => pages[ref]?.board);
  const world = worldBounds(rects);
  // A select-all gesture crosses the loose cards and the active timeline.
  const marks = [{ kind: "group", through: Object.keys(world) }];
  return {
    board: home.board,
    expanded: home.surface?.open,
    offsets,
    world,
    marks,
    insets,
  };
}
function apply(pages, input, result) {
  const page = applyEdit(
    pages.home,
    input.board,
    result.offsets,
    input.offsets,
    input.insets,
  );
  return saveSurface(pages, page);
}
function clear(input, ids, minimum = cardGap) {
  for (const [i, id] of ids.entries()) {
    const [x, y, w, h] = input.world[id];
    for (const other of ids.slice(i + 1)) {
      const [l, t, width, height] = input.world[other];
      const space = Math.max(
        x - l - width,
        l - x - w,
        y - t - height,
        t - y - h,
      );
      assert.ok(
        space >= minimum - 0.01,
        id + " and " + other + " are " + space + " apart",
      );
    }
  }
}

test("one strict call organizes a mixed selection including folded, open and linked compositions", () => {
  assert.equal(arrangeTool.function.strict, true);
  const start = initialSurface(workingDay());
  const version = versions(start, "home", "asset1", ["1:1"]);
  const linked = saveSurface(start, version.page);
  const open = toggleFilm(linked, "asset2");
  const folded = toggleFilm(linked, "asset1");
  for (const pages of [
    start,
    linked,
    open,
    toggleFilm(open, version.created),
    folded,
  ]) {
    for (const timeline of [false, true]) {
      const input = scene(pages, timeline);
      const before = structuredClone(input);
      const result = arrangeCards(input, tidy);
      assert.deepEqual(input, before);
      assert.equal(result.review, undefined, result.report);
      assert.equal(result.board, undefined);
      const ids = Object.keys(pages.home.layout);
      assert.deepEqual(
        result.steps.flatMap((s) => s.targets).sort(),
        ids.slice().sort(),
      );
      assert.equal(result.steps.length, 5);
      assert.match(
        result.interpretation,
        /voices, footage and notes in rows.*compositions on the right/i,
      );
      assert.deepEqual(
        result.steps.flatMap((s) => Object.keys(s.offsets)),
        result.changed,
      );
      assert.deepEqual(
        Object.assign({}, input.offsets, ...result.steps.map((s) => s.offsets)),
        result.offsets,
      );
      assert.ok(result.steps.every((s) => s.label && s.summary));
      const next = apply(pages, input, result);
      const shown = scene(next, timeline);
      assert.deepEqual(shown.board.sections, input.board.sections);
      assert.deepEqual(shown.board.instances, input.board.instances);
      for (const id of ids)
        assert.deepEqual(shown.offsets[id], result.offsets[id]);
      clear(shown, ids, gap);
      const [voice, clips, notes, films, rest] = result.steps.map(
        (s) => s.targets,
      );
      assert.deepEqual(voice, ["line3", "line4", "line5"]);
      assert.equal(clips.length, 5);
      assert.ok(clips.every((id) => id.startsWith("shot")));
      assert.equal(notes.length, 3);
      assert.ok(notes.every((id) => id.startsWith("note")));
      assert.deepEqual(rest.slice().sort(), ["graphic1", "graphic2", "music4"]);
      assert.ok(films.includes("asset1") && films.includes("asset2"));
      if (pages !== start) assert.ok(films.includes(version.created));
      const rows = [voice, clips, notes];
      for (const row of rows) {
        assert.equal(new Set(row.map((id) => shown.world[id][1])).size, 1);
        assert.equal(shown.world[row[0]][0], shown.world[voice[0]][0]);
      }
      const right = Math.max(
        ...rows
          .concat([rest])
          .flat()
          .map((id) => shown.world[id][0] + shown.world[id][2]),
      );
      assert.ok(films.every((id) => shown.world[id][0] > right));
      assert.equal(new Set(films.map((id) => shown.world[id][0])).size, 1);
      for (const slot of input.board.sections?.flatMap((s) => s.items) ?? []) {
        assert.deepEqual(result.offsets[slot], input.offsets[slot]);
        for (const axis of [0, 1])
          assert.ok(
            Math.abs(
              shown.world[slot][axis] -
                shown.world[input.expanded][axis] -
                (input.world[slot][axis] - input.world[input.expanded][axis]),
            ) < 0.001,
          );
      }
      assert.deepEqual(arrangeCards(shown, tidy).changed, []);
    }
  }
});

test("only selected loose cards move and explicitly named cards keep their order", () => {
  const pages = initialSurface(workingDay());
  const input = scene(pages);
  const ids = ["note2", "shot5", "graphic1", "shot8"];
  input.marks = [{ kind: "circle", through: [...ids, "line1", "shot1"] }];
  for (const choices of [[], ids]) {
    const req = {
      scope: "selection",
      groups: [group("cards", "row", "main", choices)],
    };
    const result = arrangeCards(input, req);
    assert.equal(result.review, undefined, result.report);
    const next = apply(pages, input, result);
    const shown = scene(next);
    const ordered = ids
      .slice()
      .sort((a, b) => shown.world[a][0] - shown.world[b][0]);
    if (choices.length) assert.deepEqual(ordered, ids);
    assert.equal(new Set(ids.map((id) => shown.world[id][1])).size, 1);
    for (const id of Object.keys(input.offsets).filter(
      (id) => !ids.includes(id),
    )) {
      assert.deepEqual(result.offsets[id], input.offsets[id]);
      assert.deepEqual(next.home.layout[id], pages.home.layout[id]);
    }
    clear(shown, Object.keys(next.home.layout));
  }
});

test("board scope can reach every composition despite one mark, leaving the rest in place", () => {
  const pages = initialSurface(workingDay());
  const input = scene(pages);
  input.marks = [{ kind: "point", through: ["line3"] }];
  const result = arrangeCards(input, {
    scope: "board",
    groups: [group("compositions", "column", "left")],
  });
  assert.deepEqual(result.changed.slice().sort(), ["asset1", "asset2"]);
  const shown = scene(apply(pages, input, result));
  const others = Object.keys(pages.home.layout).filter(
    (id) => !id.startsWith("asset"),
  );
  for (const id of result.changed) {
    const [x, , width] = shown.world[id];
    assert.ok(others.every((o) => x + width < shown.world[o][0]));
  }
  clear(shown, Object.keys(pages.home.layout));
});

test("legacy measured boxes translate offsets exactly once and keep hidden sources in place", () => {
  const input = {
    board: {
      shots: [{ id: "shot1" }, { id: "shot2", hidden: true }],
      cuts: [{ id: "cut1" }],
      lines: [],
    },
    layout: { shot1: [10, 15, 240, 165], cut1: [270, 45, 180, 125] },
    offsets: { shot1: { x: 5, y: -5, z: 7 }, cut1: { x: 0, y: 0, z: 4 } },
  };
  const result = arrangeCards(input, {
    scope: "board",
    groups: [group("clips")],
  });
  assert.deepEqual(result.steps[0].targets, ["shot1", "cut1"]);
  assert.deepEqual(result.offsets, {
    shot1: { x: 5, y: -5, z: 7 },
    cut1: { x: 0, y: -30, z: 4 },
  });
});

test("malformed groups, stale geometry and out-of-scope IDs never yield a partial edit", () => {
  const input = scene(initialSurface(workingDay()));
  input.marks = [
    { kind: "group", through: ["line3", "line4", "line5", "shot1"] },
  ];
  function reject(input, args) {
    const result = arrangeCards(input, args);
    assert.equal(result.review, true);
    assert.equal(result.offsets, undefined);
    assert.equal(result.steps, undefined);
  }
  for (const ids of [
    ["shot1"],
    ["shot5"],
    ["line1"],
    ["line3", "line3"],
    ["missing"],
    ["__proto__"],
  ]) {
    reject(input, {
      scope: "selection",
      groups: [group("cards", "row", "main", ids)],
    });
  }
  for (const bad of [
    null,
    group("invalid"),
    group("cards", "diagonal"),
    group("notes", "row", "up"),
    { ...group("notes"), prefix: "!" },
    group("cards", "row", "main", ["line3"]),
  ]) {
    reject(input, { scope: "board", groups: [group("voice"), bad] });
  }
  reject({ ...input, marks: [] }, { ...tidy, scope: "selection" });
  for (const box of [
    undefined,
    [0, 0, 0, 12],
    [Infinity, 0, 2, 2],
    [0, 0, 20],
  ]) {
    reject({ ...input, world: { ...input.world, graphic2: box } }, tidy);
  }
  reject(
    {
      ...input,
      offsets: { ...input.offsets, asset2: { x: 50000, y: 1, z: 1 } },
    },
    tidy,
  );
});

test("one real board request resolves a plan for all loose cards without moving slots", async (t) => {
  const input = scene(initialSurface(workingDay()));
  const speech = [{ text: "No, do them all." }];
  const previous = {
    request:
      "Line up the voices, clips and notes. Put the compositions off to one side.",
    reply: "Which ones?",
    focus: [],
    status: "clarifying",
  };
  t.mock.method(globalThis, "fetch", async (_, options) => {
    const req = JSON.parse(options.body);
    assert.ok(req.tools.some((t) => t.name === "arrange"));
    assert.equal(JSON.parse(req.input).previous.request, previous.request);
    return Response.json({
      status: "completed",
      output: [
        {
          type: "function_call",
          name: "arrange",
          arguments: JSON.stringify(tidy),
        },
      ],
    });
  });
  const result = await direct({ ...input, speech, previous }, "test");
  assert.equal(result.review, false);
  assert.equal(result.steps.length, 5);
  assert.equal(result.changed.length, 16);
  assert.deepEqual(result.board, input.board);
  assert.deepEqual(
    Object.assign({}, ...result.steps.map((s) => s.offsets)),
    Object.fromEntries(result.changed.map((id) => [id, result.offsets[id]])),
  );
});
