import assert from "node:assert/strict";
import test from "node:test";
import { direct } from "../server/agent.mjs";
import { starter } from "../src/workspace.ts";
import { initial } from "../src/model.ts";

// Only the model response is simulated. The live tool schemas, sandbox,
// selection checks, geometry and complete-turn rollback all run here.
function replies(t, ...plans) {
  const requests = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(new URL(url).pathname, "/v1/responses");
    const body = JSON.parse(options.body);
    requests.push({ ...body, input: JSON.parse(body.input) });
    const plan = plans.shift();
    assert.ok(plan, "Unexpected model request");
    return Response.json({
      status: "completed",
      output: plan.map(({ name, args }) => ({
        type: "function_call",
        name,
        arguments: JSON.stringify(args),
      })),
    });
  });
  return requests;
}
function scene(text, ...ids) {
  return {
    board: structuredClone(initial),
    marks: ids.length ? [{ kind: "group", through: ids }] : [],
    speech: [{ text, focus: [] }],
    layout: {
      shot1: [-140, -40, 200, 160],
      shot2: [100, -40, 200, 160],
      line2: [110, 350, 180, 90],
    },
    offsets: { shot2: { x: 10, y: 5, z: 1 } },
  };
}

const custom = (
  code = "return {warmth: amount*0.6, contrast: -(amount**2)/200};",
) => ({
  name: "control",
  args: {
    target: "shot2",
    name: "Late sun",
    amount: 60,
    preset: "custom",
    code,
  },
});
const nudge = {
  name: "move",
  args: {
    ids: ["shot2"],
    relation: "nudge",
    anchor: null,
    gap: 0,
    dx: 24,
    dy: -20,
  },
};
const below = {
  name: "move",
  args: {
    ids: ["line2"],
    relation: "below",
    anchor: "shot2",
    gap: 20,
    dx: 0,
    dy: 0,
  },
};
const cast = { name: "cast", args: { line: "line2", voice: "Leo" } };
const crossfade = {
  name: "control",
  args: {
    target: "cut1",
    name: "Crossfade",
    amount: 35,
    preset: "crossfade",
    code: "",
  },
};

test("one plan casts a line, moves it relative to a moved shot and installs a generated curve", async (t) => {
  replies(t, [cast, nudge, below, custom()]);
  const input = scene(
    "Use Leo, move the shot and put the line under it. Add a late sun slider.",
    "shot2",
    "line2",
  );
  // The camera is zoomed in. Relative placement uses world-space edges.
  input.world = input.layout;
  input.layout = Object.fromEntries(
    Object.entries(input.world).map(([id, box]) => [id, box.map((v) => v * 2)]),
  );
  const before = structuredClone(input);
  const result = await direct(input, "test");
  assert.equal(result.review, false);
  assert.deepEqual(input, before);
  assert.deepEqual(result.changed.toSorted(), ["line2", "shot2"]);
  assert.deepEqual(result.offsets, {
    shot2: { x: 34, y: -15, z: 2 },
    line2: { x: 24, y: -230, z: 3 },
  });
  assert.equal(result.board.lines[1].voice, 1);
  const shot = result.board.shots[1];
  assert.equal(shot.look.warmth, 36);
  assert.equal(shot.look.contrast, -18);
  const [dial] = shot.dials;
  assert.equal(dial.samples.length, 101);
  assert.deepEqual(dial.samples[25], { warmth: 15, contrast: -3.125 });
  assert.ok(!("code" in dial));
});

test("a freshly joined pair can receive a crossfade in the same turn", async (t) => {
  // Parallel tool calls can arrive in reverse dependency order.
  const requests = replies(t, [
    crossfade,
    { name: "join", args: { offset: -0.35 } },
  ]);
  const result = await direct(
    scene("Join these shots and give the cut a crossfade.", "shot1", "shot2"),
    "test",
  );
  assert.equal(result.review, false);
  assert.deepEqual(
    requests[0].tools.find((t) => t.name === "join").parameters.required,
    ["offset", "before", "after", "fadeIn", "fadeOut"],
  );
  assert.equal(result.created, "cut1");
  assert.deepEqual(result.changed, ["cut1"]);
  const [cut] = result.board.cuts;
  assert.equal(cut.offset, -0.35);
  assert.equal(cut.fade, 0.35);
  assert.deepEqual(cut.dials[0].samples[100], { fade: 1 });
  assert.ok(result.offsets.cut1.y < -200);
});

