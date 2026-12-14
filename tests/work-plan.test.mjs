import test from "node:test";
import assert from "node:assert/strict";
import { needsOutline } from "../server/outline.mjs";
import { direct } from "../server/agent.mjs";
import { validScene } from "../server/scene.mjs";
import { workingDay } from "../src/campaign.ts";
import { editLedger, mergeTurn } from "../src/editLedger.ts";
import { initialSurface, toggleFilm, saveSurface } from "../src/surface.ts";
import { validOutline } from "../src/planValidation.mjs";
import { runTurn, snapshot } from "../src/workPlan.ts";
import { versions } from "../src/workspace.ts";

const start = initialSurface(workingDay());
const view = { x: 86, y: 40, zoom: 0.8 };
const brief = {
  speech: [
    {
      text: "Cut these together as Evening Edit and make a square version of the new film.",
    },
  ],
  marks: [{ kind: "group", through: ["shot6", "shot7"] }],
  canUndo: true,
};
const plan = {
  interpretation: "Create Evening Edit and a linked square version",
  steps: [
    {
      label: "Cut two clips",
      instruction: "Create Evening Edit with After dark then Play it back.",
    },
    {
      label: "Link a square version",
      instruction: "Make a 1:1 version of Evening Edit.",
    },
  ],
};
const compose = {
  name: "Evening Edit",
  description: "The kitchen after dark.",
  music: null,
  duckDb: null,
  graphics: [],
  shots: [
    ["shot6", 11, 3.25],
    ["shot7", 17, 2.25],
  ].map(([source, image, duration]) => ({
    source,
    image,
    duration,
    words: "",
    voice: 0,
    sourceMuted: false,
  })),
};
const link = { source: "asset3", formats: ["1:1"], changes: null };
const base = snapshot(start, true, brief, view);
const create = {
  board: start.home.board,
  changed: [],
  report: "Created Evening Edit.",
  authoring: { ...compose, type: "compose" },
};

function decisions(t, ...turns) {
  const requests = [];
  t.mock.method(globalThis, "fetch", async (_, options) => {
    const query = JSON.parse(options.body);
    requests.push({
      tools: query.tools.map((t) => t.name),
      data: JSON.parse(query.input),
      parallel: query.parallel_tool_calls,
    });
    const turn = turns.shift();
    assert.ok(turn, "Unexpected extra model turn");
    if (turn === "long")
      return Response.json({
        status: "incomplete",
        incomplete_details: { reason: "max_output_tokens" },
      });
    return Response.json({
      status: "completed",
      output: turn.map(([name, args]) => ({
        type: "function_call",
        name,
        arguments: JSON.stringify(args),
      })),
    });
  });
  return requests;
}
function run(opts = {}) {
  return runTurn({
    start,
    view,
    brief,
    timeline: true,
    progress: () => {},
    signal: new AbortController().signal,
    ask: async (input) => {
      assert.ok(validScene(input));
      return direct(input, "test");
    },
    ...opts,
  });
}

test("later steps read newly created IDs and geometry, then save as one undo", async (t) => {
  const seen = decisions(
    t,
    [["plan_edits", plan]],
    [["compose", compose]],
    [["versions", link]],
  );
  const updates = [];
  const before = structuredClone(start);
  const result = await run({ progress: (w) => updates.push(w) });
  assert.equal(result.review, false, result.report);
  assert.equal(seen.length, 3);
  assert.deepEqual(
    updates.map((w) => w.tasks.filter((t) => t.summary).length),
    [0, 1],
  );
  assert.ok(seen[0].tools.includes("plan_edits"));
  assert.ok(
    seen
      .slice(1)
      .every(
        (r) => !r.tools.includes("plan_edits") && !r.tools.includes("undo"),
      ),
  );
  assert.equal(seen[2].data.step.finished[0].targets[0], "asset3");
  assert.deepEqual(seen[2].data.selection, ["shot6", "shot7", "asset3"]);
  assert.equal(seen[2].data.outputs.asset3.pictures.length, 2);
  assert.equal(result.work.tasks.length, 2);
  assert.deepEqual(result.changed, ["asset3", "asset4"]);
  const [video, version] = result.pages.home.board.assets.slice(-2);
  assert.equal(video.ref, version.ref);
  assert.equal(version.name, "Evening Edit · 1:1");
  assert.deepEqual(start, before);
  const ledger = editLedger(start);
  const id = ledger.record(result.pages);
  assert.equal(ledger.revert(id).undone, true);
  assert.equal(ledger.pages, start);
  ledger.redo();
  assert.equal(ledger.pages, result.pages);
});

