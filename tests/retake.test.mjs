import assert from "node:assert/strict";
import test from "node:test";
import { workingDay } from "../src/campaign.ts";
import { createHistoryLog } from "../src/historyLog.ts";
import { audition, withPerformance } from "../src/retake.ts";
import { initialSurface } from "../src/surface.ts";

const scene = () => initialSurface(workingDay()).home.board;
const take = ({ text, voice }, seconds = 2) => ({
  id: crypto.randomUUID(),
  text,
  voice,
  seconds,
});

test("comparison changes only the chosen occurrence, with the same start, cast and mix", () => {
  const board = scene();
  const line = board.lines[1];
  line.sound = { start: 0.25, rate: 1.25, volume: 0.7 };
  const next = withPerformance(board, line, take(line, 2.75));
  assert.equal(line.performance, undefined);
  assert.equal(next.lines[0], board.lines[0]);
  assert.deepEqual(next.lines[1].sound, line.sound);
  const before = audition(board, line.id);
  const after = audition(next, line.id);
  assert.equal(before.cue.from, after.cue.from);
  assert.deepEqual(after.cue, { from: 3.35, until: 6.2 });
  assert.equal(after.seconds, 2);
  assert.equal(after.problem, undefined);
  assert.equal(audition(board, "line3").cue, undefined);
  line.sound.volume = 0;
  assert.equal(audition(board, line.id).cue, undefined);
});

test("a long reading can be heard alone without cutting into the next line", () => {
  const board = scene();
  const line = board.lines[0];
  const next = withPerformance(board, line, take(line, 3.26));
  const read = audition(next, line.id);
  assert.equal(read.room, 3.25);
  assert.equal(read.cue, undefined);
  assert.match(read.problem, /needs 3.26s/);
  assert.equal(audition(board, line.id).cue.until, 3.75);
  next.lines[0].sound = { start: 3.3 };
  assert.match(audition(next, line.id).problem, /trim/);
});

test("a stale response cannot overwrite a newer reading, cast or script", () => {
  const board = scene();
  const line = board.lines[1];
  const read = take(line);
  for (const change of [{ voice: 2 }, { text: "Something new." }])
    assert.throws(
      () => withPerformance(board, line, { ...read, ...change }),
      /voice or script/,
    );
  assert.throws(
    () => withPerformance(withPerformance(board, line, take(line)), line, read),
    /changed/,
  );
});

test("Keep updates one log entry and preserves the original words and pointing", () => {
  const board = scene();
  const line = board.lines[1];
  const log = createHistoryLog();
  const id = log.record("home", board, {
    text: "Let me do this one.",
    selected: [line.id],
    reply: "Ready for your take.",
    status: "draft",
  });
  const reply = "Kept your performance.";
  log.promote(id, {
    board,
    after: withPerformance(board, line, take(line)),
    changed: [line.id],
    reply,
    transaction: "keep",
  });
  assert.equal(log.entries.length, 1);
  const [entry] = log.entries;
  assert.equal(entry.status, "applied");
  assert.equal(entry.request, "Let me do this one.");
  assert.equal(entry.reply, reply);
  assert.equal(entry.lines.find((l) => l.part === "reply").text, reply);
  assert.deepEqual(entry.targets[0].roles, ["selected", "changed"]);
  assert.match(JSON.stringify(entry.actions), /retake/);
  log.setUndone("keep", true);
  assert.equal(log.entries[0].status, "undone");
});
