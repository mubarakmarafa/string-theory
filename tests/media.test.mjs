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

test("repeating a default or a precise dial value creates no voice edit", async () => {
  const scene = plan(["line3"]);
  const untouched = await run(scene, mix({ rate: 1, volume: 1, start: 0 }));
  assert.deepEqual(untouched.changed, []);
  assert.equal(untouched.board, scene.board);
  assert.equal(untouched.board.lines[2].sound, undefined);
  assert.match(untouched.report, /Line 3.*already.*100%/);

  const withPace = await run(scene, slider({ amount: 36 }));
  const { rate } = withPace.board.lines[2].sound;
  assert.equal(rate, 0.902);
  const repeated = await run(plan(["line3"], withPace.board), mix({ rate }));
  assert.deepEqual(repeated.changed, []);
  assert.equal(repeated.board, withPace.board);
  assert.match(repeated.report, /already.*0.902/);
});

test("a spoken mix keeps independent dials on the exact new values", async () => {
  const paced = await run(
    plan(["line3"]),
    mix({ rate: 0.9, volume: 0.75 }),
    slider(),
  );
  const { board } = await run(
    plan(["line3"], paced.board),
    slider({ name: "Level", preset: "volume" }),
  );
  const original = structuredClone(board);
  const result = await run(
    plan(["line3"], board),
    mix({ rate: 0.94, volume: 0.6, start: 0 }),
  );
  const line = result.board.lines[2];
  assert.deepEqual(line.sound, { rate: 0.94, volume: 0.6 });
  assert.deepEqual(
    line.dials.map((d) => d.name),
    ["Pace", "Level"],
  );
  const [pace, level] = line.dials;
  const prior = board.lines[2].dials[0];
  const errors = prior.samples.map((row) => Math.abs(row.rate - 0.94));
  assert.equal(pace.amount, errors.indexOf(Math.min(...errors)));
  assert.equal(pace.samples[pace.amount].rate, 0.94);
  assert.equal(level.amount, 60);
  assert.equal(level.samples[60].volume, 0.6);
  assert.deepEqual(board, original);
  const repeat = await run(
    plan(["line3"], result.board),
    mix({ rate: 0.94, volume: 0.6 }),
  );
  assert.deepEqual(repeat.changed, []);
  assert.equal(repeat.board, result.board);
});

test("a coupled dial follows a matching mix and never moves a second field by accident", async () => {
  const { board } = await run(
    plan(["line3"]),
    slider({
      name: "Delivery",
      preset: "custom",
      amount: 50,
      code: "return {rate:(70 + amount * 0.5) / 100, volume:amount / 100}",
    }),
  );
  const match = await run(
    plan(["line3"], board),
    mix({ rate: 1.1, volume: 0.8 }),
  );
  assert.equal(match.board.lines[2].dials[0].amount, 80);
  const unchanged = await run(
    plan(["line3"], match.board),
    mix({ volume: 0.8 }),
  );
  assert.equal(unchanged.board, match.board);
  const different = await run(plan(["line3"], match.board), mix({ rate: 0.9 }));
  assert.deepEqual(different.board.lines[2].sound, { rate: 0.9, volume: 0.8 });
  assert.deepEqual(different.board.lines[2].dials, []);
  assert.match(different.report, /Removed Delivery/);
});

test("full source lengths and zero fades stay implicit on a cut", async () => {
  const scene = plan(["shot1", "shot3"]);
  scene.world.shot1 = [-130, 0, 210, 176];
  const { board } = await run(scene, {
    name: "join",
    args: { ...join.args, first: "shot1" },
  });
  const defaults = { before: 8, after: 7, fadeIn: 0, fadeOut: 0 };
  const same = await run(plan(["cut1"], board), edit(defaults));
  assert.equal(same.board, board);
  assert.deepEqual(same.changed, []);
  assert.match(same.report, /Cut 1.*already.*15s/);
  const changes = { ...defaults, after: 2.5, fadeIn: 0.5 };
  const trimmed = await run(plan(["cut1"], board), edit(changes));
  assert.deepEqual(trimmed.board.cuts[0], {
    ...board.cuts[0],
    after: 2.5,
    fadeIn: 0.5,
  });
  const repeated = await run(plan(["cut1"], trimmed.board), edit(changes));
  assert.equal(repeated.board, trimmed.board);
  assert.deepEqual(repeated.changed, []);
  assert.match(repeated.report, /already.*10\.5s/);
});

test("shot playback edits follow the assigned voice and reject scope drift", async () => {
  const scene = plan(["shot2"]);
  scene.board.shots[1].line = "line3";
  scene.board.shots[2].line = "line2";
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

test("a shared voice needs the line itself or all its uses selected", async () => {
  const scene = plan(["shot2"]);
  scene.board.shots[1].line = "line3";
  for (const call of [
    mix({ volume: 0.5 }),
    slider(),
    { name: "rewrite", args: { line: "line3", words: "A shorter take." } },
    { name: "cast", args: { line: "line3", voice: "Leo" } },
  ]) {
    const result = await run(scene, call);
    assert.equal(result.review, true);
    assert.match(result.report, /Line 3 also plays over Citrus burst/);
    assert.deepEqual(result.board, scene.board);
    assert.deepEqual(result.changed, []);
  }
  for (const ids of [["line3"], ["shot2", "shot3"]]) {
    const result = await run(plan(ids, scene.board), mix({ volume: 0.6 }));
    assert.deepEqual(result.changed, ["line3"]);
    assert.equal(result.board.lines[2].sound.volume, 0.6);
  }
});

test("a near miss plus a voice adjustment stages one complete reversible preview", async () => {
  const scene = plan();
  scene.marks = [
    {
      kind: "link",
      from: "shot1",
      to: "line3",
      through: ["shot1", "line3"],
      uncertain: true,
      at: 100,
      end: 200,
    },
  ];
  const result = await run(
    scene,
    { name: "assign", args: { shot: "shot1", line: "line3" } },
    mix({ volume: 0.75 }),
  );
  assert.equal(result.review, true);
  assert.equal(result.board.shots[0].line, "line3");
  assert.equal(result.board.lines[2].sound.volume, 0.75);
  assert.deepEqual(result.changed, ["shot1", "line3"]);
  assert.match(result.report, /75%.*Line 3 over The grove.*right match/);
  assert.deepEqual(scene.board, initial);
});

test("competing assignments to one value do not report incompatible successes", async () => {
  for (const calls of [
    [mix({ rate: 0.8 }), mix({ rate: 1.3 })],
    [slider(), slider({ name: "Speed" })],
    [mix({ rate: 0.8 }), slider({ amount: 90 })],
  ]) {
    const result = await run(plan(["line3"]), ...calls);
    assert.equal(result.review, true);
    assert.deepEqual(result.board, initial);
    assert.deepEqual(result.changed, []);
  }
  const valid = await run(plan(["line3"]), slider(), mix({ rate: 0.85 }));
  assert.equal(valid.board.lines[2].sound.rate, 0.85);
  assert.equal(valid.board.lines[2].dials[0].name, "Pace");
});
