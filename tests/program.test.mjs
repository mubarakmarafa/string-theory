import test from "node:test";
import assert from "node:assert/strict";
import { initial } from "../src/model.ts";
import { program, shotDuration } from "../src/timing.mjs";
import { composition } from "../src/composition.ts";

function board(shots = [], voice = [], music = []) {
  return {
    ...structuredClone(initial),
    sections: [
      { kind: "shots", items: shots },
      { kind: "voice", items: voice },
      { kind: "music", items: music },
    ],
    assets: [],
    music: [
      { id: "music1", track: 0, volume: 0.4 },
      { id: "music2", track: 1, volume: 0.25 },
    ],
  };
}

test("the original sequence keeps the same clock after a picture swap", () => {
  const original = structuredClone(initial);
  original.shots[0].image = 1;
  original.shots[1].image = 0;
  assert.deepEqual(program(original), {
    duration: 30,
    cues: [
      { id: "shot1", start: 0, end: 8, line: "line1" },
      { id: "shot2", start: 8, end: 15, line: "line2" },
      { id: "shot3", start: 15, end: 22, line: "line3" },
      { id: "shot4", start: 22, end: 30, line: "line4" },
    ],
  });
  assert.deepEqual(composition(original).beds, []);
});

test("section order controls playback and loose alternatives never enter the mix", () => {
  const b = board(["shot3", "shot1"], ["line4", "line3"]);
  b.shots[2].duration = 4.25;
  const original = structuredClone(b);
  assert.deepEqual(program(b), {
    duration: 12.25,
    cues: [
      { id: "shot3", start: 0, end: 4.25, line: "line3" },
      { id: "shot1", start: 4.25, end: 12.25 },
    ],
  });
  const plan = composition(b);
  assert.deepEqual(
    plan.voices.map((v) => v.line.id),
    ["line3"],
  );
  assert.deepEqual(
    plan.pictures.map((v) => v.shot.image),
    [2, 0],
  );
  assert.deepEqual(
    plan.beds.map((b) => b.file),
    ["/clip-0.webm"],
  );
  assert.deepEqual(b, original);
  b.shots[0].line = "line3";
  assert.deepEqual(
    composition(b).voices.map((v) => v.start),
    [0, 4.25],
  );
});

test("a new slot can hold a shorter or repeated source independently", () => {
  const b = board(["shot9", "shot2", "shot8"]);
  b.shots.push(
    { id: "shot8", image: 1 },
    { id: "shot9", image: 1, duration: 2 },
  );
  assert.equal(shotDuration(b, "shot9"), 2);
  assert.equal(shotDuration(b, "shot8"), 7);
  assert.equal(program(b).duration, 16);
  assert.ok(Number.isNaN(shotDuration(b, "removed")));
});

test("empty boards have no program, voice-only and music-only boards do", () => {
  assert.deepEqual(program(board()), { duration: 0, cues: [] });
  const voice = board([], ["line4", "line1"]);
  assert.deepEqual(program(voice), {
    duration: 16,
    cues: [
      { id: "line4", start: 0, end: 8, line: "line4" },
      { id: "line1", start: 8, end: 16, line: "line1" },
    ],
  });
  const music = composition(board([], [], ["music2", "music1"]));
  assert.equal(music.duration, 60);
  assert.deepEqual(music.pictures, []);
  assert.deepEqual(
    music.beds.map((m) => [m.file, m.start, m.end, m.volume]),
    [
      ["/music-1.mp3", 0, 30, 0.25],
      ["/music-0.mp3", 30, 60, 0.4],
    ],
  );
  const longer = composition(
    board([], ["line1", "line2", "line3", "line4"], ["music1"]),
  );
  assert.deepEqual(
    longer.beds.map((m) => [m.start, m.end]),
    [
      [0, 30],
      [30, 32],
    ],
  );
  const short = composition(board(["shot2"], ["line2"], ["music2", "music1"]));
  assert.deepEqual(
    short.beds.map((m) => [m.file, m.start, m.end]),
    [
      ["/music-1.mp3", 0, 3.5],
      ["/music-0.mp3", 3.5, 7],
    ],
  );
});