test("an incidental hover does not hide named sources or a newly composed film", async (t) => {
  const seen = decisions(
    t,
    [["plan_edits", plan]],
    [["compose", compose]],
    [["versions", link]],
  );
  const hover = {
    kind: "hover",
    from: "shot2",
    to: "shot2",
    through: ["shot2"],
  };
  const result = await run({
    brief: {
      ...brief,
      marks: [hover],
      speech: [
        {
          text: "Make Evening Edit with After dark then Play it back and make a linked square version.",
        },
      ],
    },
  });
  assert.equal(result.review, false, result.report);
  assert.deepEqual(
    seen[0].data.string.marks[0].objects.map((item) => item.id),
    ["shot2"],
  );
  assert.equal(seen[2].data.outputs.asset3.pictures.length, 2);
  assert.deepEqual(result.changed, ["asset3", "asset4"]);
});

test("a rejected or cancelled step leaves the earlier draft entirely private", async () => {
  const before = structuredClone(start);
  const answers = [
    { plan },
    create,
    { ...create, authoring: undefined, review: true, report: "Which size?" },
  ];
  const rejected = await run({ ask: async () => answers.shift() });
  assert.equal(rejected.pages, undefined);
  assert.equal(rejected.review, true);
  assert.deepEqual(rejected.changed, []);
  assert.match(rejected.report, /No steps were applied/);
  const controller = new AbortController();
  await assert.rejects(
    run({
      signal: controller.signal,
      ask: async (context) => {
        if (!context.step) return { plan };
        if (context.step.finished.length) controller.abort();
        return create;
      },
    }),
    { name: "AbortError" },
  );
  const repeated = [{ plan }, { plan }];
  await assert.rejects(
    run({ ask: async () => repeated.shift() }),
    /Nothing changed/,
  );
  assert.deepEqual(start, before);
});

test("only valid bounded nonrecursive plans can issue follow-up requests", () => {
  assert.equal(validOutline(plan), true);
  for (const steps of [
    [],
    [plan.steps[0]],
    [plan.steps[0], plan.steps[0]],
    Array.from({ length: 7 }, (_, i) => ({
      label: "Cut",
      instruction: String(i),
    })),
    [{}, plan.steps[1]],
  ])
    assert.equal(validOutline({ ...plan, steps }), false);
  const step = { ...plan.steps[0], finished: [] };
  assert.ok(validScene({ ...base, step }));
  for (const wrong of [
    null,
    {},
    { ...step, extra: true },
    { ...step, finished: Array(6).fill({ targets: [], summary: "OK" }) },
    { ...step, finished: [{ targets: ["shot1"], summary: "" }] },
  ])
    assert.equal(validScene({ ...base, step: wrong }), false);
  assert.ok(!validScene({ ...base, step, inspector: "shot6" }));
});

test("mixed tools and an overlong response get a second chance at a complete plan", async (t) => {
  const seen = decisions(
    t,
    [
      ["compose", compose],
      ["write_card", {}],
    ],
    [["plan_edits", plan]],
    "long",
    [["plan_edits", plan]],
  );
  for (let i = 0; i < 2; i++) {
    const result = await direct(base, "test");
    assert.deepEqual(result.plan, plan);
    assert.equal(seen[i * 2 + 1].parallel, false);
    assert.deepEqual(seen[i * 2 + 1].tools.sort(), [
      "arrange",
      "plan_edits",
      "report",
    ]);
  }
});

