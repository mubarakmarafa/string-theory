import test from "node:test";
import assert from "node:assert/strict";
import { direct, perform, readString } from "../server/agent.mjs";
import { validScene } from "../server/scene.mjs";
import { readBoard, frameAt } from "../src/grounding.mjs";
import { initial } from "../src/model.ts";
import { initialSurface, saveSurface } from "../src/surface.ts";
import {
  author,
  catalog as shelf,
  contents,
  starter,
} from "../src/workspace.ts";

// Simulate only the director response. The request, choice of grounded
// tools and validation of the returned proposal all run as in a live turn.
function director(t) {
  const requests = [];
  let actions;
  t.mock.method(globalThis, "fetch", async (_, { body }) => {
    const query = JSON.parse(body);
    requests.push({ ...query, input: JSON.parse(query.input) });
    return Response.json({
      status: "completed",
      output: actions.map(([name, args]) => ({
        type: "function_call",
        name,
        arguments: JSON.stringify(args),
      })),
    });
  });
  return async (input, ...calls) => {
    actions = calls;
    assert.ok(validScene(input));
    const result = await direct(input, "test");
    return { result, request: requests.at(-1) };
  };
}

const workspace = () => ({
  title: "Projects",
  workspace: true,
  shots: [],
  lines: [],
  cuts: [],
  sections: [],
  assets: [],
  notes: [],
  music: [],
});
const scene = () => ({
  ...workspace(),
  title: "Short version",
  workspace: false,
  shots: [
    { ...initial.shots[0], id: "shot9", duration: 4, line: "line7" },
    { ...initial.shots[1], id: "shot15", duration: 6, line: "" },
  ],
  lines: [{ ...initial.lines[0], id: "line7" }],
  sections: [
    { kind: "shots", name: "Shots", items: ["shot15", "shot9"] },
    { kind: "voice", name: "Voiceover", items: ["line7"] },
  ],
});
const turn = (board, text, ...through) => ({
  board,
  marks: through.length ? [{ kind: "group", through }] : [],
  speech: text ? [{ text, focus: [] }] : [],
});
const draft = {
  name: "Night spot",
  description: "A short silent cut.",
  shots: [],
  music: null,
};
const picture = {
  source: null,
  image: 0,
  duration: 8,
  words: "",
  voice: 0,
  sourceMuted: true,
};
const catalog = [
  { id: "a1_board", name: "Summer", kind: "asset", groupId: "a1" },
  {
    id: "a1_shot1",
    name: "Opening",
    kind: "shot",
    groupId: "a1",
    order: 1,
    image: 0,
  },
  {
    id: "a2_shot1",
    name: "Opening",
    kind: "shot",
    groupId: "a2",
    order: 1,
    image: 0,
  },
  { id: "builtin_music0", name: "Blossom", kind: "music", track: 0 },
];
const proposed = (r) => {
  assert.equal(r.review, false);
  assert.deepEqual(r.changed, []);
  assert.ok(r.authoring);
  return r.authoring;
};
const rejected = (r, board) => {
  assert.equal(r.review, true);
  assert.deepEqual(r.changed, []);
  assert.equal(r.authoring, undefined);
  assert.deepEqual(r.board, board);
};

test("a brief on a blank board can create an empty asset or a timed treatment", async (t) => {
  const run = director(t);
  const input = { ...turn(workspace(), "Create a blank project"), brief: true };
  const { request, result } = await run(input, ["compose", draft]);
  assert.deepEqual(request.tools.map((a) => a.name).sort(), [
    "compose",
    "report",
  ]);
  assert.equal(request.parallel_tool_calls, false);
  assert.equal(request.input.board.level, "workspace");
  assert.deepEqual(proposed(result), { type: "compose", ...draft });
  const shots = [
    picture,
    { ...picture, duration: 7, image: 1, words: "It's time." },
  ];
  const timed = await run(
    { ...turn(workspace(), "Make a 15s commercial"), brief: true },
    ["compose", { ...draft, shots }],
  );
  assert.match(timed.result.report, /15s/);
  assert.deepEqual(proposed(timed.result).shots, shots);
  const invalid = await run(input, [
    "compose",
    { ...draft, shots: [{ ...picture, duration: 15 }] },
  ]);
  rejected(invalid.result, input.board);
});

