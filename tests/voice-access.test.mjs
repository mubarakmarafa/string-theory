import test from "node:test";
import assert from "node:assert/strict";
import studio from "../api/studio.mjs";

test("live sessions require access and return only disposable credentials", async (t) => {
  const prior = process.env;
  process.env = {
    ...prior,
    VERCEL: "1",
    LOCAL_STUDIO: "1",
    DEMO_CODE: "locked",
    SPEECH_URL: "https://example.invalid/v1",
    SPEECH_KEY: "server-only",
  };
  t.after(() => {
    process.env = prior;
  });
  const choices = [],
    confirmations = [];
  const upstream = t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.equal(init.headers["xi-api-key"], "server-only");
    const options = JSON.parse(init.body);
    if (url.includes("/text-to-speech/")) {
      confirmations.push(url.split("/").at(-1));
      return new Response("audio");
    }
    if (url.endsWith("/realtime_scribe")) {
      assert.equal(options.max_session_duration_seconds, 60);
      return Response.json({ token: "one-time", unused: "server-only" });
    }
    assert.equal(options.session.max_duration_seconds, 60);
    assert.equal(options.session.tools, undefined);
    choices.push(options.session.audio.output.voice);
    return Response.json({ value: "short-lived", unused: "server-only" });
  });
  async function call(action, code, voice) {
    const req = {
      method: "POST",
      headers: { "content-type": "application/json", "x-demo": code },
      body: { action, voice, text: "Done", session: { tools: ["edit"] } },
    };
    let status, result;
    await studio(req, {
      writeHead(s, h) {
        status = s;
        assert.equal(h["Cache-Control"], "no-store");
      },
      end(data) {
        assert.ok(!data.includes("server-only"));
        result =
          action === "speak" ? { status } : { status, ...JSON.parse(data) };
      },
    });
    return result;
  }
  for (const action of ["captionSession", "voiceSession"])
    assert.equal((await call(action)).status, 403);
  assert.equal(upstream.mock.callCount(), 0);
  const captions = await call("captionSession", "locked");
  const url = new URL(captions.url);
  assert.equal(url.protocol, "wss:");
  assert.equal(url.searchParams.get("token"), "one-time");
  assert.deepEqual(await call("voiceSession", "locked"), {
    status: 200,
    url: "wss://example.invalid/v1/convai/realtime",
    secret: "short-lived",
  });
  for (const voice of [0, 1, 2, -1, 9, "1"]) {
    assert.equal((await call("voiceSession", "locked", voice)).status, 200);
    assert.equal((await call("speak", "locked", voice)).status, 200);
  }
  assert.deepEqual(choices.slice(1), confirmations);
  assert.equal(new Set(choices.slice(1, 4)).size, 3);
  for (const fallback of choices.slice(4)) assert.equal(fallback, choices[0]);
});
