import assert from "node:assert/strict";
import test from "node:test";
import { direct } from "../server/agent.mjs";
import { validScene } from "../server/scene.mjs";
import { campaign, workingDay } from "../src/campaign.ts";
import { dialogue } from "../src/direction.mjs";
import { readBoard } from "../src/grounding.mjs";
import { place } from "../src/sections.ts";
import { initialSurface, saveSurface } from "../src/surface.ts";
import { snapshot } from "../src/workPlan.ts";

const mark = (id, kind = "hover") => ({ kind, through: [id] });
const request = (...marks) => ({
  board: campaign().film.board,
  marks,
  speech: [{ text: "Let me do this one." }],
});
const retake = (target) => ["perform_take", { target }];
const help = ["report", { purpose: "answer", message: "Choose Retake." }];

function director(t) {
  let sent, response;
  t.mock.method(globalThis, "fetch", async (_, { body }) => {
    assert.equal(sent, undefined, "one decision and no media request");
    sent = JSON.parse(body);
    return Response.json({
      status: "completed",
      output: response.map(([name, args]) => ({
        type: "function_call",
        name,
        arguments: JSON.stringify(args),
      })),
    });
  });
  return async (input, ...calls) => {
    sent = undefined;
    response = calls;
    const result = await direct(input, "test");
    const tool = sent.tools.find((t) => t.name === "perform_take");
    return { result, sent, choices: tool?.parameters.properties.target.enum };
  };
}

test("pointing hands a line to the performer without editing it or sending the direction as audio", async (t) => {
  const run = director(t);
  const input = request(mark("line3"));
  const before = structuredClone(input);
  const { result, choices, sent } = await run(input, retake("line3"));
  assert.deepEqual(choices, ["line3"]);
  assert.deepEqual(input, before);
  assert.equal(result.board, input.board);
  assert.deepEqual(result.changed, []);
  assert.deepEqual(result.performance, { target: "line3" });
  assert.equal(result.answer, true);
  assert.match(result.report, /Mina · Sunday/);
  for (const guidance of [sent.instructions, dialogue(readBoard(input.board))])
    assert.match(guidance, /Retake.*Recording.*Escape cancels/);
});

test("a selection wins over a visit, a name can stand alone, and one picture can identify a read", async (t) => {
  const run = director(t);
  const picked = request(mark("line2", "point"), mark("line3"));
  assert.deepEqual((await run(picked, retake("line2"))).choices, ["line2"]);
  const named = request();
  named.speech[0].text = "I want to perform Mina’s Sunday line.";
  assert.equal(
    (await run(named, retake("line3"))).result.performance.target,
    "line3",
  );
  const shot = request(mark("shot1"));
  assert.deepEqual((await run(shot, retake("line1"))).choices, ["line1"]);
  shot.board.shots[1].line = "line1";
  assert.equal((await run(shot, help)).choices, undefined);
  const ambiguous = request(mark("shot1"), mark("shot2"));
  assert.equal((await run(ambiguous, help)).choices, undefined);
});

test("saying the shared name keeps the take on the exact voice card under the pointer", async (t) => {
  const run = director(t);
  const start = initialSurface(workingDay());
  const pages = saveSurface(
    start,
    place(start.home, ["line3"], { kind: "voice", index: 2 }),
  );
  const [instance, source] = Object.entries(pages.home.board.instances)[0];
  for (const id of [source, instance]) {
    const input = snapshot(
      pages,
      true,
      {
        speech: [{ text: "Let me perform Mina · Sunday." }],
        marks: [mark(id)],
        canUndo: true,
      },
      { x: 0, y: 0, zoom: 1 },
    );
    assert.ok(validScene(input));
    const { result, choices } = await run(input, retake(id));
    assert.deepEqual(choices, [id]);
    assert.equal(result.performance.target, id);
  }
});

test("a retake cannot escape its line, recast it, or start as part of a batch", async (t) => {
  const run = director(t);
  const input = request(mark("line3"));
  const cast = ["cast", { line: "line3", voice: "Leo" }];
  for (const calls of [
    [retake("line4")],
    [["perform_take", { target: "line3", voice: 2 }]],
    [retake("line3"), cast],
    [cast, retake("line3")],
  ]) {
    const { result } = await run(input, ...calls);
    assert.equal(result.review, true);
    assert.equal(result.performance, undefined);
    assert.equal(result.board, input.board);
    assert.deepEqual(result.changed, []);
  }
  input.speech[0].text = "Use Leo for this.";
  const { result } = await run(input, cast);
  assert.equal(result.performance, undefined);
  assert.equal(result.board.lines[2].voice, 1);
});

test("how-to answers stay answers and a retake never appears in an inspector, brief or staged step", async (t) => {
  const run = director(t);
  const input = request(mark("line3"));
  input.speech[0].text = "How do I record a performance?";
  const { result } = await run(input, help);
  assert.equal(result.answer, true);
  assert.equal(result.performance, undefined);
  for (const context of [
    { inspector: "line3" },
    { brief: true },
    { step: { instruction: "Change the read.", finished: [] } },
  ])
    assert.equal(
      (await run({ ...input, ...context }, help)).choices,
      undefined,
    );
});

test("only an active take's timing and performed status reach the model", async (t) => {
  const run = director(t);
  const input = request(mark("line3"));
  const line = input.board.lines[2];
  const saved = {
    id: crypto.randomUUID(),
    text: line.text,
    voice: line.voice,
    seconds: 3.84,
  };
  line.performance = saved;
  assert.ok(validScene(input));
  const { sent } = await run(input, help);
  const context = JSON.parse(sent.input).board.lines[2];
  assert.equal(context.performed, true);
  assert.equal(context.readSeconds, 3.84);
  assert.ok(!sent.input.includes(saved.id));
  for (const change of [{ off: true }, { text: "Other words" }, { voice: 2 }]) {
    line.performance = { ...saved, ...change };
    assert.ok(validScene(input));
    const read = readBoard(input.board).lines[2];
    assert.equal(read.performed, undefined);
    assert.notEqual(read.readSeconds, saved.seconds);
  }
  for (const change of [
    { id: "blob:private" },
    { seconds: 0 },
    { seconds: 31.1 },
    { seconds: NaN },
    { voice: 4 },
    { text: "x".repeat(121) },
    { off: 1 },
    { data: "recording" },
  ]) {
    line.performance = { ...saved, ...change };
    assert.equal(validScene(input), false);
  }
});
