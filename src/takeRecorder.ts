import {
  energy,
  takeBounds,
  takeFrame,
  takeLimit,
  takeRate,
  takeSamples,
} from "./takePcm.mjs";

type Handlers = {
  onLimit(): void;
  onError(error: Error): void;
};

function encode(samples: Int16Array) {
  const bytes = new Uint8Array(
    samples.buffer,
    samples.byteOffset,
    samples.byteLength,
  );
  let binary = "";
  for (let i = 0; i < bytes.length; i += 16384)
    binary += String.fromCharCode(...bytes.subarray(i, i + 16384));
  return btoa(binary);
}

// A performance owns a separate, local recording. It never enters the
// caption stream, even if the line sounds like an instruction.
export function createTakeRecorder({ onLimit, onError }: Handlers) {
  const samples = new Int16Array(takeSamples);
  const controller = new AbortController();
  const { signal } = controller;
  let stream: MediaStream | undefined;
  let context: AudioContext | undefined;
  let capture: AudioWorkletNode | undefined;
  let input: MediaStreamAudioSourceNode | undefined;
  let timer: ReturnType<typeof setTimeout>;
  let draining: (() => void) | undefined;
  let started = false,
    ready = false,
    length = 0,
    meter = 0;

  function release() {
    clearTimeout(timer);
    draining?.();
    if (capture) {
      capture.port.onmessage = null;
      capture.onprocessorerror = null;
      capture.port.close();
      capture = undefined;
    }
    input?.disconnect();
    input = undefined;
    if (context) {
      context.onstatechange = null;
      void context.close().catch(() => {});
      context = undefined;
    }
    stream?.getTracks().forEach((track) => {
      track.onended = null;
      track.stop();
    });
    stream = undefined;
    meter = 0;
  }

  function cancel() {
    controller.abort();
    release();
    samples.fill(0, 0, length);
    length = 0;
    ready = false;
  }

  function interrupted() {
    if (!capture || draining) return;
    cancel();
    onError(
      Error("Recording interrupted. Check your microphone and try again."),
    );
  }

  function limit() {
    if (!capture || draining) return;
    release();
    onLimit();
  }

  function receive({ data }: MessageEvent<ArrayBuffer | null>) {
    if (!capture) return;
    if (!data) return draining?.();
    const frame = new Int16Array(data).subarray(0, samples.length - length);
    if (!frame.length) return;
    samples.set(frame, length);
    length += frame.length;
    const level = Math.min(1, Math.sqrt(energy(frame) / 4096));
    meter += (level - meter) * (level > meter ? 0.55 : 0.18);
    if (length === samples.length) limit();
  }

  async function start() {
    signal.throwIfAborted();
    if (started) throw Error("Already recording.");
    started = true;
    try {
      const permission = navigator.mediaDevices
        .getUserMedia({
          audio: {
            channelCount: 1,
            autoGainControl: false,
            noiseSuppression: false,
            echoCancellation: false,
          },
        })
        .then((mic) => {
          if (signal.aborted) mic.getTracks().forEach((t) => t.stop());
          else stream = mic;
        });
      const cancelled = new Promise<never>((_, reject) => {
        signal.addEventListener("abort", () => reject(signal.reason), {
          once: true,
        });
      });
      await Promise.race([permission, cancelled]);
      signal.throwIfAborted();
      if (!stream) throw Error();
      context = new AudioContext({ latencyHint: "interactive" });
      const worklet = new URL(
        "./microphone.worklet.js?no-inline",
        import.meta.url,
      );
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(Error()), 4000);
      });
      await Promise.race([
        Promise.all([
          context.resume(),
          context.audioWorklet.addModule(worklet),
        ]),
        timeout,
        cancelled,
      ]);
      clearTimeout(timer);
      signal.throwIfAborted();
      const track = stream.getAudioTracks()[0];
      if (context.state !== "running" || track?.readyState !== "live")
        throw Error();
      input = context.createMediaStreamSource(stream);
      capture = new AudioWorkletNode(context, "microphone", {
        processorOptions: { rate: takeRate, frameSize: takeFrame },
        channelCount: 1,
        channelCountMode: "explicit",
        numberOfOutputs: 0,
      });
      track.onended = interrupted;
      capture.onprocessorerror = interrupted;
      capture.port.onmessage = receive;
      context.onstatechange = () => {
        if (context?.state !== "running") interrupted();
      };
      input.connect(capture);
      ready = true;
      timer = setTimeout(limit, takeLimit * 1000);
    } catch (error) {
      signal.throwIfAborted();
      const granted = !!stream;
      cancel();
      if (error instanceof DOMException && error.name === "NotFoundError")
        throw Error("Connect a microphone to record a take.");
      throw Error(
        granted
          ? "Recording couldn’t start. Check your microphone and try again."
          : "Allow microphone access to record a take.",
      );
    }
  }

  async function stop() {
    signal.throwIfAborted();
    if (draining) throw Error("This take is already finishing.");
    if (!ready) {
      cancel();
      throw Error("Wait for the microphone before recording.");
    }
    ready = false;
    clearTimeout(timer);
    try {
      if (capture) {
        // The last syllable can end between blocks. Don't let an interrupted
        // audio thread leave the microphone open indefinitely.
        await new Promise<void>((resolve) => {
          draining = resolve;
          timer = setTimeout(resolve, 150);
          capture!.port.postMessage("flush");
        });
      }
      signal.throwIfAborted();
      const bounds = takeBounds(samples.subarray(0, length));
      if (!bounds) throw Error("I couldn’t hear a take. Try recording again.");
      return encode(samples.subarray(bounds.from, bounds.to));
    } finally {
      cancel();
    }
  }

  return {
    start,
    stop,
    cancel,
    level: {
      get current() {
        return meter;
      },
    },
  };
}
