import test from "node:test";
import assert from "node:assert/strict";
import { direct } from "../server/agent.mjs";
import { starter } from "../src/workspace.ts";
import { dialogue, rememberScene, inspectorView } from "../src/direction.mjs";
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
  assert.ok(live.includes("no editing tools"));
});
