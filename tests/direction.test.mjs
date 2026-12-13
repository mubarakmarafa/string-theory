import test from "node:test";
import assert from "node:assert/strict";
import { direct } from "../server/agent.mjs";
import { starter } from "../src/workspace.ts";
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
