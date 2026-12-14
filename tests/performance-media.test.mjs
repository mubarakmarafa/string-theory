import assert from "node:assert/strict";
import { test } from "node:test";
import { createHistoryLog, historyPayload } from "../src/historyLog.ts";
import {
  discardPerformance,
  linePeaks,
  performanceAudio,
  stagePerformance,
} from "../src/performanceAudio.ts";
import { prepareReviewMix, reviewPlan } from "../src/reviewMedia.ts";
import { activePerformance } from "../src/sources.mjs";
import { placementProblem, preparedSeconds } from "../src/timing.mjs";
import { tracksFor } from "../src/trackGeometry.ts";
import { starter } from "../src/workspace.ts";

// A marker gives each take a different duration and location of its peak.
// Only the audio decoder is substituted during the comparison.
function recorder(t) {
  globalThis.OfflineAudioContext = class {
    async decodeAudioData(data) {
      const seconds = new Uint8Array(data)[0];
      const samples = new Float32Array(620);
      samples[seconds * 10] = seconds / 20;
      return { duration: seconds || 1, getChannelData: () => samples };
    }
  };
  t.after(() => delete globalThis.OfflineAudioContext);
  return (line, marker) =>
    stagePerformance(new Blob([Uint8Array.of(marker)]), line);
}

test("the same words and cast can carry independent readings through a comparison", async (t) => {
  const record = recorder(t);
  const line = starter().a1.board.lines[0];
  const original = linePeaks(line);
  const a = { ...line, performance: await record(line, 2) };
  const b = { ...line, performance: await record(line, 4) };
  assert.notEqual(a.performance.id, b.performance.id);
  assert.equal(linePeaks(a).length, original.length);
  assert.notDeepEqual(linePeaks(a), linePeaks(b));
  assert.deepEqual([line, a, b].map(preparedSeconds), [3.901, 2, 4]);
  for (const change of [{ text: "A different line." }, { voice: 1 }])
    assert.equal(activePerformance({ ...a, ...change }), undefined);
  assert.deepEqual(
    linePeaks({ ...a, performance: { ...a.performance, off: true } }),
    original,
  );
  discardPerformance(a.performance);
  assert.equal(linePeaks(a), undefined);
  await assert.rejects(performanceAudio(a.performance), /unavailable/);
  assert.equal((await performanceAudio(b.performance)).duration, 4);
  discardPerformance(b.performance);
  await assert.rejects(record(line, 0), /silent/);
  await assert.rejects(record(line, 32), /30 seconds/);
});

test("timing checks and the timeline use the performed duration and edited trim", async (t) => {
  const { board } = starter().a1;
  const line = board.lines[0];
  line.performance = await recorder(t)(line, 9);
  assert.match(placementProblem(board, [line.id]), /needs 9s/);
  line.sound = { start: 0.25, rate: 1.25 };
  assert.equal(placementProblem(board, [line.id]), undefined);
  assert.equal(preparedSeconds(line), 7);
  const strip = tracksFor(board, true)
    .rows.flatMap((row) => row.strips)
    .find((s) => s.id === line.id);
  assert.equal(strip.end - strip.start, 7);
  const log = createHistoryLog();
  const entry = log.record("edit", board, { selected: [line.id] });
  assert.equal(log.entries[0].targets[0].take, line.performance.id);
  const prompt = historyPayload(log.entries, {
    entry,
    part: "target",
    target: 0,
  });
  assert.ok(!JSON.stringify(prompt).includes(line.performance.id));
  discardPerformance(line.performance);
});

test("a review uses each exact performance ahead of prepared or synthesized speech", async (t) => {
  const { board } = starter().a1;
  const record = recorder(t);
  for (const row of board.sections) row.items = row.items.slice(0, 2);
  const [a, b] = board.lines;
  b.text = a.text;
  a.performance = await record(a, 2);
  b.performance = await record(b, 4);
  b.sound = { start: 0.25, volume: 0.5 };
  const plan = reviewPlan(board);
  const scheduled = [];
  const clock = {
    currentTime: 0,
    resume() {},
    decodeAudioData: (data) => ({ id: new Uint8Array(data)[0] }),
    createGain: () => ({ connect() {}, gain: {} }),
    createBufferSource: () => ({
      connect(gain) {
        this.gain = gain;
        return gain;
      },
      start(time, offset) {
        this.startAt = [time, offset];
      },
      stop(end) {
        scheduled.push([
          this.buffer.id,
          ...this.startAt,
          end,
          this.gain.gain.value,
        ]);
      },
    }),
  };
  t.mock.method(globalThis, "fetch", () => assert.fail("Unexpected download"));
  const mix = () =>
    prepareReviewMix(
      plan,
      new AbortController().signal,
      new Map(),
      () => assert.fail("Unexpected lookup by script"),
      { clock, destination: {} },
    );
  (await mix())();
  assert.deepEqual(scheduled, [
    [2, 0, 0, 2, 1],
    [4, 8, 0.25, 11.75, 0.5],
  ]);
  discardPerformance(a.performance);
  await assert.rejects(mix(), /unavailable/);
  discardPerformance(b.performance);
});
