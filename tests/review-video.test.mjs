import test from "node:test";
import assert from "node:assert/strict";
import { workingDay } from "../src/campaign.ts";
import { starter } from "../src/workspace.ts";
import { mediaBox } from "../src/mediaBox.ts";
import { includeGraphic, graphicAlpha, newGraphic } from "../src/graphics.mjs";
import {
  pictureBox,
  prepareReviewMix,
  reviewPlan,
  reviewSources,
} from "../src/reviewMedia.ts";

const round = (n) => +n.toFixed(4);

test("an inset fits the safe area in either direction and fill ignores inset controls", () => {
  const g = { x: 0, y: 0, size: 100, fit: "inset" };
  const box = (ratio) =>
    Object.values(mediaBox(g, 1280, 720, ratio)).map(round);
  assert.deepEqual(box(16 / 9), [76.8, 43.2, 450.56, 253.44]);
  g.x = g.y = 100;
  assert.deepEqual(box(0.5), [1076.48, 423.36, 126.72, 253.44]);
  g.fit = "fill";
  assert.deepEqual(box(0.5), [0, 0, 1280, 720]);
});

// Keep the real composition and score scheduler. Substitute a clock that logs
// where each decoded recording goes, its in-point and its gain automation.
function recording(
  t,
  board,
  lookup = () => assert.fail("Unexpected voice lookup"),
) {
  const controller = new AbortController();
  const clips = new Map();
  t.after(() => {
    controller.abort();
    for (const url of clips.values()) URL.revokeObjectURL(url);
  });
  const files = [],
    sources = [];
  t.mock.method(globalThis, "fetch", async (file, { signal }) => {
    signal.throwIfAborted();
    assert.match(file, /^\/(music-\d+\.mp3|clip-\d+\.webm|take-\d+-\d+\.mp3)$/);
    files.push(file);
    return new Response(file);
  });
  const destination = {};
  const clock = {
    currentTime: 10,
    resume() {},
    decodeAudioData(data) {
      return {
        file: new TextDecoder().decode(data),
        duration: 1.8,
        numberOfChannels: 1,
        length: 1800,
        sampleRate: 1000,
        getChannelData: () => new Float32Array(1800).fill(1, 200, 1200),
      };
    },
    createBuffer(channels, length, sampleRate) {
      const samples = new Float32Array(length);
      return {
        file: "paced",
        length,
        sampleRate,
        numberOfChannels: channels,
        getChannelData: () => samples,
      };
    },
    createGain() {
      const points = [];
      const add = (value, when) => points.push([value, when]);
      return {
        gain: { points, setValueAtTime: add, linearRampToValueAtTime: add },
        connect(output) {
          this.output = output;
          return output;
        },
      };
    },
    createBufferSource() {
      const source = {
        playbackRate: {},
        connect(gain) {
          return (this.gain = gain);
        },
        start(time, offset) {
          this.startAt = [time, offset];
        },
        stop(time) {
          this.stopAt = time;
        },
      };
      sources.push(source);
      return source;
    },
  };
  const plan = reviewPlan(board);
  const ready = prepareReviewMix(plan, controller.signal, clips, lookup, {
    clock,
    destination,
  });
  return { files, sources, clock, destination, controller, ready, plan, clips };
}

test("the 13-second composition mixes both reads, piano and timed cues without loose cards", async (t) => {
  const { board } = workingDay().film;
  const { ready, sources, clock, destination, plan } = recording(t, board);
  assert.deepEqual([plan.width, plan.height, plan.duration], [1280, 720, 13]);
  assert.deepEqual(
    plan.pictures.map((p) => p.shot.image),
    [15, 6, 16, 8],
  );
  assert.deepEqual(plan.layers, []);
  const start = await ready;
  assert.equal(sources.length, 0);
  const time = start();
  assert.equal(time(), 0);
  clock.currentTime += 7.25;
  assert.equal(time(), 7.25);
  assert.deepEqual(
    sources.map((s) => [s.buffer.file, ...s.startAt.map(round)]),
    [
      ["/music-7.mp3", 10, 0],
      ["/music-5.mp3", 14.72, 0],
      ["/music-8.mp3", 16.84, 0],
      ["/take-2-8.mp3", 10.5, 0],
      ["/take-0-9.mp3", 13.75, 0],
    ],
  );
  assert.ok(sources.every((s) => s.gain.output === destination));
  assert.deepEqual(
    sources[0].gain.gain.points.slice(-2).map((p) => p.map(round)),
    [
      [0.23, 22.55],
      [0, 23],
    ],
  );
});

