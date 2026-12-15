import test from "node:test";
import assert from "node:assert/strict";
import { direct, readString } from "../server/agent.mjs";
import { validScene } from "../server/scene.mjs";
import { starter, author } from "../src/workspace.ts";
import { composition } from "../src/composition.ts";
import {
  dialogue,
  rememberScene,
  inspectorView,
  exchange,
} from "../src/direction.mjs";
import { readBoard } from "../src/grounding.mjs";
const turn = (ids = [], speech = "") => ({
  board: starter().a1.board,
  speech: speech ? [{ text: speech, focus: [] }] : [],
  marks: ids.length ? [{ kind: "group", through: ids }] : [],
});

test("explicit silent pairings use the same validators without paying for a decision", async (t) => {
  t.mock.method(globalThis, "fetch", () =>
    assert.fail("No language decision is needed"),
  );
  const link = (from, to, uncertain = false) => ({
    ...turn(),
    marks: [
      { kind: "link", from, to, through: [from, "shot3", to], uncertain },
    ],
  });
  const original = link("line3", "shot1");
  const pair = await direct(original, "test");
  assert.equal(pair.review, false);
  assert.deepEqual(pair.changed, ["shot1", "line3"]);
  assert.equal(pair.board.shots[0].line, "line3");
  assert.equal(original.board.shots[0].line, "line1");
  const miss = await direct(link("shot1", "line2", true), "test");
  assert.ok(miss.review);
  assert.equal(miss.board.shots[0].line, "line2");
  assert.match(miss.report, /right match/);
  const swap = await direct(link("shot1", "shot4"), "test");
  assert.deepEqual(swap.changed, ["shot1", "shot4"]);
  assert.equal(swap.board.shots[0].name, "The coast");
  assert.equal(swap.board.shots[0].line, "line1");
  for (const input of [
    turn(["shot2", "shot4"]),
    link("line2", "line4"),
    link("shot1", "line1"),
  ]) {
    const result = await direct(input, "test");
    assert.ok(result.review);
    assert.deepEqual(result.changed, []);
    assert.deepEqual(result.board, input.board);
  }
});

test("voice describes the open controls and reuses the scene until focus changes", () => {
  let reads = 0;
  const { board } = turn();
  board.notes = [
    {
      id: "note1",
      kind: "note",
      name: "Old brief",
      text: "An unrelated private document",
    },
  ];
  board.music = [
    { id: "music1", name: "Evening light", track: 1, volume: 0.4 },
  ];
  const plan = rememberScene((id) => {
    reads++;
    return dialogue(inspectorView(readBoard(board), id), id);
  });
  const mix = plan("music1");
  assert.match(mix, /ducking/);
  assert.match(mix, /Evening light/);
  assert.match(mix, /readWindows/);
  assert.doesNotMatch(mix, /unrelated private document/);
  for (let i = 0; i < 60; i++) assert.equal(plan("music1"), mix);
  assert.equal(reads, 1);
  assert.match(plan("shot1"), /Picture grade/);
  assert.doesNotMatch(plan("shot1"), /Evening light/);
  assert.equal(reads, 2);
  assert.match(plan("graphic1"), /badge/);
  assert.match(plan("asset1"), /crop/);
  assert.match(plan("line3"), /speaker/);
  assert.match(plan("cut1"), /J or L/);
  const live = dialogue(readBoard(board));
  assert.match(live, /linked sizes/);
  assert.match(live, /Enter/);
  assert.match(live, /can do the edits.*press Enter/);
  assert.match(live, /voice speed, volume/);
  assert.match(live, /Nothing has changed/);
});

test("live focus names the selected cards, link ends or current hover, in order", () => {
  const scene = readBoard(starter().a1.board);
  const focus = (gestures, editor) => {
    const text = dialogue({ ...scene, gestures }, editor);
    return JSON.parse(text.slice(text.indexOf("{"))).focus;
  };
  const visit = (id) => ({ kind: "hover", through: [id] });
  const line = { id: "line2", name: "Line 2" };
  const shot = { id: "shot1", name: "The grove" };
  assert.deepEqual(focus([visit("shot1"), visit("line2")]), [line]);
  assert.deepEqual(
    focus([{ kind: "group", through: ["shot1"] }, visit("line2")]),
    [shot],
  );
  assert.deepEqual(
    focus([
      {
        kind: "link",
        from: "line2",
        to: "shot1",
        through: ["line2", "shot2", "shot1"],
      },
    ]),
    [line, shot],
  );
  assert.deepEqual(focus([visit("shot1")], "line2"), [line]);
  assert.equal(focus([]), undefined);
});