test("nested cards follow their current source with board-local IDs", () => {
  const promo = board(
    ["shot1", "asset1", "asset2", "shot2"],
    ["line1", "line2"],
    ["music1"],
  );
  promo.assets = [
    { id: "asset1", ref: "insert", duration: 12 },
    { id: "asset2", ref: "insert", duration: 12 },
  ];
  const insert = board(["asset1"]);
  insert.assets = [{ id: "asset1", ref: "close", duration: 12 }];
  const close = board(["shot1"], ["line1"], ["music2"]);
  close.shots[0].duration = 5;
  close.shots[0].image = 3;
  close.lines[0].text = "Surprise ending";
  const resolve = (ref) => ({ insert, close })[ref];
  assert.equal(program(promo).duration, 39);
  const output = composition(promo, resolve);
  assert.equal(output.duration, 25);
  assert.deepEqual(
    output.pictures.map((p) => [p.start, p.shot.image]),
    [
      [0, 0],
      [8, 3],
      [13, 3],
      [18, 1],
    ],
  );
  assert.deepEqual(
    output.voices.map((v) => v.line.text),
    [
      initial.lines[0].text,
      "Surprise ending",
      "Surprise ending",
      initial.lines[1].text,
    ],
  );
  assert.deepEqual(
    output.beds.map((m) => [m.start, m.end]),
    [
      [0, 25],
      [8, 13],
      [13, 18],
    ],
  );
  close.shots[0].duration = 7;
  assert.equal(program(promo, resolve).duration, 29);
  assert.equal(program(promo, () => undefined).duration, 15);
});

test("a joined card keeps its trim, source handles, crossfade and outer fades in a sequence", () => {
  const b = board(["shot1", "cut1"], ["line1"]);
  b.shots[1].hidden = true;
  b.shots[2].hidden = true;
  b.cuts.push({
    id: "cut1",
    first: "shot3",
    second: "shot2",
    before: 2,
    after: 3,
    offset: -0.5,
    volume: 0.7,
    fade: 0.5,
    fadeIn: 1,
    fadeOut: 2,
  });
  const { duration, pictures, beds } = composition(b);
  assert.equal(duration, 13);
  assert.deepEqual(
    pictures.map((s) => [s.shot.image, s.start, s.end, s.trim]),
    [
      [0, 0, 8, 0],
      [2, 8, 10, 5],
      [1, 10, 13, 0],
    ],
  );
  assert.deepEqual(
    beds.map((s) => [s.file, s.start, s.end, s.offset, s.volume]),
    [
      ["/clip-2.webm", 8, 9.75, 6.5, 0.7],
      ["/clip-1.webm", 9.25, 13, 0.75, 0.7],
    ],
  );
  assert.deepEqual(beds[0].envelope, {
    start: 8,
    end: 13,
    attack: 1,
    release: 2,
  });
  // Move the sound cut beyond a short tail. The second bed falls out of
  // earshot but its picture is still visible for the requested duration.
  Object.assign(b.cuts[0], { offset: 1.5, after: 0.25, fade: 0 });
  const short = composition(b);
  assert.equal(short.beds.length, 1);
  assert.equal(short.beds[0].end, 10.25);
  assert.equal(short.pictures[2].end, 10.25);
});

test("music and clip sound taper at the picture end, even on a hard trim", () => {
  const b = board(["cut1"], [], ["music1"]);
  b.cuts.push({ id: "cut1", first: "shot1", second: "shot3", offset: 0 });
  const { duration, beds } = composition(b);
  assert.equal(duration, 15);
  assert.equal(beds[0].envelope.release, 0.08);
  for (const bed of beds) {
    const shape = bed.envelope;
    assert.equal(shape.end, duration);
    assert.ok(shape.attack > 0 && shape.release > 0);
    assert.ok(shape.attack + shape.release <= duration);
  }
  b.cuts[0].fadeIn = 15;
  const full = composition(b).beds[1].envelope;
  assert.equal(full.attack, 15);
  assert.equal(full.release, 0);
});

test("a silent picture stays silent even without a replacement voice or music", () => {
  const b = board(["shot1", "shot2"]);
  b.shots[0].sourceMuted = true;
  const score = composition(b);
  assert.equal(score.pictures.length, 2);
  assert.equal(score.beds.length, 1);
  assert.equal(score.beds[0].start, 8);
  assert.equal(score.beds[0].file, "/clip-1.webm");
  b.shots[1].sourceMuted = true;
  assert.equal(composition(b).beds.length, 0);
});

test("reused cuts keep each hidden source's mute through J- and L-cuts", () => {
  const b = board(["cut1", "shot3"], ["line3"]);
  const [first, second] = b.shots;
  first.hidden = second.hidden = true;
  const cut = {
    id: "cut1",
    first: first.id,
    second: second.id,
    before: 3,
    after: 5,
    fade: 0.5,
    fadeIn: 1,
    fadeOut: 2,
  };
  b.cuts.push(cut);
  for (const offset of [-0.75, 0.75]) {
    cut.offset = offset;
    first.sourceMuted = second.sourceMuted = false;
    const [outgoing, incoming] = composition(b).beds;
    first.sourceMuted = true;
    assert.deepEqual(composition(b).beds, [incoming]);
    first.sourceMuted = false;
    second.sourceMuted = true;
    assert.deepEqual(composition(b).beds, [outgoing]);
    first.sourceMuted = true;
    const silent = composition(b);
    assert.deepEqual(silent.beds, []);
    assert.deepEqual(
      silent.pictures.map((p) => p.start),
      [0, 3, 8],
    );
    assert.equal(silent.voices[0].start, 8);
    assert.equal(silent.duration, 15);
  }
});