test("a new version uses the selected asset's shots, never a matching ID from elsewhere", async (t) => {
  const run = director(t),
    board = workspace();
  board.assets.push({
    id: "asset1",
    ref: "a1",
    name: "Summer",
    duration: 30,
    count: 1,
  });
  const loose = {
    id: "a1_shot2",
    name: "Outtake",
    kind: "shot",
    groupId: "a1",
    image: 0,
  };
  const input = {
    ...turn(board, "Make a shorter version", "asset1"),
    catalog: [...catalog, loose],
  };
  const make = (source, image = 0) =>
    run(input, [
      "compose",
      { ...draft, shots: [{ ...picture, source, image }] },
    ]);
  const { request, result } = await make("a1_shot1");
  const schema = request.tools.find((a) => a.name === "compose").parameters;
  assert.deepEqual(schema.properties.shots.items.properties.source.enum, [
    "a1_shot1",
    null,
  ]);
  assert.equal(request.input.string.marks[0].objects[0].name, "Summer");
  assert.equal(request.input.board.assets[0].groupId, "a1");
  assert.equal(proposed(result).shots[0].source, "a1_shot1");
  assert.equal(proposed((await make(null)).result).shots[0].source, "a1_shot1");
  for (const key of ["a2_shot1", "a1_shot2", "shot1", "a1_board"])
    rejected((await make(key)).result, board);
  rejected((await make("a1_shot1", 3)).result, board);
  assert.equal(board.assets.length, 1);
});

test("a document stays a short preview until addressed, and edits stay on that card", async (t) => {
  const run = director(t),
    board = workspace();
  const note = {
    id: "note6",
    kind: "document",
    name: "Brief",
    text: "word ".repeat(300),
  };
  board.notes.push(note, { ...note, id: "note9" });
  const edit = { ...note, text: "New brief", voice: 0, include: true };
  const write = (id, ...ids) =>
    run(turn(board, "Replace the brief", ...ids), [
      "write_card",
      { ...edit, id },
    ]);
  const { request, result } = await write("note6", "note6");
  assert.equal(request.input.board.notes[0].text, note.text);
  assert.equal(request.input.board.notes[1].text.length, 320);
  assert.equal(request.input.board.notes[1].truncated, true);
  assert.deepEqual(proposed(result), {
    ...edit,
    type: "write",
    include: false,
  });
  rejected((await write("note6", "note9")).result, board);
  rejected((await write("note6")).result, board);
  assert.equal(proposed((await write(null)).result).id, null);
});

test("library keys are distinct from local IDs, and only local media can enter a section", async (t) => {
  const run = director(t),
    board = scene();
  const add = { ids: ["a1_shot1", "builtin_music0"], include: true };
  const reuse = ["reuse", add];
  const input = { ...turn(board, "Bring those two in"), catalog };
  assert.deepEqual(proposed((await run(input, reuse)).result), {
    ...add,
    type: "reuse",
  });
  const outer = { ...turn(workspace(), "Bring those two in"), catalog };
  assert.equal(proposed((await run(outer, reuse)).result).include, false);
  rejected(
    (await run(input, ["reuse", { ...add, ids: ["shot9"] }])).result,
    board,
  );
  const move = (id) => ["place", { ids: [id], include: false }];
  const selected = turn(board, "Keep this one outside the edit", "shot9");
  const { result } = await run(selected, move("shot9"));
  assert.deepEqual(proposed(result), {
    type: "place",
    ids: ["shot9"],
    include: false,
  });
  rejected((await run(selected, move("shot15"))).result, board);
  rejected((await run(input, reuse, move("shot9"))).result, board);
});

test("a pointed item in Assets wins over an identical shot from another composition", async (t) => {
  const run = director(t),
    board = scene();
  const input = {
    ...turn(board, "Use this one"),
    library: "a2_shot1",
    catalog,
  };
  const add = (...ids) => run(input, ["reuse", { ids, include: true }]);
  const { request, result } = await add(input.library);
  assert.deepEqual(proposed(result).ids, [input.library]);
  assert.equal(request.input.library.id, input.library);
  assert.match(request.instructions, /exact item pointed at in Assets/);
  const tools = Object.fromEntries(
    request.tools.map((x) => [x.name, x.parameters.properties]),
  );
  assert.deepEqual(tools.reuse.ids.items.enum, [input.library]);
  assert.deepEqual(tools.compose.shots.items.properties.source.enum, [
    input.library,
    null,
  ]);
  assert.equal(tools.grade, undefined);
  rejected((await add("a1_shot1")).result, board);
  rejected((await add(input.library, "a1_shot1")).result, board);
  const shots = [{ ...picture, source: "a1_shot1" }];
  rejected((await run(input, ["compose", { ...draft, shots }])).result, board);
});

