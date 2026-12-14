import test from "node:test";
import assert from "node:assert/strict";
import { microphone } from "../src/microphone.ts";

const flush = () => new Promise((resolve) => setImmediate(resolve));
const words = (text) => ({ text, words: [] });
function fixture(t, options = {}) {
  const stopped = t.mock.fn();
  const track = { stop: t.mock.fn() };
  const stream = { getTracks: () => [track] };
  const recorders = [];
  const parts = [],
    sessions = [],
    discarded = [],
    notices = [],
    said = [];
  const original = globalThis.MediaRecorder;
  const devices = Object.getOwnPropertyDescriptor(navigator, "mediaDevices");
  Object.defineProperty(navigator, "mediaDevices", {
    value: { getUserMedia: async () => options.access ?? stream },
    configurable: true,
  });
  globalThis.MediaRecorder = class {
    mimeType = "audio/webm";
    state = "inactive";
    constructor(input) {
      assert.equal(input, stream);
      recorders.push(this);
    }
    start() {
      this.state = "recording";
    }
    stop() {
      this.state = "inactive";
      queueMicrotask(() => {
        if (options.stalled) return;
        this.ondataavailable({ data: new Blob([options.audio ?? "sample"]) });
        this.onstop();
      });
    }
  };
  const transcribe = t.mock.fn(
    options.transcribe ?? (async () => words("restored")),
  );
  const mic = microphone({
    listen(input, part) {
      assert.equal(input, stream);
      parts.push(part);
      const index = sessions.length;
      const session = {
        replies: [],
        close: t.mock.fn(),
        finish: t.mock.fn(async () => options.results?.[index]),
      };
      sessions.push(session);
      return session;
    },
    pause: options.pause,
    stopped,
    transcribe,
    discard: (start) => discarded.push(start),
    notice: (message) => notices.push(message),
    segment: (part) => said.push(part),
  });
  t.after(() => {
    mic.cancel();
    if (original) globalThis.MediaRecorder = original;
    else delete globalThis.MediaRecorder;
    if (devices) Object.defineProperty(navigator, "mediaDevices", devices);
    else delete navigator.mediaDevices;
  });
  return {
    mic,
    stopped,
    parts,
    sessions,
    said,
    discarded,
    notices,
    recorders,
    track,
    stream,
    transcribe,
  };
}

for (const action of ["finish", "cancel"]) {
  test(
    action +
      " during permission stops a late stream without starting a session",
    async (t) => {
      const permission = Promise.withResolvers();
      const f = fixture(t, { access: permission.promise });
      const start = f.mic.start();
      f.mic[action]();
      assert.equal(await f.mic.done, "empty");
      permission.resolve(f.stream);
      await start;
      assert.equal(f.track.stop.mock.callCount(), 1);
      assert.equal(f.sessions.length, 0);
      assert.equal(f.recorders.length, 0);
      assert.deepEqual(f.notices, []);
    },
  );
}

test("permission denied releases input for typing and reports the problem once", async (t) => {
  const f = fixture(t, { access: Promise.reject(Error("Denied")) });
  await f.mic.start();
  assert.equal(await f.mic.finish(), "error");
  assert.equal(f.stopped.mock.callCount(), 1);
  assert.match(f.notices[0], /permissions/);
  assert.equal(f.sessions.length, 0);
});

test("typing releases the track and all live replies before the next key", async (t) => {
  const f = fixture(t);
  await f.mic.start();
  f.mic.cancel();
  f.mic.cancel();
  assert.equal(f.track.stop.mock.callCount(), 1);
  assert.equal(f.recorders[0].state, "inactive");
  assert.equal(f.sessions[0].close.mock.callCount(), 1);
  assert.equal(f.sessions[0].finish.mock.callCount(), 0);
  assert.equal(await f.mic.done, "empty");
  assert.deepEqual(f.discarded, [f.parts[0].start]);
  assert.equal(f.transcribe.mock.callCount(), 0);
  assert.deepEqual(f.said, []);
});

test("a quick release stops capture immediately and aligns one transcript to both visits", async (t) => {
  const final = Promise.withResolvers();
  const f = fixture(t, { results: [final.promise] });
  await f.mic.start();
  const part = f.parts[0];
  part.focus.push(
    { id: "a", at: part.start },
    { id: "b", at: part.start + 200 },
  );
  f.sessions[0].replies.push({ after: "first", text: "Here?" });
  const done = f.mic.finish();
  assert.equal(f.mic.finish(), done);
  assert.equal(f.track.stop.mock.callCount(), 1);
  assert.equal(f.recorders[0].state, "inactive");
  assert.equal(f.sessions[0].finish.mock.callCount(), 1);
  final.resolve({
    text: "first then",
    words: [
      { start: 0, text: "first " },
      { start: 0.2, text: "then" },
    ],
  });
  assert.equal(await done, "speech");
  assert.deepEqual(
    f.said.map((s) => s.text),
    ["first then"],
  );
  assert.deepEqual(
    f.said[0].focus.map((s) => s.words),
    ["first", "then"],
  );
  assert.deepEqual(f.said[0].replies, f.sessions[0].replies);
  assert.equal(f.transcribe.mock.callCount(), 0);
});

