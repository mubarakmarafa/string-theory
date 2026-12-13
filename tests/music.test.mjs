import assert from "node:assert/strict";
import test from "node:test";
import {
  musicCurve,
  musicLevel,
  speechIntervals,
  initialDuck,
} from "../src/music.ts";

const song = {
  id: "music1",
  track: 0,
  name: "Orchard",
  volume: 0.5,
  duck: { ...initialDuck, depth: 12, attack: 0.2, release: 0.4 },
};
const span = { start: 0, end: 10 };
const voice = { line: "line1", start: 2, end: 4 };
const close = (a, b) =>
  assert.ok(Math.abs(a - b) < 0.0001, a + " differs from " + b);
const low = 0.5 * 10 ** (-12 / 20);
test("a twelve decibel dip leads the audible words, then recovers", () => {
  const mix = musicCurve(song, span, [voice]);
  for (const [time, expected] of [
    [1, 0.5],
    [1.9, (0.5 + low) / 2],
    [2, low],
    [4, low],
    [4.2, (0.5 + low) / 2],
    [6, 0.5],
    [10, 0],
  ])
    close(musicLevel(mix, time), expected);
});
test("the minimum level never amplifies a quiet bed, even if the bed is muted", () => {
  for (const [volume, floor, expected] of [
    [0.5, 0.2, 0.2],
    [0.05, 0.2, 0.05],
    [0, 0.1, 0],
  ]) {
    const curve = musicCurve(
      { ...song, volume, duck: { ...song.duck, floor } },
      span,
      [voice],
    );
    close(musicLevel(curve, 3), expected);
  }
});
test("a breath is quieter than a full pause, including where music loops", () => {
  const phrases = [voice, { ...voice, start: 4.3, end: 5 }];
  const whole = musicCurve(song, span, phrases);
  close(musicLevel(whole, 4.2), (0.5 + low) / 2);
  const late = musicCurve(song, { start: 4.1, end: 8 }, phrases);
  close(musicLevel(late, 4.25), musicLevel(whole, 4.25));
  const overlap = musicCurve(song, span, [
    voice,
    { ...voice, start: 3, end: 5 },
  ]);
  close(musicLevel(overlap, 4.4), low);
});
test("only audible lines within the requested board can lower a scoped track", () => {
  const specific = { ...song, duck: { ...song.duck, lines: ["line1"] } };
  for (const read of [
    { ...voice, sound: { volume: 0 } },
    { ...voice, line: "line2" },
    { ...voice, scope: "other" },
    { ...voice, phrases: [] },
  ]) {
    close(musicLevel(musicCurve(specific, span, [read]), 3), 0.5);
  }
  const child = { ...voice, scope: "child" };
  close(musicLevel(musicCurve(song, span, [child]), 3), low);
  close(
    musicLevel(musicCurve(specific, { ...span, scope: "child" }, [child]), 3),
    low,
  );
});
test("the speech detector joins syllables, lets a pause breathe and ignores a silent take", () => {
  const samples = new Float32Array(10000);
  assert.deepEqual(speechIntervals(samples, 1000), []);
  samples.fill(0.3, 2000, 2400);
  samples.fill(0.5, 2500, 3000);
  samples.fill(0.1, 4000, 4800);
  const phrases = speechIntervals(samples, 1000);
  assert.deepEqual(phrases, [
    { start: 2, end: 3 },
    { start: 4, end: 4.8 },
  ]);
  const mix = musicCurve(song, span, [{ ...voice, phrases }]);
  close(musicLevel(mix, 2.7), low);
  close(musicLevel(mix, 3.5), 0.5);
  close(musicLevel(mix, 4.6), low);
});
test("fades taper the actual voice-aware mix and retain the same edit length", () => {
  const curve = musicCurve({ ...song, fadeIn: 4, fadeOut: 2 }, span, [voice]);
  close(musicLevel(curve, 2), low / 2);
  close(musicLevel(curve, 9), 0.25);
  close(curve.at(-1).time, 10);
  close(musicLevel(curve, 10), 0);
});