test("a shelf reference to a loose card keeps the original and its timeline edits separate", async (t) => {
  const run = director(t);
  const pages = initialSurface(starter());
  const add = { type: "reuse", ids: ["a1_shot1"], include: false };
  const loose = author(pages, "home", add, contents(pages, "home"));
  const next = saveSurface(pages, loose.page);
  const board = next.home.board;
  const entries = contents(next, "home");
  const point = (key) => ({
    ...turn(board, "Use this one"),
    catalog: shelf(entries, [], key),
    library: key,
  });
  const key = "home_" + loose.created;
  const { request, result } = await run(point(key), [
    "reuse",
    { ids: [key], include: true },
  ]);
  assert.equal(request.input.library.local, loose.created);
  assert.equal(request.input.selection, undefined);
  assert.deepEqual(request.input.string.marks, []);
  assert.deepEqual(proposed(result), {
    type: "place",
    ids: [loose.created],
    include: true,
  });
  const included = author(next, "home", result.authoring, entries);
  const saved = saveSurface(next, included.page);
  const member = saved.home.board.sections[0].items.at(-1);
  assert.equal(saved.home.board.shots.length, board.shots.length + 1);
  assert.equal(saved.home.board.instances[member], loose.created);
  assert.deepEqual(
    saved.home.layout[loose.created],
    next.home.layout[loose.created],
  );
  const grade = (shot) =>
    run(point("a1_shot1"), [
      "grade",
      {
        shot,
        name: "Evening",
        controls: [{ key: "warmth", value: 25 }],
      },
    ]);
  assert.deepEqual((await grade("shot1")).result.changed, ["shot1"]);
  rejected((await grade(loose.created)).result, board);
});

test("a local reference can supply a second clip without adding a second selection", async (t) => {
  const run = director(t);
  const pages = initialSurface(starter());
  const board = pages.home.board;
  const library = "a1_shot1";
  const input = {
    ...turn(board, "Use that one after my selection", "shot2"),
    world: { shot2: [0, 0, 180, 100], shot1: [200, 0, 180, 100] },
    library,
    catalog: shelf(contents(pages, "home"), [], library),
  };
  const { request, result } = await run(input, ["join", { offset: 0 }]);
  assert.deepEqual(request.input.selection, ["shot2"]);
  assert.equal(request.input.library.local, "shot1");
  assert.equal(request.input.string.marks.length, 1);
  assert.deepEqual(
    request.input.string.marks[0].objects,
    readString(input).marks[0].objects,
  );
  assert.equal(result.created, "cut1");
  const [cut] = result.board.cuts;
  assert.equal(cut.first, "shot2");
  assert.equal(cut.second, "shot1");
  const { request: same } = await run(
    { ...input, marks: [{ kind: "group", through: ["shot1"] }] },
    ["report", { purpose: "answer", message: "The same shot." }],
  );
  assert.deepEqual(same.input.selection, ["shot1"]);
  assert.equal(same.input.string.marks.length, 1);
});

test("an existing composition stays addressable without linking another copy", async (t) => {
  const run = director(t);
  const pages = starter();
  const board = pages.home.board;
  const library = "a1_board";
  const input = {
    ...turn(board, "Bring this here"),
    library,
    catalog: shelf(contents(pages, "home"), [], library),
  };
  const { request, result } = await run(input, [
    "reuse",
    { ids: [library], include: false },
  ]);
  assert.equal(request.input.library.local, "asset1");
  assert.equal(request.input.selection, undefined);
  assert.deepEqual(request.input.string.marks, []);
  assert.ok(result.unchanged);
  assert.deepEqual(result.changed, []);
  assert.equal(result.authoring, undefined);
  const shots = [{ ...picture, source: "a1_shot1" }];
  assert.deepEqual(
    proposed((await run(input, ["compose", { ...draft, shots }])).result).shots,
    shots,
  );
  const expanded = initialSurface(pages);
  const active = {
    ...input,
    board: expanded.home.board,
    catalog: shelf(contents(expanded, "home"), [], library),
  };
  for (const [type, id] of [
    ["reuse", library],
    ["place", "asset1"],
  ]) {
    const attempt = await run(active, [type, { ids: [id], include: true }]);
    rejected(attempt.result, active.board);
    assert.match(attempt.result.report, /play itself/);
  }
});

