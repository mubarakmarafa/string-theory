import test from "node:test";
import assert from "node:assert/strict";
import { starter } from "../src/workspace.ts";
import { createHistoryLog, historyPayload } from "../src/historyLog.ts";
import { validScene } from "../server/scene.mjs";
import { direct, perform } from "../server/agent.mjs";
import { referencedPlan } from "../server/history.mjs";
import { reference, guide } from "../server/guide.mjs";
import { dialogue } from "../src/direction.mjs";

const board = starter().a1.board;
function plan() {
  const log = createHistoryLog();
  const entry = log.record("a1", board, {
    selected: ["shot2"],
    speech: [
      {
        text: "Think a little warmer here.",
        start: 20,
        end: 50,
        replies: [{ after: "Think", text: "How about amber?" }],
        focus: [{ id: "shot2", at: 25, words: "here" }],
      },
    ],
    reply: "Added some warmth.",
    status: "applied",
    changed: ["shot2"],
    playhead: { id: "shot2", seconds: 1.25 },
  });
  return {
    board,
    previous: { request: "unrelated" },
    speech: [{ text: "Make that a little cooler.", focus: [] }],
    marks: [],
    history: historyPayload(log.entries, { entry, part: "target", target: 0 }),
  };
}
test("a picked thumbnail has the same scope as a present selection", () => {
  const input = plan();
  assert.equal(validScene(input), true);
  const action = referencedPlan(input);
  assert.equal(action.previous, undefined);
  assert.deepEqual(action.marks[0].through, ["shot2"]);
  assert.equal(input.marks.length, 0);
  const grade = (shot) => ({
    name: "grade",
    args: { shot, name: "Cool", controls: [{ key: "warmth", value: -5 }] },
  });
  assert.deepEqual(perform(action, [grade("shot2")]).changed, ["shot2"]);
  assert.ok(perform(action, [grade("shot3")]).review);
  const fresh = referencedPlan({
    ...input,
    marks: [{ kind: "group", through: ["shot3"] }],
  });
  assert.deepEqual(perform(fresh, [grade("shot3")]).changed, ["shot3"]);
  assert.ok(perform(fresh, [grade("shot2")]).review);
});
test("words can be quoted without making a fresh selection or replacing the current frame", () => {
  const input = plan();
  input.history.part = "live";
  input.history.quote = "How about amber?";
  delete input.history.pointed;
  const action = referencedPlan(input);
  const view = reference(action, {});
  assert.equal(view.history.quote, "How about amber?");
  assert.equal(view.selection, undefined);
  assert.equal(view.frame, undefined);
  assert.equal(view.history.frame.seconds, 1.25);
  assert.match(guide(action, []), /Fresh marks/);
  assert.match(dialogue({ history: view.history }), /How about amber/);
  assert.doesNotMatch(dialogue({}), /How about amber/);
});
test("a reference cannot run on its own or silently address a missing card", async (t) => {
  t.mock.method(globalThis, "fetch", () => assert.fail("no model call"));
  const input = plan();
  const silent = await direct(
    {
      ...input,
      speech: [],
      marks: [
        {
          kind: "link",
          from: "shot2",
          to: "line1",
          through: ["shot2", "line1"],
        },
      ],
    },
    "test",
  );
  assert.deepEqual(silent.changed, []);
  assert.equal(silent.review, true);
  input.history.targets[0].missing = true;
  delete input.history.targets[0].id;
  assert.equal(validScene(input), true);
  const gone = await direct(input, "test");
  assert.equal(gone.review, true);
  assert.deepEqual(gone.changed, []);
});
test("reject foreign IDs, out of range indices, unexpected payloads and unbounded excerpts", () => {
  for (const edit of [
    (h) => (h.targets[0].id = "shot99"),
    (h) => (h.targets[0].missing = true),
    (h) => (h.targets[0].image = "raw"),
    (h) => h.targets[0].roles.push("other"),
    (h) => (h.pointed = 24),
    (h) => (h.request = "x".repeat(2001)),
    (h) => (h.frame.target = 4),
    (h) => (h.visits[0].target = -1),
    (h) => (h.replies[0].text = "x".repeat(241)),
    (h) => (h.targets = Array(25).fill(h.targets[0])),
    (h) => (h.extra = {}),
    (h) => (h.source = "outside"),
  ]) {
    const input = plan();
    edit(input.history);
    assert.equal(validScene(input), false, String(edit));
  }
  assert.equal(validScene({ ...plan(), inspector: "shot2" }), false);
  assert.equal(validScene({ ...plan(), brief: true }), false);
});
