import test from "node:test";
import assert from "node:assert/strict";
import { callChannel, quiet } from "../src/conversation.ts";

const tick = () => new Promise((resolve) => setImmediate(resolve));
const active = { ...quiet, conversation: true, voice: 2 };
const handshake = { url: "wss://example.invalid", secret: "test" };

function setup(t) {
  const calls = [],
    sockets = [],
    heard = [],
    speeds = [],
    errors = [];
  let flush = Promise.resolve();
  const old = globalThis.WebSocket;
  globalThis.WebSocket = class {
    sent = [];
    constructor() {
      sockets.push(this);
    }
    send(data) {
      this.sent.push(JSON.parse(data));
    }
    emit(type, fields) {
      this.onmessage({ data: JSON.stringify({ type, ...fields }) });
    }
    close() {
      this.closed = true;
    }
  };
  const channel = callChannel(
    (voice, signal) => {
      const request = Promise.withResolvers();
      calls.push({ voice, signal, ...request });
      return request.promise;
    },
    () => "current selection",
    {
      flush: () => flush,
      pace: (n) => speeds.push(n),
      play: (data) => heard.push(data),
      interrupt: () => heard.push("stop"),
      complete: () => heard.push("end"),
    },
    () => {},
    (lost) => errors.push(lost),
  );
  t.after(() => {
    channel.close();
    globalThis.WebSocket = old;
  });
  return {
    channel,
    calls,
    sockets,
    heard,
    speeds,
    errors,
    waitFor(value) {
      flush = value;
    },
  };
}

test("normal dictation never requests a speaker, even when a voice is chosen", async (t) => {
  const f = setup(t);
  f.channel.configure(quiet);
  f.channel.push("first");
  f.channel.configure({ ...quiet, voice: 2, pace: 0.8 });
  f.channel.push("second");
  await tick();
  assert.deepEqual(f.calls, []);
  assert.deepEqual(f.heard, []);
  assert.deepEqual(f.sockets, []);
});

test("starting a call keeps pre-call audio private and buffers only the fresh words", async (t) => {
  const f = setup(t);
  const boundary = Promise.withResolvers();
  f.waitFor(boundary.promise);
  f.channel.push("old");
  f.channel.configure(active);
  f.channel.push("partial");
  boundary.resolve();
  await tick();
  f.channel.push("first");
  assert.equal(f.calls[0].voice, 2);
  f.calls[0].resolve(handshake);
  await tick();
  f.channel.push("second");
  const socket = f.sockets[0];
  socket.emit("session.created");
  assert.deepEqual(
    socket.sent.filter((s) => s.audio).map((s) => s.audio),
    ["first", "second"],
  );
  socket.emit("input_audio_buffer.committed");
  socket.emit("response.created", { response: { id: "a" } });
  socket.emit("response.output_audio.delta", {
    response_id: "a",
    delta: "reply",
  });
  f.channel.configure({ ...active, pace: 0.75 });
  assert.equal(f.speeds.at(-1), 0.75);
  assert.equal(f.calls.length, 1);
  socket.emit("response.output_audio.done", { response_id: "a" });
  assert.deepEqual(f.heard, ["reply", "end"]);
  f.channel.configure(quiet);
  assert.equal(socket.closed, true);
  assert.equal(f.calls[0].signal.aborted, true);
  socket.emit("response.output_audio.delta", {
    response_id: "a",
    delta: "late",
  });
  assert.deepEqual(f.heard, ["reply", "end", "stop"]);
});

test("changing voice or hanging up while credentials are pending discards the old response", async (t) => {
  const f = setup(t);
  f.channel.configure(active);
  await tick();
  f.channel.push("before switch");
  f.channel.configure({ ...active, voice: 0 });
  assert.equal(f.calls[0].signal.aborted, true);
  f.calls[0].resolve(handshake);
  await tick();
  assert.equal(f.sockets.length, 0);
  f.calls[1].resolve(handshake);
  await tick();
  f.sockets[0].emit("session.created");
  assert.equal(f.sockets[0].sent.filter((s) => s.audio).length, 0);
  f.channel.configure(active);
  assert.equal(f.sockets[0].closed, true);
  f.channel.close();
  f.calls[2].resolve(handshake);
  await tick();
  assert.equal(f.sockets.length, 1);
  assert.ok(!f.errors.includes(true));
});

test("a failed call reports unavailable once and retries only after a deliberate restart", async (t) => {
  const f = setup(t);
  f.channel.configure(active);
  f.calls[0].reject(Error("offline"));
  await tick();
  assert.deepEqual(f.errors, [false, true]);
  f.channel.push("next");
  f.channel.configure({ ...active, pace: 0.9 });
  assert.equal(f.calls.length, 1);
  f.channel.configure(quiet);
  f.channel.configure(active);
  assert.equal(f.calls.length, 2);
  assert.equal(f.errors.at(-1), false);
});