test("missing, ambiguous or stale Assets references cannot authorize a different target", async (t) => {
  t.mock.method(globalThis, "fetch", () => assert.fail("No model call needed"));
  const board = scene(),
    input = { ...turn(board, "Use this one"), catalog, library: "a1_shot1" };
  const row = catalog[1];
  for (const change of [
    { library: "shot9" },
    { library: null },
    { library: {} },
    { library: "unknown" },
    { catalog: [] },
    { catalog: [row, row] },
    { catalog: [{ ...row, disabled: true }] },
    { catalog: [{ ...row, local: "shot9" }] },
    { library: "a2_board", catalog: [{ ...catalog[0], id: "a2_board" }] },
    { brief: true },
    { inspector: "shot9" },
  ]) {
    const q = { ...input, ...change };
    assert.equal(validScene(q), false);
    rejected(await direct(q, "test"), board);
  }
  const silent = {
    ...input,
    speech: [],
    marks: [
      {
        kind: "link",
        from: "line7",
        to: "shot15",
        through: ["line7", "shot15"],
      },
    ],
  };
  assert.ok(validScene(silent));
  rejected(await direct(silent, "test"), board);
});

test("section order, a silent shot and a restored voice link survive sparse IDs", () => {
  const board = scene();
  board.sections[1].items = [];
  const input = turn(board, "");
  input.marks = [
    { kind: "link", from: "line7", to: "shot9", through: ["line7", "shot9"] },
  ];
  assert.equal(readString(input).marks[0].end.name, board.shots[0].name);
  const before = readBoard(board);
  assert.equal(before.duration, 10);
  assert.deepEqual(before.shots[0].cue, [6, 10]);
  assert.deepEqual(before.lines[0].usedBy, []);
  assert.equal(frameAt(board, { id: "board", seconds: 2 }).sound, "shot15");
  const edited = perform(input, [
    { name: "assign", args: { line: "line7", shot: "shot9" } },
  ]);
  assert.equal(edited.review, false);
  assert.deepEqual(readBoard(edited.board).lines[0].usedBy, ["shot9"]);
  assert.equal(
    frameAt(edited.board, { id: "board", seconds: 8 }).sound,
    "line7",
  );
  assert.deepEqual(board.sections[1].items, []);
});

test("copied shots can join, then take a voice as a placed cut", async (t) => {
  const run = director(t),
    board = scene();
  const input = {
    ...turn(board, "Join these two", "shot15", "shot9"),
    world: { shot15: [0, 0, 180, 100], shot9: [200, 0, 180, 100] },
  };
  const { result } = await run(input, ["join", { offset: 0.3 }]);
  assert.equal(result.created, "cut1");
  const cut = result.board.cuts[0];
  assert.equal(cut.first, "shot15");
  assert.equal(cut.second, "shot9");
  const placed = structuredClone(result.board);
  placed.sections[0].items = ["cut1"];
  for (const s of placed.shots) s.hidden = true;
  const edit = turn(placed, "Use this line here", "cut1", "line7");
  const { result: linked, request } = await run(edit, [
    "assign",
    { shot: "cut1", line: "line7" },
  ]);
  assert.deepEqual(request.input.board.shots, []);
  assert.equal(request.input.board.cuts[0].sources.length, 2);
  assert.deepEqual(readBoard(linked.board).cuts[0].voiceoverLines, ["line7"]);
  const frame = frameAt(linked.board, { id: "board", seconds: 6.1 });
  assert.equal(frame.cue, "cut1");
  assert.equal(frame.picture, "shot9");
  assert.equal(frame.sound, "shot15");
  assert.equal(frame.voice, "line7");
  assert.equal(frameAt(placed, { id: "shot9", seconds: 1 }), undefined);
  assert.equal(validScene(turn(placed, "Move this", "shot15")), false);
  const { result: graded } = await run(
    {
      ...turn(linked.board, "Warm up this frame", "cut1"),
      playhead: { id: "board", seconds: 6.1 },
    },
    [
      "grade",
      {
        shot: "frame",
        name: "Amber",
        controls: [{ key: "warmth", value: 25 }],
      },
    ],
  );
  assert.deepEqual(graded.changed, ["cut1"]);
  assert.equal(
    graded.board.shots.find((s) => s.id === "shot9").look.warmth,
    25,
  );
  assert.equal(readBoard(graded.board).cuts[0].sources[1].look.name, "Amber");
});