test("a single join keeps the chosen order, J-cut and requested edges on the next available clip", async (t) => {
  const args = {
    offset: -0.25,
    before: 2,
    after: 3,
    fadeIn: null,
    fadeOut: 0.5,
  };
  const requests = replies(t, [{ name: "join", args }]);
  const input = scene(
    "Join these with two seconds before and three after.",
    "shot2",
    "shot1",
  );
  input.board.cuts = [
    { id: "cut1", name: "Cut 1", first: "shot1", second: "shot2", offset: 0 },
  ];
  input.layout.cut1 = [20, -260, 200, 160];
  const result = await direct(input, "test");
  assert.equal(requests.length, 1);
  assert.equal(result.review, false);
  assert.equal(result.created, "cut2");
  assert.deepEqual(result.changed, ["cut2"]);
  assert.deepEqual(result.board.cuts[0], input.board.cuts[0]);
  assert.deepEqual(result.board.cuts[1], {
    id: "cut2",
    name: "Cut 2",
    first: "shot2",
    second: "shot1",
    offset: -0.25,
    before: 2,
    after: 3,
    fadeOut: 0.5,
  });
});

test("a pair of joins by name keeps the correct lengths on each clip", async (t) => {
  const a = {
    first: "shot1",
    second: "shot2",
    target: null,
    offset: 0,
    before: 1,
    after: 2,
    fadeIn: null,
    fadeOut: null,
  };
  const b = { ...a, first: "shot2", second: "shot1", before: 3, after: 1.5 };
  replies(t, [
    { name: "join", args: a },
    { name: "join", args: b },
  ]);
  const result = await direct(
    scene("Make two different edits in opposite orders."),
    "test",
  );
  assert.equal(result.review, false);
  assert.deepEqual(
    result.board.cuts.map((c) => [c.id, c.before, c.after]),
    [
      ["cut1", 1, 2],
      ["cut2", 3, 1.5],
    ],
  );
});

test("invalid durations discard the whole join, including its canvas placement", async (t) => {
  const args = { offset: -0.25, before: 1, after: 2, fadeIn: 2, fadeOut: 2 };
  replies(t, [{ name: "join", args }]);
  const input = scene(
    "Keep three seconds, fade two at each end.",
    "shot2",
    "shot1",
  );
  const result = await direct(input, "test");
  assert.equal(result.review, true);
  assert.match(result.report, /overlap/);
  assert.equal(result.board, input.board);
  assert.deepEqual(result.changed, []);
  assert.equal(result.offsets, undefined);
});

test("the model sees dial endpoints for shots, script and cuts without the full sample tables", async (t) => {
  const volume = {
    name: "control",
    args: {
      preset: "volume",
      code: "",
      target: "line2",
      name: "Level",
      amount: 75,
    },
  };
  const requests = replies(
    t,
    [custom(), volume, crossfade],
    [
      {
        name: "report",
        args: { purpose: "clarify", message: "Which slider?" },
      },
    ],
  );
  const input = scene("Add controls for the image, line and clip.");
  input.board.cuts = [
    { id: "cut1", name: "Cut 1", first: "shot1", second: "shot2", offset: 0 },
  ];
  const result = await direct(input, "test");
  assert.equal(result.review, false);
  await direct(
    { ...scene("Which controls are here?"), board: result.board },
    "test",
  );
  const { board } = requests[1].input;
  assert.doesNotMatch(JSON.stringify(board), /"samples"|"dials"|"code"/);
  assert.deepEqual(board.shots[1].controls, [
    {
      name: "Late sun",
      amount: 60,
      from: { warmth: 0, contrast: 0 },
      to: { warmth: 60, contrast: -50 },
    },
  ]);
  assert.deepEqual(board.lines[1].controls, [
    { name: "Level", amount: 75, from: { volume: 0 }, to: { volume: 1 } },
  ]);
  assert.deepEqual(board.cuts[0].controls, [
    { name: "Crossfade", amount: 35, from: { fade: 0 }, to: { fade: 1 } },
  ]);
});