for (const text of ["", "[background] [silence]"]) {
  test(
    "a silent recording leaves no speculative words or visits " +
      JSON.stringify(text),
    async (t) => {
      const f = fixture(t, { results: [words(text)] });
      await f.mic.start();
      assert.equal(await f.mic.finish(), "empty");
      assert.deepEqual(f.discarded, [f.parts[0].start]);
      assert.deepEqual(f.said, []);
      assert.equal(f.transcribe.mock.callCount(), 0);
      assert.deepEqual(f.notices, []);
    },
  );
}

test("a broken caption socket can recover from the local recording", async (t) => {
  const f = fixture(t);
  await f.mic.start();
  assert.equal(await f.mic.finish(), "speech");
  const [blob] = f.transcribe.mock.calls[0].arguments;
  assert.equal(await blob.text(), "sample");
  assert.equal(blob.type, "audio/webm");
  assert.equal(f.said[0].text, "restored");
});

test("a release before the recorder's first sample does not upload an empty file", async (t) => {
  const f = fixture(t, { audio: "" });
  await f.mic.start();
  assert.equal(await f.mic.finish(), "empty");
  assert.equal(f.transcribe.mock.callCount(), 0);
  assert.deepEqual(f.notices, []);
});

test("typing while the fallback is pending aborts it and ignores late words", async (t) => {
  const final = Promise.withResolvers();
  const f = fixture(t, { transcribe: () => final.promise });
  await f.mic.start();
  const done = f.mic.finish();
  await flush();
  const [, signal] = f.transcribe.mock.calls[0].arguments;
  f.mic.cancel();
  assert.equal(signal.aborted, true);
  final.resolve(words("late"));
  assert.equal(await done, "empty");
  await flush();
  assert.deepEqual(f.discarded, [f.parts[0].start]);
  assert.equal(f.stopped.mock.callCount(), 1);
  assert.deepEqual(f.said, []);
});

test("a stalled recorder cannot leave a send waiting forever", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const f = fixture(t, { stalled: true });
  await f.mic.start();
  const done = f.mic.finish();
  await flush();
  t.mock.timers.tick(1500);
  assert.equal(await done, "error");
  assert.equal(f.transcribe.mock.callCount(), 0);
  assert.equal(f.notices.length, 1);
});

test("an active board keeps listening through session renewal and delivers turns in order", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const first = Promise.withResolvers();
  let paused = false;
  const f = fixture(t, {
    results: [first.promise, words("second")],
    pause: () => paused,
  });
  await f.mic.start();
  t.mock.timers.tick(45_000);
  assert.equal(f.sessions.length, 1);
  paused = true;
  t.mock.timers.tick(250);
  assert.equal(f.sessions.length, 2);
  assert.equal(f.track.stop.mock.callCount(), 0);
  assert.equal(f.stopped.mock.callCount(), 0);
  assert.equal(f.parts[0].end, f.parts[1].start);
  const done = f.mic.finish();
  await flush();
  assert.deepEqual(f.said, []);
  first.resolve(words("first"));
  assert.equal(await done, "speech");
  assert.deepEqual(
    f.said.map((s) => s.text),
    ["first", "second"],
  );
  assert.equal(f.track.stop.mock.callCount(), 1);
});

test("a one-shot dictation still exits at its ordinary time limit", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const f = fixture(t, { results: [words("fine")] });
  await f.mic.start();
  t.mock.timers.tick(45_000);
  assert.equal(await f.mic.done, "speech");
  assert.equal(f.track.stop.mock.callCount(), 1);
  assert.equal(f.sessions.length, 1);
});

test("cancelling after renewal discards both open takes and the older words arriving late", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const first = Promise.withResolvers();
  const f = fixture(t, { results: [first.promise], pause: () => false });
  await f.mic.start();
  t.mock.timers.tick(52_000);
  f.mic.cancel();
  assert.equal(await f.mic.done, "empty");
  first.resolve(words("old request"));
  await flush();
  assert.deepEqual(f.discarded, [0, 52_000]);
  assert.ok(f.sessions.every((s) => s.close.mock.callCount() === 1));
  assert.deepEqual(f.said, []);
});