test("music volume is local, bounded and reversible with the rest of a turn", async (t) => {
  const board = scene(),
    run = director(t);
  board.music = [
    { id: "music3", name: "Bed", track: 0, volume: 0.7 },
    { id: "music4", name: "Alt", track: 1, volume: 1 },
  ];
  const input = turn(board, "Set this bed to 40 percent", "music3");
  const gain = (target, volume) => ["mix_music", { target, volume }];
  const { result } = await run(input, gain("music3", 0.4));
  assert.deepEqual(result.changed, ["music3"]);
  assert.equal(result.board.music[0].volume, 0.4);
  assert.equal(board.music[0].volume, 0.7);
  rejected((await run(input, gain("music3", 1.5))).result, board);
  rejected(
    (await run(input, gain("music3", 0.5), gain("music4", 0.4))).result,
    board,
  );
});

test("inspecting a picture exposes no library, placement or authoring tools", async (t) => {
  const run = director(t);
  const input = {
    ...turn(scene(), "Add an adjustment", "shot15"),
    inspector: "shot15",
    catalog,
  };
  const { request } = await run(input, [
    "report",
    { purpose: "clarify", message: "Which setting?" },
  ]);
  assert.equal(request.input.catalog, undefined);
  assert.deepEqual(request.tools.map((a) => a.name).sort(), [
    "control",
    "grade",
    "report",
    "shot_sound",
    "trim_shot",
  ]);
});

test("reject dangling references and impossible memberships before directing", () => {
  const invalid = (change) => {
    const board = scene();
    change(board);
    assert.equal(validScene(turn(board, "Review")), false);
  };
  invalid((b) => (b.shots[1].line = "line8"));
  invalid((b) => (b.lines[0].id = "line0"));
  invalid((b) => b.sections[0].items.push("line7"));
  invalid((b) => b.sections[0].items.push("shot9"));
  invalid((b) => b.sections[1].items.push("line8"));
  invalid((b) =>
    b.notes.push({
      id: "note1",
      kind: "note",
      name: "Draft",
      text: "a".repeat(8001),
    }),
  );
  invalid((b) =>
    b.cuts.push({
      id: "cut1",
      name: "Edit",
      first: "shot9",
      second: "shot8",
      offset: 0,
    }),
  );
});

test("the music inspector can adjust just the mix and follow particular readings", async (t) => {
  const run = director(t),
    board = scene();
  board.music = [{ id: "music1", name: "Percussion", volume: 0.4, track: 0 }];
  const input = {
    ...turn(board, "Dip this by 9dB when the line plays", "music1"),
    inspector: "music1",
  };
  const apply = (fields) =>
    run(input, ["mix_music", { target: "music1", ...fields }]);
  const { request, result } = await apply({
    depth: 9,
    release: 0.6,
    lines: ["line7"],
  });
  assert.deepEqual(request.tools.map((t) => t.name).sort(), [
    "mix_music",
    "report",
  ]);
  assert.deepEqual(result.board.music[0].duck, {
    depth: 9,
    attack: 0.14,
    release: 0.6,
    lines: ["line7"],
    floor: 0,
  });
  assert.equal(result.board.music[0].volume, 0.4);
  assert.equal(board.music[0].duck, undefined);
  for (const fields of [
    { depth: -3 },
    { lines: ["line2"] },
    { release: 4 },
    { attack: 0 },
    { floor: 2 },
    { fadeOut: 6 },
  ]) {
    rejected((await apply(fields)).result, board);
  }
  input.board = result.board;
  const off = await apply({ depth: 0 });
  assert.equal(off.result.board.music[0].duck, undefined);
});

