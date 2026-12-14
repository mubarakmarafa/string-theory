import { timingSafeEqual, createHash } from "node:crypto";
import { direct } from "../server/agent.mjs";
import { validScene } from "../server/scene.mjs";
import { takeBounds, takeRate, takeSamples } from "../src/takePcm.mjs";

const hash = (value) => createHash("sha256").update(value).digest();
const ids = [
  "EXAVITQu4vr4xnSDxMaL",
  "JBFqnCBsd6RMkjVDRZzb",
  "pFZP5JQG7iQjIQuC4Bku",
];
const speaker = (voice) => (Number.isInteger(voice) && ids[voice]) || ids[0];

// The wire format is fixed by the recorder. Build the header here so an
// uploaded file can't claim a different format or duration.
function performanceFile(data) {
  if (
    typeof data !== "string" ||
    data.length > 4 * Math.ceil((takeSamples * 2) / 3)
  )
    return;
  const pcm = Buffer.from(data, "base64");
  if (
    pcm.length % 2 ||
    pcm.toString("base64") !== data ||
    !takeBounds(new Int16Array(pcm.buffer, pcm.byteOffset, pcm.length / 2))
  )
    return;
  const header = Buffer.alloc(44);
  header.write("RIFF");
  header.writeUInt32LE(pcm.length + 36, 4);
  header.write("WAVEfmt ", 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(takeRate, 24);
  header.writeUInt32LE(takeRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcm.length, 40);
  return new Blob([header, pcm], { type: "audio/wav" });
}

const json = (res, status, body) => {
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
  });
  res.end(JSON.stringify(body));
};
export default async function studio(req, res) {
  const env = process.env;
  if (
    req.method !== "POST" ||
    !req.headers["content-type"]?.startsWith("application/json")
  )
    return json(res, 405, { error: "Expected a JSON request." });
  const privateStudio = !env.VERCEL && env.LOCAL_STUDIO === "1";
  const authorized =
    privateStudio ||
    !!(
      env.DEMO_CODE &&
      timingSafeEqual(
        hash(env.DEMO_CODE),
        hash(String(req.headers["x-demo"] || "")),
      )
    );
  let body = req.body;
  try {
    if (!body) {
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 4000000)
          return json(res, 413, { error: "Try a shorter recording." });
        chunks.push(chunk);
      }
      body = JSON.parse(Buffer.concat(chunks));
    }
    if (typeof body === "string") body = JSON.parse(body);
  } catch {
    return json(res, 400, { error: "Invalid request." });
  }
  const { action } = body ?? {};
  if (action === "status")
    return json(res, 200, { access: authorized ? "open" : "locked" });
  if (!authorized)
    return json(res, 403, { error: "Enter the demo code to use live tools." });
  try {
    if (action === "direct") {
      if (
        !env.AGENT_KEY ||
        JSON.stringify(body).length > 768000 ||
        JSON.stringify(body, (k, v) => (k === "samples" ? undefined : v))
          .length > 128000 ||
        !validScene(body)
      )
        return json(res, 400, { error: "Check your plan and agent settings." });
      return json(res, 200, await direct(body, env.AGENT_KEY));
    }
    const headers = { "xi-api-key": env.SPEECH_KEY };
    if (action === "perform") {
      if (!Number.isInteger(body.voice) || !ids[body.voice])
        return json(res, 400, { error: "Choose the voice for this line." });
      const audio = performanceFile(body.data);
      if (!audio)
        return json(res, 400, {
          error: "Record a clear take of up to 30 seconds.",
        });
      if (!env.SPEECH_URL || !env.SPEECH_KEY || !env.SPEECH_CONVERSION_MODEL)
        return json(res, 503, {
          error: "Voice conversion is unavailable in this studio.",
        });
      const form = new FormData();
      form.set("audio", audio, "take.wav");
      form.set("model_id", env.SPEECH_CONVERSION_MODEL);
      form.set("voice_changer_mode", "speech");
      // Follow the performed intonation, tempo and pauses.
      form.set("cadence_strength", "0");
      form.set("melody_strength", "0");
      const result = await fetch(
        env.SPEECH_URL +
          "/voice-changer/" +
          ids[body.voice] +
          "?output_format=mp3_44100_128",
        {
          method: "POST",
          headers,
          body: form,
          signal: AbortSignal.timeout(35000),
          redirect: "error",
        },
      );
      if (result.status === 429 || result.status === 402)
        return json(res, 429, {
          error: "The studio has reached its voice limit. Try again later.",
        });
      if (result.status === 401 || result.status === 403)
        return json(res, 503, {
          error: "This studio doesn’t have access to voice conversion.",
        });
      if ([400, 422].includes(result.status))
        return json(res, 422, {
          error: "I couldn’t use that recording. Try another take.",
        });
      if (
        !result.ok ||
        !result.headers.get("content-type")?.startsWith("audio/")
      )
        throw Error("Conversion unavailable");
      const converted = Buffer.from(await result.arrayBuffer());
      if (!converted.length) throw Error("No recording returned");
      res.writeHead(200, {
        "Content-Type": "audio/mpeg",
        "Cache-Control": "no-store",
      });
      return res.end(converted);
    }
    if (action === "captionSession" || action === "voiceSession") {
      const caption = action === "captionSession";
      const result = await fetch(
        env.SPEECH_URL +
          (caption
            ? "/single-use-token/realtime_scribe"
            : "/convai/realtime/client_secrets"),
        {
          method: "POST",
          headers: { ...headers, "Content-Type": "application/json" },
          signal: AbortSignal.timeout(6000),
          body: JSON.stringify(
            caption
              ? { max_session_duration_seconds: 60 }
              : {
                  session: {
                    type: "realtime",
                    model: env.LIVE_VOICE_MODEL,
                    max_duration_seconds: 60,
                    audio: {
                      input: {
                        turn_detection: {
                          type: "semantic_vad",
                          eagerness: "medium",
                        },
                      },
                      output: { voice: speaker(body.voice) },
                    },
                  },
                },
          ),
        },
      );
      if (!result.ok) throw Error("Session unavailable");
      const { token, value } = await result.json();
      const url = new URL(
        env.SPEECH_URL +
          (caption ? "/speech-to-text/realtime" : "/convai/realtime"),
      );
      url.protocol = "wss:";
      if (caption && token) {
        url.search = new URLSearchParams({
          model_id: "scribe_v2_realtime",
          audio_format: "pcm_24000",
          include_timestamps: "true",
          commit_strategy: "manual",
          token,
        }).toString();
        return json(res, 200, { url: url.href });
      }
      if (!caption && value)
        return json(res, 200, { url: url.href, secret: value });
      throw Error("Session unavailable");
    }
    const call = (path, payload) =>
      fetch(env.SPEECH_URL + path, {
        method: "POST",
        headers,
        body: payload,
        signal: AbortSignal.timeout(24000),
      });
    if (
      action === "listen" &&
      typeof body.data === "string" &&
      body.data.length < 3900000
    ) {
      const form = new FormData();
      form.set(
        "file",
        new Blob([Buffer.from(body.data, "base64")], { type: body.type }),
        body.type.includes("mp4")
          ? "voice.mp4"
          : body.type.includes("mpeg")
            ? "voice.mp3"
            : "voice.webm",
      );
      form.set("model_id", "scribe_v2");
      let result = await call("/speech-to-text", form);
      // A key can allow playback but deny transcription. Retry only this case.
      if (
        result.status === 401 &&
        (await result.clone().json()).detail?.status === "missing_permissions"
      ) {
        form.delete("model_id");
        form.set("model", "gpt-4o-mini-transcribe");
        result = await fetch("https://api.openai.com/v1/audio/transcriptions", {
          method: "POST",
          headers: { Authorization: "Bearer " + env.AGENT_KEY },
          body: form,
          signal: AbortSignal.timeout(20000),
        });
      }
      if (!result.ok) throw Error("Transcription returned " + result.status);
      const { text, words = [] } = await result.json();
      return json(res, 200, {
        text: text.trim(),
        words: words
          .filter((w) => Number.isFinite(w.start) && typeof w.text === "string")
          .map(({ start, text }) => ({ start, text })),
      });
    }
    if (
      action === "speak" &&
      typeof body.text === "string" &&
      body.text.length <= 240
    ) {
      headers["Content-Type"] = "application/json";
      const result = await call(
        "/text-to-speech/" + speaker(body.voice),
        JSON.stringify({ text: body.text, model_id: env.SPEECH_MODEL }),
      );
      if (!result.ok) throw Error("Speech returned " + result.status);
      const audio = Buffer.from(await result.arrayBuffer());
      res.writeHead(200, {
        "Content-Type": "audio/mpeg",
        "Cache-Control": "no-store",
      });
      return res.end(audio);
    }
    return json(res, 400, {
      error: "Check the length of your voice note or line.",
    });
  } catch (error) {
    console.warn("Studio request failed", action, error.name);
    return json(res, 502, {
      error:
        {
          direct: "The agent couldn’t apply that plan.",
          listen: "Transcription failed.",
          captionSession: "Live captions unavailable.",
          voiceSession: "Live replies unavailable.",
          speak: "Audio unavailable.",
          perform: "I couldn’t convert this take.",
        }[action] + " Try again.",
    });
  }
}
