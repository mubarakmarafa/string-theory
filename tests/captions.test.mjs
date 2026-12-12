import test from "node:test";
import assert from "node:assert/strict";
import { captions } from "../src/captions.ts";

function take(t) {
  const original = globalThis.WebSocket;
  const updates = [],
    sent = [];
  let socket;
  globalThis.WebSocket = class {
    constructor() {
      socket = this;
    }
    send(frame) {
      sent.push(JSON.parse(frame));
    }
    close() {
      this.closed = true;
    }
    emit(message_type, fields) {
      this.onmessage({ data: JSON.stringify({ message_type, ...fields }) });
    }
  };
  const stream = captions("wss://example.invalid", (text) =>
    updates.push(text),
  );
  t.after(() => {
    stream.close();
    globalThis.WebSocket = original;
  });
  return { stream, socket, updates, sent };
}

test("a quick stop flushes buffered audio in order, then commits once", async (t) => {
  const { stream, socket, sent } = take(t);
  stream.push("a");
  stream.push("b");
  const final = stream.finish();
  stream.push("late");
  assert.deepEqual(sent, []);
  socket.emit("session_started");
  assert.deepEqual(
    sent,
    ["a", "b", ""].map((audio) => ({
      message_type: "input_audio_chunk",
      audio_base_64: audio,
      sample_rate: 24000,
      commit: !audio,
    })),
  );
  socket.emit("committed_transcript", { text: "Hi" });
  const words = [{ text: "Hi", start: 0.1 }];
  socket.emit("committed_transcript_with_timestamps", { text: "Hi", words });
  assert.deepEqual(await final, { text: "Hi", words });
  assert.equal(socket.closed, true);
});

test("partial revisions replace one another while earlier segments stay visible", async (t) => {
  const { stream, socket, updates } = take(t);
  socket.emit("session_started");
  stream.push("a");
  socket.emit("partial_transcript", { text: "Make" });
  socket.emit("partial_transcript", { text: "Make" });
  socket.emit("partial_transcript", { text: "Make this" });
  socket.emit("committed_transcript", { text: "Make this" });
  stream.push("b");
  socket.emit("partial_transcript", { text: "short" });
  assert.deepEqual(updates, ["Make", "Make this", "Make this short"]);
  const final = stream.finish();
  socket.emit("committed_transcript_with_timestamps", {
    text: "Make this",
    words: [
      { text: "Make", start: 0 },
      { text: " ", start: 0.2 },
      { text: "this", start: 0.3 },
    ],
  });
  assert.ok(!socket.closed);
  socket.emit("committed_transcript", { text: "shorter." });
  socket.emit("committed_transcript_with_timestamps", {
    text: "shorter.",
    words: [{ text: "shorter.", start: 36.5, end: 37 }],
  });
  assert.equal(updates.at(-1), "Make this shorter.");
  assert.deepEqual(await final, {
    text: "Make this shorter.",
    words: [
      { text: "Make", start: 0 },
      { text: " ", start: 0.2 },
      { text: "this", start: 0.3 },
      { text: " ", start: 36.5 },
      { text: "shorter.", start: 36.5 },
    ],
  });
});

test("early failures are surfaced only at finish and never echo session details", async (t) => {
  const { stream, socket, updates } = take(t);
  socket.emit("auth_error", { error: "sensitive details" });
  socket.emit("partial_transcript", { text: "late" });
  assert.deepEqual(updates, []);
  assert.equal(socket.closed, true);
  await assert.rejects(stream.finish(), {
    message: "Live transcription unavailable.",
  });
});

test("a stalled final acknowledgement releases the recording for fallback", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { stream, socket } = take(t);
  socket.emit("session_started");
  stream.push("a");
  const final = stream.finish();
  socket.emit("committed_transcript", { text: "Please shorten this" });
  t.mock.timers.tick(5000);
  await assert.rejects(final, /unavailable/);
  assert.equal(socket.closed, true);
});

test("cancelling while waiting for a session discards all frames and callbacks", async (t) => {
  const { stream, socket, sent, updates } = take(t);
  stream.push("a");
  const final = stream.finish();
  stream.close();
  socket.emit("session_started");
  socket.emit("partial_transcript", { text: "late" });
  assert.deepEqual([sent, updates], [[], []]);
  await assert.rejects(final, /unavailable/);
});
