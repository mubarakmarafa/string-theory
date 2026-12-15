import test from "node:test";
import assert from "node:assert/strict";
import { alignSpeech, reviseSpeech, wordsAt } from "../src/model.ts";
import { watchPaper, places, onBoard } from "../src/pointing.ts";
import { workingDay } from "../src/campaign.ts";
import { initialSurface } from "../src/surface.ts";
import { runTurn, snapshot } from "../src/workPlan.ts";
import { validScene } from "../server/scene.mjs";
import { readString, perform } from "../server/agent.mjs";
import { author } from "../server/authoring.mjs";
import { runPlan } from "../server/runtime.mjs";
import { moveCards, moveTool } from "../server/move.mjs";
import { choicesFor } from "../server/choices.mjs";

const p = { x: 1021, y: 488 };
const view = { x: 450, y: 500, zoom: 0.6 };
const start = initialSurface(workingDay());
const order = ["shot6", "shot7"];
const brief = {
  speech: [{ text: "Move these here." }],
  marks: [{ kind: "group", through: order }],
  canUndo: true,
  spots: [{ ...p, kind: "hover", at: 2000, words: "here." }],
};
const turn = () => snapshot(start, false, brief, view);
const move = {
  name: "move",
  args: { ids: order, relation: "point", anchor: "p1", gap: 0, dx: 0, dy: 0 },
};

test("a hand can pass through empty paper and park before the last word", () => {
  const s = {
    start: 100,
    end: 0,
    focus: [{ id: "shot6", at: 110 }],
    text: "Bring it over here.",
  };
  const sample = watchPaper(s);
  sample({ x: -300, y: 80 }, 1, 120);
  sample({ x: 420, y: 10 }, 1, 210);
  sample(undefined, 1, 295);
  assert.equal(s.stops, undefined);
  sample(p, 1, 750);
  sample({ ...p, x: p.x + 2 }, 1, 951);
  sample(undefined, 1, 1333);
  sample({ x: 2, y: 47 }, 1, 1540);
  sample({ x: 2, y: 47 }, 1, 1770);
  s.end = 1880;
  sample({ x: 0, y: 0 }, 1, 2010, true);
  alignSpeech(s, [
    { start: 0.1, text: "Bring it " },
    { start: 0.63, text: "over " },
    { start: 0.82, text: "here." },
  ]);
  assert.equal(wordsAt({ kind: "hover", to: "shot6" }, s), "Bring it");
  const spots = places([], [s]);
  assert.equal(spots.length, 2);
  assert.deepEqual(spots[0], {
    ...p,
    at: 750,
    kind: "hover",
    words: "over here.",
  });
  assert.equal(spots[1].words, undefined);
  assert.equal(
    places([], [reviseSpeech(s, "Bring it over there.")])[0].words,
    undefined,
  );
});

test("an arrow and a pause at its tip refer to a single spot, independent of the camera", () => {
  const at = onBoard({ x: 510, y: 464 }, view);
  assert.deepEqual(at, { x: 100, y: -60 });
  const arrow = {
    from: "shot6",
    end: 400,
    shape: "arrow",
    kind: "stroke",
    through: ["shot6"],
    landing: at,
  };
  const s = { start: 10, end: 0, text: "Here.", focus: [] };
  watchPaper(s)(at, 1, 410, true);
  assert.equal(places([], [s])[0].kind, "click");
  const spots = places([arrow], [s], at);
  assert.deepEqual(spots, [{ ...at, from: "shot6", kind: "arrow", at: 400 }]);
  const input = { ...turn(), marks: [arrow], spots };
  assert.ok(validScene(input));
  assert.deepEqual(readString(input).spots[0].from, {
    id: "shot6",
    name: "After dark",
  });
  assert.equal(validScene({ ...input, marks: [] }), false);
  assert.equal(places([{ ...arrow, to: "asset1" }], []), undefined);
});

test("moving to a spot preserves spacing and uses the centre of the entire selection", async () => {
  const input = turn();
  const result = await runPlan(input, [move], perform);
  assert.equal(result.landing, 0);
  const [a, b] = order.map((id) => {
    const [x, y, w, h] = input.world[id];
    const next = result.offsets[id],
      prior = input.offsets[id];
    return {
      x: x + next.x - prior.x,
      y: y + next.y - prior.y,
      w,
      h,
      dx: next.x - prior.x,
      dy: next.y - prior.y,
    };
  });
  assert.equal(a.dx, b.dx);
  assert.equal(a.dy, b.dy);
  assert.equal((Math.min(a.x, b.x) + Math.max(a.x + a.w, b.x + b.w)) / 2, p.x);
  assert.equal((Math.min(a.y, b.y) + Math.max(a.y + a.h, b.y + b.h)) / 2, p.y);
  assert.deepEqual(result.offsets.shot5, input.offsets.shot5);
  const staged = await runTurn({
    start,
    view,
    brief,
    timeline: false,
    signal: new AbortController().signal,
    progress() {},
    ask: async (context) => runPlan(context, [move], perform),
  });
  assert.deepEqual(staged.pages.home.surface.placed, order);
});

test("a tool can only use a spot supplied with this direction", () => {
  const input = turn();
  const offer = (q) =>
    choicesFor(q, [moveTool], { shots: [], lines: [], spoken: true }).tools[0]
      .function.parameters.properties.relation.enum;
  assert.ok(offer(input).includes("point"));
  assert.ok(!offer({ ...input, spots: [] }).includes("point"));
  for (const replacement of [
    { x: NaN },
    { x: Infinity },
    { x: 65536 },
    { words: "x".repeat(161) },
    { until: 1 },
    { kind: "arrow" },
    { from: "shot2" },
  ]) {
    assert.equal(
      validScene({ ...input, spots: [{ ...input.spots[0], ...replacement }] }),
      false,
    );
  }
  for (const args of [
    { ids: ["shot5"] },
    { anchor: "p0" },
    { anchor: "shot2" },
    { dx: 3 },
    { gap: 10 },
  ]) {
    const result = moveCards(input, { ...move.args, ...args });
    assert.equal(result.review, true);
    assert.equal(result.offsets, undefined);
  }
  const write = (spot) =>
    author(
      input,
      [
        {
          name: "write_card",
          args: {
            spot,
            kind: "note",
            include: false,
            name: "Last frame",
            text: "Hold here.",
            voice: 0,
            id: null,
          },
        },
      ],
      [],
    );
  assert.equal(write("p2").review, true);
  assert.equal(write("p1").landing, 0);
  assert.equal(write(null).landing, undefined);
});
