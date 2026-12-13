import microphoneURL from "./microphone.worklet.js?url&no-inline";
import { SpeechPace } from "./speechPace";

const rate = 24_000;
const frameSize = rate * 0.08;

// The caller owns the microphone. Only replies reach the speakers.
export function liveAudio(
  stream: MediaStream,
  onFrame: (data: string) => void,
) {
  let context: AudioContext;
  let input: MediaStreamAudioSourceNode;
  let capture: AudioWorkletNode;
  let output: AnalyserNode;
  let closed = false;
  let finishFlush: (() => void) | undefined;
  let flushing: Promise<void> | undefined;
  const sources = new Set<AudioBufferSourceNode>();
  const speech = new SpeechPace();
  const samples = new Float32Array(1024);
  let pace = 1,
    received = false,
    audible = false;
  let start = 0,
    end = 0,
    remainder = "";

  async function open() {
    if (!window.isSecureContext) throw Error("Live audio requires HTTPS.");
    context = new AudioContext({ latencyHint: "interactive" });
    input = context.createMediaStreamSource(stream);
    output = context.createAnalyser();
    output.fftSize = samples.length;
    output.connect(context.destination);
    await Promise.all([
      context.resume(),
      context.audioWorklet.addModule(microphoneURL),
    ]);
    if (closed) return;
    capture = new AudioWorkletNode(context, "microphone", {
      processorOptions: { rate, frameSize },
      channelCount: 1,
      channelCountMode: "explicit",
      numberOfOutputs: 0,
    });
    capture.port.onmessage = ({ data }: MessageEvent<ArrayBuffer | null>) => {
      if (closed) return;
      if (data === null) return finishFlush?.();
      if (!audible && data.byteLength) {
        // A muted input should never turn a silent mark into a speculative
        // transcription. Leave genuinely quiet voices to the recognizer.
        const pcm = new Int16Array(data);
        received = true;
        let power = 0;
        for (const value of pcm) power += value * value;
        audible = power / pcm.length > 8 * 8;
      }
      onFrame(btoa(String.fromCharCode(...new Uint8Array(data))));
    };
    input.connect(capture);
  }

  // Drain the final partial frame before asking for a transcript. A suspended
  // audio thread must never hold up sending an instruction.
  function flush(): Promise<void> {
    if (closed || !capture) return Promise.resolve();
    return (flushing ??= new Promise<void>((resolve) => {
      const timer = window.setTimeout(done, 150);
      function done() {
        clearTimeout(timer);
        finishFlush = flushing = undefined;
        resolve();
      }
      finishFlush = done;
      capture.port.postMessage("flush");
    }));
  }

  function play(data: string) {
    if (closed) return;
    const bytes = remainder + atob(data);
    const count = Math.floor(bytes.length / 2);
    remainder = bytes.slice(count * 2);
    if (!count) return;
    const channel = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const pcm = bytes.charCodeAt(i * 2) | (bytes.charCodeAt(i * 2 + 1) << 8);
      channel[i] = (pcm >= 32768 ? pcm - 65536 : pcm) / 32768;
    }
    schedule(speech.push(channel, pace));
  }

  function schedule(channel: Float32Array) {
    if (closed || !channel.length) return;
    const buffer = context.createBuffer(1, channel.length, rate);
    buffer.getChannelData(0).set(channel);
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(output);
    sources.add(source);
    source.onended = () => {
      sources.delete(source);
      source.disconnect();
    };
    // Allow for network jitter once, then schedule adjacent chunks on the
    // audio clock so a busy animation frame cannot leave gaps in a word.
    const now = context.currentTime;
    if (end <= now) start = end = now + (pace > 1 ? 0.065 : 0.025);
    source.start(end);
    end += buffer.duration;
  }

  function interrupt() {
    for (const source of sources) {
      source.onended = null;
      source.stop();
      source.disconnect();
    }
    sources.clear();
    speech.finish();
    start = end = 0;
    remainder = "";
  }

  function close() {
    if (closed) return;
    closed = true;
    finishFlush?.();
    interrupt();
    input?.disconnect();
    capture?.port.close();
    output?.disconnect();
    void context?.close().catch(() => {});
  }

  // Some browsers leave resume() pending indefinitely when autoplay is blocked.
  let timer: number;
  const timeout = new Promise<never>((_, reject) => {
    timer = window.setTimeout(
      () => reject(Error("Live audio did not start.")),
      4000,
    );
  });
  return {
    ready: Promise.race([open(), timeout])
      .finally(() => clearTimeout(timer))
      .catch((error) => {
        close();
        throw error;
      }),
    flush,
    play,
    pace(value: number) {
      pace = value;
    },
    complete() {
      schedule(speech.finish());
      remainder = "";
    },
    interrupt,
    close,
    get captured() {
      return received;
    },
    get silent() {
      return received && !audible;
    },
    get speaking() {
      return (
        !closed &&
        context?.state === "running" &&
        context.currentTime >= start &&
        context.currentTime < end
      );
    },
    get level() {
      if (!this.speaking) return 0;
      output.getFloatTimeDomainData(samples);
      let power = 0;
      for (const sample of samples) power += sample * sample;
      const rms = Math.sqrt(power / samples.length);
      return Math.min(1, Math.sqrt(Math.max(0, rms - 0.006) * 8));
    },
  };
}