test("a second overlong output leaves the entire plan available to correct", async (t) => {
  const seen = decisions(t, "long", "long");
  const result = await direct(base, "test");
  assert.equal(seen.length, 2);
  assert.equal(result.board, base.board);
  assert.deepEqual(result.changed, []);
  assert.equal(result.review, true);
  assert.equal(result.authoring, undefined);
});

test("one workspace operation cannot swallow a second destination or a change to the originals", async (t) => {
  const layer = (destination) => ({
    name: "overlay",
    args: { destination, layers: [{ source: "graphic1" }] },
  });
  assert.equal(needsOutline([layer("asset1"), layer("asset1")]), false);
  assert.ok(needsOutline([layer("asset1"), layer("asset2")]));
  for (const name of ["reuse", "place", "alternate_take"])
    assert.ok(needsOutline([{ name }, { name: "grade" }]));
  const both = {
    interpretation: "Warm After dark and join the takes",
    steps: [
      { label: "Warm After dark", instruction: "Set After dark warmth to 20." },
      {
        label: "Join the clips",
        instruction: "Join After dark and Play it back.",
      },
    ],
  };
  const seen = decisions(
    t,
    [
      ["join", { offset: 0 }],
      ["grade", { shot: "shot6", warmth: 20 }],
    ],
    [["plan_edits", both]],
  );
  const answer = await direct(
    { ...base, speech: [{ text: "Warm After dark and join the two clips." }] },
    "test",
  );
  assert.deepEqual(answer.plan, both);
  assert.ok(seen[1].tools.includes("plan_edits"));
  assert.ok(!seen[1].tools.includes("grade"));
});

test("naming an original updates the projected edit and every linked ratio", async (t) => {
  const linked = saveSurface(
    start,
    versions(start, "home", "asset1", ["1:1"]).page,
  );
  const rename = { target: "asset1", name: " Sunday table " };
  decisions(
    t,
    [["rename_composition", rename]],
    [["rename_composition", { ...rename, name: "x".repeat(43) }]],
  );
  const options = {
    start: linked,
    brief: {
      ...brief,
      marks: [{ kind: "point", through: ["asset1"] }],
      speech: [{ text: "Call it Sunday table" }],
    },
  };
  const result = await run(options);
  assert.equal(result.pages.home.board.title, "Sunday table");
  assert.equal(
    result.pages.home.board.assets.at(-1).name,
    "Sunday table · 1:1",
  );
  assert.equal(linked.home.board.title, "Ten more minutes");
  assert.equal((await run(options)).pages, undefined);
});

test("a live drag survives an unrelated edit and its undo, while a conflicting drag wins", async () => {
  const moved = structuredClone(start);
  moved.home.layout.shot7.x += 80;
  const edited = structuredClone(start);
  edited.home.board.shots.find((s) => s.id === "shot6").name = "Blue hour";
  const merged = mergeTurn(start, edited, moved);
  assert.equal(merged.home.layout.shot7.x, moved.home.layout.shot7.x);
  assert.equal(
    merged.home.board.shots.find((s) => s.id === "shot6").name,
    "Blue hour",
  );
  const ledger = editLedger(start);
  ledger.record(moved);
  ledger.record(merged);
  ledger.undo();
  assert.equal(ledger.pages, moved);
  const other = structuredClone(start);
  other.home.layout.shot7.x -= 40;
  assert.equal(mergeTurn(start, other, moved), undefined);
  const folded = toggleFilm(start, "asset1");
  const inBackground = mergeTurn(start, edited, folded);
  assert.equal(inBackground.home.surface.open, undefined);
  assert.equal(
    inBackground.home.board.shots.find((s) => s.id === "shot6").name,
    "Blue hour",
  );
});
