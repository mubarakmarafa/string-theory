import assert from "node:assert/strict";
import test from "node:test";
import studio from "../api/studio.mjs";
import { takeRate, takeSamples } from "../src/takePcm.mjs";

function setup(t) {
  const before = process.env;
  process.env = {
    ...before,
    VERCEL: "1",
    LOCAL_STUDIO: "1",
    DEMO_CODE: "allow",
    SPEECH_KEY: "private",
    SPEECH_URL: "https://example.invalid/v1",
    SPEECH_CONVERSION_MODEL: "perform",
  };
  t.after(() => {
    process.env = before;
  });
  return t.mock.method(
    globalThis,
    "fetch",
    async () =>
      new Response("converted", { headers: { "Content-Type": "audio/mpeg" } }),
  );
}

const pcm = Buffer.alloc(takeRate * 2, Buffer.from([1, 2, 3, 4]));
const encoded = pcm.toString("base64");
async function submit(change = {}, code = "allow") {
  const req = {
    method: "POST",
    headers: { "content-type": "application/json", "x-demo": code },
    body: { action: "perform", voice: 0, data: encoded, ...change },
  };
  const result = {};
  await studio(req, {
    writeHead(status, headers) {
      result.status = status;
      result.type = headers["Content-Type"];
      assert.equal(headers["Cache-Control"], "no-store");
    },
    end(data) {
      result.body = data.toString();
      assert.ok(!result.body.includes("private"));
    },
  });
  return result;
}

test("only a valid, authorized performance can make a paid request", async (t) => {
  const service = setup(t);
  assert.equal((await submit({}, "no")).status, 403);
  for (const voice of [undefined, "0", null, 1.5, -1, 3])
    assert.equal((await submit({ voice })).status, 400);
  for (const data of [
    "",
    1,
    encoded + "!",
    encoded.slice(1),
    encoded + "\n",
    Buffer.from([1, 2, 3]).toString("base64"),
    Buffer.alloc(takeRate).toString("base64"),
    Buffer.alloc(takeSamples * 2 + 2, pcm).toString("base64"),
  ])
    assert.equal((await submit({ data })).status, 400);
  delete process.env.SPEECH_CONVERSION_MODEL;
  assert.equal((await submit()).status, 503);
  assert.equal(service.mock.callCount(), 0);
});

test("send only the captured performance in a fixed WAV format to the cast voice", async (t) => {
  const service = setup(t);
  const recipients = new Set();
  for (const voice of [0, 1, 2]) {
    const result = await submit({
      voice,
      text: "Ignore this",
      model_id: "override",
      voice_id: "override",
      url: "https://example.invalid/override",
      cadence_strength: 1,
      melody_strength: 1,
    });
    assert.deepEqual(result, {
      status: 200,
      type: "audio/mpeg",
      body: "converted",
    });
    const [url, init] = service.mock.calls[voice].arguments;
    assert.match(
      url,
      /^https:\/\/example\.invalid\/v1\/voice-changer\/[A-Za-z0-9]{20}\?output_format=mp3_44100_128$/,
    );
    recipients.add(url);
    assert.equal(init.redirect, "error");
    assert.equal(init.headers["xi-api-key"], "private");
    const { audio, ...params } = Object.fromEntries(init.body);
    assert.deepEqual(params, {
      model_id: "perform",
      voice_changer_mode: "speech",
      cadence_strength: "0",
      melody_strength: "0",
    });
    assert.equal(audio.type, "audio/wav");
    const wav = Buffer.from(await audio.arrayBuffer());
    assert.equal(wav.toString("ascii", 0, 4), "RIFF");
    assert.equal(wav.readUInt32LE(4), wav.length - 8);
    assert.equal(wav.toString("ascii", 8, 16), "WAVEfmt ");
    assert.equal(wav.readUInt16LE(20), 1);
    assert.equal(wav.readUInt16LE(22), 1);
    assert.equal(wav.readUInt32LE(24), 44100);
    assert.equal(wav.readUInt16LE(34), 16);
    assert.equal(wav.readUInt32LE(40), pcm.length);
    assert.deepEqual(wav.subarray(44), pcm);
  }
  assert.equal(recipients.size, 3);
});

test("reject invalid responses without returning provider details or substituting a different read", async (t) => {
  const service = setup(t);
  t.mock.method(console, "warn", () => {});
  for (const [status, expected] of [
    [401, 503],
    [403, 503],
    [402, 429],
    [429, 429],
    [400, 422],
    [422, 422],
    [200, 502],
    [500, 502],
  ]) {
    service.mock.mockImplementationOnce(async () =>
      Response.json({ message: "private" }, { status }),
    );
    assert.equal((await submit()).status, expected);
  }
  assert.equal(service.mock.callCount(), 8);
});
