import { distance, type Point } from "./model.ts";

// Read the same stream as the recorder. The drawing loop samples this ref,
// so the microphone needs no timer and no per-frame React state.
export class VoiceMeter {
  private context?: AudioContext;
  private ownedStream?: MediaStream;
  private analyser?: AnalyserNode;
  private samples = new Float32Array(1024);
  private level = 0;
  private last = 0;

  start(stream: MediaStream, ownership: "shared" | "owned" = "shared") {
    this.stop();
    // A playback tap belongs to the meter. The microphone belongs to the recorder.
    if (ownership === "owned") this.ownedStream = stream;
    this.last = performance.now();
    try {
      const context = new AudioContext();
      this.context = context;
      const analyser = context.createAnalyser();
      analyser.fftSize = this.samples.length;
      // Leave the output disconnected so the microphone cannot echo.
      context.createMediaStreamSource(stream).connect(analyser);
      this.analyser = analyser;
      if (context.state === "suspended") {
        void context.resume().catch(() => {
          if (this.context === context) this.stop();
        });
      }
    } catch {
      // Recording can still work when Web Audio is unavailable.
      this.stop();
    }
  }

  stop() {
    this.ownedStream?.getTracks().forEach((track) => track.stop());
    this.ownedStream = undefined;
    this.analyser = undefined;
    void this.context?.close().catch(() => {});
    this.context = undefined;
  }

  get current() {
    if (!this.analyser && !this.level) return 0;
    const now = performance.now();
    let target = 0;
    if (this.analyser) {
      this.analyser.getFloatTimeDomainData(this.samples);
      let power = 0;
      for (const sample of this.samples) power += sample * sample;
      const rms = Math.sqrt(power / this.samples.length);
      // Ignore the noise floor, then give quieter syllables some room.
      target = Math.min(1, Math.sqrt(Math.max(0, rms - 0.006) * 8));
    }
    const tau = target > this.level ? 32 : 100;
    this.level +=
      (target - this.level) * (1 - Math.exp((this.last - now) / tau));
    this.last = now;
    if (!target && this.level < 0.01) this.level = 0;
    return this.level;
  }
}

// The samples are equally spaced along the visible thread. Displace them
// across its local direction, keeping both ends and all input geometry fixed.
export function voiceWave(points: Point[], t: number, level: number) {
  if (!level || points.length < 3) return points;
  const last = points.length - 1;
  const length = points.reduce(
    (sum, p, i) => (i ? sum + distance(p, points[i - 1]) : 0),
    0,
  );
  const amplitude = Math.min(12, length * 0.09) * level;
  const turns = Math.max(2, Math.min(6, length / 42));
  return points.map((point, i) => {
    if (!i || i === last) return point;
    const a = points[i - 1],
      b = points[i + 1];
    const span = distance(a, b);
    if (!span) return point;
    const u = i / last;
    const phase = u * 2 * Math.PI * turns - t * 0.023;
    const wave =
      Math.sin(phase) * 0.76 + Math.sin(phase * 1.8 + t * 0.012) * 0.24;
    const offset = (amplitude * Math.sin(Math.PI * u) * wave) / span;
    return {
      x: point.x - (b.y - a.y) * offset,
      y: point.y + (b.x - a.x) * offset,
    };
  });
}
