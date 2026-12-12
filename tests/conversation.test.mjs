import test from "node:test";
import assert from "node:assert/strict";
import { conversation } from "../src/conversation.ts";

function session(t) {
  const original = globalThis.WebSocket;
  let socket;
  const sent = [],
    heard = [],
    replies = [];
  const board = { selection: "product" };
  const failure = t.mock.fn();
  globalThis.WebSocket = class {
    constructor() {
      socket = this;
    }
    send(data) {
      sent.push(JSON.parse(data));
    }
    close() {
      this.closed = true;
    }
    emit(type, fields) {
      this.onmessage({ data: JSON.stringify({ type, ...fields }) });
    }
  };
  const call = conversation(
    "wss://example.invalid",
    "test",
    () => JSON.stringify(board),
    { play: (data) => heard.push(data), interrupt: () => heard.push("stop") },
    (text) => replies.push(text),
    failure,
  );
  t.after(() => {
    call.close();
    globalThis.WebSocket = original;
  });
  return { call, socket, board, heard, sent, replies, failure };
}

test("the first words wait for a session, and context follows pointing without requesting a reply", (t) => {
  const { call, socket, board, sent, heard } = session(t);
  call.push("a");
  call.push("b");
  assert.deepEqual(sent, []);
  socket.emit("session.created");
  socket.emit("response.created", { response: { id: "greeting" } });
  socket.emit("response.output_audio.delta", {
    response_id: "greeting",
    delta: "hello",
  });
  assert.deepEqual(heard, []);
  socket.emit("input_audio_buffer.speech_started");
  board.selection = "title";
  call.push("c");
  call.push("d");
  socket.emit("input_audio_buffer.speech_stopped");
  const context = (selection) => ({
    type: "session.update",
    session: { type: "realtime", instructions: JSON.stringify({ selection }) },
  });
  const append = (audio) => ({ type: "input_audio_buffer.append", audio });
  assert.deepEqual(sent, [
    context("product"),
    append("a"),
    append("b"),
    context("title"),
    append("c"),
    append("d"),
  ]);
});

test("speaking over a reply clears playback and ignores late audio and captions", (t) => {
  const { socket, heard, replies } = session(t);
  socket.emit("session.created");
  socket.emit("input_audio_buffer.committed");
  socket.emit("response.created", { response: { id: "first" } });
  const first = { response_id: "first", delta: "old" };
  socket.emit("response.audio.delta", first);
  socket.emit("response.audio_transcript.delta", first);
  socket.emit("input_audio_buffer.speech_started");
  socket.emit("response.audio.delta", first);
  socket.emit("input_audio_buffer.speech_stopped");
  socket.emit("response.created", { response: { id: "second" } });
  socket.emit("response.audio_transcript.delta", first);
  socket.emit("response.done", {
    response: { id: "first", status: "cancelled" },
  });
  const second = { response_id: "second", delta: "new" };
  socket.emit("response.output_audio.delta", second);
  socket.emit("response.output_audio_transcript.delta", second);
  socket.emit("response.output_audio_transcript.delta", {
    ...second,
    delta: " idea",
  });
  socket.emit("response.output_audio_transcript.done", {
    ...second,
    transcript: "New idea.",
  });
  socket.emit("response.done", {
    response: { id: "second", status: "completed" },
  });
  socket.emit("response.output_audio.delta", second);
  assert.deepEqual(heard, ["old", "stop", "new"]);
  assert.deepEqual(replies, ["old", "", "new", "new idea", "New idea."]);
});

test("closing during startup discards queued audio without reporting a failure", (t) => {
  const { call, socket, sent, failure } = session(t);
  call.push("first");
  call.close();
  socket.emit("session.created");
  call.push("late");
  socket.onclose();
  assert.equal(socket.closed, true);
  assert.deepEqual(sent, []);
  assert.equal(failure.mock.callCount(), 0);
});

test("a stalled handshake reports failure once and releases audio", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { socket, heard, failure } = session(t);
  t.mock.timers.tick(12_000);
  socket.onerror();
  socket.onclose();
  assert.equal(failure.mock.callCount(), 1);
  assert.deepEqual(heard, ["stop"]);
  assert.equal(socket.closed, true);
});
