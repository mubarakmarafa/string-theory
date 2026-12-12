import test from "node:test";
import assert from "node:assert/strict";
import { initial } from "../src/model.ts";
import { cutTiming } from "../src/timing.mjs";
import { runPlan, boardTools } from "../server/runtime.mjs";
import { perform } from "../server/agent.mjs";

const plan = (ids = [], board = structuredClone(initial)) => ({
  board,
  marks: ids.length ? [{ kind: "group", through: ids }] : [],
  speech: [{ text: "Make the adjustment.", focus: [] }],
  world: { shot2: [100, 0, 210, 176], shot3: [330, 0, 210, 176] },
});
const run = (input, ...calls) => runPlan(input, calls, perform);
const mix = (fields = {}) => ({
  name: "mix_voice",
  args: { target: "line3", rate: null, volume: null, start: null, ...fields },
});
const edit = (fields = {}) => ({
  name: "edit_cut",
  args: {
    target: "cut1",
    before: null,
    after: null,
    fadeIn: null,
    fadeOut: null,
    ...fields,
  },
});
const slider = (fields = {}) => ({
  name: "control",
  args: {
    target: "line3",
    name: "Pace",
    amount: null,
    code: "",
    preset: "speed",
    ...fields,
  },
});
const join = {
  name: "join",
  args: { first: "shot2", second: "shot3", offset: -0.5, target: null },
};
const create = (changes) => run(plan(["shot2", "shot3"]), edit(changes), join);

test("voice playback has real units, and requesting a slider leaves the audition untouched", async () => {
  const scene = plan(["line3"]);
  const first = await run(scene, mix({ rate: 0.9, volume: 0.75 }));
  assert.deepEqual(first.changed, ["line3"]);
  assert.deepEqual(first.board.lines[2], {
    ...initial.lines[2],
    sound: { rate: 0.9, volume: 0.75 },
  });
  assert.deepEqual(scene.board, initial);
  const result = await run(
    { ...scene, board: first.board, inspector: "line3" },
    slider(),
  );
  const line = result.board.lines[2];
  assert.deepEqual(line.sound, first.board.lines[2].sound);
  const [pace] = line.dials;
  assert.equal(pace.samples[pace.amount].rate, 0.9);
  assert.ok(pace.samples[pace.amount + 1].rate > 0.9);
  assert.ok(pace.samples.every(({ rate }) => rate >= 0.65 && rate <= 1.5));
  const quieter = await run(plan(["line3"], result.board), mix({ volume: 0 }));
  assert.equal(quieter.board.lines[2].sound.rate, 0.9);
  assert.equal(quieter.board.lines[2].sound.volume, 0);
  assert.deepEqual(quieter.board.lines[2].dials, line.dials);
});

test("shot playback edits follow the assigned voice and reject scope drift", async () => {
  const scene = plan(["shot2"]);
  scene.board.shots[1].line = "line3";
  const result = await run(scene, mix({ start: 0.2 }));
  assert.deepEqual(result.changed, ["line3"]);
  for (const args of [
    { target: "line2", rate: 1.2 },
    { rate: 0.5 },
    { volume: -0.1 },
    { volume: 2 },
    { start: 3 },
    { rate: 1, unknown: 0 },
    { rate: NaN },
    { start: "1" },
    {},
  ]) {
    const bad = await run(scene, mix({ rate: 0.9 }), mix(args));
    assert.equal(bad.review, true);
    assert.deepEqual(bad.changed, []);
    assert.deepEqual(bad.board, scene.board);
  }
  assert.equal(
    (await run({ ...scene, inspector: "shot2" }, mix({ volume: 0.7 }))).review,
    true,
  );
});

