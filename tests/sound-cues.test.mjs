import assert from "node:assert/strict";
import test from "node:test";
import { mixMusic, musicTool } from "../server/media.mjs";
import { composition, soloMusic } from "../src/composition.ts";
import { validMix } from "../src/mixSpec.mjs";
import peaks from "../src/music-peaks.json" with { type: "json" };
import { prepareScore } from "../src/scoreAudio.ts";
import { program } from "../src/timing.mjs";
import { isEffect, trackLength, trackNames } from "../src/tracks.mjs";

const card = (track, at) => ({
  id: "music" + (track + 1),
  name: trackNames[track],
  track,
  volume: 0.5,
  ...(at !== undefined && { at }),
});
function scene(music, duration = 0) {
  const shots = [];
  for (let left = duration; left > 0; left -= 8)
    shots.push({
      id: "shot" + (shots.length + 1),
      image: 0,
      duration: Math.min(left, 8),
      sourceMuted: true,
    });
  return {
    shots,
    music,
    lines: [],
    cuts: [],
    sections: [
      { kind: "shots", items: shots.map((s) => s.id) },
      { kind: "music", items: music.map((m) => m.id) },
    ],
  };
}
const spans = (plan) =>
  plan.beds.map(({ music, start, end }) => [music.track, start, end]);

test("each recording has its own duration and 50 ms waveform peaks", () => {
  const seconds = [30, 30, 30, 28, 1.36, 0.33, 4.8, 30, 3.495, 3.68, 15];
  assert.equal(trackNames.length, seconds.length);
  assert.equal(peaks.length, seconds.length);
  seconds.forEach((length, i) => {
    assert.equal(trackLength(i), length);
    assert.equal(isEffect(i), [4, 5, 6, 8, 9].includes(i));
    assert.equal(peaks[i].length, Math.ceil(length * 20));
    assert.equal(Math.max(...peaks[i]), 100);
    assert.equal(soloMusic(card(i)).beds[0].file, `/music-${i}.mp3`);
  });
});

test("cues overlap the picture and score once, without taking playlist slots", () => {
  const board = scene(
    [card(2), card(6, 2), card(3), card(5, 2), card(4, 5.5)],
    6,
  );
  board.shots[0].sourceMuted = false;
  const plan = composition(board);
  const camera = plan.beds.pop();
  assert.equal(camera.file, "/clip-0.webm");
  assert.deepEqual(spans(plan), [
    [2, 0, 3],
    [3, 3, 6],
    [6, 2, 6],
    [5, 2, 2.33],
    [4, 5.5, 6],
  ]);
  assert.deepEqual(spans(composition(scene([card(5, 6)], 6))), []);
  assert.deepEqual(spans(composition(scene([card(3), card(4, 8)], 60))), [
    [3, 0, 28],
    [3, 28, 56],
    [3, 56, 60],
    [4, 8, 9.36],
  ]);
});

test("mixed-length beds share short edits and loop only after the full playlist", () => {
  const score = [card(2), card(3)];
  assert.deepEqual(spans(composition(scene(score, 57))), [
    [2, 0, 29],
    [3, 29, 57],
  ]);
  assert.deepEqual(spans(composition(scene(score, 65))), [
    [2, 0, 30],
    [3, 30, 58],
    [2, 58, 65],
  ]);
  assert.equal(program(scene(score)).duration, 58);
});

test("audio-only edits include the last cue tail and isolated cues always start at zero", () => {
  const cue = card(4, 30);
  assert.equal(program(scene([card(3), card(5, 2)])).duration, 28);
  assert.equal(program(scene([card(3), cue, card(5, 2)])).duration, 31.36);
  assert.equal(program(scene([card(5), card(6, 2)])).duration, 6.8);
  assert.deepEqual(spans(composition(scene([card(5, -1)]))), [[5, 0, 0.33]]);
  assert.deepEqual(spans(composition(scene([card(5, 700)]))), [
    [5, 600, 600.33],
  ]);
  assert.equal(soloMusic(cue).duration, 1.36);
  assert.deepEqual(spans(soloMusic(cue)), [[4, 0, 1.36]]);
  assert.equal(cue.at, 30);
});

test("each use of a linked composition has its own local cue and end boundary", () => {
  const child = scene([card(6, 1)], 3);
  const parent = scene([card(6, 2)], 2);
  parent.assets = [
    { id: "asset1", ref: "part" },
    { id: "asset2", ref: "part" },
  ];
  parent.sections[0].items.push("asset1", "asset2");
  const plan = composition(parent, () => child);
  assert.equal(plan.duration, 8);
  assert.deepEqual(spans(plan), [
    [6, 2, 6.8],
    [6, 3, 5],
    [6, 6, 8],
  ]);
  assert.deepEqual(
    plan.beds.map((b) => b.scope),
    [undefined, "part", "part"],
  );
});