test("a 30-second voice-only mix uses the recording clock for all four lines", async (t) => {
  const { ready, plan, sources, destination } = recording(
    t,
    starter().a1.board,
  );
  assert.equal(plan.duration, 30);
  assert.equal(plan.beds.length, 0);
  (await ready)();
  assert.deepEqual(
    sources.map((s) => [s.buffer.file, ...s.startAt]),
    [
      ["/take-0-0.mp3", 10, 0],
      ["/take-0-1.mp3", 18, 0],
      ["/take-0-2.mp3", 25, 0],
      ["/take-0-3.mp3", 32, 0],
    ],
  );
  assert.ok(sources.every((s) => s.gain.output === destination));
  assert.equal(sources[0].stopAt, 10 + 3.901);
});

test("frames retain their crop, layer placement, order and fades", () => {
  const { board } = workingDay().film;
  const placed = includeGraphic(includeGraphic(board, "graphic2"), "graphic1");
  const crop = { x: 25, y: 100, zoom: 125 };
  const frame = {
    format: "9:16",
    crops: { shot1: crop },
    placements: { graphic1: { x: 12 } },
  };
  const { width, height, pictures, layers } = reviewPlan(
    placed,
    undefined,
    frame,
  );
  assert.deepEqual([width, height], [720, 1280]);
  assert.deepEqual(pictures[0].crop, crop);
  assert.deepEqual(
    layers.map((l) => l.graphic.style),
    ["vignette", "wordmark"],
  );
  assert.equal(layers[1].graphic.x, 12);
  assert.equal(board.graphics[0].x, 93);
  assert.equal(graphicAlpha(layers[1], 10), 0);
  assert.equal(graphicAlpha(layers[1], 12), 1);
  assert.deepEqual(pictureBox(720, 900, 2, crop), [-382.5, -225, 2250, 1125]);
  assert.deepEqual(pictureBox(720, 720, 2), [-360, 0, 1440, 720]);
});

test("a take can run under itself at two different trims without doubling the mix", async (t) => {
  let { board } = workingDay().film;
  const plain = reviewPlan(board);
  const media = [
    { image: 15, trim: 1.25, duration: 1.5 },
    { image: 14, trim: 0, duration: 2 },
  ];
  for (const [over, duration] of [
    [["shot1", "shot3"], 0],
    [["shot1"], 1],
  ]) {
    const g = {
      ...newGraphic(board, over),
      style: "media",
      fit: "inset",
      media,
      duration,
    };
    board.graphics.push(g);
    board = includeGraphic(board, g.id);
  }
  const { ready, plan, files } = recording(t, board);
  await ready;
  assert.deepEqual(plan.beds, plain.beds);
  assert.deepEqual(plan.voices, plain.voices);
  assert.equal(plan.duration, plain.duration);
  assert.ok(files.every((p) => !p.endsWith(".webm")));
  assert.deepEqual(
    plan.layers.map((l) => [l.key, l.start, l.end]),
    [
      ["graphic3", 0, 3.5],
      ["graphic3", 7.25, 10.5],
      ["graphic4", 0, 1],
    ],
  );
  const { all, layers } = reviewSources(plan);
  // Two isolated intervals reuse the same layer. A second simultaneous
  // instance needs a decoder of its own but never reaches its second piece.
  assert.equal(layers.get("graphic3").length, 2);
  assert.equal(layers.get("graphic4").length, 1);
  const takes = all.filter((s) => s.image === 15);
  assert.deepEqual(
    takes.map((s) => s.trim),
    [0, 1.25, 1.25],
  );
  assert.equal(new Set(takes).size, 3);
});

