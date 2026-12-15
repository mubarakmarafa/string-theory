import assert from "node:assert/strict";
import test from "node:test";
import { direct, perform } from "../server/agent.mjs";
import { validScene } from "../server/scene.mjs";
import { campaign, workingDay } from "../src/campaign.ts";
import { frameAt } from "../src/grounding.mjs";
import { place } from "../src/sections.ts";
import { activePerformance } from "../src/sources.mjs";
import { initialSurface, saveSurface } from "../src/surface.ts";
import { snapshot } from "../src/workPlan.ts";
import {
  correct,
  corrected,
  original,
  request,
  revisionScene,
} from "./revision-fixture.mjs";

const view = { x: 600, y: 500, zoom: 0.74 };
const hover = (id) => ({
  kind: "hover",
  through: [id],
  from: id,
  to: id,
  at: 1810,
  end: 1810,
  voice: 920,
});
function paused() {
  const { pages, line } = revisionScene();
  const playhead = { id: "board", seconds: 20.58, speaking: false };
  const { cue } = frameAt(pages.home.board, playhead);
  const frame = {
    kind: "group",
    through: [cue],
    playback: true,
    at: 910,
    end: 3720,
    voice: 920,
  };
  const input = snapshot(
    pages,
    false,
    {
      playhead,
      marks: [frame, hover(line)],
      speech: [
        {
          text: request,
          start: 920,
          end: 3720,
          focus: [{ id: line, at: 1810, words: request }],
        },
      ],
      canUndo: true,
    },
    view,
  );
  assert.ok(validScene(input));
  return { input, line, frame };
}
function decide(t, call) {
  const decisions = [];
  t.mock.method(globalThis, "fetch", async (_, { body }) => {
    decisions.push(JSON.parse(body));
    return Response.json({
      status: "completed",
      output: [
        {
          type: "function_call",
          name: call.name,
          arguments: JSON.stringify(call.args),
        },
      ],
    });
  });
  return decisions;
}
const targets = (sent, name) =>
  sent.tools.find((tool) => tool.name === name)?.parameters.properties.line
    .enum;

test("a voice correction follows the pointer even with a frame at 20.58 s", async (t) => {
  const { input, line, frame } = paused();
  const expected = structuredClone(input.board);
  expected.lines.find((l) => l.id === line).text = corrected;
  const decisions = decide(t, correct(line));
  for (const legacy of [false, true]) {
    if (legacy) delete frame.playback;
    const before = structuredClone(input);
    const result = await direct(input, "test");
    const sent = decisions.at(-1);
    const scene = JSON.parse(sent.input);
    assert.equal(scene.frame.name, "Play it back");
    assert.equal(scene.frame.sourceSeconds, 1.83);
    if (!legacy) {
      assert.equal(scene.selection, undefined);
      assert.equal(scene.string.marks[0].kind, "frame");
    }
    for (const name of ["replace_words", "rewrite", "cast"])
      assert.deepEqual(targets(sent, name), [line]);
    assert.deepEqual(input, before);
    assert.deepEqual(result.changed, [line]);
    assert.equal(result.review, false);
    assert.match(result.report, /peck.*pack.*Peter Piper/);
    assert.deepEqual(result.board, expected);
    assert.ok(validScene({ ...input, board: result.board }));
  }
  assert.equal(
    decisions.length,
    2,
    "one decision per turn, no audio generation",
  );
});

test("a deliberate choice, a stale frame and an inspector cannot be overridden by passing over a line", () => {
  const { input, line, frame } = paused();
  for (const limited of [
    { ...input, marks: [{ ...frame, playback: false }, hover(line)] },
    {
      ...input,
      marks: [{ ...frame, kind: "point", playback: undefined }, hover(line)],
    },
    { ...input, marks: [{ kind: "group", through: ["line2"] }, hover(line)] },
    { ...input, playhead: { id: "board", seconds: 0 } },
    { ...input, inspector: "line2" },
  ]) {
    for (const call of [
      correct(line),
      { name: "rewrite", args: { line, words: corrected } },
    ]) {
      const result = perform(limited, [call]);
      assert.equal(result.review, true);
      assert.deepEqual(result.changed, []);
      assert.equal(result.board, input.board);
    }
  }
  assert.equal(
    validScene({ ...input, marks: [{ ...hover(line), playback: true }] }),
    false,
  );
});