test("a named custom look starts at the existing values and nudges both settings together", async () => {
  const scene = plan(["shot4"]);
  scene.board.shots[3].look = {
    name: "Evening",
    warmth: 9,
    contrast: -12,
    brightness: 3,
    saturation: 4,
    controls: ["warmth", "contrast"],
  };
  const result = await run(
    scene,
    slider({
      name: "Sunset",
      target: "shot4",
      preset: "custom",
      code: "return { warmth:amount*0.4, contrast:amount*-0.25 }",
    }),
  );
  const shot = result.board.shots[3];
  assert.deepEqual(shot.look, scene.board.shots[3].look);
  const [d] = shot.dials;
  assert.deepEqual(d.samples[d.amount], { warmth: 9, contrast: -12 });
  assert.ok(
    d.samples[d.amount + 1].warmth > 9 &&
      d.samples[d.amount + 1].contrast < -12,
  );
  assert.equal(d.samples.length, 101);
});

test("a reused label for an unrelated value cannot silently erase a working dial", async () => {
  const withPace = await run(plan(["line3"]), slider());
  const duplicate = await run(
    plan(["line3"], withPace.board),
    slider({ name: "pace", preset: "volume" }),
  );
  assert.equal(duplicate.review, true);
  assert.deepEqual(duplicate.board, withPace.board);
});

test("joining and trimming in either call order preserves the two sources and ad", async () => {
  const result = await create({ before: 2, after: 3 });
  assert.equal(result.created, "cut1");
  assert.deepEqual(result.changed, ["cut1"]);
  assert.deepEqual(result.board.shots, initial.shots);
  assert.deepEqual(result.board.lines, initial.lines);
  const [cut] = result.board.cuts;
  assert.equal(cut.offset, -0.5);
  assert.deepEqual(cutTiming(result.board, cut), {
    firstDuration: 7,
    secondDuration: 7,
    start: 5,
    split: 2,
    end: 5,
  });
  const longer = await run(plan(["cut1"], result.board), edit({ after: 4 }));
  assert.deepEqual(longer.board.cuts, [{ ...cut, after: 4 }]);
  assert.equal(cutTiming(longer.board, longer.board.cuts[0]).end, 6);
});

test("the two outside fades, internal sound cut and picture split are independent", async () => {
  const result = await run(
    plan(["shot2", "shot3"]),
    slider({
      target: "cut1",
      preset: "crossfade",
      name: "Transition",
      amount: 20,
    }),
    edit({ fadeIn: 1, fadeOut: 2 }),
    join,
  );
  const [cut] = result.board.cuts;
  assert.equal(cut.fade, 0.2);
  assert.equal(cut.fadeIn, 1);
  assert.equal(cut.fadeOut, 2);
  assert.equal(cut.offset, -0.5);
  const adjusted = await run(
    { ...plan(["cut1"], result.board), inspector: "cut1" },
    edit({ fadeOut: 1 }),
  );
  assert.deepEqual(adjusted.board.cuts, [{ ...cut, fadeOut: 1 }]);
  assert.equal(cutTiming(adjusted.board, adjusted.board.cuts[0]).split, 7);
});

test("unavailable material or overlapping fades rolls back the whole turn", async () => {
  for (const invalid of [
    { before: 8 },
    { after: 7.01 },
    { before: 0 },
    { after: NaN },
    { fadeIn: 6 },
    { fadeOut: -1 },
    { before: 0.5, after: 0.5, fadeIn: 0.75, fadeOut: 1 },
    { target: "cut3", after: 2 },
    { frame: 2 },
    {},
  ]) {
    const result = await create(invalid);
    assert.equal(result.review, true);
    assert.deepEqual(result.board, initial);
    assert.deepEqual(result.changed, []);
    assert.equal(result.created, undefined);
    assert.equal(result.offsets, undefined);
  }
});

test("new tools expose strict schemas and every nullable field is intentional", () => {
  for (const name of ["edit_cut", "mix_voice", "tidy"]) {
    const tool = boardTools.find(
      (tool) => tool.function.name === name,
    ).function;
    assert.ok(tool.strict);
    assert.equal(tool.parameters.additionalProperties, false);
    assert.deepEqual(
      tool.parameters.required,
      Object.keys(tool.parameters.properties),
    );
  }
});