test("setting a cue time places it once, while level alone leaves a loose card loose", () => {
  const cue = card(4, 1);
  const board = scene([card(2)], 6);
  board.music.push(cue);
  const apply = (source, fields) =>
    mixMusic({ board: source, marks: [] }, { target: cue.id, ...fields });
  const before = structuredClone(board);
  assert.deepEqual(musicTool.function.parameters.properties.at.type, [
    "number",
    "null",
  ]);
  const loose = apply(board, { volume: 0.25, at: null });
  assert.deepEqual(spans(composition(loose.board)), [[2, 0, 6]]);
  const placed = apply(loose.board, { at: 1 });
  assert.deepEqual(placed.changed, [cue.id]);
  assert.deepEqual(spans(composition(placed.board)), [
    [2, 0, 6],
    [4, 1, 1 + 1.36],
  ]);
  const moved = apply(placed.board, { at: 4.25, volume: 0.7 });
  assert.deepEqual(moved.board.sections[1].items, ["music3", cue.id]);
  assert.deepEqual(moved.board.music[1], { ...cue, at: 4.25, volume: 0.7 });
  assert.deepEqual(apply(moved.board, { at: 4.25 }).changed, []);
  assert.deepEqual(board, before);
  const empty = { ...board, sections: [] };
  assert.deepEqual(apply(empty, { at: 0 }).board.sections[0].items, [cue.id]);
  assert.deepEqual(
    apply({ ...empty, workspace: true }, { at: 0 }).board.sections,
    [],
  );
});

test("cue settings are bounded and music controls stay scoped to beds", () => {
  const cue = card(5),
    bed = card(2);
  const board = scene([cue, bed]);
  const mix = (fields) =>
    mixMusic({ board, marks: [] }, { target: cue.id, ...fields });
  assert.equal(validMix(cue), true);
  assert.equal(validMix({ ...cue, at: 600 }), true);
  assert.equal(validMix({ ...cue, at: 601 }), false);
  assert.equal(validMix({ ...bed, at: 2 }), false);
  assert.equal(mix({ at: -2 }).board.music[0].at, 0);
  assert.equal(mix({ at: 700 }).board.music[0].at, 600);
  for (const fields of [
    { at: NaN },
    { volume: 2 },
    { depth: 9 },
    { lines: [] },
    { fadeIn: 1 },
    { target: bed.id, at: 0 },
  ])
    assert.equal(mix(fields).review, true);
});

test("Web Audio seeks inside a cue, skips expired cues and mixes only local gains", async (t) => {
  const sources = [];
  const fetch = t.mock.method(
    globalThis,
    "fetch",
    async (file) => new Response(file),
  );
  globalThis.AudioContext = class {
    currentTime = 10;
    resume() {}
    close() {}
    decodeAudioData(data) {
      return new TextDecoder().decode(data);
    }
    createBufferSource() {
      const source = {
        connect(node) {
          this.gain = node.gain;
        },
        start(time, offset) {
          this.startAt = [time, offset];
        },
        stop(time) {
          this.end = time;
        },
      };
      sources.push(source);
      return source;
    }
    createGain() {
      return {
        connect() {},
        gain: {
          value: 1,
          points: [],
          cancelScheduledValues() {
            this.points = [];
          },
          setValueAtTime(...point) {
            this.points.push(point);
          },
          linearRampToValueAtTime(...point) {
            this.points.push(point);
          },
        },
      };
    }
  };
  const controller = new AbortController();
  t.after(() => {
    controller.abort();
    delete globalThis.AudioContext;
  });
  const parent = scene([card(2), card(4, 2), card(5), card(6, 4)], 4);
  parent.assets = [{ id: "asset1", ref: "part" }];
  parent.sections[0].items.push("asset1");
  const plan = composition(parent, () => scene([card(4)], 2));
  const play = await prepareScore(plan.beds, controller.signal, new Map());
  const mix = play([], 2.5);
  assert.equal(fetch.mock.callCount(), 4);
  assert.deepEqual(
    sources.map((s) => [s.buffer, ...s.startAt]),
    [
      ["/music-2.mp3", 10, 2.5],
      ["/music-4.mp3", 10, 0.5],
      ["/music-6.mp3", 11.5, 0],
      ["/music-4.mp3", 11.5, 0],
    ],
  );
  const [, active, future, child] = sources;
  assert.equal(future.end, 13.5);
  assert.deepEqual(active.gain.points[0], [0.5, 10]);
  mix.update({ ...card(4, 2), volume: 0.25 });
  mix.update({ ...card(6, 4), volume: 0 });
  assert.deepEqual(active.gain.points[1], [0.25, 10.012]);
  assert.deepEqual(future.gain.points[0], [0, 11.5]);
  assert.deepEqual(child.gain.points[0], [0.5, 11.5]);
});
