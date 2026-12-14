import test from "node:test";
import assert from "node:assert/strict";
import {
  addedWork,
  arrivalDuration,
  confirmationTime,
  editArrival,
  shortRequest,
  stageFor,
  updateLine,
} from "../src/turnProgress.ts";
import { createHistoryLog } from "../src/historyLog.ts";

test("a saved check stays readable through the camera move and the full wave", () => {
  const single = confirmationTime("applied", false);
  const queued = confirmationTime("applied", true);
  assert.ok(queued > arrivalDuration + 500);
  assert.ok(single >= 5500 && single > queued);
  assert.equal(confirmationTime("clarifying", false), undefined);
  assert.equal(confirmationTime("failed", false), undefined);
  assert.ok(confirmationTime("answered", true) < queued);
});

test("a check needs a saved transaction, even if a reply claims success", () => {
  assert.equal(
    stageFor({ status: "applied", transaction: "change-1" }),
    "applied",
  );
  assert.equal(stageFor({ status: "applied" }), "answered");
  for (const status of ["answered", "failed", "clarifying", "undone", "draft"])
    assert.equal(stageFor({ status, transaction: "change-1" }), status);
});

test("summaries keep negation, order, names and measurements", () => {
  assert.equal(
    shortRequest("Hey, could you please trim the intro\n to 1.5s?"),
    "Trim the intro to 1.5s?",
  );
  assert.equal(
    shortRequest("Could you not move the title?"),
    "Could you not move the title?",
  );
  for (const exact of [
    "Don't move the title",
    "Can you?",
    "Please",
    "Only join A → B",
    "再慢一点。",
    "Keep “hey, can you” intact.",
  ])
    assert.equal(shortRequest(exact), exact);
});

test("show a concrete change when there is one and the actual answer otherwise", () => {
  const pending = { id: 1, request: "Could you move this?" };
  assert.equal(updateLine(pending), "Working…");
  const outcome = {
    reply: "Done.",
    status: "applied",
    transaction: "change-2",
    actions: ["Moved the title", "Set size to 32%"],
  };
  const line = (data) =>
    updateLine({ ...pending, outcome: { ...outcome, ...data } });
  assert.equal(line({}), "Moved the title · +1");
  assert.equal(line({ actions: [] }), "Done.");
  assert.equal(
    line({ status: "answered", reply: "The clip lasts 5 seconds." }),
    "The clip lasts 5 seconds.",
  );
  assert.equal(
    line({ status: "clarifying", reply: "Which hand?" }),
    "Which hand?",
  );
  assert.match(line({ status: "failed" }), /Couldn’t apply/);
  assert.match(line({ status: "undone" }), /undone/);
});

test("only surviving outputs shine, even when other cards supplied the context", () => {
  const entry = {
    transaction: "saved-1",
    status: "applied",
    targets: [
      { id: "reference", roles: ["pointed", "selected"] },
      { id: "timeline", roles: ["pointed", "changed"] },
      { id: "new", roles: ["created"] },
      { id: "deleted", roles: ["changed"], missing: true },
    ],
  };
  assert.deepEqual(editArrival(entry, 830), {
    transaction: "saved-1",
    at: 830,
    targets: ["timeline", "new"],
    added: ["new"],
  });
  for (const status of ["clarifying", "answered", "failed", "undone", "draft"])
    assert.equal(editArrival({ ...entry, status }, 830), undefined);
  assert.equal(
    editArrival({ ...entry, transaction: undefined }, 830),
    undefined,
  );
});

test("a new layer or clip brings its host into view, a subsequent adjustment leaves the camera alone", () => {
  const board = {
    title: "Dinner",
    shots: [],
    lines: [],
    cuts: [],
    assets: [
      { id: "asset1", ref: "a", name: "The long table", cover: 0, count: 1 },
    ],
  };
  const log = createHistoryLog({ singleSurface: true });
  for (const [extra, add] of [
    [{}, true],
    [{ layers: ["graphic1"], edits: [{ source: "shot2" }] }, true],
    [
      {
        layers: ["graphic1"],
        edits: [{ target: "graphic1", settings: { size: 60 } }],
      },
      false,
    ],
  ]) {
    log.record("home", board, {
      text: "Use this over the film",
      reply: "Done",
      after: board,
      changed: ["asset1"],
      transaction: "saved",
      assembly: { destination: "asset1", names: ["Close up"], ...extra },
    });
    const entry = log.entries.at(-1);
    assert.equal(addedWork(entry), add);
    assert.deepEqual(editArrival(entry, 12).added, add ? ["asset1"] : []);
  }
});
