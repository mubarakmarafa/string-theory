import test from "node:test";
import assert from "node:assert/strict";
import {
  editArrival,
  shortRequest,
  stageFor,
  updateLine,
} from "../src/turnProgress.ts";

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
  });
  for (const status of ["clarifying", "answered", "failed", "undone", "draft"])
    assert.equal(editArrival({ ...entry, status }, 830), undefined);
  assert.equal(
    editArrival({ ...entry, transaction: undefined }, 830),
    undefined,
  );
});