test("a point after two shots supplies the destination, even with all tracks folded", async (t) => {
  const run = director(t);
  const board = scene();
  board.workspace = true;
  board.sections = [];
  board.assets = ["a1", "a2"].map((ref, i) => ({
    id: "asset" + (i + 1),
    ref,
    name: "New clip",
    duration: 0,
    count: 0,
  }));
  const input = turn(
    board,
    "Make a clip with this one and this one. Assemble it in here.",
  );
  const hover = (id, at) => ({
    kind: "hover",
    to: id,
    from: id,
    through: [id],
    at,
    end: at,
  });
  input.marks = [
    hover("shot15", 1200),
    hover("shot9", 5980),
    hover("asset2", 8110),
  ];
  const args = { destination: "asset2", ids: ["shot15", "shot9"] };
  const { request, result } = await run(input, ["assemble", args]);
  assert.deepEqual(proposed(result), { type: "assemble", ...args });
  const offered = request.tools.find((t) => t.name === "assemble").parameters
    .properties;
  assert.deepEqual(offered.destination.enum, ["asset2"]);
  assert.deepEqual(offered.ids.items.enum.sort(), args.ids.toSorted());
  assert.equal(request.input.board.level, "workspace");
  assert.deepEqual(
    request.input.string.marks.map((m) => m.end.id),
    [...args.ids, "asset2"],
  );
  assert.match(request.instructions, /assemble/);
  for (const invalid of [
    { ...args, destination: "asset1" },
    { ...args, ids: ["asset2"] },
    { ...args, ids: ["line7"] },
    { ...args, ids: ["shot9", "shot9"] },
    { ...args, ids: ["missing"] },
    { ...args, ids: [] },
  ])
    rejected((await run(input, ["assemble", invalid])).result, board);
  const select = turn(board, "Use these two in here", ...args.ids);
  select.marks.push(input.marks.at(-1));
  assert.deepEqual(
    proposed((await run(select, ["assemble", args])).result).ids,
    args.ids,
  );
  const unclear = turn(board, "Put those in New clip", ...args.ids);
  const ask = await run(unclear, [
    "report",
    { purpose: "clarify", message: "Which New clip?" },
  ]);
  assert.ok(!ask.request.tools.some((t) => t.name === "assemble"));
  rejected(ask.result, board);
  assert.equal(validScene({ ...input, expanded: "asset2" }), false);
});

test("an Assets source and a voice point can both go into a different composition", async (t) => {
  const run = director(t);
  const pages = initialSurface(starter());
  const create = author(pages, "home", { ...draft, type: "compose" }, []);
  const next = saveSurface(pages, create.page, create.child);
  const board = next.home.board;
  const input = {
    ...turn(board, "Use that one from Assets then this one in here."),
    expanded: "asset1",
    marks: ["shot2", create.created].map((id) => ({
      kind: "hover",
      through: [id],
      to: id,
    })),
    library: "a1_shot1",
    catalog: shelf(contents(next, "home"), [], "a1_shot1"),
  };
  const args = { destination: create.created, ids: ["shot1", "shot2"] };
  const { request, result } = await run(input, ["assemble", args]);
  assert.equal(request.input.expanded, "asset1");
  assert.equal(request.input.selection, undefined);
  assert.deepEqual(proposed(result), { type: "assemble", ...args });
  for (const ids of [["shot2"], ["shot1", "shot3"]])
    rejected((await run(input, ["assemble", { ...args, ids }])).result, board);
  assert.equal(validScene({ ...input, expanded: "asset14" }), false);
});

test("the agent can append a gesture sequence without reconstructing its IDs", async (t) => {
  const run = director(t);
  const board = scene();
  board.sections = [];
  board.assets = ["Evening", "Morning"].map((name, i) => ({
    id: "asset" + (i + 1),
    name,
    ref: "a" + i,
    count: 0,
    duration: 0,
  }));
  const shots = ["shot15", "shot9"];
  const input = {
    ...turn(board, "Add these in this order.", ...shots),
    expanded: "asset1",
  };
  const call = (destination, ids = []) => ["assemble", { destination, ids }];
  const { result, request } = await run(input, call("asset1"));
  assert.deepEqual(proposed(result), {
    type: "assemble",
    destination: "asset1",
    ids: shots,
  });
  assert.deepEqual(request.input.string.order, shots);
  const { parameters } = request.tools.find((t) => t.name === "assemble");
  assert.equal(parameters.properties.ids.minItems, 0);
  assert.deepEqual(parameters.properties.destination.enum, ["asset1"]);

  // A direct arrow changes the destination without adding its tail twice.
  input.marks.push({
    kind: "link",
    shape: "arrow",
    from: "shot9",
    to: "asset2",
    through: ["shot9", "asset2"],
  });
  const directed = await run(input, call("asset2"));
  assert.deepEqual(proposed(directed.result).ids, shots);
  assert.deepEqual(directed.request.input.string.order, [...shots, "asset2"]);
  rejected((await run(input, call("asset1"))).result, board);
  input.speech[0].text = "Actually reverse that order.";
  assert.deepEqual(
    proposed((await run(input, call("asset2", shots.toReversed()))).result).ids,
    shots.toReversed(),
  );

  // Group enclosure by itself does not establish a sequence.
  input.marks = [{ kind: "circle", through: shots }];
  rejected((await run(input, call("asset1"))).result, board);
});