test("live guidance matches the canvas, the toolbar and an explicit Assets reference", () => {
  const library = { id: "other_line2", kind: "line", name: "Back porch" };
  const prompt = dialogue({ ...readBoard(turn().board), library });
  for (const phrase of [
    "One canvas",
    "Space plays or pauses the selected",
    "Command+I or Control+I expands or collapses",
    "/ starts listening and drawing",
    "Enter sends and keeps listening immediately",
    "/ sends and stops",
    "Escape drops only the open draft",
    "Pauses never send",
    "silent unless",
    "Convo log",
    "exact item pointed at in Assets",
  ])
    assert.ok(prompt.includes(phrase), phrase);
  assert.doesNotMatch(
    prompt,
    /Only Enter|Tap S|V toggles|A toggles|Open an original/,
  );
  assert.deepEqual(
    JSON.parse(prompt.slice(prompt.indexOf("{"))).library,
    library,
  );
  const local = dialogue({
    ...readBoard(turn().board),
    library: { ...library, local: "line2" },
    gestures: [{ kind: "hover", through: ["shot2"] }],
  });
  assert.deepEqual(JSON.parse(local.slice(local.indexOf("{"))).focus, [
    { id: "line2", name: "Line 2" },
  ]);
  const mixed = dialogue({
    ...readBoard(turn().board),
    library: { ...library, local: "line2" },
    gestures: [{ kind: "group", through: ["shot1"] }],
  });
  const view = JSON.parse(mixed.slice(mixed.indexOf("{")));
  assert.deepEqual(
    view.focus.map((item) => item.id),
    ["shot1"],
  );
  assert.equal(view.library.local, "line2");
});

test("shape hints survive the named gesture summary without changing target identity", () => {
  const q = turn(["shot2"]);
  for (const shape of ["pen", "circle", "rectangle", "arrow"]) {
    q.marks[0].shape = shape;
    assert.ok(validScene(q));
    const [mark] = readString(q).marks;
    assert.equal(mark.shape, shape);
    assert.equal(mark.objects[0].id, "shot2");
  }
  for (const shape of ["star", {}, null]) {
    q.marks[0].shape = shape;
    assert.equal(validScene(q), false);
  }
});

function model(t, ...plans) {
  const requests = [];
  t.mock.method(globalThis, "fetch", async (_, options) => {
    const { instructions, tools, input } = JSON.parse(options.body);
    requests.push({ instructions, tools, context: JSON.parse(input) });
    const next = plans.shift();
    assert.ok(next, "extra inference");
    return Response.json({
      status: "completed",
      output: next.map(([name, args]) => ({
        type: "function_call",
        name,
        arguments: JSON.stringify(args),
      })),
    });
  });
  return requests;
}

test("the editor and the live voice explain the same manual download", async (t) => {
  const q = turn([], "How do I send someone this cut?");
  const calls = model(t, [
    [
      "report",
      {
        purpose: "answer",
        message: "Use Download review video in the composition header.",
      },
    ],
  ]);
  const answer = await direct(q, "test");
  assert.ok(answer.answer);
  assert.deepEqual(answer.changed, []);
  for (const guide of [calls[0].instructions, dialogue(readBoard(q.board))]) {
    assert.match(guide, /Download review video/);
    assert.match(guide, /tab visible/);
    assert.match(guide, /no hosted link/i);
    assert.doesNotMatch(guide, /No export/i);
  }
});

test("the line inspector can dub and recast its own read in a single decision", async (t) => {
  const q = turn(["line2"], "Dilo en español con la voz más grave.");
  q.inspector = "line2";
  const calls = model(
    t,
    [
      ["rewrite", { line: "line2", words: "Destapa una Sola." }],
      ["cast", { line: "line2", voice: "Leo" }],
    ],
    [["cast", { line: "line4", voice: "Leo" }]],
  );
  const change = await direct(q, "test");
  assert.deepEqual(change.changed, ["line2"]);
  assert.equal(change.board.lines[1].text, "Destapa una Sola.");
  assert.equal(change.board.lines[1].voice, 1);
  const { context, tools, instructions } = calls[0];
  assert.equal(context.inspector, "line2");
  assert.ok(!context.catalog);
  assert.ok(
    !tools.some((t) =>
      ["join", "graphic", "grade", "move", "reuse"].includes(t.name),
    ),
  );
  assert.deepEqual(
    tools.find((t) => t.name === "cast").parameters.properties.line.enum,
    ["line2"],
  );
  assert.match(instructions, /Work only on the open inspector draft/);
  assert.match(instructions, /Duck under voice/);
  assert.doesNotMatch(instructions, /crossfade|Grade from the current look/);
  const bad = await direct(q, "test");
  assert.ok(bad.review);
  assert.deepEqual(bad.board, q.board);
});