test("a rejected final step rolls back earlier edits, movement and controls", async (t) => {
  replies(t, [
    cast,
    nudge,
    custom(),
    { name: "control", args: { ...custom().args, target: "shot1" } },
  ]);
  const input = scene(
    "Change the voice, move these and add a slider.",
    "line2",
    "shot2",
  );
  const before = structuredClone(input);
  const result = await direct(input, "test");
  assert.equal(result.review, true);
  assert.deepEqual(result.changed, []);
  assert.equal(result.offsets, undefined);
  assert.deepEqual(result.board, before.board);
  assert.deepEqual(input, before);
});

test("inspector calls cannot apply standard or custom controls to another card", async (t) => {
  const foreignDial = {
    name: "control",
    args: { ...custom().args, target: "shot1" },
  };
  const foreignGrade = {
    name: "grade",
    args: {
      shot: "shot1",
      name: "Noon",
      controls: [{ key: "warmth", value: 12 }],
    },
  };
  const requests = replies(t, [foreignDial], [custom(), foreignGrade]);
  const input = { ...scene("Warm this shot."), inspector: "shot2" };
  for (let attempt = 0; attempt < 2; attempt++) {
    const result = await direct(input, "test");
    assert.equal(result.review, true);
    assert.deepEqual(result.changed, []);
    assert.deepEqual(result.board, initial);
    assert.deepEqual(requests[attempt].tools.map((t) => t.name).sort(), [
      "alternate_take",
      "control",
      "grade",
      "report",
    ]);
  }
});

test("an already assigned line does not block a requested control", async (t) => {
  replies(t, [
    { name: "assign", args: { shot: "shot2", line: "line2" } },
    custom(),
  ]);
  const result = await direct(
    scene("Keep Line 2 and add a late sun dial.", "shot2"),
    "test",
  );
  assert.equal(result.review, false);
  assert.deepEqual(result.changed, ["shot2"]);
  assert.equal(result.board.shots[1].dials[0].name, "Late sun");
});

test("an invalid step triggers one repair against the original board", async (t) => {
  const bad = custom("return {warmth: amount === 73 ? 105 : amount};");
  const requests = replies(t, [cast, nudge, bad], [cast, nudge, custom()]);
  const result = await direct(
    scene("Cast, move and add a slider.", "shot2", "line2"),
    "test",
  );
  assert.equal(requests.length, 2);
  assert.deepEqual(requests[1].input.board, requests[0].input.board);
  assert.deepEqual(requests[1].input.feedback.failed, [cast, nudge, bad]);
  assert.equal(result.review, false);
  assert.equal(result.offsets.shot2.x, 34);
  assert.equal(result.board.lines[1].voice, 1);
  assert.equal(result.board.shots[1].dials[0].samples[73].warmth, 43.8);
});

test("constant settings in different key orders fail after one retry", async (t) => {
  const flat = custom(
    "return amount % 2 ? {warmth: 1, brightness: 0} : {brightness: 0, warmth: 1};",
  );
  const requests = replies(t, [flat], [flat]);
  const result = await direct(scene("Give me a sun control.", "shot2"), "test");
  assert.equal(requests.length, 2);
  assert.equal(result.review, true);
  assert.deepEqual(result.changed, []);
  assert.deepEqual(result.board, initial);
});

test("a join cannot silently change a source assignment", async (t) => {
  const join = { name: "join", args: { offset: -0.5 } };
  const requests = replies(
    t,
    [join, { name: "assign", args: { shot: "shot2", line: "line3" } }],
    [join],
  );
  const input = scene("Join these with a J-cut.", "shot1", "shot2");
  const result = await direct(input, "test");
  assert.equal(result.created, "cut1");
  assert.deepEqual(result.board.shots, input.board.shots);
  assert.deepEqual(result.board.lines, input.board.lines);
  assert.equal(
    requests[1].tools.some((tool) => tool.name === "assign"),
    false,
  );
});

