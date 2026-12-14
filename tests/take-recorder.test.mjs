import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { createTakeRecorder } from "../src/takeRecorder.ts";
import { takeBounds, takeRate, takeSamples } from "../src/takePcm.mjs";

// Run the same processor as the browser, including sample-rate conversion
// and the partial block handed off when the performer presses Enter.
function fixture(t, { access, rate = 44100, suspended, stalled } = {}) {
  const track = { readyState: "live", stop: t.mock.fn() };
  const stream = { getAudioTracks: () => [track], getTracks: () => [track] };
  const prior = Object.getOwnPropertyDescriptor(navigator, "mediaDevices");
  const devices = { getUserMedia: async () => access ?? stream };
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: devices,
  });
  let Processor, processor, context;
  const globals = {
    AudioContext: globalThis.AudioContext,
    AudioWorkletNode: globalThis.AudioWorkletNode,
  };
  globalThis.AudioContext = class {
    state = "running";
    audioWorklet = {
      addModule(url) {
        runInNewContext(readFileSync(url, "utf8"), {
          sampleRate: rate,
          AudioWorkletProcessor: class {
            port = {};
          },
          registerProcessor(name, type) {
            assert.equal(name, "microphone");
            Processor = type;
          },
        });
      },
    };
    resume() {
      context = this;
      if (suspended) return new Promise(() => {});
    }
    createMediaStreamSource() {
      return { connect() {}, disconnect() {} };
    }
    async close() {
      this.state = "closed";
    }
  };
  globalThis.AudioWorkletNode = class {
    constructor(_, name, options) {
      assert.equal(name, "microphone");
      processor = new Processor(options);
      this.port = {
        postMessage() {
          if (!stalled) processor.port.onmessage();
        },
        close() {},
      };
      processor.port.postMessage = (data) => this.port.onmessage?.({ data });
    }
  };
  const onError = t.mock.fn(),
    onLimit = t.mock.fn();
  const recorder = createTakeRecorder({ onError, onLimit });
  t.after(() => {
    recorder.cancel();
    if (prior) Object.defineProperty(navigator, "mediaDevices", prior);
    else delete navigator.mediaDevices;
    for (const [name, value] of Object.entries(globals))
      if (value) globalThis[name] = value;
      else delete globalThis[name];
  });
  function sound(seconds, gain = 0.1) {
    const samples = Float32Array.from(
      { length: Math.round(seconds * rate) },
      (_, i) => gain * Math.sin((2 * Math.PI * 240 * i) / rate),
    );
    processor.process([[samples]]);
  }
  return {
    recorder,
    sound,
    onError,
    onLimit,
    track,
    stream,
    context: () => context,
  };
}

for (const rate of [44_100, 48_000]) {
  test(
    "preserve a quiet read, long pause and final partial block at " +
      rate +
      " Hz",
    async (t) => {
      const f = fixture(t, { rate });
      await f.recorder.start();
      f.sound(0.5, 0);
      f.sound(0.4, 0.001);
      assert.ok(f.recorder.level.current > 0);
      f.sound(0.8, 0);
      f.sound(0.305);
      const audio = Buffer.from(await f.recorder.stop(), "base64");
      assert.ok(Math.abs(audio.length / 2 - 1.565 * takeRate) < 2);
      assert.ok(
        audio
          .subarray(0.48 * takeRate * 2, 1.24 * takeRate * 2)
          .every((s) => !s),
      );
      assert.equal(f.recorder.level.current, 0);
      assert.equal(f.track.stop.mock.callCount(), 1);
      assert.equal(f.context().state, "closed");
    },
  );
}

test("trim excess air but keep both edges around a breath", () => {
  const pcm = new Int16Array(takeRate * 2);
  for (let i = takeRate; i < takeRate * 1.2; i++)
    pcm[i] = Math.round(24 * Math.sin(i));
  const { from, to } = takeBounds(pcm);
  assert.equal(from, Math.round(takeRate * 0.94));
  assert.equal(to, Math.round(takeRate * 1.28));
});

test("zero-length, DC offset and an isolated click never count as a take", async (t) => {
  assert.equal(takeBounds(new Int16Array(0)), undefined);
  const click = new Int16Array(takeRate).fill(50);
  click[100] = 32767;
  assert.equal(takeBounds(click), undefined);
  const f = fixture(t);
  await f.recorder.start();
  f.sound(0.5, 0);
  await assert.rejects(f.recorder.stop(), /hear/);
  assert.equal(f.track.stop.mock.callCount(), 1);
});

test("a take at the cap turns off the mic before waiting for explicit send", async (t) => {
  const f = fixture(t);
  await f.recorder.start();
  f.sound(31);
  assert.equal(f.onLimit.mock.callCount(), 1);
  assert.equal(f.track.stop.mock.callCount(), 1);
  assert.equal(
    Buffer.from(await f.recorder.stop(), "base64").length,
    takeSamples * 2,
  );
  assert.equal(f.track.stop.mock.callCount(), 1);
});

test("cancel during permission releases a late grant without opening Web Audio", async (t) => {
  const access = Promise.withResolvers();
  const f = fixture(t, { access: access.promise });
  const start = f.recorder.start();
  f.recorder.cancel();
  await assert.rejects(start, { name: "AbortError" });
  access.resolve(f.stream);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(f.track.stop.mock.callCount(), 1);
  assert.equal(f.context(), undefined);
});

test("denying permission reports one start error", async (t) => {
  const f = fixture(t, { access: Promise.reject(Error("Denied")) });
  await assert.rejects(f.recorder.start(), /microphone access/);
  assert.equal(f.onError.mock.callCount(), 0);
});

test("a suspended audio clock times out and releases its device", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const f = fixture(t, { suspended: true });
  const starting = f.recorder.start();
  await new Promise((resolve) => setImmediate(resolve));
  t.mock.timers.tick(4000);
  await assert.rejects(starting, /couldn’t start/);
  assert.equal(f.track.stop.mock.callCount(), 1);
  assert.equal(f.context().state, "closed");
});

test("a lost device discards even a partly recorded line", async (t) => {
  const f = fixture(t);
  await f.recorder.start();
  f.sound(0.5);
  f.track.onended();
  assert.equal(f.onError.mock.callCount(), 1);
  await assert.rejects(f.recorder.stop(), { name: "AbortError" });
  assert.equal(f.track.stop.mock.callCount(), 1);
});

test("a missing flush response cannot leave the take recording or send it twice", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const f = fixture(t, { stalled: true });
  await f.recorder.start();
  f.sound(0.5);
  const stopping = f.recorder.stop();
  await assert.rejects(f.recorder.stop(), /already finishing/);
  t.mock.timers.tick(150);
  assert.equal(Buffer.from(await stopping, "base64").length, takeRate);
  assert.equal(f.track.stop.mock.callCount(), 1);
});

test("cancelling while the last block is pending prevents a late send", async (t) => {
  const f = fixture(t, { stalled: true });
  await f.recorder.start();
  f.sound(0.5);
  const stopping = f.recorder.stop();
  f.recorder.cancel();
  await assert.rejects(stopping, { name: "AbortError" });
  assert.equal(f.track.stop.mock.callCount(), 1);
});