test("an auditioned read keeps its trim, rate and level, and ducks the song", async (t) => {
  const { board } = workingDay().film;
  Object.assign(board.lines[0], {
    text: "A new line",
    sound: { start: 0.3, rate: 1.5, volume: 0.7 },
  });
  board.music[0].duck = { depth: 10, floor: 0, attack: 0.2, release: 0.3 };
  const { ready, files, sources } = recording(t, board, async (text, voice) => {
    assert.deepEqual([text, voice], ["A new line", 2]);
    return new Blob(["cached"]);
  });
  (await ready)();
  assert.equal(files.length, 4);
  const read = sources.find((s) => s.buffer.file === "paced");
  assert.deepEqual(read.startAt, [10.5, 0]);
  assert.equal(read.buffer.length, 1000);
  assert.equal(read.buffer.getChannelData(0)[0], 1);
  assert.equal(read.stopAt, 11.5);
  assert.equal(read.playbackRate.value, undefined);
  assert.equal(read.gain.gain.value, 0.7);
  assert.ok(
    sources[0].gain.gain.points.some(
      ([gain, time]) => gain < 0.1 && time === 10.5,
    ),
  );
});

test("unheard wording stops export before playback, while a muted line needs no take", async (t) => {
  const { board } = starter().a1;
  board.lines[0].text = "No recording yet";
  const { ready, files, sources } = recording(t, board, async () => undefined);
  await assert.rejects(ready, /Preview .*Line 1/);
  assert.equal(sources.length, 0);
  assert.equal(files.length, 3);
  board.lines[0].sound = { volume: 0 };
  assert.equal(reviewPlan(board).voices.length, 3);
});

test("a cancelled export cannot schedule prepared sound or reclaim its caller’s audio clock", async (t) => {
  const { ready, controller, sources } = recording(t, workingDay().feed.board);
  const start = await ready;
  controller.abort();
  assert.throws(start, { name: "AbortError" });
  assert.equal(sources.length, 0);
});

test("a trimmed cut routes the camera crossfade and edge ramps into the file", async (t) => {
  const { board } = workingDay().feed;
  board.cuts = [
    {
      id: "cut1",
      first: "shot1",
      second: "shot2",
      before: 1.5,
      after: 2,
      offset: -0.25,
      fade: 0.5,
      volume: 0.5,
      fadeOut: 0.2,
    },
  ];
  board.sections.find((s) => s.kind === "shots").items = ["cut1"];
  const { ready, sources, destination, clips, plan } = recording(t, board);
  (await ready)();
  assert.deepEqual(
    plan.pictures.map((p) => p.trim),
    [1, 0],
  );
  assert.equal(clips.size, 2);
  assert.deepEqual(
    sources.map((s) => s.startAt),
    [
      [10, 2.5],
      [11, 1],
    ],
  );
  assert.deepEqual(
    sources.map((s) => s.stopAt),
    [11.5, 13.5],
  );
  assert.deepEqual(sources[1].gain.gain.points, [
    [0, 11],
    [0.5, 11.5],
  ]);
  assert.ok(sources.every((s) => s.gain.output.output === destination));
});

test("missing pictures, unresolved links and missing audio support fail explicitly", async () => {
  const { home, a1 } = starter();
  assert.throws(() => reviewPlan(home.board), /Add a shot/);
  home.board.sections = [{ kind: "shots", items: ["asset1"] }];
  assert.throws(() => reviewPlan(home.board), /linked composition/);
  const plan = reviewPlan(home.board, () => a1.board);
  assert.equal(plan.duration, 30);
  home.board.shots.push(a1.board.shots[0]);
  home.board.sections[0].items.push("shot1");
  const onlySound = { ...a1.board, shots: [] };
  assert.throws(() => reviewPlan(home.board, () => onlySound), /no picture/);
  const { signal } = new AbortController();
  await assert.rejects(
    prepareReviewMix(plan, signal, new Map()),
    /include the audio/,
  );
  const silent = reviewPlan({
    shots: [{ id: "shot1", image: 14, duration: 2 }],
    lines: [],
    cuts: [],
  });
  const start = await prepareReviewMix(silent, signal, new Map());
  assert.ok(start()() >= 0);
});