test("asking for one blended slider still allows a separate sound change", async (t) => {
  const requests = replies(t, [
    custom(),
    {
      name: "shot_sound",
      args: { target: "shot2", line: null, sourceMuted: true },
    },
  ]);
  const result = await direct(
    {
      ...scene(
        "Add one Late Sun slider to warm and soften. Mute the camera too.",
        "shot2",
      ),
      board: starter().a1.board,
      inspector: "shot2",
    },
    "test",
  );
  const shot = result.board.shots[1];
  assert.equal(shot.dials.length, 1);
  assert.equal(shot.sourceMuted, true);
  assert.equal(shot.line, "line2");
  assert.equal(requests[0].parallel_tool_calls, true);
  assert.match(requests[0].instructions, /one control/);
  const names = requests[0].tools.map((t) => t.name);
  for (const choice of ["control", "shot_sound", "trim_shot", "report"])
    assert.ok(names.includes(choice));
  assert.ok(!names.includes("mix_music"));
});

test("board and inspector request Ultrafast by default and report the served tier", async (t) => {
  const env = { ...process.env };
  delete env.AGENT_MODEL;
  delete env.AGENT_TIER;
  t.mock.property(process, "env", env);
  const tiers = ["ultrafast", "default"];
  t.mock.method(globalThis, "fetch", async (_, { body }) => {
    const request = JSON.parse(body);
    assert.equal(request.model, "gpt-6.1-sol");
    assert.equal(request.service_tier, "ultrafast");
    assert.deepEqual(request.reasoning, { effort: "low" });
    return Response.json({
      status: "completed",
      service_tier: tiers.shift(),
      output: [
        {
          type: "function_call",
          name: "report",
          arguments: JSON.stringify({
            purpose: "clarify",
            message: "Which effect?",
          }),
        },
      ],
    });
  });
  const input = scene("Which effect?", "shot2");
  assert.equal((await direct(input, "test")).serviceTier, "ultrafast");
  assert.equal(
    (await direct({ ...input, inspector: "shot2" }, "test")).serviceTier,
    "default",
  );
});

test("the tidy tool aligns the full selection in world coordinates as one action", async (t) => {
  const input = scene(
    "Put each selected voice card back under its picture.",
    "line2",
    "line3",
  );
  input.world = Object.fromEntries(
    input.board.shots.flatMap((s, i) => [
      [s.id, [i * 240, -100, 220, 190]],
      [s.line, [i * 240, 140, 220, 140]],
    ]),
  );
  input.world.line2 = [260, -340, 220, 140];
  input.world.line3 = [1150, 200, 220, 140];
  input.offsets = {
    line2: { x: 20, y: -480, z: 1 },
    line3: { x: 670, y: 60, z: 2 },
  };
  const requests = replies(t, [
    { name: "tidy", args: { ids: ["line2", "line3"] } },
  ]);
  const output = await direct(input, "test");
  assert.ok(requests[0].tools.some((tool) => tool.name === "tidy"));
  assert.deepEqual(output.changed, ["line2", "line3"]);
  assert.deepEqual(output.offsets, {
    line2: { x: 0, y: 0, z: 3 },
    line3: { x: 0, y: 0, z: 4 },
  });
  assert.deepEqual(output.board, initial);
});

test("a handoff is a single change to a matching boundary, never a free rewrite of the next line", async (t) => {
  const call = {
    name: "handoff",
    args: { side: "next", from: "summer", to: "sunshine" },
  };
  const outside = {
    name: "rewrite",
    args: { line: "line3", words: "Unrelated." },
  };
  const requests = replies(t, [call], [call, outside], [outside]);
  const input = scene(
    "Replace the shared word with sunshine on both sides.",
    "line2",
  );
  input.board.lines[1].text = "A taste of summer.";
  input.board.lines[2].text = "Summer in a can.";
  const result = await direct(input, "test");
  assert.deepEqual(result.changed, ["line2", "line3"]);
  assert.equal(result.board.lines[1].text, "A taste of sunshine.");
  assert.equal(result.board.lines[2].text, "Sunshine in a can.");
  assert.ok(requests[0].tools.some((t) => t.name === "handoff"));
  const mixed = await direct(input, "test");
  assert.deepEqual(mixed.board, input.board);
  assert.deepEqual(mixed.changed, []);
  input.speech[0].text = "Say sunshine on this line only.";
  const blocked = await direct(input, "test");
  assert.deepEqual(blocked.board, input.board);
  assert.deepEqual(blocked.changed, []);
  assert.ok(!requests[2].tools.some((t) => t.name === "handoff"));
});
