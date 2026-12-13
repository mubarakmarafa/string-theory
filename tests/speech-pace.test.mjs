import test from "node:test";
import assert from "node:assert/strict";
import { speechPace } from "../src/conversation.ts";
import { SpeechPace } from "../src/speechPace.ts";

const rate = 24_000;
const take = Float32Array.from({ length: rate * 2 }, (_, i) =>
  Math.sin((2 * Math.PI * 180 * i) / rate),
);

test("the ordinary rate adds no buffering or processing", () => {
  const voice = new SpeechPace();
  assert.equal(voice.push(take, 1), take);
  assert.equal(voice.finish().length, 0);
  assert.equal(speechPace(Infinity), 1);
  assert.equal(speechPace(-1), 0.75);
  assert.equal(speechPace(4), 1.25);
});

for (const pace of [0.75, 0.95, 1.1, 1.25]) {
  test(
    "a " + pace + "x streamed answer keeps the speaker’s pitch through joins",
    () => {
      const voice = new SpeechPace();
      const heard = [];
      for (let i = 0; i < take.length; i += 383)
        heard.push(...voice.push(take.subarray(i, i + 383), pace));
      heard.push(...voice.finish());
      const duration = heard.length / rate;
      const crossings = heard.filter(
        (v, i) => heard[i - 1] < 0 && v >= 0,
      ).length;
      assert.ok(Math.abs(duration - 2 / pace) < 0.04);
      assert.ok(Math.abs(crossings / duration - 180) < 1);
      assert.ok(heard.every((v, i) => !i || Math.abs(v - heard[i - 1]) < 0.05));
      assert.equal(voice.finish().length, 0);
    },
  );
}

for (const hz of [44100, 48000]) {
  test(
    "review audio at " + hz + " Hz changes speed without transposing the read",
    () => {
      const voice = new SpeechPace(hz);
      const input = Float32Array.from({ length: hz }, (_, i) =>
        Math.sin((2 * Math.PI * 160 * i) / hz),
      );
      const out = voice.push(input, 1.3);
      const frequency =
        (out.filter((v, i) => out[i - 1] < 0 && v >= 0).length * hz) /
        out.length;
      assert.ok(Math.abs(frequency - 160) < 2);
      assert.ok(
        Math.abs((out.length + voice.finish().length) / hz - 1 / 1.3) < 0.04,
      );
    },
  );
}

test("an interruption drops the overlap before the next voice", () => {
  const voice = new SpeechPace();
  voice.push(take, 0.95);
  voice.finish();
  const silence = new Float32Array(2600);
  assert.ok(voice.push(silence, 1.1).every((v) => v === 0));
  assert.ok(voice.finish().every((v) => v === 0));
});