test("the cut inspector supplies its clip and accepts just the requested sound offset", async (t) => {
  const q = turn(["cut1"], "Let the first sound hang on another 300 ms.");
  q.inspector = "cut1";
  q.board.cuts = [
    { id: "cut1", name: "Teaser", first: "shot3", second: "shot1", offset: 0 },
  ];
  const requests = model(t, [["join", { offset: 0.3 }]]);
  const result = await direct(q, "test");
  assert.equal(result.board.cuts[0].offset, 0.3);
  assert.equal(q.board.cuts[0].offset, 0);
  assert.deepEqual(result.changed, ["cut1"]);
  assert.deepEqual(
    requests[0].context.board.shots.map((s) => s.id),
    ["shot1", "shot3"],
  );
  assert.deepEqual(
    requests[0].tools.find((t) => t.name === "join").parameters.required,
    ["offset"],
  );
});
test("a paused inspector sees both sides of an early sound cut and ignores stale playheads", async (t) => {
  const q = turn(["cut1"], "What shot do I see and what do I hear?");
  q.inspector = "cut1";
  q.board.cuts = [
    {
      id: "cut1",
      name: "Teaser",
      first: "shot4",
      second: "shot1",
      offset: -0.25,
      before: 2,
      after: 3,
    },
  ];
  const answer = [
    [
      "report",
      { purpose: "answer", message: "The coast with the sound of the grove." },
    ],
  ];
  const requests = model(t, answer, answer, answer);
  for (const position of [
    { id: "cut1", seconds: 1.89 },
    { id: "cut1", seconds: 2.42 },
    { id: "shot1", seconds: 1 },
  ]) {
    const result = await direct({ ...q, playhead: position }, "test");
    assert.ok(result.answer);
    assert.deepEqual(result.changed, []);
  }
  const first = requests[0].context.frame;
  assert.equal(first.seconds, 1.89);
  assert.equal(first.picture, "shot4");
  assert.equal(first.sound, "shot1");
  assert.equal(requests[1].context.frame.picture, "shot1");
  assert.ok(!requests[0].tools.some((t) => t.name === "grade"));
  assert.equal(requests[2].context.frame, undefined);
});
test("an open canvas still offers creative actions in any language, scoped to the selection", async (t) => {
  const q = turn(["shot2"], "Est-ce que je peux faire une version verticale ?");
  q.board.music = [
    { id: "music1", name: "Evening light", track: 1, volume: 0.4 },
  ];
  const requests = model(t, [
    [
      "report",
      { purpose: "clarify", message: "Which composition should I reframe?" },
    ],
  ]);
  const result = await direct(q, "test");
  assert.deepEqual(result.changed, []);
  const names = requests[0].tools.map((t) => t.name);
  for (const available of [
    "assign",
    "grade",
    "control",
    "compose",
    "write_card",
    "graphic",
    "cast",
    "move",
    "place",
  ])
    assert.ok(names.includes(available), available);
  for (const invalid of ["join", "edit_cut", "mix_music", "tidy"])
    assert.ok(!names.includes(invalid), invalid);
  assert.deepEqual(requests[0].context.selection, ["shot2"]);
  assert.match(requests[0].instructions, /Versions share/);
});

test("an answer has no undo step and asking for the missing target leaves the plan in review", async (t) => {
  const request = turn(["shot1"], "What happens if I move the shot?");
  model(
    t,
    [
      [
        "report",
        { purpose: "answer", message: "Its read travels with the picture." },
      ],
    ],
    [["report", { purpose: "clarify", message: "Which picture do you mean?" }]],
    [
      ["report", { purpose: "answer", message: "No edits." }],
      ["cast", { line: "line1", voice: "Leo" }],
    ],
  );
  const answer = await direct(request, "test");
  assert.equal(answer.answer, true);
  assert.equal(answer.review, false);
  assert.deepEqual(answer.changed, []);
  assert.equal(answer.board, request.board);
  for (let i = 0; i < 2; i++) {
    const clarify = await direct(request, "test");
    assert.ok(!clarify.answer);
    assert.ok(clarify.review);
    assert.equal(clarify.board, request.board);
    assert.deepEqual(clarify.changed, []);
  }
});

test("a follow-up has one bounded reference while the active selection supplies the new target", async (t) => {
  const request = turn(["shot3"], "Same here, please.");
  request.previous = {
    request: "Warm this by 12",
    reply: "Warmth on First look.",
    status: "applied",
    focus: ["shot2"],
    history: ["unrelated"],
  };
  const calls = model(t, [
    [
      "grade",
      {
        shot: "shot3",
        name: "Afternoon",
        controls: [{ key: "warmth", value: 12 }],
      },
    ],
  ]);
  const result = await direct(request, "test");
  assert.deepEqual(result.changed, ["shot3"]);
  const { context, instructions } = calls[0];
  assert.deepEqual(context.selection, ["shot3"]);
  assert.deepEqual(context.previous.focus, ["shot2"]);
  assert.match(instructions, /new selection takes priority/);
  assert.doesNotMatch(JSON.stringify(context), /unrelated/);
  assert.equal(exchange("", "", [], "applied"), undefined);
  assert.equal(exchange("A", "B", [], "other"), undefined);
  const limited = exchange(
    "a".repeat(1200),
    "b".repeat(900),
    ["shot1", "shot1", null, "line2"],
    "answered",
  );
  assert.equal(limited.request.length, 480);
  assert.equal(limited.reply.length, 200);
  assert.deepEqual(limited.focus, ["shot1", "line2"]);
});