test("a silent, unassigned frame still permits naming a script or rewriting it in the inspector", async (t) => {
  const { input, line, frame } = paused();
  const words = "Peter Piper brought a whole bag.";
  const decisions = decide(t, { name: "rewrite", args: { line, words } });
  for (const inspector of [undefined, line]) {
    const result = await direct(
      {
        ...input,
        inspector,
        marks: [frame],
        speech: [{ text: "Rewrite Peter Piper. " + words }],
      },
      "test",
    );
    const choices = targets(decisions.at(-1), "rewrite");
    if (inspector) assert.deepEqual(choices, [line]);
    else assert.ok(choices.includes(line));
    assert.deepEqual(result.changed, [line]);
    assert.equal(result.board.lines.find((l) => l.id === line).text, words);
  }
});

test("a correction to a timeline instance stays separate from the identically named loose read", async (t) => {
  const start = initialSurface(workingDay());
  const pages = saveSurface(
    start,
    place(start.home, ["line3"], { kind: "voice", index: 2 }),
  );
  const [instance, source] = Object.entries(pages.home.board.instances)[0];
  const target = pages.home.board.lines.find((l) => l.id === instance);
  const text = target.text;
  const input = snapshot(
    pages,
    true,
    {
      marks: [hover(instance)],
      speech: [{ text: "Change Sunday to Monday in " + target.name }],
    },
    view,
  );
  const decisions = decide(t, correct(instance, "Sunday", "Monday"));
  const result = await direct(input, "test");
  assert.deepEqual(targets(decisions[0], "replace_words"), [instance]);
  assert.deepEqual(result.changed, [instance]);
  const expected = structuredClone(input.board);
  expected.lines.find((l) => l.id === instance).text = text.replace(
    "Sunday",
    "Monday",
  );
  assert.deepEqual(result.board, expected);
  assert.equal(result.board.lines.find((l) => l.id === source).text, text);
  assert.equal(
    perform(input, [correct(source, "Sunday", "Monday")]).review,
    true,
  );
});

test("changing a performed script leaves its alternate, mix, and recoverable recording intact", () => {
  const { input, line } = paused();
  const take = input.board.lines.find((l) => l.id === line);
  take.wording = { name: "More", on: true, other: "He picked them himself." };
  take.sound = { volume: 0.72, rate: 1.1, start: 0.12 };
  take.performance = {
    id: crypto.randomUUID(),
    voice: take.voice,
    text: original,
    seconds: 3.47,
  };
  const result = perform(input, [correct(line)]);
  const revised = result.board.lines.find((l) => l.id === line);
  assert.deepEqual(revised, { ...take, text: corrected });
  assert.equal(activePerformance(revised), undefined);
  assert.equal(activePerformance(take), take.performance);
  const restored = perform({ ...input, board: result.board }, [
    correct(line, "pack", "peck"),
  ]);
  assert.deepEqual(restored.board, input.board);
  assert.deepEqual(
    activePerformance(restored.board.lines.find((l) => l.id === line)),
    take.performance,
  );
});

test("only an unambiguous literal replacement can commit, including in a batch", () => {
  const { input, line } = paused();
  const take = input.board.lines.find((l) => l.id === line);
  take.text = "Go, go, go!";
  const run = (...calls) => perform(input, calls);
  for (const [find, replacement] of [
    ["go", "stop"],
    ["gone", "back"],
    ["", "hey"],
    ["Go", "a".repeat(121)],
    [take.text, ""],
  ]) {
    const result = run(correct(line, find, replacement));
    assert.equal(result.review, true);
    assert.deepEqual(result.changed, []);
    assert.equal(result.board, input.board);
  }
  assert.match(run(correct(line, "go", "stop")).report, /more than once/);
  const failed = run(correct(line, "Go", "Wait"), correct(line, "go", "run"));
  assert.equal(failed.board, input.board);
  assert.deepEqual(failed.changed, []);
  const words = (...calls) =>
    run(...calls).board.lines.find((l) => l.id === line).text;
  assert.equal(words(correct(line, "go!", "$&!")), "Go, go, $&!");
  assert.equal(
    words(correct(line, "go!", "stop!"), correct(line, "go", "run")),
    "Go, run, stop!",
  );
  assert.equal(run(correct(line, "Go", "Go")).unchanged, true);
  take.text = original;
  assert.equal(
    words(correct(line, "pickled", "")),
    "Peter Piper picked a peck of peppers.",
  );
});

test("a picture still cannot rewrite a read shared with another shot", () => {
  const board = campaign().film.board;
  board.shots[1].line = board.shots[0].line = "line1";
  const input = {
    board,
    marks: [{ kind: "group", through: ["shot1"], playback: true }],
    playhead: { id: "board", seconds: 0.1, speaking: false },
    speech: [{ text: "Change this line." }],
  };
  const result = perform(input, [
    correct("line1", board.lines[0].text, "New text."),
  ]);
  assert.equal(result.review, true);
  assert.match(result.report, /also plays/);
  assert.equal(result.board, board);
});
