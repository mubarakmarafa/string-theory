import assert from "node:assert/strict";
import { chromium } from "playwright";

// Exercise the real worklet and Web Audio scheduler without a mic or a live call.
const browser = await chromium.launch({ channel: "chromium" });
try {
  const page = await browser.newPage();
  await page.goto(process.env.STUDIO_URL || "http://127.0.0.1:5187");
  for (const sampleRate of [44100, 48000]) {
    const result = await page.evaluate(async (sampleRate) => {
      const { liveAudio } = await import("/src/liveAudio.ts");
      const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
      const Native = window.AudioContext;
      const contexts = [];
      window.AudioContext = class extends Native {
        constructor(options) {
          super({ ...options, sampleRate });
          contexts.push(this);
        }
      };
      const mic = new Native({ sampleRate });
      const osc = mic.createOscillator();
      const gain = mic.createGain();
      gain.gain.value = 0.1;
      const sink = mic.createMediaStreamDestination();
      osc.connect(gain).connect(sink);
      osc.start();
      await mic.resume();
      const frames = [];
      const audio = liveAudio(sink.stream, (data) => frames.push(data));
      await audio.ready;
      for (let i = 0; i < 100 && frames.length < 5; i++) await sleep(20);
      if (frames.length < 5) throw Error("No microphone frames");
      const quiet = !audio.speaking && audio.level === 0;
      const frame = atob(frames.at(-1));
      await sleep(32);
      await audio.flush();
      const tail = atob(frames.at(-1)).length;
      const bytes = Uint8Array.from(frame, (char) => char.charCodeAt(0));
      const samples = new Int16Array(bytes.buffer);
      const crossings = samples.filter(
        (v, i) => v > 0 && samples[i - 1] <= 0,
      ).length;

      // Split on an odd byte, then queue more than one chunk into the future.
      audio.play(btoa(frame.slice(0, 137)));
      audio.play(btoa(frame.slice(137)));
      for (let i = 0; i < 5; i++) audio.play(btoa(frame));
      await sleep(140);
      const playing = audio.speaking && audio.level > 0 && audio.level <= 1;
      audio.interrupt();
      const stopped = !audio.speaking && audio.level === 0;
      audio.play(btoa(frame));
      await sleep(180);
      const drained = !audio.speaking && audio.level === 0;
      audio.close();
      audio.close();
      const count = frames.length;
      const cancelled = liveAudio(sink.stream, () => frames.push("late"));
      cancelled.close();
      await cancelled.ready.catch(() => {});
      const invalid = liveAudio(new MediaStream(), () => frames.push("late"));
      const rejected = await invalid.ready.then(
        () => false,
        () => true,
      );
      await sleep(120);
      const cleaned =
        contexts.every((ctx) => ctx.state === "closed") &&
        count === frames.length &&
        sink.stream.active;
      sink.stream.getTracks().forEach((track) => track.stop());
      await mic.close();
      window.AudioContext = Native;
      return {
        quiet,
        playing,
        stopped,
        drained,
        cleaned,
        rejected,
        tail,
        size: samples.length,
        crossings,
        peak: Math.max(...samples),
      };
    }, sampleRate);
    assert.equal(result.size, 1920);
    assert.ok(
      result.tail > 0 && result.tail < 3840 && result.tail % 2 === 0,
      JSON.stringify(result),
    );
    assert.ok(Math.abs(result.crossings - 35) <= 1, JSON.stringify(result));
    assert.ok(Math.abs(result.peak - 3277) < 100, JSON.stringify(result));
    for (const key of [
      "quiet",
      "playing",
      "stopped",
      "drained",
      "cleaned",
      "rejected",
    ])
      assert.ok(result[key], JSON.stringify(result));
    console.log("Live audio passed at", sampleRate, "Hz");
  }
} finally {
  await browser.close();
}