test("a new spot can include a timed badge on the second use of a source with one uninterrupted read and music", async (t) => {
  const pages = starter();
  const q = {
    brief: true,
    board: pages.home.board,
    speech: [{ text: "Three cuts with a closing badge." }],
    marks: [],
  };
  const draft = {
    name: "Little sun",
    description: "Three cuts",
    music: 1,
    duckDb: 9,
    shots: [0, 2, 0].map((image, i) => ({
      source: null,
      image,
      duration: 2,
      sourceMuted: true,
      words: i ? "" : "Just a little sun.",
      voice: 0,
    })),
    graphics: [
      {
        style: "badge",
        text: "Last sip",
        color: "#ffdc56",
        edge: "end",
        duration: 1,
        x: 90,
        y: 8,
        over: [3],
      },
    ],
  };
  const plans = [
    draft,
    ...[
      [{ over: [4] }],
      [{ over: [2], offset: 3 }],
      [{ over: [1], target: "graphic1" }],
      [null],
      "logo",
    ].map((graphics) => ({ ...draft, graphics })),
  ];
  const calls = model(t, ...plans.map((d) => [["compose", d]]));
  const result = await direct(q, "test");
  assert.equal(result.review, false);
  const { child } = author(pages, "home", result.authoring, []);
  const scene = child.page.board;
  assert.equal(scene.music[0].duck.depth, 9);
  assert.equal(scene.graphics[0].id, "graphic1");
  assert.deepEqual(scene.graphics[0].over, ["shot3"]);
  assert.deepEqual(
    scene.sections.map((s) => s.kind),
    ["shots", "voice", "music", "graphics"],
  );
  const playback = composition(scene);
  assert.equal(playback.voices.length, 1);
  assert.equal(playback.voices[0].end, 6);
  assert.deepEqual(
    playback.layers.map((l) => [l.start, l.end]),
    [[5, 6]],
  );
  assert.equal(calls.length, 1);
  for (const bad of plans.slice(1)) {
    const failure = await direct(q, "test");
    assert.ok(failure.review, JSON.stringify(bad.graphics));
    assert.equal(failure.authoring, undefined);
    assert.deepEqual(failure.board, q.board);
  }
});

test("shot inspection can silence both sources without removing a take, and attach another read", async (t) => {
  const input = {
    ...turn(["shot2"], "No camera or voice, please."),
    inspector: "shot2",
  };
  input.board.shots[1].voiceEnd = "shot3";
  const untouched = structuredClone(input.board);
  const silence = { target: "shot2", sourceMuted: true, line: "none" };
  const calls = model(
    t,
    [["shot_sound", silence]],
    [["shot_sound", { target: "shot2", sourceMuted: null, line: "line4" }]],
    [["shot_sound", { ...silence, target: "shot1" }]],
    [["shot_sound", { ...silence, line: "line12" }]],
    [
      ["shot_sound", silence],
      ["shot_sound", { ...silence, sourceMuted: false }],
    ],
  );
  const muted = await direct(input, "test");
  assert.deepEqual(muted.changed, ["shot2"]);
  assert.deepEqual(muted.board.lines, untouched.lines);
  assert.equal(muted.board.shots[1].line, "");
  assert.equal(muted.board.shots[1].voiceEnd, undefined);
  assert.ok(muted.board.shots[1].sourceMuted);
  const plan = composition(muted.board);
  assert.equal(plan.voices.length, 3);
  assert.equal(plan.beds.length, 0);
  const later = await direct({ ...input, board: muted.board }, "test");
  assert.equal(later.board.shots[1].line, "line4");
  assert.ok(later.board.shots[1].sourceMuted);
  assert.deepEqual(later.board.lines, untouched.lines);
  const offered = calls[0].tools.find((t) => t.name === "shot_sound").parameters
    .properties;
  assert.deepEqual(offered.target.enum, ["shot2"]);
  assert.ok(offered.line.enum.includes("line4"));
  for (let i = 0; i < 3; i++) {
    const fail = await direct(input, "test");
    assert.ok(fail.review);
    assert.deepEqual(fail.board, untouched);
  }
});