test("Enter starts on the granted stream and slash releases it before either answer", async (t) => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"] });
  const first = Promise.withResolvers();
  const last = Promise.withResolvers();
  const f = fixture(t, { results: [first.promise, last.promise] });
  const permission = t.mock.method(navigator.mediaDevices, "getUserMedia");
  const starting = f.mic.start();
  assert.equal(f.mic.seal(true), undefined);
  await starting;
  f.parts[0].focus.push({ id: "a", at: 10 }, { id: "b", at: 150 });
  f.sessions[0].replies.push({ after: "which?", text: "The window." });
  t.mock.timers.tick(350);
  const sent = f.mic.seal(true);
  assert.equal(f.recorders[0].state, "inactive");
  assert.equal(f.recorders[1].state, "recording");
  assert.equal(f.parts[0].end, f.parts[1].start);
  assert.equal(f.parts[1].start, 350);
  assert.equal(f.track.stop.mock.callCount(), 0);
  assert.equal(f.stopped.mock.callCount(), 0);
  assert.equal(permission.mock.callCount(), 1);
  t.mock.timers.tick(600);
  const end = f.mic.seal(false);
  assert.equal(f.mic.seal(false), undefined);
  assert.equal(f.track.stop.mock.callCount(), 1);
  assert.equal(f.stopped.mock.callCount(), 1);
  assert.equal(f.recorders[1].state, "inactive");
  last.resolve(words("second"));
  assert.deepEqual(await end, { result: "speech", segments: [f.parts[1]] });
  assert.equal(f.parts[1].text, "second");
  assert.equal(f.parts[1].replies, undefined);
  assert.equal(await f.mic.done, "speech");
  first.resolve({
    text: "use this",
    words: [
      { start: 0, text: "use " },
      { start: 0.2, text: "this" },
    ],
  });
  assert.deepEqual(await sent, { result: "speech", segments: [f.parts[0]] });
  assert.deepEqual(
    f.parts[0].focus.map((p) => p.words),
    ["use", "this"],
  );
  assert.deepEqual(f.parts[0].replies, f.sessions[0].replies);
  assert.deepEqual(f.said, []);
  assert.deepEqual(f.discarded, []);
});

test("only undelivered renewals follow the sealed direction, in recording order", async (t) => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"] });
  const slow = Promise.withResolvers();
  const f = fixture(t, {
    results: [words("one"), slow.promise, words("three"), words("new")],
    pause: () => true,
  });
  await f.mic.start();
  t.mock.timers.tick(45_000);
  await flush();
  assert.equal(f.said[0].text, "one");
  t.mock.timers.tick(46_000);
  const sent = f.mic.seal(true);
  t.mock.timers.tick(44_500);
  assert.equal(
    f.sessions.length,
    4,
    "the old renewal cannot split the new draft",
  );
  assert.equal(await f.mic.finish(), "speech");
  slow.resolve(words("two"));
  const { segments } = await sent;
  assert.deepEqual(
    segments.map((s) => s.text),
    ["two", "three"],
  );
  assert.deepEqual(
    f.said.map((s) => s.text),
    ["one", "new"],
  );
});

test("Escape during two fallback transcriptions cancels only the unsent take", async (t) => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"] });
  const first = Promise.withResolvers();
  const next = Promise.withResolvers();
  const queue = [first, next];
  const f = fixture(t, { transcribe: () => queue.shift().promise });
  await f.mic.start();
  t.mock.timers.tick(1300);
  const sent = f.mic.seal(true);
  await flush();
  const finishing = f.mic.finish();
  await flush();
  f.mic.cancel();
  const signals = f.transcribe.mock.calls.map((c) => c.arguments[1]);
  assert.deepEqual(
    signals.map((s) => s.aborted),
    [false, true],
  );
  next.resolve(words("cancelled"));
  first.resolve(words("submitted"));
  assert.equal(await finishing, "empty");
  assert.deepEqual(
    (await sent).segments.map((s) => s.text),
    ["submitted"],
  );
  assert.deepEqual(f.discarded, [1300]);
  assert.deepEqual(f.said, []);
});

test("sealed failures and silence cannot remove visits or report an error in the next take", async (t) => {
  const f = fixture(t, {
    results: [undefined, words("[silence]"), words("this one")],
    transcribe: async () => {
      throw Error("Offline");
    },
  });
  await f.mic.start();
  const failed = f.mic.seal(true);
  const silent = f.mic.seal(true);
  assert.equal(await f.mic.finish(), "speech");
  assert.deepEqual(await failed, { result: "error", segments: [] });
  assert.deepEqual(await silent, { result: "empty", segments: [] });
  assert.deepEqual(f.discarded, []);
  assert.deepEqual(f.notices, []);
  assert.deepEqual(
    f.said.map((s) => s.text),
    ["this one"],
  );
});

test("a device lost on restart leaves the submitted audio intact", async (t) => {
  const f = fixture(t, { results: [words("save this")] });
  await f.mic.start();
  t.mock.method(MediaRecorder.prototype, "start", () => {
    throw Error("Gone");
  });
  const sent = f.mic.seal(true);
  assert.equal(f.track.stop.mock.callCount(), 1);
  assert.equal(await f.mic.done, "error");
  assert.match(f.notices[0], /interrupted/);
  assert.deepEqual(
    (await sent).segments.map((s) => s.text),
    ["save this"],
  );
  assert.deepEqual(f.said, []);
});
